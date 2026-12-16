import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarClock, CheckCircle2, Circle, FileText, Loader2, Pencil, Plus, Sparkles, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, apiJson } from '../lib/api';
import { timeAgo } from '../lib/format';
import { toast } from '../lib/toast';
import {
  ALL_SOURCING_PLATFORMS,
  FREQUENCY_LABELS,
  type JobDetail,
  type ScheduleFrequency,
  type SourcingSummary,
  type TargetCriteria,
} from '../lib/types';
import { Badge, btnGhost, btnPrimary, inputCls, Modal } from './ui';

const PEDIGREE_PRESETS: { label: string; group: 'company_tiers' | 'college_tiers' | 'keywords' }[] = [
  { label: 'Product-Based Company', group: 'company_tiers' },
  { label: 'Tier-1 College (IIT/NIT/BITS/IIM)', group: 'college_tiers' },
  { label: 'High-Growth Startup', group: 'company_tiers' },
  { label: 'Immediate Joiner', group: 'keywords' },
];
const PRESET_LABELS = new Set(PEDIGREE_PRESETS.map((p) => p.label));

const FIELD_LABELS: Record<string, string> = {
  designation: 'Designation',
  'min_exp_years/max_exp_years': 'Experience range',
  salary_budget: 'Salary budget',
  target_criteria: 'Target pedigree',
  jd_text: 'Job description',
};

function Req({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <span className="mb-1 flex items-center gap-1.5 text-xs text-muted">
      {ok ? <CheckCircle2 size={12} className="text-emerald-400" /> : <Circle size={12} className="text-rose-400" />}
      {children} <span className="text-rose-300">*</span>
    </span>
  );
}

