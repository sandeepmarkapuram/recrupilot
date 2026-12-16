import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Briefcase, Building2, ChevronDown, Mail, MapPin, Pencil, Phone, Plus, Search, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiJson } from '../lib/api';
import { demoClients } from '../lib/demo';
import { toast } from '../lib/toast';
import type { ClientStatus, ClientSummary } from '../lib/types';
import { ClientJobs } from '../components/ClientJobs';
import { Badge, btnPrimary, DemoBanner, inputCls, Modal, PageHeader, Skeleton, type Tone } from '../components/ui';

const STATUS_TONE: Record<ClientStatus, Tone> = { active: 'emerald', prospect: 'amber', inactive: 'slate' };
const STATUS_LABEL: Record<ClientStatus, string> = { active: 'Active', prospect: 'Prospect', inactive: 'Inactive' };

const EMPTY = { name: '', industry: '', location: '', website: '', contact_name: '', contact_email: '', contact_phone: '', commission_terms: '', status: 'active' as ClientStatus, notes: '' };
type Form = typeof EMPTY;

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="glass px-4 py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums tracking-tight ${tone}`}>{value}</p>
    </div>
  );
}

function ClientModal({ client, onClose, onSaved }: { client: ClientSummary | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<Form>(
    client ? { ...EMPTY, ...Object.fromEntries(Object.entries(client).filter(([k, v]) => k in EMPTY && v != null)) } : EMPTY,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof Form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (client) await apiJson(`/api/clients/${client.id}`, 'PATCH', form);
      else await apiJson('/api/clients', 'POST', form);
      toast(client ? `${form.name} updated.` : `${form.name} added.`);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  };

  const field = (id: keyof Form, label: string, type = 'text', required = false) => (
    <div>
      <label htmlFor={`cl-${id}`} className="mb-1 block text-xs text-muted">{label}</label>
      <input id={`cl-${id}`} type={type} required={required} className={inputCls} value={form[id]} onChange={set(id)} />
    </div>
  );

  return (
    <Modal title={client ? 'Edit Client' : 'Add Client'} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="grid max-h-[70vh] gap-3 overflow-y-auto pr-1">
        {field('name', 'Client name', 'text', true)}
        <div className="grid grid-cols-2 gap-3">
          {field('industry', 'Industry')}
          {field('location', 'Location')}
        </div>
        {field('website', 'Website')}
        <div className="grid grid-cols-2 gap-3">
          {field('contact_name', 'POC name')}
          {field('contact_phone', 'POC phone')}
        </div>
        {field('contact_email', 'POC email', 'email')}
        {field('commission_terms', 'Commission terms')}
        <div>
          <label htmlFor="cl-status" className="mb-1 block text-xs text-muted">Status</label>
          <select id="cl-status" className={inputCls} value={form.status} onChange={set('status')}>
            {(Object.keys(STATUS_LABEL) as ClientStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="cl-notes" className="mb-1 block text-xs text-muted">Notes</label>
          <textarea id="cl-notes" rows={3} className={inputCls} value={form.notes} onChange={set('notes')} />
        </div>
        {error && <p role="alert" className="rounded-lg border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</p>}
        <button type="submit" className={btnPrimary} disabled={busy}>{busy ? 'Saving…' : client ? 'Save changes' : 'Add client'}</button>
      </form>
    </Modal>
  );
}

export default function Clients() {
  const { isDemo, permissions } = useAuth();
  const [rows, setRows] = useState<ClientSummary[]>(
    isDemo ? demoClients.map((c) => ({ ...c, status: 'active' as const, open_job_orders: 0, mapped_candidates: 0 })) : [],
  );
  const [loading, setLoading] = useState(!isDemo);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<ClientSummary | 'new' | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggleJobs = (id: string) => setExpanded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const load = useCallback(async () => {
    if (isDemo) return;
    try {
      const res = await apiJson<{ clients: ClientSummary[] }>('/api/clients', 'GET');
      setRows(res.clients);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load clients');
    } finally {
      setLoading(false);
    }
  }, [isDemo]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((c) => [c.name, c.industry, c.location, c.contact_name, c.contact_email].join(' ').toLowerCase().includes(q));
  }, [rows, query]);

  const stats = useMemo(
    () => ({
      total: rows.length,
      active: rows.filter((c) => c.status === 'active').length,
      mapped: rows.reduce((n, c) => n + c.mapped_candidates, 0),
    }),
    [rows],
  );

  return (
    <section aria-label="Clients">
      <PageHeader
        title="Clients"
        subtitle={permissions.canManageClients ? 'Manage client accounts, contacts and commission terms' : 'Client directory (read-only)'}
        actions={
          permissions.canManageClients && !isDemo ? (
            <button className={btnPrimary} onClick={() => setEditing('new')}>
              <Plus size={15} /> Add Client
            </button>
          ) : undefined
        }
      />
      <DemoBanner isDemo={isDemo} error={error} />

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Total clients" value={stats.total} tone="text-fg" />
        <Stat label="Active accounts" value={stats.active} tone="text-emerald-300" />
        <Stat label="Total mapped candidates" value={stats.mapped} tone="text-indigo-300" />
      </div>

      <div className="relative mb-4">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input aria-label="Search clients" className={`${inputCls} pl-9`} placeholder="Search name, industry, location, contact…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-44" />)}</div>
      ) : filtered.length === 0 ? (
        <div className="glass grid place-items-center gap-2 p-10 text-center">
          <Building2 size={28} className="text-muted" />
          <p className="text-sm text-muted">{rows.length === 0 ? 'No clients yet.' : 'No clients match your search.'}</p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {filtered.map((c) => (
            <article key={c.id} data-testid="client-card" className="glass flex min-w-0 flex-col gap-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="truncate font-semibold">{c.name}</h3>
                  <p className="truncate text-sm text-muted">{c.industry || 'Industry not set'}</p>
                </div>
                <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge>
              </div>
              <div className="grid gap-1 text-xs text-muted">
                {c.location && <p className="flex items-center gap-1.5"><MapPin size={12} /> {c.location}</p>}
                {c.contact_name && <p className="flex items-center gap-1.5"><Users size={12} /> {c.contact_name}</p>}
                {c.contact_email && <p className="flex items-center gap-1.5 truncate"><Mail size={12} /> {c.contact_email}</p>}
                {c.contact_phone && <p className="flex items-center gap-1.5"><Phone size={12} /> {c.contact_phone}</p>}
                {c.commission_terms && <p>Commission: <span className="text-fg">{c.commission_terms}</span></p>}
              </div>
              <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                <div className="flex gap-1.5">
                  <Badge tone="indigo">{c.mapped_candidates} mapped</Badge>
                  <Badge tone="cyan">{c.open_job_orders} open jobs</Badge>
                </div>
                {!isDemo && (
                  <button aria-expanded={expanded.has(c.id)} aria-label={`Job orders for ${c.name}`} onClick={() => toggleJobs(c.id)} className="inline-flex items-center gap-1 rounded-md p-1 text-xs text-muted transition hover:bg-white/10 hover:text-fg">
                    <Briefcase size={13} /> Job Orders <ChevronDown size={13} className={expanded.has(c.id) ? 'rotate-180' : ''} />
                  </button>
                )}
                {permissions.canManageClients && !isDemo && (
                  <button aria-label={`Edit ${c.name}`} title="Edit Client" onClick={() => setEditing(c)} className="inline-flex items-center gap-1 rounded-md p-1 text-xs text-muted transition hover:bg-white/10 hover:text-fg">
                    <Pencil size={13} /> Edit Client
                  </button>
                )}
              </div>
              {expanded.has(c.id) && <ClientJobs clientId={c.id} />}
            </article>
          ))}
        </div>
      )}

      {editing && permissions.canManageClients && (
        <ClientModal client={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => void load()} />
      )}
    </section>
  );
}
