import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Briefcase, Building2, Download, ExternalLink, FileText, History, Loader2, MapPin, Mic, Sparkles, Target, UserCheck, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiJson } from '../lib/api';
import { CANDIDATE_STATUSES } from '../lib/permissions';
import { pushLocal } from '../lib/useTable';
import { useTeam } from '../lib/useTeam';
import { demoCandidates, demoClients, demoJobOrders, demoSubmissions } from '../lib/demo';
import { timeAgo } from '../lib/format';
import { toast } from '../lib/toast';
import { downloadResume } from '../lib/resume';
import { useTable } from '../lib/useTable';
import type { Candidate, Client, ClientSubmission, JobOrder } from '../lib/types';
import { Avatar, Badge, btnPrimary, Drawer, inputCls, MatchBadge, portalTone, stageTone, statusTone } from './ui';

function Section({ icon: Icon, title, children }: { icon: typeof Sparkles; title: string; children: React.ReactNode }) {
  return (
    <section className="mb-6">
      <h3 className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted">
        <Icon size={13} /> {title}
      </h3>
      {children}
    </section>
  );
}

export function CandidateDrawer({ candidate, onClose }: { candidate: Candidate; onClose: () => void }) {
  const clients = useTable<Client>('clients', demoClients);
  const jobOrders = useTable<JobOrder>('job_orders', demoJobOrders);
  const submissions = useTable<ClientSubmission>('client_submissions', demoSubmissions);

  const navigate = useNavigate();
  const { permissions, isDemo } = useAuth();
  const team = useTeam();
  const [mapClientId, setMapClientId] = useState(candidate.client_id ?? '');
  const [mapJobId, setMapJobId] = useState(candidate.match_job_order_id ?? '');
  const [mapRecruiterId, setMapRecruiterId] = useState(candidate.assigned_recruiter_id ?? '');
  const [mapStatus, setMapStatus] = useState(candidate.status ?? 'New');
  const [mapSaving, setMapSaving] = useState(false);
  const [clientId, setClientId] = useState('');
  const [jobOrderId, setJobOrderId] = useState('');
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const clientName = (id: string) => clients.rows.find((c) => c.id === id)?.name ?? 'Unknown client';
  const jobTitle = (id: string | null | undefined) => (id ? jobOrders.rows.find((j) => j.id === id)?.title : undefined);

  const history = useMemo(
    () =>
      submissions.rows
        .filter((s) => s.candidate_id === candidate.id)
        .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')),
    [submissions.rows, candidate.id],
  );
  const openJobs = jobOrders.rows.filter((j) => j.client_id === clientId && j.status !== 'Closed');
  const alreadyAtClient = clientId !== '' && history.some((s) => s.client_id === clientId);

  const recruiters = team.filter((m) => m.is_active);
  const mappedClient = clients.rows.find((c) => c.id === candidate.client_id);
  const assignedRecruiter = team.find((m) => m.id === candidate.assigned_recruiter_id);
  const activeClients = clients.rows.filter((c) => (c.status ?? 'active') === 'active' || c.id === candidate.client_id);
  const mapJobs = jobOrders.rows.filter((j) => j.client_id === mapClientId && j.status !== 'Closed');

  const saveMapping = async () => {
    if (!mapClientId) return;
    setMapSaving(true);
    try {
      const body = {
        client_id: mapClientId,
        job_order_id: mapJobId || undefined,
        // Only a Manager may choose the owner; the server enforces this too.
        assigned_recruiter_id: permissions.canAssignRecruiter ? mapRecruiterId || undefined : undefined,
        status: mapStatus,
      };
      if (isDemo) {
        pushLocal('candidates', demoCandidates, { ...candidate, client_id: mapClientId, match_job_order_id: mapJobId || null, assigned_recruiter_id: mapRecruiterId || null, status: mapStatus });
      } else {
        const res = await apiJson<{ candidate: Candidate }>(`/api/candidates/${candidate.id}/map`, 'POST', body);
        pushLocal('candidates', demoCandidates, { ...candidate, ...res.candidate });
        setMapRecruiterId(res.candidate.assigned_recruiter_id ?? '');
      }
      toast(`${candidate.full_name} mapped to ${clientName(mapClientId)}.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Mapping failed', 'error');
    } finally {
      setMapSaving(false);
    }
  };

  const assign = async () => {
    if (!clientId || alreadyAtClient) return;
    setSaving(true);
    const created = await submissions.insert({
      candidate_id: candidate.id,
      client_id: clientId,
      job_order_id: jobOrderId || null,
      stage: 'Sourced',
      notes: null,
    });
    setSaving(false);
    if (created) {
      const job = jobTitle(jobOrderId || null);
      toast(`${candidate.full_name} assigned to ${clientName(clientId)}${job ? ` · ${job}` : ''}.`);
      setClientId('');
      setJobOrderId('');
    } else {
      toast(`Could not assign ${candidate.full_name}: ${submissions.error ?? 'Supabase rejected the insert'}.`, 'error');
    }
  };

  return (
    <Drawer
      title={candidate.full_name}
      onClose={onClose}
      header={
        <div className="flex items-start gap-3">
          <Avatar name={candidate.full_name} size={48} />
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold tracking-tight">{candidate.full_name}</h2>
            <p className="truncate text-sm text-muted">{candidate.title}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Badge tone={portalTone(candidate.portal)}>{candidate.portal}</Badge>
              {candidate.sourced_by && <Badge tone="violet"><UserCheck size={11} /> Sourced by {team.find((m) => m.id === candidate.sourced_by)?.full_name ?? 'Unknown'}</Badge>}
              {candidate.source_platform && candidate.source_platform !== candidate.portal && <Badge tone={portalTone(candidate.source_platform)}>{candidate.source_platform}</Badge>}
              {candidate.resume_is_generated && <Badge tone="amber"><FileText size={11} /> Auto-Generated Resume</Badge>}
              <Badge tone={candidate.experience_years != null ? 'amber' : 'slate'}>
                <Briefcase size={11} />
                {candidate.experience_years != null ? `${candidate.experience_years} yrs` : 'Exp. not stated'}
              </Badge>
              {candidate.location && (
                <span className="inline-flex items-center gap-1 text-xs text-muted">
                  <MapPin size={12} /> {candidate.location}
                </span>
              )}
            </div>
          </div>
        </div>
      }
    >
      <div className="mb-6 grid grid-cols-2 gap-3">
        <button
          className={`${btnPrimary} inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap px-4 py-2 text-sm font-medium`}
          onClick={() => navigate(`/voice-screen?tab=simulator&candidate=${candidate.id}`)}
        >
          <Mic size={15} /> Start Voice Screen
        </button>
        <button
          className={`${inputCls} inline-flex h-10 w-auto items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium hover:bg-white/10`}
          disabled={downloading}
          data-testid="download-resume"
          onClick={() => {
            setDownloading(true);
            void downloadResume(candidate.id, candidate.full_name).finally(() => setDownloading(false));
          }}
        >
          {downloading ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} Download Resume
        </button>
      </div>

      <Section icon={Sparkles} title="AI-parsed summary">
        <p className="rounded-xl border border-indigo-400/20 bg-gradient-to-br from-indigo-500/10 to-cyan-500/5 p-3.5 text-sm leading-relaxed">
          {candidate.parsed_summary || 'No AI summary yet. Candidates sourced by the Playwright worker get one from Groq.'}
        </p>
      </Section>

      {candidate.match_score != null && (
        <Section icon={Target} title="AI job match">
          <div className="glass grid gap-2 p-3.5" data-testid="match-panel">
            <div className="flex items-center justify-between gap-2">
              <p className="min-w-0 truncate text-xs text-muted">
                {jobTitle(candidate.match_job_order_id) ?? 'Selected job order'}
              </p>
              <MatchBadge score={candidate.match_score} />
            </div>
            {candidate.match_reasoning && <p className="whitespace-pre-line text-sm leading-relaxed">{candidate.match_reasoning}</p>}
          </div>
        </Section>
      )}

      {(candidate.email || candidate.phone) && (
        <p className="-mt-2 mb-6 text-xs text-muted">
          {[candidate.email, candidate.phone].filter(Boolean).join(' · ')}
        </p>
      )}

      <Section icon={Briefcase} title="Skills">
        {candidate.skills?.length ? (
          <div className="flex flex-wrap gap-1.5">
            {candidate.skills.map((s) => (
              <span key={s} className="rounded-md border border-line bg-surface px-2 py-1 text-xs">
                {s}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">No skills captured.</p>
        )}
        {candidate.profile_url?.startsWith('http') && (
          <a
            href={candidate.profile_url}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex items-center gap-1.5 text-sm text-indigo-300 transition hover:text-indigo-200"
          >
            <ExternalLink size={14} /> View on {candidate.portal}
          </a>
        )}
      </Section>

      <Section icon={UserCheck} title="Client & Recruiter Mapping">
        <div className="glass grid gap-2.5 p-3.5" data-testid="mapping-panel">
          <div className="flex flex-wrap gap-1.5" data-testid="mapping-badges">
            <Badge tone={mappedClient ? 'cyan' : 'slate'}><Building2 size={11} /> {mappedClient?.name ?? 'No client'}</Badge>
            <Badge tone={assignedRecruiter ? 'violet' : 'slate'}><UserCheck size={11} /> {assignedRecruiter?.full_name ?? 'Unassigned'}</Badge>
            <Badge tone={statusTone(candidate.status ?? 'New')}>{candidate.status ?? 'New'}</Badge>
          </div>

          <label htmlFor="map-client" className="text-xs text-muted">Map to Client</label>
          <select id="map-client" className={inputCls} value={mapClientId} disabled={!permissions.canMapToClient} onChange={(e) => { setMapClientId(e.target.value); setMapJobId(''); }}>
            <option value="">Select a client…</option>
            {activeClients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>

          {permissions.canMapToClient && mapClientId && (
            <>
              <label htmlFor="map-job" className="text-xs text-muted">Job order</label>
              <select id="map-job" className={inputCls} value={mapJobId} onChange={(e) => setMapJobId(e.target.value)}>
                <option value="">No specific job order</option>
                {mapJobs.map((j) => <option key={j.id} value={j.id}>{j.title}{j.location ? ` · ${j.location}` : ''}</option>)}
              </select>
            </>
          )}

          <label htmlFor="map-recruiter" className="text-xs text-muted">Assign to Recruiter</label>
          {permissions.canAssignRecruiter ? (
            <select id="map-recruiter" className={inputCls} value={mapRecruiterId} onChange={(e) => setMapRecruiterId(e.target.value)}>
              <option value="">Unassigned</option>
              {recruiters.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
            </select>
          ) : (
            <p id="map-recruiter" className="text-sm"><Badge tone="slate">{assignedRecruiter?.full_name ?? 'Unassigned'}</Badge> <span className="text-xs text-muted">Only a Manager can change the recruiter.</span></p>
          )}

          <label htmlFor="map-status" className="text-xs text-muted">Candidate Status</label>
          <select id="map-status" className={inputCls} value={mapStatus} disabled={!permissions.canChangeStatus} onChange={(e) => setMapStatus(e.target.value)}>
            {CANDIDATE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>

          {permissions.canMapToClient ? (
            <button className={`${btnPrimary} mt-1`} disabled={!mapClientId || mapSaving} onClick={() => void saveMapping()}>
              {mapSaving ? 'Saving…' : 'Save mapping'}
            </button>
          ) : (
            <p className="text-xs text-muted">Your role can view mapping but not change it.</p>
          )}
        </div>
      </Section>

      {permissions.canMapToClient && (
      <Section icon={UserPlus} title="Assign to client & job order">
        <div className="glass grid gap-2.5 p-3.5">
          <label htmlFor="drawer-client" className="text-xs text-muted">Client</label>
          <select
            id="drawer-client"
            className={inputCls}
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setJobOrderId('');
            }}
          >
            <option value="">Select a client…</option>
            {clients.rows.map((cl) => (
              <option key={cl.id} value={cl.id}>
                {cl.name}
              </option>
            ))}
          </select>

          <label htmlFor="drawer-job" className="text-xs text-muted">Job order</label>
          <select
            id="drawer-job"
            className={inputCls}
            value={jobOrderId}
            disabled={!clientId}
            onChange={(e) => setJobOrderId(e.target.value)}
          >
            <option value="">{clientId && openJobs.length === 0 ? 'No open job orders' : 'No specific job order'}</option>
            {openJobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
                {j.location ? ` · ${j.location}` : ''}
              </option>
            ))}
          </select>

          {alreadyAtClient && (
            <p className="text-xs text-amber-300">Already submitted to {clientName(clientId)}. Move them on the Pipeline board instead.</p>
          )}
          <button className={`${btnPrimary} mt-1`} disabled={!clientId || alreadyAtClient || saving} onClick={() => void assign()}>
            <UserPlus size={15} /> {saving ? 'Assigning…' : 'Assign to pipeline'}
          </button>
        </div>
      </Section>
      )}

      <Section icon={History} title={`Submission history (${history.length})`}>
        {history.length === 0 ? (
          <p className="text-sm text-muted">Not submitted to any client yet.</p>
        ) : (
          <ol className="relative grid gap-3 border-l border-line pl-4">
            {history.map((s) => (
              <li key={s.id} className="anim-rise relative">
                <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-bg bg-indigo-400" aria-hidden="true" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    <Building2 size={13} className="text-muted" /> {clientName(s.client_id)}
                  </p>
                  <Badge tone={stageTone[s.stage]}>{s.stage}</Badge>
                </div>
                <p className="mt-0.5 text-xs text-muted">
                  {jobTitle(s.job_order_id) ?? 'General submission'}
                  {s.created_at ? ` · ${timeAgo(s.created_at)}` : ''}
                </p>
                {s.notes && <p className="mt-1 text-xs italic text-muted">“{s.notes}”</p>}
              </li>
            ))}
          </ol>
        )}
      </Section>
    </Drawer>
  );
}
