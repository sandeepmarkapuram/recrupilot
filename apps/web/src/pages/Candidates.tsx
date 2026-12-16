import { useCallback, useMemo, useState } from 'react';
import { Briefcase, Building2, Download, ExternalLink, FileText, Loader2, LayoutGrid, MapPin, Rows3, Search, Sparkles, UploadCloud, UserCheck, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { demoCandidates, demoClients, demoSubmissions } from '../lib/demo';
import { useTeam } from '../lib/useTeam';
import { timeAgo } from '../lib/format';
import { downloadResume } from '../lib/resume';
import { useTable, useTableChanges, type RealtimeEvent } from '../lib/useTable';
import type { Candidate, Client, ClientSubmission } from '../lib/types';
import { CandidateDrawer } from '../components/CandidateDrawer';
import { ResumeUploadModal } from '../components/ResumeUploadModal';
import { Avatar, Badge, btnPrimary, DemoBanner, inputCls, MatchBadge, PageHeader, portalTone, Skeleton, statusTone } from '../components/ui';

type View = 'cards' | 'table';

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="glass px-4 py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums tracking-tight ${tone}`}>{value}</p>
    </div>
  );
}

function ExperienceBadge({ years }: { years: number | null }) {
  return (
    <Badge tone={years != null ? 'amber' : 'slate'}>
      <Briefcase size={11} /> {years != null ? `${years} yrs` : 'n/a'}
    </Badge>
  );
}

