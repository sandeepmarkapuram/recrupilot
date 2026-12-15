import { useState } from 'react';
import { StickyNote } from 'lucide-react';
import { demoCandidates, demoClients, demoSubmissions } from '../lib/demo';
import { useTable } from '../lib/useTable';
import { STAGES, type Candidate, type Client, type ClientSubmission, type Stage } from '../lib/types';
import { Badge, btnGhost, btnPrimary, DemoBanner, inputCls, Modal, PageHeader } from '../components/ui';

const stageTone: Record<Stage, 'slate' | 'indigo' | 'amber' | 'emerald'> = {
  Sourced: 'slate',
  'AI Voice Screen': 'indigo',
  'Submitted to Client': 'indigo',
  'Client Interview': 'amber',
  Offer: 'amber',
  Hired: 'emerald',
};

export default function Pipeline() {
  const submissions = useTable<ClientSubmission>('client_submissions', demoSubmissions);
  const candidates = useTable<Candidate>('candidates', demoCandidates);
  const clients = useTable<Client>('clients', demoClients);

  const [dragId, setDragId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<Stage | null>(null);
  const [noteFor, setNoteFor] = useState<ClientSubmission | null>(null);
  const [note, setNote] = useState('');

  const candidateName = (id: string) => candidates.rows.find((c) => c.id === id)?.full_name ?? 'Unknown candidate';
  const candidateTitle = (id: string) => candidates.rows.find((c) => c.id === id)?.title ?? '';
  const clientName = (id: string) => clients.rows.find((c) => c.id === id)?.name ?? 'Unknown client';

  const move = (id: string, stage: Stage) => {
    const current = submissions.rows.find((s) => s.id === id);
    if (current && current.stage !== stage) void submissions.update(id, { stage });
  };

  const openNote = (s: ClientSubmission) => {
    setNoteFor(s);
    setNote(s.notes ?? '');
  };

  const saveNote = async () => {
    if (!noteFor) return;
    await submissions.update(noteFor.id, { notes: note.trim() || null });
    setNoteFor(null);
  };

  return (
    <section aria-label="Client Pipeline">
      <PageHeader
        title="Client Pipeline"
        subtitle="Drag cards between stages, or use the stage selector on each card."
      />
      <DemoBanner isDemo={submissions.isDemo} error={submissions.error} />

      <div className="flex gap-3 overflow-x-auto pb-3">
        {STAGES.map((stage) => {
          const items = submissions.rows.filter((s) => s.stage === stage);
          return (
            <div
              key={stage}
              role="group"
              aria-label={`${stage} column`}
              data-testid={`column-${stage}`}
              onDragOver={(e) => {
                e.preventDefault();
                setOverStage(stage);
              }}
              onDragLeave={() => setOverStage((s) => (s === stage ? null : s))}
              onDrop={() => {
                if (dragId) move(dragId, stage);
                setDragId(null);
                setOverStage(null);
              }}
              className={`glass flex w-72 shrink-0 flex-col p-2.5 transition ${
                overStage === stage ? 'border-indigo-400/60 bg-indigo-500/5' : ''
              }`}
            >
              <div className="mb-2 flex items-center justify-between px-1">
                <Badge tone={stageTone[stage]}>{stage}</Badge>
                <span className="text-xs text-muted">{items.length}</span>
              </div>

              <div className="flex min-h-24 flex-col gap-2">
                {items.map((s) => (
                  <article
                    key={s.id}
                    draggable
                    data-testid="pipeline-card"
                    onDragStart={() => setDragId(s.id)}
                    onDragEnd={() => {
                      setDragId(null);
                      setOverStage(null);
                    }}
                    className={`cursor-grab rounded-lg border border-line bg-surface-strong p-3 active:cursor-grabbing ${
                      dragId === s.id ? 'opacity-50' : ''
                    }`}
                  >
                    <p className="text-sm font-medium">{candidateName(s.candidate_id)}</p>
                    <p className="text-xs text-muted">{candidateTitle(s.candidate_id)}</p>
                    <p className="mt-1 text-xs text-indigo-300">{clientName(s.client_id)}</p>
                    {s.notes && <p className="mt-2 line-clamp-2 text-xs text-muted">“{s.notes}”</p>}

                    <div className="mt-2 flex items-center gap-1.5">
                      <select
                        aria-label={`Stage for ${candidateName(s.candidate_id)}`}
                        className="min-w-0 flex-1 rounded-md border border-line bg-transparent px-1.5 py-1 text-xs"
                        value={s.stage}
                        onChange={(e) => move(s.id, e.target.value as Stage)}
                      >
                        {STAGES.map((st) => (
                          <option key={st} value={st} className="bg-bg">
                            {st}
                          </option>
                        ))}
                      </select>
                      <button
                        aria-label={`Edit notes for ${candidateName(s.candidate_id)}`}
                        onClick={() => openNote(s)}
                        className="rounded-md border border-line p-1.5 text-muted hover:text-fg"
                      >
                        <StickyNote size={14} />
                      </button>
                    </div>
                  </article>
                ))}
                {items.length === 0 && <p className="px-1 py-4 text-center text-xs text-muted">Drop candidates here</p>}
              </div>
            </div>
          );
        })}
      </div>

      {noteFor && (
        <Modal title={`Notes — ${candidateName(noteFor.candidate_id)}`} onClose={() => setNoteFor(null)}>
          <label htmlFor="recruiter-notes" className="mb-1 block text-xs text-muted">
            Recruiter notes
          </label>
          <textarea
            id="recruiter-notes"
            rows={5}
            className={inputCls}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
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
