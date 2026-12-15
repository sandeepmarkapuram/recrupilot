import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { supabase } from './supabase';
import { getTenantOrgId } from './tenant';

type Row = { id: string };
type Order = { column: string; ascending?: boolean };
export type RealtimeEvent = 'INSERT' | 'UPDATE' | 'DELETE';

interface Snapshot<T> {
  rows: T[];
  loading: boolean;
  error: string | null;
}

/**
 * One store per table, shared by every component that reads it: a single initial fetch and a single
 * Realtime channel, however many components mount `useTable` for that table. In demo mode (no
 * Supabase) the store just holds the seed rows in memory.
 */
class TableStore<T extends Row> {
  snap: Snapshot<T>;
  private listeners = new Set<() => void>();
  private changeListeners = new Set<(event: RealtimeEvent, row: T) => void>();
  private started = false;

  constructor(
    readonly table: string,
    seed: T[],
    readonly order?: Order,
  ) {
    this.snap = { rows: supabase ? [] : seed, loading: supabase !== null, error: null };
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    this.start();
    return () => {
      this.listeners.delete(fn);
    };
  };

  getSnapshot = () => this.snap;

  onChange(fn: (event: RealtimeEvent, row: T) => void) {
    this.changeListeners.add(fn);
    return () => {
      this.changeListeners.delete(fn);
    };
  }

  set(patch: Partial<Snapshot<T>>) {
    this.snap = { ...this.snap, ...patch };
    this.listeners.forEach((l) => l());
  }

  setRows(fn: (rows: T[]) => T[]) {
    this.set({ rows: fn(this.snap.rows) });
  }

  /** Adds or replaces by id; new rows go first, matching the default newest-first ordering. */
  upsertLocal(row: T) {
    this.setRows((rows) => (rows.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? { ...r, ...row } : r)) : [row, ...rows]));
  }

  private start() {
    if (this.started || !supabase) return;
    this.started = true;
    const client = supabase;

    let query = client.from(this.table).select('*');
    if (this.order) query = query.order(this.order.column, { ascending: this.order.ascending ?? false });
    void query.then(({ data, error }) => {
      if (error) this.set({ error: error.message, loading: false });
      else this.set({ rows: (data ?? []) as T[], loading: false });
    });

    // Channels stay open for the app's lifetime: the stores are app-wide singletons.
    client
      .channel(`rt:${this.table}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: this.table }, (payload) => {
        const event = payload.eventType as RealtimeEvent;
        if (event === 'DELETE') {
          const old = payload.old as Partial<T>;
          if (old.id) this.setRows((rows) => rows.filter((r) => r.id !== old.id));
          this.changeListeners.forEach((l) => l(event, old as T));
          return;
        }
        const row = payload.new as T;
        const existing = this.snap.rows.find((r) => r.id === row.id);
        // An echo of this client's own optimistic write carries nothing new: apply silently.
        const isEcho = existing !== undefined && Object.entries(row).every(([k, v]) => sameValue((existing as Record<string, unknown>)[k], v));
        this.upsertLocal(row);
        if (!isEcho) this.changeListeners.forEach((l) => l(event, row));
      })
      .subscribe((status) => realtime.report(this.table, status));
  }
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return a == b;
  return JSON.stringify(a) === JSON.stringify(b);
}

const stores = new Map<string, TableStore<Row>>();

function getStore<T extends Row>(table: string, seed: T[], order?: Order): TableStore<T> {
  let s = stores.get(table);
  if (!s) {
    s = new TableStore<Row>(table, seed, order);
    stores.set(table, s);
  }
  return s as unknown as TableStore<T>;
}

/** Drops every cached table and Realtime channel: call on sign-out so the next user never sees another tenant's rows. */
export function resetStores() {
  stores.clear();
  void supabase?.removeAllChannels();
  realtime.reset();
}

/** Aggregate Realtime connection status across tables, for the "Live" indicator. */
export const realtime = (() => {
  const statuses = new Map<string, string>();
  const listeners = new Set<() => void>();
  let value: 'off' | 'connecting' | 'live' | 'error' = supabase ? 'connecting' : 'off';
  return {
    report(table: string, status: string) {
      statuses.set(table, status);
      const all = [...statuses.values()];
      value = all.some((s) => s === 'CHANNEL_ERROR' || s === 'TIMED_OUT')
        ? 'error'
        : all.some((s) => s === 'SUBSCRIBED')
          ? 'live'
          : 'connecting';
      listeners.forEach((l) => l());
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    reset() {
      statuses.clear();
      value = supabase ? 'connecting' : 'off';
      listeners.forEach((l) => l());
    },
    get: () => value,
  };
})();

export function useRealtimeStatus() {
  return useSyncExternalStore(realtime.subscribe, realtime.get);
}

export function useTable<T extends Row>(table: string, seed: T[], order: Order = { column: 'created_at' }) {
  const store = getStore<T>(table, seed, order);
  const { rows, loading, error } = useSyncExternalStore(store.subscribe, store.getSnapshot);

  /** Optimistic update: applies locally at once, rolls back if Supabase rejects it. Returns success. */
  const update = useCallback(
    async (id: string, patch: Partial<T>): Promise<boolean> => {
      const before = store.snap.rows.find((r) => r.id === id);
      store.setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
      if (!supabase) return true;
      const { error: err } = await supabase.from(table).update(patch as Record<string, unknown>).eq('id', id);
      if (err) {
        if (before) store.setRows((prev) => prev.map((r) => (r.id === id ? before : r)));
        store.set({ error: err.message });
        return false;
      }
      return true;
    },
    [store, table],
  );

  const insert = useCallback(
    async (row: Omit<T, 'id'>): Promise<T | null> => {
      if (!supabase) {
        const created = { created_at: new Date().toISOString(), ...row, id: crypto.randomUUID() } as unknown as T;
        store.upsertLocal(created);
        return created;
      }
      const orgId = getTenantOrgId();
      const payload = orgId ? { ...row, organization_id: orgId } : row;
      const { data, error: err } = await supabase.from(table).insert(payload as Record<string, unknown>).select().single();
      if (err) {
        store.set({ error: err.message });
        return null;
      }
      // Realtime may already have delivered this row; upsert by id avoids a duplicate.
      store.upsertLocal(data as T);
      return data as T;
    },
    [store, table],
  );

  return { rows, loading, error, update, insert, isDemo: supabase === null };
}

/** Calls `fn` for every Realtime change on `table` (not for this client's own optimistic edits). */
export function useTableChanges<T extends Row>(table: string, fn: (event: RealtimeEvent, row: T) => void) {
  useEffect(() => {
    const store = stores.get(table) as TableStore<T> | undefined;
    return store?.onChange(fn);
  }, [table, fn]);
}

/** Demo-mode helper: put a row into a table's store without a database. */
export function pushLocal<T extends Row>(table: string, seed: T[], row: T) {
  getStore<T>(table, seed).upsertLocal(row);
}