export default function Candidates() {
  const candidates = useTable<Candidate>('candidates', demoCandidates);
  const submissions = useTable<ClientSubmission>('client_submissions', demoSubmissions);
  const clients = useTable<Client>('clients', demoClients);
  const team = useTeam();
  const { permissions } = useAuth();

  const [query, setQuery] = useState('');
  const [portal, setPortal] = useState('All');
  const [sourcedBy, setSourcedBy] = useState('All');
  const [platform, setPlatform] = useState('All');
  const [view, setView] = useState<View>('cards');
  const [openId, setOpenId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dlId, setDlId] = useState<string | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  // Highlight candidates that arrive over Realtime (e.g. from the Playwright sourcer) for a few seconds.
  const onCandidateChange = useCallback((event: RealtimeEvent, row: Candidate) => {
    if (event !== 'INSERT') return;
    setFresh((s) => new Set(s).add(row.id));
    setTimeout(() => setFresh((s) => {
      const n = new Set(s);
      n.delete(row.id);
      return n;
    }), 6000);
  }, []);
  useTableChanges('candidates', onCandidateChange);

  const portals = useMemo(() => ['All', ...new Set(candidates.rows.map((c) => c.portal))], [candidates.rows]);

  const platforms = useMemo(() => ['All', ...new Set(candidates.rows.map((c) => c.source_platform).filter((p): p is string => Boolean(p)))], [candidates.rows]);
  const sourcers = useMemo(() => {
    const ids = new Set(candidates.rows.map((c) => c.sourced_by).filter((i): i is string => Boolean(i)));
    return team.filter((m) => ids.has(m.id));
  }, [candidates.rows, team]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return candidates.rows.filter((c) => {
      if (portal !== 'All' && c.portal !== portal) return false;
      if (sourcedBy !== 'All' && c.sourced_by !== sourcedBy) return false;
      if (platform !== 'All' && c.source_platform !== platform) return false;
      if (!q) return true;
      return [c.full_name, c.title, c.location ?? '', c.parsed_summary ?? '', ...(c.skills ?? [])].join(' ').toLowerCase().includes(q);
    });
  }, [candidates.rows, query, portal, sourcedBy, platform]);

  const stats = useMemo(() => {
    const dayAgo = Date.now() - 86_400_000;
    return {
      total: candidates.rows.length,
      today: candidates.rows.filter((c) => c.created_at && new Date(c.created_at).getTime() > dayAgo).length,
      active: new Set(submissions.rows.filter((s) => s.stage !== 'Hired').map((s) => s.candidate_id)).size,
      hired: submissions.rows.filter((s) => s.stage === 'Hired').length,
    };
  }, [candidates.rows, submissions.rows]);

  const clientName = (c: Candidate) => clients.rows.find((cl) => cl.id === c.client_id)?.name;
  const sourcerName = (c: Candidate) => team.find((m) => m.id === c.sourced_by)?.full_name;
  const recruiterName = (c: Candidate) => team.find((m) => m.id === c.assigned_recruiter_id)?.full_name;
  const pipelineCount = (id: string) => submissions.rows.filter((s) => s.candidate_id === id).length;
  const open = candidates.rows.find((c) => c.id === openId) ?? null;
  const rowProps = (c: Candidate) => ({
    role: 'button' as const,
    tabIndex: 0,
    'aria-label': `Open ${c.full_name}`,
    onClick: () => setOpenId(c.id),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpenId(c.id);
      }
    },
  });

  return (
    <section aria-label="Talent Pool">
      <PageHeader
        title="Talent Pool & Multi-Site Sourcing"
        subtitle={`${filtered.length} of ${candidates.rows.length} candidates · click any candidate for the full profile`}
        actions={
          permissions.canAddCandidates ? (
            <button className={btnPrimary} onClick={() => setUploading(true)}>
              <UploadCloud size={15} /> Upload Resume (PDF)
            </button>
          ) : undefined
        }
      />
      <DemoBanner isDemo={candidates.isDemo} error={candidates.error} />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Talent pool" value={stats.total} tone="text-fg" />
        <Stat label="Sourced in last 24h" value={stats.today} tone="text-cyan-300" />
        <Stat label="Active in pipeline" value={stats.active} tone="text-indigo-300" />
        <Stat label="Hired" value={stats.hired} tone="text-emerald-300" />
      </div>

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            aria-label="Search candidates"
            className={`${inputCls} pl-9`}
            placeholder="Search name, title, skill, location, summary…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <select aria-label="Filter by portal" className={`${inputCls} sm:w-48`} value={portal} onChange={(e) => setPortal(e.target.value)}>
          {portals.map((p) => (
            <option key={p} value={p}>
              {p === 'All' ? 'All portals' : p}
            </option>
          ))}
        </select>
        <select aria-label="Filter by sourced by" className={`${inputCls} sm:w-48`} value={sourcedBy} onChange={(e) => setSourcedBy(e.target.value)}>
          <option value="All">All employees</option>
          {sourcers.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
        </select>
        <select aria-label="Filter by source platform" className={`${inputCls} sm:w-48`} value={platform} onChange={(e) => setPlatform(e.target.value)}>
          {platforms.map((p) => <option key={p} value={p}>{p === 'All' ? 'All platforms' : p}</option>)}
        </select>
        <div role="group" aria-label="Layout" className="hidden shrink-0 rounded-lg border border-line bg-card p-0.5 md:flex">
          {([['cards', LayoutGrid], ['table', Rows3]] as const).map(([v, Icon]) => (
            <button
              key={v}
              aria-label={`${v} view`}
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={`rounded-md px-2.5 transition ${view === v ? 'bg-indigo-500/15 text-indigo-300' : 'text-muted hover:text-fg'}`}
            >
              <Icon size={16} />
            </button>
          ))}
        </div>
      </div>

      {candidates.loading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-44" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass grid place-items-center gap-2 p-10 text-center">
          <Users size={28} className="text-muted" />
          <p className="text-sm text-muted">
            {candidates.rows.length === 0 ? 'No candidates yet. Try “Source 5 Lead SDETs with Playwright in Bengaluru”.' : 'No candidates match your filters.'}
          </p>
        </div>
      ) : view === 'table' ? (
        <div className="glass hidden overflow-hidden md:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-xs uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Candidate</th>
                <th className="px-4 py-3 font-medium">Portal</th>
                <th className="px-4 py-3 font-medium">Skills</th>
                <th className="px-4 py-3 font-medium">Experience</th>
                <th className="px-4 py-3 font-medium">Pipeline</th>
                <th className="px-4 py-3 font-medium"><span className="sr-only">Resume</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filtered.map((c) => (
                <tr
                  key={c.id}
                  data-testid="candidate-row"
                  {...rowProps(c)}
                  className={`cursor-pointer transition hover:bg-white/[0.03] focus-visible:bg-white/[0.05] focus-visible:outline-none ${fresh.has(c.id) ? 'bg-emerald-500/5' : ''}`}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={c.full_name} size={32} />
                      <div className="min-w-0">
                        <p className="truncate font-medium">{c.full_name}</p>
                        <p className="truncate text-xs text-muted">{c.title}{c.location ? ` · ${c.location}` : ''}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3"><Badge tone={portalTone(c.portal)}>{c.portal}</Badge></td>
                  <td className="px-4 py-3">
                    <div className="flex max-w-xs flex-wrap gap-1">
                      {(c.skills ?? []).slice(0, 3).map((s) => (
                        <span key={s} className="rounded border border-line bg-surface px-1.5 py-0.5 text-[11px] text-muted">{s}</span>
                      ))}
                      {(c.skills?.length ?? 0) > 3 && <span className="text-[11px] text-muted">+{c.skills.length - 3}</span>}
                    </div>
                  </td>
                  <td className="px-4 py-3"><ExperienceBadge years={c.experience_years} /></td>
                  <td className="px-4 py-3 text-xs text-muted">{pipelineCount(c.id) || '–'}</td>
                  <td className="px-4 py-3">
                    <button
                    aria-label={`Download ${c.full_name} resume`}
                    title="Download Resume"
                    disabled={dlId === c.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setDlId(c.id);
                      void downloadResume(c.id, c.full_name).finally(() => setDlId(null));
                    }}
                    onKeyDown={(e) => e.stopPropagation()}
                    className="rounded-md p-1 text-muted transition hover:bg-white/10 hover:text-fg"
                  >
                    {dlId === c.id ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                  </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {!candidates.loading && filtered.length > 0 && (
        <div className={`grid gap-3 md:grid-cols-2 2xl:grid-cols-3 ${view === 'table' ? 'md:hidden' : ''}`}>
          {filtered.map((c, i) => (
            <article
              key={c.id}
              data-testid="candidate-card"
              {...rowProps(c)}
              style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}
              className={`glass card-interactive anim-rise flex min-w-0 cursor-pointer flex-col p-4 ${fresh.has(c.id) ? 'ring-2 ring-emerald-400/50' : ''}`}
            >
              <div className="flex items-start gap-3">
                <Avatar name={c.full_name} />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-semibold">{c.full_name}</h3>
                  <p className="truncate text-sm text-muted">{c.title}</p>
                </div>
                <Badge tone={portalTone(c.portal)}>{c.portal}</Badge>
              </div>

              {c.parsed_summary && (
                <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-muted">
                  <Sparkles size={12} className="mr-1.5 inline -translate-y-px text-indigo-300" />
                  {c.parsed_summary}
                </p>
              )}

              <div className="mt-3 flex flex-wrap gap-1.5">
                {(c.skills ?? []).slice(0, 6).map((s) => (
                  <span key={s} className="rounded-md border border-line bg-surface px-1.5 py-0.5 text-[11px] text-muted">
                    {s}
                  </span>
                ))}
                {(c.skills?.length ?? 0) > 6 && <span className="px-1 text-[11px] text-muted">+{c.skills.length - 6}</span>}
              </div>

              {(c.sourced_by || c.source_platform || c.resume_is_generated) && (
                <div className="mt-3 flex flex-wrap gap-1.5" data-testid="candidate-sourcing-badges">
                  {c.sourced_by && <Badge tone="violet"><UserCheck size={11} /> Sourced by {sourcerName(c) ?? 'Unknown'}</Badge>}
                  {c.source_platform && <Badge tone={portalTone(c.source_platform)}>{c.source_platform}</Badge>}
                  {c.resume_is_generated && <Badge tone="amber"><FileText size={11} /> Auto-Generated Resume</Badge>}
                </div>
              )}

              {(clientName(c) || recruiterName(c) || (c.status && c.status !== 'New')) && (
                <div className="mt-3 flex flex-wrap gap-1.5" data-testid="candidate-mapping-badges">
                  {clientName(c) && <Badge tone="cyan"><Building2 size={11} /> {clientName(c)}</Badge>}
                  {recruiterName(c) && <Badge tone="violet"><UserCheck size={11} /> {recruiterName(c)}</Badge>}
                  {c.status && c.status !== 'New' && <Badge tone={statusTone(c.status)}>{c.status}</Badge>}
                </div>
              )}

              <div className="mt-auto flex items-center justify-between gap-2 pt-4 text-xs text-muted">
                <div className="flex min-w-0 items-center gap-2">
                  <ExperienceBadge years={c.experience_years} />
                  {c.match_score != null && <MatchBadge score={c.match_score} />}
                  {c.location && (
                    <span className="inline-flex min-w-0 items-center gap-1 truncate">
                      <MapPin size={12} /> {c.location}
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {fresh.has(c.id) ? <Badge tone="emerald">New</Badge> : c.created_at && <span>{timeAgo(c.created_at)}</span>}
                  <button
                    aria-label={`Download ${c.full_name} resume`}
                    title="Download Resume"
                    disabled={dlId === c.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setDlId(c.id);
                      void downloadResume(c.id, c.full_name).finally(() => setDlId(null));
                    }}
                    onKeyDown={(e) => e.stopPropagation()}
                    className="rounded-md p-1 transition hover:bg-white/10 hover:text-fg"
                  >
                    {dlId === c.id ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                  </button>
                  {c.profile_url?.startsWith('http') && (
                    <a
                      href={c.profile_url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Open ${c.full_name} profile`}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                      className="rounded-md p-1 transition hover:bg-white/10 hover:text-fg"
                    >
                      <ExternalLink size={14} />
                    </a>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {uploading && (
        <ResumeUploadModal
          onClose={() => setUploading(false)}
          onUploaded={(id) => {
            setUploading(false);
            setOpenId(id);
          }}
        />
      )}
      {open && <CandidateDrawer candidate={open} onClose={() => setOpenId(null)} />}
    </section>
  );
}
