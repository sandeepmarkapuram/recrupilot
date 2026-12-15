import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';

type Row = { id: string };

/** Module-level cache so demo-mode edits persist while navigating between pages. */
const cache = new Map<string, unknown[]>();

export function useTable<T extends Row>(table: string, seed: T[]) {
  // Demo seed rows only when Supabase is off; otherwise start empty so fake ids never reach the database.
  const [rows, setRowsState] = useState<T[]>(
    () => (cache.get(table) as T[] | undefined) ?? (supabase ? [] : seed),
  );
  const [loading, setLoading] = useState<boolean>(supabase !== null);
  const [error, setError] = useState<string | null>(null);

  const setRows = useCallback(
    (next: T[] | ((prev: T[]) => T[])) => {
      setRowsState((prev) => {
        const value = typeof next === 'function' ? (next as (p: T[]) => T[])(prev) : next;
        cache.set(table, value);
        return value;
      });
    },
    [table],
  );

  useEffect(() => {
    if (!supabase) return;
    let live = true;
    void supabase
      .from(table)
      .select('*')
      .then(({ data, error: err }) => {
        if (!live) return;
        if (err) setError(err.message);
        else if (data) setRows(data as T[]);
        setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [table, setRows]);

  const update = useCallback(
    async (id: string, patch: Partial<T>) => {
      setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
      if (!supabase) return;
      const { error: err } = await supabase.from(table).update(patch as Record<string, unknown>).eq('id', id);
      if (err) setError(err.message);
    },
    [table, setRows],
  );

  const insert = useCallback(
    async (row: Omit<T, 'id'>) => {
      if (!supabase) {
        const created = { ...row, id: crypto.randomUUID() } as T;
        setRows((prev) => [created, ...prev]);
        return created;
      }
      const { data, error: err } = await supabase.from(table).insert(row as Record<string, unknown>).select().single();
      if (err) {
        setError(err.message);
        return null;
      }
      setRows((prev) => [data as T, ...prev]);
      return data as T;
    },
    [table, setRows],
  );

  return { rows, loading, error, update, insert, isDemo: supabase === null };
}