function JobModal({ clientId, job, onClose, onSaved }: { clientId: string; job: JobDetail | null; onClose: () => void; onSaved: () => void }) {
  const [designation, setDesignation] = useState(job?.designation ?? job?.title ?? '');
  const [minExp, setMinExp] = useState(job?.min_exp_years != null ? String(job.min_exp_years) : '');
  const [maxExp, setMaxExp] = useState(job?.max_exp_years != null ? String(job.max_exp_years) : '');
  const [salary, setSalary] = useState(job?.salary_budget ?? '');
  const [tags, setTags] = useState<string[]>(() => (job ? [...job.target_criteria.company_tiers, ...job.target_criteria.college_tiers, ...job.target_criteria.keywords] : []));
  const [customTag, setCustomTag] = useState('');
  const [jd, setJd] = useState(job?.jd_text ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [platforms, setPlatforms] = useState<string[]>(job?.sourcing_platforms?.length ? job.sourcing_platforms : [...ALL_SOURCING_PLATFORMS]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const expOk = minExp !== '' && maxExp !== '' && Number(maxExp) >= Number(minExp) && Number(minExp) >= 0;
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const addCustom = () => {
    const t = customTag.trim();
    if (t && !tags.includes(t)) setTags([...tags, t]);
    setCustomTag('');
  };

  const criteria = (): TargetCriteria => {
    const out: TargetCriteria = { company_tiers: [], college_tiers: [], keywords: [] };
    for (const t of tags) {
      const preset = PEDIGREE_PRESETS.find((p) => p.label === t);
      out[preset?.group ?? 'keywords'].push(t);
    }
    return out;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.set('designation', designation);
      fd.set('min_exp_years', minExp);
      fd.set('max_exp_years', maxExp);
      fd.set('salary_budget', salary);
      fd.set('target_criteria', JSON.stringify(criteria()));
      fd.set('jd_text', jd);
      fd.set('sourcing_platforms', JSON.stringify(platforms));
      if (file) fd.set('jd_file', file);
      const res = await apiFetch(job ? `/api/jobs/${job.id}` : `/api/clients/${clientId}/jobs`, { method: job ? 'PATCH' : 'POST', body: fd });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? `Save failed (${res.status})`);
      toast(job ? 'Job order updated.' : 'Job order added.');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={job ? 'Edit Job Order' : 'Add Job Order'} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="grid max-h-[70vh] gap-3 overflow-y-auto pr-1">
        <div>
          <label htmlFor="jb-designation"><Req ok={designation.trim() !== ''}>Designation</Req></label>
          <input id="jb-designation" required className={inputCls} value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="e.g. Lead SDET" />
        </div>
        <div>
          <Req ok={expOk}>Experience range (years)</Req>
          <div className="grid grid-cols-2 gap-3">
            <input aria-label="Min years" type="number" min={0} step="0.5" required className={inputCls} placeholder="Min years" value={minExp} onChange={(e) => setMinExp(e.target.value)} />
            <input aria-label="Max years" type="number" min={0} step="0.5" required className={inputCls} placeholder="Max years" value={maxExp} onChange={(e) => setMaxExp(e.target.value)} />
          </div>
          {minExp !== '' && maxExp !== '' && !expOk && <p className="mt-1 text-xs text-rose-300">Max must be greater than or equal to min.</p>}
        </div>
        <div>
          <label htmlFor="jb-salary"><Req ok={salary.trim() !== ''}>Salary budget</Req></label>
          <input id="jb-salary" required className={inputCls} value={salary} onChange={(e) => setSalary(e.target.value)} placeholder="e.g. 25-32 LPA" />
        </div>
        <div>
          <Req ok={tags.length > 0}>Target candidate pedigree</Req>
          <div className="flex flex-wrap gap-1.5">
            {PEDIGREE_PRESETS.map((p) => (
              <button type="button" key={p.label} aria-pressed={tags.includes(p.label)} onClick={() => setTags(toggle(tags, p.label))}
                className={`rounded-full border px-2.5 py-1 text-xs transition ${tags.includes(p.label) ? 'border-indigo-400/60 bg-indigo-500/20 text-indigo-200' : 'border-line text-muted hover:text-fg'}`}>
                {p.label}
              </button>
            ))}
            {tags.filter((t) => !PRESET_LABELS.has(t)).map((t) => (
              <span key={t} className="inline-flex items-center gap-1 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1 text-xs text-cyan-200">
                {t}
                <button type="button" aria-label={`Remove ${t}`} onClick={() => setTags(tags.filter((x) => x !== t))}><X size={11} /></button>
              </span>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <input aria-label="Custom pedigree tag" className={inputCls} placeholder="Add custom tag or keyword (Enter)" value={customTag} onChange={(e) => setCustomTag(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }} />
            <button type="button" className={btnGhost} onClick={addCustom}>Add</button>
          </div>
        </div>
        <div>
          <label htmlFor="jb-jd"><Req ok={jd.trim() !== '' || file !== null || Boolean(job?.jd_text)}>Job description (JD)</Req></label>
          <textarea id="jb-jd" rows={5} className={inputCls} value={jd} onChange={(e) => setJd(e.target.value)} placeholder="Paste the JD, and/or attach a file below" />
          <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-muted">
            <FileText size={14} />
            <span className="rounded-md border border-line px-2 py-1 hover:text-fg">Attach JD File (PDF/DOCX/TXT)</span>
            <input type="file" accept=".pdf,.doc,.docx,.txt" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <span className="truncate">{file?.name ?? job?.jd_file_name ?? 'No file'}</span>
          </label>
          {file && /\.docx?$/i.test(file.name) && <p className="mt-1 text-xs text-amber-300">DOC/DOCX text can&apos;t be read automatically — also paste the JD text above.</p>}
        </div>
        <div>
          <Req ok={platforms.length > 0}>Sourcing platforms</Req>
          <div className="flex flex-wrap gap-1.5">
            {ALL_SOURCING_PLATFORMS.map((p) => (
              <button type="button" key={p} aria-pressed={platforms.includes(p)} onClick={() => setPlatforms(toggle(platforms, p))}
                className={`rounded-full border px-2.5 py-1 text-xs transition ${platforms.includes(p) ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200' : 'border-line text-muted hover:text-fg'}`}>
                {p}
              </button>
            ))}
          </div>
        </div>
        {error && <p role="alert" className="rounded-lg border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</p>}
        <button type="submit" className={btnPrimary} disabled={busy || platforms.length === 0}>{busy ? 'Saving…' : job ? 'Save changes' : 'Add job'}</button>
      </form>
    </Modal>
  );
}

function ScheduleModal({ job, onClose, onSaved }: { job: JobDetail; onClose: () => void; onSaved: () => void }) {
  const s = job.sourcing_schedule;
  const [frequency, setFrequency] = useState<ScheduleFrequency>(s?.frequency ?? 'daily');
  const [perRun, setPerRun] = useState(String(s?.max_candidates_per_run ?? 5));
  const [active, setActive] = useState(s?.is_active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiJson(`/api/jobs/${job.id}/schedule-sourcing`, 'POST', { frequency, maxCandidatesPerRun: Number(perRun), isActive: active });
      toast('Sourcing schedule saved.');
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!s) return;
    setBusy(true);
    try {
      await apiJson(`/api/sourcing-schedules/${s.id}`, 'DELETE');
      toast('Sourcing schedule removed.');
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`Schedule AI Sourcing · ${job.designation ?? job.title}`} onClose={onClose}>
      <div className="grid gap-3">
        {s && (
          <p className="text-xs text-muted">
            Status: <Badge tone={s.is_active ? 'emerald' : 'slate'}>{s.is_active ? 'Active' : 'Paused'}</Badge>{' '}
            {s.last_run_at ? `Last run ${timeAgo(s.last_run_at)}${s.last_run_summary?.ok ? ` (${s.last_run_summary.addedCount ?? 0} added)` : s.last_run_summary?.error ? ` (failed: ${s.last_run_summary.error})` : ''}` : 'Not run yet'}
          </p>
        )}
        <div>
          <label htmlFor="sc-freq" className="mb-1 block text-xs text-muted">Frequency</label>
          <select id="sc-freq" className={inputCls} value={frequency} onChange={(e) => setFrequency(e.target.value as ScheduleFrequency)}>
            {(Object.keys(FREQUENCY_LABELS) as ScheduleFrequency[]).map((f) => <option key={f} value={f}>{FREQUENCY_LABELS[f]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="sc-max" className="mb-1 block text-xs text-muted">Candidates per run (1–25)</label>
          <input id="sc-max" type="number" min={1} max={25} className={inputCls} value={perRun} onChange={(e) => setPerRun(e.target.value)} />
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active</label>
        {error && <p role="alert" className="rounded-lg border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</p>}
        <div className="flex gap-2">
          <button className={`${btnPrimary} flex-1`} disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save schedule'}</button>
          {s && <button className={btnGhost} disabled={busy} onClick={() => void remove()}>Remove</button>}
        </div>
      </div>
    </Modal>
  );
}

export function ClientJobs({ clientId }: { clientId: string }) {
  const { permissions } = useAuth();
  const [jobs, setJobs] = useState<JobDetail[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<JobDetail | 'new' | null>(null);
  const [scheduling, setScheduling] = useState<JobDetail | null>(null);
  const [sourcingId, setSourcingId] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ jobId: string; data: SourcingSummary } | null>(null);

  const load = useCallback(async () => {
    try {
      setJobs((await apiJson<{ jobs: JobDetail[] }>(`/api/clients/${clientId}/jobs`, 'GET')).jobs);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load job orders');
    }
  }, [clientId]);
  useEffect(() => {
    void load();
  }, [load]);

  const source = async (job: JobDetail) => {
    setSourcingId(job.id);
    setSummary(null);
    try {
      const data = await apiJson<SourcingSummary>(`/api/jobs/${job.id}/source`, 'POST', { maxCandidates: 5 });
      setSummary({ jobId: job.id, data });
      toast(`Added ${data.addedCount} verified candidates with Phone, Email & Resume; skipped ${data.skippedMissingContact} missing contact info.`, data.addedCount ? 'success' : 'info');
      void load();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Sourcing failed', 'error');
    } finally {
      setSourcingId(null);
    }
  };

  return (
    <div className="mt-1 grid gap-2 border-t border-line pt-3" data-testid="client-jobs">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Job Orders</h4>
        {permissions.canManageClients && (
          <button className={btnGhost} onClick={() => setEditing('new')}><Plus size={13} /> Add Job</button>
        )}
      </div>
      {error && <p className="text-xs text-rose-300">{error}</p>}
      {jobs === null && !error && <p className="text-xs text-muted">Loading…</p>}
      {jobs?.length === 0 && <p className="text-xs text-muted">No job orders yet.</p>}
      {jobs?.map((j) => {
        const sch = j.sourcing_schedule;
        return (
          <div key={j.id} className="rounded-lg border border-line bg-surface p-3" data-testid="job-card">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{j.designation || j.title}</p>
                <p className="text-xs text-muted">
                  {j.min_exp_years != null && j.max_exp_years != null ? `${j.min_exp_years}–${j.max_exp_years} yrs` : 'Experience not set'} · {j.salary_budget || 'Budget not set'}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Badge tone={j.is_sourcing_ready ? 'emerald' : 'amber'}>{j.is_sourcing_ready ? 'Ready to source' : 'Incomplete'}</Badge>
                {permissions.canManageClients && (
                  <button aria-label={`Edit job ${j.designation ?? j.title}`} onClick={() => setEditing(j)} className="rounded-md p-1 text-muted hover:bg-white/10 hover:text-fg"><Pencil size={13} /></button>
                )}
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge tone="indigo">{j.sourced_candidates_count} candidates</Badge>
              {[...j.target_criteria.company_tiers, ...j.target_criteria.college_tiers, ...j.target_criteria.keywords].slice(0, 4).map((t) => <Badge key={t} tone="cyan">{t}</Badge>)}
              {j.jd_file_name && <Badge tone="slate"><FileText size={11} /> {j.jd_file_name}</Badge>}
            </div>
            {!j.is_sourcing_ready && (
              <p className="mt-2 text-xs text-amber-300">Missing: {j.missing_fields.map((f) => FIELD_LABELS[f] ?? f).join(', ')}</p>
            )}
            {permissions.canAccessRecruitingWorkspace && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button className={btnPrimary} disabled={!j.is_sourcing_ready || sourcingId === j.id} onClick={() => void source(j)}>
                  {sourcingId === j.id ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                  {sourcingId === j.id ? 'Sourcing…' : 'Source Candidates (AI)'}
                </button>
                <button className={btnGhost} disabled={!j.is_sourcing_ready} onClick={() => setScheduling(j)}>
                  <CalendarClock size={14} /> Schedule AI Sourcing
                </button>
                {sch && (
                  <span className="text-xs text-muted">
                    <Badge tone={sch.is_active ? 'emerald' : 'slate'}>{sch.is_active ? FREQUENCY_LABELS[sch.frequency] : 'Paused'}</Badge>{' '}
                    {sch.last_run_at ? `last run ${timeAgo(sch.last_run_at)}` : 'not run yet'}
                  </span>
                )}
              </div>
            )}
            {summary?.jobId === j.id && (
              <div
                className={`mt-2 rounded-lg border p-2.5 text-xs ${
                  summary.data.addedCount > 0
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950 dark:bg-emerald-950/60 dark:border-emerald-700 dark:text-emerald-100'
                    : 'bg-amber-50 border-amber-300 text-amber-950 dark:bg-amber-950/60 dark:border-amber-700 dark:text-amber-100'
                }`}
                data-testid="sourcing-summary"
                role="status"
              >
                <p className="font-medium">
                  Added {summary.data.addedCount} verified candidates with Phone, Email &amp; Resume; skipped {summary.data.skippedMissingContact} missing contact info
                  {summary.data.skippedDuplicate ? ` and ${summary.data.skippedDuplicate} duplicates` : ''}
                  {summary.data.scannedProfilesCount != null ? ` (${summary.data.scannedProfilesCount} profiles scanned)` : ''}.
                </p>
                {summary.data.addedCount === 0 && summary.data.diagnosticNote && <p className="mt-1">{summary.data.diagnosticNote}</p>}
                {Object.keys(summary.data.platformBreakdown).length > 0 && (
                  <p className="mt-1 opacity-80">{Object.entries(summary.data.platformBreakdown).map(([p, n]) => `${p}: ${n}`).join(' · ')}</p>
                )}
              </div>
            )}
          </div>
        );
      })}
      {editing && <JobModal clientId={clientId} job={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => void load()} />}
      {scheduling && <ScheduleModal job={scheduling} onClose={() => setScheduling(null)} onSaved={() => void load()} />}
    </div>
  );
}
