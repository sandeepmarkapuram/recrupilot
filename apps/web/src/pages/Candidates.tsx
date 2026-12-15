import { useMemo, useState } from 'react';
import { ExternalLink, Search, UserPlus } from 'lucide-react';
import { demoCandidates, demoClients, demoSubmissions } from '../lib/demo';
import { useTable } from '../lib/useTable';
import type { Candidate, Client, ClientSubmission } from '../lib/types';
import { Badge, btnGhost, btnPrimary, DemoBanner, inputCls, Modal, PageHeader } from '../components/ui';

const portalTone = (p: string) =>
  p === 'LinkedIn' ? 'indigo' : p === 'Naukri' || p === 'Stack Overflow' ? 'amber' : p === 'GitHub' ? 'indigo' : p === 'Indeed' ? 'emerald' : 'slate';

export default function Candidates() {
  const candidates = useTable<Candidate>('candidates', demoCandidates);
  const clients = useTable<Client>('clients', demoClients);
  const submissions = useTable<ClientSubmission>('client_submissions', demoSubmissions);

  const [query, setQuery] = useState('');
  const [portal, setPortal] = useState('All');
  const [target, setTarget] = useState<Candidate | null>(null);
  const [clientId, setClientId] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const portals = useMemo(() => ['All', ...new Set(candidates.rows.map((c) => c.portal))], [candidates.rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return candidates.rows.filter((c) => {
      if (portal !== 'All' && c.portal !== portal) return false;
      if (!q) return true;
      return [c.full_name, c.title, c.location ?? '', c.parsed_summary ?? '', ...(c.skills ?? [])].join(' ').toLowerCase().includes(q);
    });
  }, [candidates.rows, query, portal]);

  const assign = async () => {
    if (!target || !clientId) return;
    const exists = submissions.rows.some((s) => s.candidate_id === target.id && s.client_id === clientId);
    const clientName = clients.rows.find((c) => c.id === clientId)?.name ?? 'client';
    if (exists) {
      setToast(`${target.full_name} is already assigned to ${clientName}.`);
    } else {
      await submissions.insert({ candidate_id: target.id, client_id: clientId, stage: 'Sourced', notes: null });
      setToast(`${target.full_name} assigned to ${clientName} (Sourced).`);
    }
    setTarget(null);
    setClientId('');
  };

  return (
    <section aria-label="Talent Pool">
      <PageHeader
        title="Talent Pool & Multi-Site Sourcing"
        subtitle={`${filtered.length} of ${candidates.rows.length} candidates`}
      />
      <DemoBanner isDemo={candidates.isDemo} error={candidates.error} />

      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            aria-label="Search candidates"
            className={`${inputCls} pl-9`}
            placeholder="Search name, title, skill, location…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <select
          aria-label="Filter by portal"
          className={`${inputCls} w-auto`}
          value={portal}
          onChange={(e) => setPortal(e.target.value)}
        >
          {portals.map((p) => (
            <option key={p} value={p} className="bg-bg">
              {p === 'All' ? 'All portals' : p}
            </option>
          ))}
        </select>
      </div>

      {toast && (
        <p role="status" className="mb-4 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
          {toast}
        </p>
      )}

      {candidates.loading ? (
        <p className="text-sm text-muted">Loading candidates…</p>
      ) : filtered.length === 0 ? (
        <p className="glass p-8 text-center text-sm text-muted">No candidates match your filters.</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {filtered.map((c) => (
            <article key={c.id} data-testid="candidate-card" className="glass p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{c.full_name}</h3>
                  <p className="text-sm text-muted">{c.title}</p>
                </div>
                <Badge tone={portalTone(c.portal)}>{c.portal}</Badge>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {(c.skills ?? []).map((s) => (
                  <span key={s} className="rounded-md border border-line bg-white/5 px-1.5 py-0.5 text-[11px] text-muted">
                    {s}
                  </span>
                ))}
              </div>

              {c.parsed_summary && <p className="mt-3 line-clamp-3 text-xs text-muted">{c.parsed_summary}</p>}

              <p className="mt-3 text-xs text-muted">
                {c.experience_years != null ? `${c.experience_years} yrs experience` : 'Experience not stated'}
                {c.location ? ` · ${c.location}` : ''}
              </p>

              <div className="mt-3 flex items-center gap-2">
                <button className={btnPrimary} onClick={() => setTarget(c)}>
                  <UserPlus size={15} /> Assign to Client
                </button>
                {c.profile_url && (
                  <a
                    href={c.profile_url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Open ${c.full_name} profile`}
                    className={btnGhost}
                  >
                    <ExternalLink size={15} /> Profile
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {target && (
        <Modal title={`Assign ${target.full_name}`} onClose={() => setTarget(null)}>
          <label htmlFor="assign-client" className="mb-1 block text-xs text-muted">
            Client
          </label>
          <select
            id="assign-client"
            className={inputCls}
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
          >
            <option value="" className="bg-bg">
              Select a client…
            </option>
            {clients.rows.map((cl) => (
              <option key={cl.id} value={cl.id} className="bg-bg">
                {cl.name}
              </option>
            ))}
          </select>
          <div className="mt-4 flex justify-end gap-2">
            <button className={btnGhost} onClick={() => setTarget(null)}>
              Cancel
            </button>
            <button className={btnPrimary} disabled={!clientId} onClick={() => void assign()}>
              Assign
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
