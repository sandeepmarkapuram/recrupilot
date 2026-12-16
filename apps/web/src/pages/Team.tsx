import { useState, type FormEvent } from 'react';
import { Minus, Plus, Star } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { demoEod, demoTasks } from '../lib/demo';
import { useTable } from '../lib/useTable';
import { toast } from '../lib/toast';
import type { EodReview, RecruiterTask } from '../lib/types';
import { TeamMembers } from '../components/TeamMembers';
import { Badge, btnPrimary, DemoBanner, inputCls, PageHeader } from '../components/ui';

type Role = 'Team Lead' | 'Recruiter';
const today = () => new Date().toISOString().slice(0, 10);

function Stars({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n > 1 ? 's' : ''}`}
          onClick={() => onChange(n)}
          className={n <= value ? 'text-amber-300' : 'text-muted'}
        >
          <Star size={16} fill={n <= value ? 'currentColor' : 'none'} />
        </button>
      ))}
    </div>
  );
}

function TaskProgress({ task, editable, onChange }: { task: RecruiterTask; editable: boolean; onChange?: (n: number) => void }) {
  const pct = Math.min(100, Math.round((task.progress_count / Math.max(1, task.target_count)) * 100));
  const done = task.progress_count >= task.target_count;
  return (
    <li data-testid="task-item" className="glass anim-rise p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium">{task.title}</p>
          <p className="text-xs text-muted">
            {task.recruiter_name} · due {task.due_date}
          </p>
        </div>
        <Badge tone={done ? 'emerald' : pct > 0 ? 'amber' : 'slate'}>{done ? 'Done' : `${pct}%`}</Badge>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
        <div className={`h-full rounded-full transition-[width] duration-500 ease-out ${done ? 'bg-gradient-to-r from-emerald-500 to-emerald-300' : 'bg-gradient-to-r from-indigo-500 to-cyan-400'}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-2 flex items-center justify-between text-xs text-muted">
        <span>
          {task.progress_count} / {task.target_count}
        </span>
        {editable && onChange && (
          <div className="flex items-center gap-1">
            <button
              aria-label={`Decrease progress for ${task.title}`}
              disabled={task.progress_count <= 0}
              onClick={() => onChange(task.progress_count - 1)}
              className="rounded-md border border-line p-1 hover:text-fg disabled:opacity-40"
            >
              <Minus size={12} />
            </button>
            <button
              aria-label={`Increase progress for ${task.title}`}
              onClick={() => onChange(task.progress_count + 1)}
              className="rounded-md border border-line p-1 hover:text-fg"
            >
              <Plus size={12} />
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

function TeamLeadView({ tasks, eod }: { tasks: ReturnType<typeof useTable<RecruiterTask>>; eod: ReturnType<typeof useTable<EodReview>> }) {
  const [recruiter, setRecruiter] = useState('');
  const [title, setTitle] = useState('');
  const [target, setTarget] = useState(5);

  const assign = async (e: FormEvent) => {
    e.preventDefault();
    if (!recruiter.trim() || !title.trim()) return;
    const created = await tasks.insert({
      recruiter_name: recruiter.trim(),
      title: title.trim(),
      target_count: target,
      progress_count: 0,
      due_date: today(),
    });
    if (created) toast(`Task assigned to ${created.recruiter_name}.`);
    else toast(`Couldn't assign task. ${tasks.error ?? ''}`.trim(), 'error');
    setTitle('');
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div>
        <h2 className="mb-2 text-sm font-semibold">Assign daily target</h2>
        <form onSubmit={(e) => void assign(e)} className="glass mb-4 grid gap-2 p-3">
          <label className="text-xs text-muted" htmlFor="task-recruiter">Recruiter</label>
          <input id="task-recruiter" className={inputCls} value={recruiter} onChange={(e) => setRecruiter(e.target.value)} placeholder="e.g. Priya" />
          <label className="text-xs text-muted" htmlFor="task-title">Task</label>
          <input id="task-title" className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Source 10 SDETs" />
          <label className="text-xs text-muted" htmlFor="task-target">Target count</label>
          <input id="task-target" type="number" min={1} className={inputCls} value={target} onChange={(e) => setTarget(Math.max(1, Number(e.target.value) || 1))} />
          <button type="submit" className={btnPrimary} disabled={!recruiter.trim() || !title.trim()}>
            Assign task
          </button>
        </form>
        <ul className="grid gap-2">
          {tasks.rows.map((t) => (
            <TaskProgress key={t.id} task={t} editable={false} />
          ))}
        </ul>
      </div>

      <div>
        <h2 className="mb-2 text-sm font-semibold">EOD reviews</h2>
        {eod.rows.length === 0 && <p className="glass p-6 text-center text-sm text-muted">No EOD submissions yet.</p>}
        <ul className="grid gap-2">
          {eod.rows.map((r) => (
            <EodCard key={r.id} review={r} onSave={(patch) =>
                void eod.update(r.id, patch).then((ok) =>
                  toast(ok ? `Review saved for ${r.recruiter_name}.` : `Couldn't save review. ${eod.error ?? ''}`.trim(), ok ? 'success' : 'error'),
                )
              } />
          ))}
        </ul>
      </div>
    </div>
  );
}

function EodCard({ review, onSave }: { review: EodReview; onSave: (p: Partial<EodReview>) => void }) {
  const [rating, setRating] = useState(review.rating ?? 0);
  const [feedback, setFeedback] = useState(review.tl_feedback ?? '');
  const reviewed = review.rating !== null;

  return (
    <li data-testid="eod-item" className="glass anim-rise p-3.5">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">{review.recruiter_name}</p>
        <Badge tone={reviewed ? 'emerald' : 'amber'}>{reviewed ? 'Reviewed' : 'Pending review'}</Badge>
      </div>
      <p className="mt-1 text-sm text-muted">{review.summary}</p>
      <div className="mt-3 grid gap-2">
        <Stars value={rating} onChange={setRating} label={`Rating for ${review.recruiter_name}`} />
        <textarea
          aria-label={`Feedback for ${review.recruiter_name}`}
          rows={2}
          className={inputCls}
          placeholder="TL feedback…"
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
        />
        <button
          className={`${btnPrimary} justify-self-end`}
          disabled={rating === 0}
          onClick={() => onSave({ rating, tl_feedback: feedback.trim() || null })}
        >
          {reviewed ? 'Update review' : 'Submit review'}
        </button>
      </div>
    </li>
  );
}

function RecruiterView({ tasks, eod }: { tasks: ReturnType<typeof useTable<RecruiterTask>>; eod: ReturnType<typeof useTable<EodReview>> }) {
  const [name, setName] = useState('Priya');
  const [summary, setSummary] = useState('');
  const [sent, setSent] = useState(false);

  const mine = tasks.rows.filter((t) => t.recruiter_name.toLowerCase() === name.trim().toLowerCase());
  const myEod = eod.rows.filter((r) => r.recruiter_name.toLowerCase() === name.trim().toLowerCase());

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!summary.trim() || !name.trim()) return;
    const created = await eod.insert({
      recruiter_name: name.trim(),
      summary: summary.trim(),
      submitted_at: new Date().toISOString(),
      rating: null,
      tl_feedback: null,
    });
    if (!created) {
      toast(`Couldn't submit EOD. ${eod.error ?? ''}`.trim(), 'error');
      return;
    }
    toast('EOD submitted for Team Lead review.');
    setSummary('');
    setSent(true);
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div>
        <label htmlFor="recruiter-name" className="mb-1 block text-xs text-muted">Recruiter</label>
        <input id="recruiter-name" className={`${inputCls} mb-4`} value={name} onChange={(e) => { setName(e.target.value); setSent(false); }} />
        <h2 className="mb-2 text-sm font-semibold">My tasks</h2>
        {mine.length === 0 && <p className="glass p-6 text-center text-sm text-muted">No tasks assigned to {name || 'this recruiter'}.</p>}
        <ul className="grid gap-2">
          {mine.map((t) => (
            <TaskProgress
              key={t.id}
              task={t}
              editable
              onChange={(n) => void tasks.update(t.id, { progress_count: Math.max(0, n) })}
            />
          ))}
        </ul>
      </div>

      <div>
        <h2 className="mb-2 text-sm font-semibold">Submit EOD summary</h2>
        <form onSubmit={(e) => void submit(e)} className="glass mb-4 grid gap-2 p-3">
          <label htmlFor="eod-summary" className="text-xs text-muted">What did you accomplish today?</label>
          <textarea id="eod-summary" rows={4} className={inputCls} value={summary} onChange={(e) => { setSummary(e.target.value); setSent(false); }} />
          <button type="submit" className={btnPrimary} disabled={!summary.trim() || !name.trim()}>
            Submit EOD
          </button>
          {sent && <p role="status" className="text-xs text-emerald-300">EOD submitted for review.</p>}
        </form>
        <ul className="grid gap-2">
          {myEod.map((r) => (
            <li key={r.id} className="glass p-3 text-sm">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-xs text-muted">{new Date(r.submitted_at).toLocaleString()}</span>
                <Badge tone={r.rating !== null ? 'emerald' : 'amber'}>
                  {r.rating !== null ? `${r.rating}/5` : 'Pending review'}
                </Badge>
              </div>
              <p className="text-muted">{r.summary}</p>
              {r.tl_feedback && <p className="mt-1 text-xs text-indigo-300">TL: {r.tl_feedback}</p>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default function Team() {
  const { permissions } = useAuth();
  const [role, setRole] = useState<Role>(permissions.canAssignTasks ? 'Team Lead' : 'Recruiter');
  const [tab, setTab] = useState<'tasks' | 'members'>(permissions.canAccessTasksAndEod ? 'tasks' : 'members');
  const tasks = useTable<RecruiterTask>('recruiter_tasks', demoTasks);
  const eod = useTable<EodReview>('eod_reviews', demoEod, { column: 'submitted_at' });

  return (
    <section aria-label="Team tasks and EOD reviews">
      <PageHeader
        title={permissions.canAccessTasksAndEod ? 'Team, Tasks & EOD Reviews' : 'Team & Employees'}
        subtitle={permissions.canAccessTasksAndEod ? 'View team directory, manage daily targets, and review EOD summaries.' : "Manage your organization's employees, roles, and access permissions."}
        actions={
          tab === 'tasks' && permissions.canAssignTasks && (
          <div role="tablist" aria-label="View as" className="glass flex p-1">
            {(['Team Lead', 'Recruiter'] as Role[]).map((r) => (
              <button
                key={r}
                role="tab"
                aria-selected={role === r}
                onClick={() => setRole(r)}
                className={`rounded-lg px-3 py-1.5 text-sm transition ${role === r ? 'bg-indigo-500 text-white shadow' : 'text-muted hover:text-fg'}`}
              >
                {r}
              </button>
            ))}
          </div>
          )
        }
      />
      <div role="tablist" aria-label="Team section" className="mb-4 flex gap-1 border-b border-line">
        {([['tasks', 'Tasks & EOD'], ['members', 'Members']] as const).filter(([id]) => id !== 'tasks' || permissions.canAccessTasksAndEod).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm transition ${tab === id ? 'border-indigo-400 font-medium text-fg' : 'border-transparent text-muted hover:text-fg'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'members' ? (
        <TeamMembers />
      ) : (
        <>
          <DemoBanner isDemo={tasks.isDemo} error={tasks.error ?? eod.error} />
          {role === 'Team Lead' && permissions.canAssignTasks ? <TeamLeadView tasks={tasks} eod={eod} /> : <RecruiterView tasks={tasks} eod={eod} />}
        </>
      )}
    </section>
  );
}
