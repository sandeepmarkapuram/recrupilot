import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, GripVertical, StickyNote } from 'lucide-react';
import { demoCandidates, demoClients, demoJobOrders, demoSubmissions } from '../lib/demo';
import { timeAgo } from '../lib/format';
import { toast } from '../lib/toast';
import { useTable } from '../lib/useTable';
import { STAGES, type Candidate, type Client, type ClientSubmission, type JobOrder, type Stage } from '../lib/types';
import { Avatar, Badge, btnGhost, btnPrimary, DemoBanner, inputCls, Modal, PageHeader, Skeleton, stageTone } from '../components/ui';

const stageAccent: Record<Stage, string> = {
  Sourced: 'bg-slate-400',
  'AI Voice Screen': 'bg-cyan-400',
  'Submitted to Client': 'bg-indigo-400',
  'Client Interview': 'bg-violet-400',
  Offer: 'bg-amber-400',
  Hired: 'bg-emerald-400',
};

export default function Pipeline() {
  const submissions = useTable<ClientSubmission>('client_submissions', demoSubmissions);
  const candidates = useTable<Candidate>('candidates', demoCandidates);
  const clients = useTable<Client>('clients', demoClients);
  const jobOrders = useTable<JobOrder>('job_orders', demoJobOrders);

  const [params, setParams] = useSearchParams();
  const clientFilter = params.get('client') ?? 'all';
  const [dragId, setDragId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<Stage | null>(null);
  const [noteFor, setNoteFor] = useState<ClientSubmission | null>(null);
  const [note, setNote] = useState('');

  const candidate = (id: string) => candidates.rows.find((c) => c.id === id);
  const candidateName = (id: string) => candidate(id)?.full_name ?? 'Unknown candidate';
  const clientName = (id: string) => clients.rows.find((c) => c.id === id)?.name ?? 'Unknown client';
  const jobTitle = (id: string | null | undefined) => (id ? jobOrders.rows.find((j) => j.id === id)?.title : undefined);

  const visible = useMemo(
    () => (clientFilter === 'all' ? submissions.rows : submissions.rows.filter((s) => s.client_id === clientFilter)),
    [submissions.rows, clientFilter],
  );
  const countByClient = useMemo(() => {
    const m = new Map<string, number>();
    submissions.rows.forEach((s) => m.set(s.client_id, (m.get(s.client_id) ?? 0) + 1));
    return m;
  }, [submissions.rows]);

  const setClient = (id: string) => {
    const next = new URLSearchParams(params);
    if (id === 'all') next.delete('client');
    else next.set('client', id);
    setParams(next, { replace: true });
  };

  const move = async (id: string, stage: Stage) => {
    const current = submissions.rows.find((s) => s.id === id);
    if (!current || current.stage === stage) return;
    const name = candidateName(current.candidate_id);
    const ok = await submissions.update(id, { stage });
    if (ok) toast(`${name} → ${stage}`);
    else toast(`Couldn't move ${name}; reverted to ${current.stage}. ${submissions.error ?? ''}`.trim(), 'error');
  };

  const openNote = (s: ClientSubmission) => {
    setNoteFor(s);
    setNote(s.notes ?? '');
  };

  const saveNote = async () => {
    if (!noteFor) return;
    const ok = await submissions.update(noteFor.id, { notes: note.trim() || null });
    toast(ok ? 'Notes saved.' : `Couldn't save notes. ${submissions.error ?? ''}`.trim(), ok ? 'success' : 'error');
    setNoteFor(null);
  };

  const pill = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
      active
        ? 'border-indigo-400/50 bg-indigo-500/15 text-indigo-300 shadow-[0_0_0_3px_rgb(99_102_241/0.12)]'
        : 'border-line bg-card text-muted hover:border-line-strong hover:text-fg'
    }`;

  return (
    <section aria-label="Client Pipeline">
      <PageHeader
        title="Client Pipeline"
        subtitle="Drag cards between stages, or use the stage selector on each card. Changes save instantly."
      />
      <DemoBanner isDemo={submissions.isDemo} error={submissions.error} />

      <div role="group" aria-label="Filter by client" className="mb-4 flex flex-wrap gap-2">
        <button aria-pressed={clientFilter === 'all'} onClick={() => setClient('all')} className={pill(clientFilter === 'all')}>
          All clients <span className="tabular-nums opacity-70">{submissions.rows.length}</span>
        </button>
        {clients.rows.map((c) => (
          <button key={c.id} aria-pressed={clientFilter === c.id} onClick={() => setClient(c.id)} className={pill(clientFilter === c.id)}>
            <Building2 size={12} /> {c.name} <span className="tabular-nums opacity-70">{countByClient.get(c.id) ?? 0}</span>
          </button>
        ))}
      </div>

      {submissions.loading ? (
        <div className="flex gap-3 overflow-hidden">
          {STAGES.map((s) => <Skeleton key={s} className="h-72 w-72 shrink-0" />)}
        </div>
      ) : (
        <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-4 md:mx-0 md:px-0">
          {STAGES.map((stage) => {
            const items = visible.filter((s) => s.stage === stage);
            const isOver = overStage === stage && dragId !== null;
            return (
              <div
                key={stage}
                role="group"
                aria-label={`${stage} column`}
                data-testid={`column-${stage}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (overStage !== stage) setOverStage(stage);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverStage((s) => (s === stage ? null : s));
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData('text/plain') || dragId;
                  if (id) void move(id, stage);
                  setDragId(null);
                  setOverStage(null);
                }}
                className={`glass flex w-[17.5rem] shrink-0 snap-start flex-col p-2.5 transition duration-200 ${
                  isOver ? 'border-indigo-400/60 bg-indigo-500/[0.06] shadow-[0_0_0_3px_rgb(99_102_241/0.15)]' : ''
                }`}
              >
                <div className="mb-2.5 flex items-center justify-between px-1">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <span className={`h-2 w-2 rounded-full ${stageAccent[stage]}`} aria-hidden="true" />
                    {stage}
                  </span>
                  <span className="rounded-full bg-white/5 px-2 py-0.5 text-xs tabular-nums text-muted">{items.length}</span>
                </div>

                <div className="flex min-h-28 flex-1 flex-col gap-2">
                  {items.map((s) => {
                    const c = candidate(s.candidate_id);
                    const job = jobTitle(s.job_order_id);
                    return (
                      <article
                        key={s.id}
                        draggable
                        data-testid="pipeline-card"
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/plain', s.id);
                          e.dataTransfer.effectAllowed = 'move';
                          setDragId(s.id);
                        }}
                        onDragEnd={() => {
                          setDragId(null);
                          setOverStage(null);
                        }}
                        className={`group anim-rise cursor-grab rounded-xl border border-line bg-card-hover p-3 transition duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lg active:cursor-grabbing ${
                          dragId === s.id ? 'rotate-1 scale-[0.98] opacity-40' : ''
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <Avatar name={candidateName(s.candidate_id)} size={30} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{candidateName(s.candidate_id)}</p>
                            <p className="truncate text-xs text-muted">{c?.title ?? ''}</p>
                          </div>
                          <GripVertical size={14} className="mt-1 shrink-0 text-muted opacity-0 transition group-hover:opacity-100" aria-hidden="true" />
                        </div>
                        <p className="mt-2 flex items-center gap-1.5 truncate text-xs text-indigo-300">
                          <Building2 size={11} /> {clientName(s.client_id)}
                          {job && <span className="truncate text-muted">· {job}</span>}
                        </p>
                        {s.notes && <p className="mt-2 line-clamp-2 rounded-md bg-white/[0.03] px-2 py-1.5 text-xs text-muted">“{s.notes}”</p>}

                        <div className="mt-2.5 flex items-center gap-1.5">
                          <select
                            aria-label={`Stage for ${candidateName(s.candidate_id)}`}
                            className="min-w-0 flex-1 rounded-md border border-line bg-card px-1.5 py-1 text-xs transition focus:border-indigo-400/60 focus:outline-none"
                            value={s.stage}
                            onChange={(e) => void move(s.id, e.target.value as Stage)}
                          >
                            {STAGES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                          <button
                            aria-label={`Edit notes for ${candidateName(s.candidate_id)}`}
                            onClick={() => openNote(s)}
                            className={`rounded-md border border-line p-1.5 transition hover:border-line-strong hover:text-fg ${s.notes ? 'text-amber-300' : 'text-muted'}`}
                          >
                            <StickyNote size={13} />
                          </button>
                        </div>
                        {s.created_at && <p className="mt-2 text-[10px] text-muted">Added {timeAgo(s.created_at)}</p>}
                      </article>
                    );
                  })}
                  {items.length === 0 && (
                    <div
                      className={`grid flex-1 place-items-center rounded-xl border border-dashed px-2 py-6 text-center text-xs transition ${
                        isOver ? 'border-indigo-400/60 text-indigo-300' : 'border-line text-muted'
                      }`}
                    >
                      Drop candidates here
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {noteFor && (
        <Modal title={`Notes · ${candidateName(noteFor.candidate_id)}`} onClose={() => setNoteFor(null)}>
          <div className="mb-3 flex items-center gap-2 text-xs text-muted">
            <Badge tone={stageTone[noteFor.stage]}>{noteFor.stage}</Badge> {clientName(noteFor.client_id)}
          </div>
          <label htmlFor="recruiter-notes" className="mb-1 block text-xs text-muted">
            Recruiter notes
          </label>
          <textarea id="recruiter-notes" rows={5} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="mt-4 flex justify-end gap-2">
            <button className={btnGhost} onClick={() => setNoteFor(null)}>
              Cancel
            </button>
            <button className={btnPrimary} onClick={() => void saveNote()}>
              Save notes
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
