import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, Mic, Plus, RotateCcw, Save, Send, Square, Trash2, Volume2, XCircle } from 'lucide-react';
import { Avatar, Badge, btnGhost, btnPrimary, DemoBanner, inputCls, PageHeader, type Tone } from '../components/ui';
import { demoCandidates, demoJobOrders } from '../lib/demo';
import { defaultQuestions, DEFAULT_TEMPLATE_TITLE } from '../lib/screeningDefaults';
import { WORKER_URL } from '../lib/supabase';
import { apiFetch } from '../lib/api';
import { toast } from '../lib/toast';
import { useTable } from '../lib/useTable';
import type { Candidate, JobOrder, Recommendation, ScreeningQuestion, ScreeningResult, ScreeningTemplate } from '../lib/types';

type Tab = 'builder' | 'simulator';

const recTone: Record<Recommendation, Tone> = {
  'Strong Proceed': 'emerald',
  Proceed: 'cyan',
  Borderline: 'amber',
  Reject: 'rose',
};
const scoreTone = (n: number): Tone => (n >= 80 ? 'emerald' : n >= 60 ? 'amber' : 'rose');

const blankQuestion = (): ScreeningQuestion => ({ id: crypto.randomUUID(), question: '', expected_answer: '', weight: 1 });

export default function VoiceScreen() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'simulator' ? 'simulator' : 'builder';
  const setTab = (t: Tab) =>
    setParams((p) => {
      p.set('tab', t);
      return p;
    });

  const jobs = useTable<JobOrder>('job_orders', demoJobOrders);
  const templates = useTable<ScreeningTemplate>('screening_templates', []);

  return (
    <div>
      <PageHeader title="Voice Screen" subtitle="Build screening questions with sample answers, then run an AI-voiced interview and get a scorecard." />
      <DemoBanner isDemo={templates.isDemo} error={templates.error} />
      <div role="tablist" className="mb-5 inline-flex rounded-lg border border-line bg-surface p-1">
        {(['builder', 'simulator'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`rounded-md px-3.5 py-1.5 text-sm transition ${tab === t ? 'bg-indigo-500/20 font-medium text-fg' : 'text-muted hover:text-fg'}`}
          >
            {t === 'builder' ? 'Question builder' : 'Live interview'}
          </button>
        ))}
      </div>
      {tab === 'builder' ? <Builder jobs={jobs.rows} templates={templates} /> : <Simulator jobs={jobs.rows} templates={templates.rows} />}
    </div>
  );
}

/* ----------------------------- Tab 1: builder ----------------------------- */

function Builder({ jobs, templates }: { jobs: JobOrder[]; templates: ReturnType<typeof useTable<ScreeningTemplate>> }) {
  const [jobId, setJobId] = useState('');
  const [title, setTitle] = useState(DEFAULT_TEMPLATE_TITLE);
  const [questions, setQuestions] = useState<ScreeningQuestion[]>(() => defaultQuestions());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const jobTemplates = templates.rows.filter((t) => t.job_order_id === (jobId || null));

  // Switching job order loads its first saved template, or the pre-loaded default when it has none.
  useEffect(() => {
    const existing = templates.rows.find((t) => t.job_order_id === (jobId || null));
    if (existing) {
      setEditingId(existing.id);
      setTitle(existing.title);
      setQuestions(existing.questions);
    } else {
      setEditingId(null);
      setTitle(DEFAULT_TEMPLATE_TITLE);
      setQuestions(defaultQuestions());
    }
    // Only re-run on job change or when templates first load, not on every local edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId, templates.loading]);

  const loadTemplate = (t: ScreeningTemplate) => {
    setEditingId(t.id);
    setTitle(t.title);
    setQuestions(t.questions);
  };
  const patch = (id: string, p: Partial<ScreeningQuestion>) => setQuestions((qs) => qs.map((q) => (q.id === id ? { ...q, ...p } : q)));
  const valid = title.trim() !== '' && questions.length > 0 && questions.every((q) => q.question.trim() && q.expected_answer.trim());

  const save = async (asNew: boolean) => {
    setSaving(true);
    const row = { job_order_id: jobId || null, title: title.trim(), questions: questions.map((q) => ({ ...q, question: q.question.trim(), expected_answer: q.expected_answer.trim() })) };
    let ok: boolean;
    if (editingId && !asNew) {
      ok = await templates.update(editingId, row);
    } else {
      const created = await templates.insert(row);
      ok = created !== null;
      if (created) setEditingId(created.id);
    }
    setSaving(false);
    toast(ok ? `Template "${row.title}" saved.` : `Could not save: ${templates.error ?? 'Supabase rejected it'}.`, ok ? 'success' : 'error');
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
      <div className="glass grid content-start gap-2.5 p-4">
        <label htmlFor="vs-job" className="text-xs text-muted">Job order</label>
        <select id="vs-job" className={inputCls} value={jobId} onChange={(e) => setJobId(e.target.value)}>
          <option value="">General (no job order)</option>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>{j.title}{j.location ? ` · ${j.location}` : ''}</option>
          ))}
        </select>
        <p className="mt-2 text-xs font-semibold uppercase tracking-wider text-muted">Saved templates</p>
        {jobTemplates.length === 0 && <p className="text-sm text-muted">None yet. The default Lead SDET template is loaded; save it to keep it.</p>}
        {jobTemplates.map((t) => (
          <button key={t.id} onClick={() => loadTemplate(t)} className={`${btnGhost} justify-between ${t.id === editingId ? 'border-indigo-400/50' : ''}`}>
            <span className="truncate">{t.title}</span>
            <Badge tone="slate">{t.questions.length} Q</Badge>
          </button>
        ))}
        <button
          className={btnGhost}
          onClick={() => {
            setEditingId(null);
            setTitle('New template');
            setQuestions([blankQuestion()]);
          }}
        >
          <Plus size={15} /> New template
        </button>
      </div>

      <div className="glass grid gap-3 p-4">
        <label htmlFor="vs-title" className="text-xs text-muted">Template title</label>
        <input id="vs-title" className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} />

        {questions.map((q, i) => (
          <div key={q.id} className="grid gap-2 rounded-xl border border-line bg-surface p-3" data-testid="question-card">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted">Question {i + 1}</span>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs text-muted">
                  Weight
                  <input
                    type="number"
                    min={1}
                    max={10}
                    aria-label={`Weight for question ${i + 1}`}
                    className={`${inputCls} !w-16 !py-1`}
                    value={q.weight}
                    onChange={(e) => patch(q.id, { weight: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })}
                  />
                </label>
                <button className={btnGhost} aria-label={`Delete question ${i + 1}`} onClick={() => setQuestions((qs) => qs.filter((x) => x.id !== q.id))}>
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
            <textarea
              rows={2}
              className={inputCls}
              placeholder="Question the AI will ask aloud"
              aria-label={`Question ${i + 1}`}
              value={q.question}
              onChange={(e) => patch(q.id, { question: e.target.value })}
            />
            <textarea
              rows={3}
              className={inputCls}
              placeholder="Expected sample answer: key points a strong candidate covers"
              aria-label={`Expected answer ${i + 1}`}
              value={q.expected_answer}
              onChange={(e) => patch(q.id, { expected_answer: e.target.value })}
            />
          </div>
        ))}

        <div className="flex flex-wrap gap-2">
          <button className={btnGhost} onClick={() => setQuestions((qs) => [...qs, blankQuestion()])}>
            <Plus size={15} /> Add question
          </button>
          <button className={btnPrimary} disabled={!valid || saving} onClick={() => void save(false)}>
            <Save size={15} /> {saving ? 'Saving…' : editingId ? 'Save changes' : 'Save template'}
          </button>
          {editingId && (
            <button className={btnGhost} disabled={!valid || saving} onClick={() => void save(true)}>Save as new</button>
          )}
        </div>
        {!valid && <p className="text-xs text-amber-300">Every question needs text and an expected answer.</p>}
      </div>
    </div>
  );
}

/* ---------------------------- Tab 2: simulator ---------------------------- */

const speak = (text: string) => {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1;
  return u;
};

function Simulator({ jobs, templates }: { jobs: JobOrder[]; templates: ScreeningTemplate[] }) {
  const [params] = useSearchParams();
  const candidates = useTable<Candidate>('candidates', demoCandidates);
  const [candidateId, setCandidateId] = useState(params.get('candidate') ?? '');
  const [templateId, setTemplateId] = useState('');

  // The built-in default is offered until the recruiter has saved a template of their own.
  const options = useMemo<ScreeningTemplate[]>(
    () =>
      templates.length
        ? templates
        : [{ id: 'default', job_order_id: null, title: `${DEFAULT_TEMPLATE_TITLE} (default)`, questions: defaultQuestions() }],
    [templates],
  );
  const template = options.find((t) => t.id === templateId) ?? options[0];
  const candidate = candidates.rows.find((c) => c.id === candidateId);

  const [step, setStep] = useState(-1); // -1 = setup, 0..n-1 = asking, n = grading/result
  const [answers, setAnswers] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [grading, setGrading] = useState(false);
  const [result, setResult] = useState<ScreeningResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recorder = useRef<MediaRecorder | null>(null);
  const pressedAt = useRef(0);
  const questions = template.questions;
  const current = step >= 0 && step < questions.length ? questions[step] : null;

  const say = useCallback((text: string) => {
    const u = speak(text);
    if (!u) return;
    u.onstart = () => setSpeaking(true);
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(u);
  }, []);

  useEffect(() => {
    if (current) say(current.question);
    return () => {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      setSpeaking(false);
    };
  }, [current, say]);

  useEffect(
    () => () => {
      recorder.current?.stream.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  const start = () => {
    setAnswers([]);
    setDraft('');
    setResult(null);
    setError(null);
    setStep(0);
  };

  const startRecording = async () => {
    setError(null);
    window.speechSynthesis?.cancel();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        void transcribe(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
      };
      rec.start();
      recorder.current = rec;
      pressedAt.current = Date.now();
      setRecording(true);
    } catch {
      setError('Microphone unavailable. Type the answer below instead.');
    }
  };
  const stopRecording = () => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
    setRecording(false);
  };

  const transcribe = async (blob: Blob) => {
    setTranscribing(true);
    try {
      const form = new FormData();
      form.append('audio', blob, 'answer.webm');
      const res = await apiFetch('/api/screening/transcribe', { method: 'POST', body: form });
      const body = (await res.json().catch(() => ({}))) as { transcript?: string; error?: string };
      if (!res.ok) throw new Error(body.error ?? `Worker returned ${res.status}`);
      setDraft((d) => [d.trim(), body.transcript ?? ''].filter(Boolean).join(' '));
    } catch (e) {
      setError(e instanceof TypeError ? `Can't reach the worker at ${WORKER_URL}. Type the answer instead.` : e instanceof Error ? e.message : 'Transcription failed');
    } finally {
      setTranscribing(false);
    }
  };

  const next = async () => {
    const all = [...answers, draft.trim()];
    setAnswers(all);
    setDraft('');
    setError(null);
    if (step + 1 < questions.length) {
      setStep(step + 1);
      return;
    }
    setStep(questions.length);
    setGrading(true);
    try {
      const job = template.job_order_id;
      const res = await apiFetch('/api/screening/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidateId,
          jobOrderId: job,
          templateId: template.id === 'default' ? null : template.id,
          qaPairs: questions.map((q, i) => ({ question: q.question, expected_answer: q.expected_answer, candidate_answer: all[i], weight: q.weight })),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as ScreeningResult & { error?: string };
      if (!res.ok) throw new Error(body.error ?? `Worker returned ${res.status}`);
      setResult(body);
      if (body.save_error) toast(`Scored, but not saved: ${body.save_error}`, 'error');
      else if (body.stage_updated) toast(`${candidate?.full_name ?? 'Candidate'} moved to AI Voice Screen.`, 'info');
    } catch (e) {
      setError(e instanceof TypeError ? `Can't reach the worker at ${WORKER_URL}. Is it running?` : e instanceof Error ? e.message : 'Grading failed');
    } finally {
      setGrading(false);
    }
  };

  const jobTitle = (id: string | null) => jobs.find((j) => j.id === id)?.title;

  if (step === -1) {
    return (
      <div className="glass mx-auto grid max-w-xl gap-3 p-5">
        <label htmlFor="sim-cand" className="text-xs text-muted">Candidate</label>
        <select id="sim-cand" className={inputCls} value={candidateId} onChange={(e) => setCandidateId(e.target.value)}>
          <option value="">Select a candidate…</option>
          {candidates.rows.map((c) => (
            <option key={c.id} value={c.id}>{c.full_name} · {c.title}</option>
          ))}
        </select>
        <label htmlFor="sim-tpl" className="text-xs text-muted">Question template</label>
        <select id="sim-tpl" className={inputCls} value={template.id} onChange={(e) => setTemplateId(e.target.value)}>
          {options.map((t) => (
            <option key={t.id} value={t.id}>{t.title}{jobTitle(t.job_order_id) ? ` · ${jobTitle(t.job_order_id)}` : ''} ({t.questions.length} Q)</option>
          ))}
        </select>
        <button className={btnPrimary} disabled={!candidateId || questions.length === 0} onClick={start}>
          <Mic size={15} /> Start Screening
        </button>
      </div>
    );
  }

  if (step >= questions.length) {
    return (
      <Scorecard
        name={candidate?.full_name ?? 'Candidate'}
        result={result}
        grading={grading}
        error={error}
        onRetry={() => void next2(answers)}
        onRestart={() => setStep(-1)}
      />
    );
  }

  async function next2(all: string[]) {
    // Re-submit the stored answers after a failed grading attempt.
    setError(null);
    setGrading(true);
    try {
      const res = await apiFetch('/api/screening/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidateId,
          jobOrderId: template.job_order_id,
          templateId: template.id === 'default' ? null : template.id,
          qaPairs: questions.map((q, i) => ({ question: q.question, expected_answer: q.expected_answer, candidate_answer: all[i] ?? '', weight: q.weight })),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as ScreeningResult & { error?: string };
      if (!res.ok) throw new Error(body.error ?? `Worker returned ${res.status}`);
      setResult(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Grading failed');
    } finally {
      setGrading(false);
    }
  }

  const busy = transcribing || recording;
  return (
    <div className="glass mx-auto grid max-w-2xl gap-4 p-5">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="flex items-center gap-2">{candidate && <Avatar name={candidate.full_name} size={28} />} {candidate?.full_name}</span>
        <Badge tone="indigo">Question {step + 1} of {questions.length}</Badge>
      </div>

      <div className="grid place-items-center gap-3 py-2">
        <div
          aria-hidden="true"
          className={`grid h-24 w-24 place-items-center rounded-full bg-gradient-to-br from-indigo-500 to-cyan-400 text-white shadow-[0_0_40px_-8px_rgb(99_102_241/0.9)] transition ${speaking ? 'animate-pulse scale-110' : ''}`}
        >
          <Volume2 size={32} />
        </div>
        <p className="text-center text-lg font-medium leading-snug" data-testid="current-question">{current?.question}</p>
        <button className={btnGhost} onClick={() => current && say(current.question)}>
          <RotateCcw size={14} /> Replay audio
        </button>
      </div>

      <div className="flex items-center gap-2">
        <button
          className={`${btnPrimary} ${recording ? '!from-rose-500 !to-rose-600' : ''}`}
          disabled={transcribing}
          onPointerDown={() => {
            // Press starts recording; a long press is hold-to-talk (released below), a quick tap keeps recording until the next press.
            if (recording) stopRecording();
            else if (!transcribing) void startRecording();
          }}
          onPointerUp={() => {
            if (recording && Date.now() - pressedAt.current > 700) stopRecording();
          }}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
              e.preventDefault();
              if (recording) stopRecording();
              else if (!transcribing) void startRecording();
            }
          }}
        >
          {recording ? <><Square size={14} /> Stop recording</> : <><Mic size={15} /> Record answer</>}
        </button>
        {transcribing && <span className="text-xs text-muted">Transcribing…</span>}
        {recording && <span className="text-xs text-rose-300">Recording… hold or tap again to stop</span>}
      </div>

      <label htmlFor="sim-answer" className="text-xs text-muted">Answer (edit the transcript or type it)</label>
      <textarea id="sim-answer" rows={5} className={inputCls} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Transcribed answer appears here…" />
      {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}

      <div className="flex justify-between">
        <button className={btnGhost} onClick={() => setStep(-1)}>Cancel</button>
        <button className={btnPrimary} disabled={busy || !draft.trim()} onClick={() => void next()}>
          <Send size={15} /> {step + 1 === questions.length ? 'Finish & score' : 'Next question'}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------- Scorecard -------------------------------- */

function Scorecard({
  name,
  result,
  grading,
  error,
  onRetry,
  onRestart,
}: {
  name: string;
  result: ScreeningResult | null;
  grading: boolean;
  error: string | null;
  onRetry: () => void;
  onRestart: () => void;
}) {
  if (!result) {
    return (
      <div className="glass mx-auto grid max-w-xl gap-3 p-6 text-center">
        {grading ? <p className="animate-pulse text-sm">AI is grading {name}'s answers…</p> : (
          <>
            <p role="alert" className="text-sm text-rose-300">{error ?? 'Grading did not complete.'}</p>
            <div className="flex justify-center gap-2">
              <button className={btnPrimary} onClick={onRetry}>Retry grading</button>
              <button className={btnGhost} onClick={onRestart}>Start over</button>
            </div>
          </>
        )}
      </div>
    );
  }
  return (
    <div className="grid gap-4" data-testid="scorecard">
      <div className="glass flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted">AI Scorecard · {name}</p>
          <p className="mt-1 text-4xl font-semibold tabular-nums" data-testid="overall-score">{result.overall_score}<span className="text-lg text-muted">/100</span></p>
        </div>
        <Badge tone={recTone[result.recommendation]} className="!px-3 !py-1.5 !text-sm">{result.recommendation}</Badge>
        <p className="w-full text-sm leading-relaxed">{result.ai_summary}</p>
      </div>

      {result.answers.map((a, i) => (
        <div key={i} className="glass grid gap-3 p-4">
          <div className="flex items-start justify-between gap-3">
            <p className="font-medium">{i + 1}. {a.question}</p>
            <Badge tone={scoreTone(a.score)} className="shrink-0 tabular-nums">{a.score}/100 · wt {a.weight}</Badge>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">Expected</p>
              <p className="rounded-lg border border-line bg-surface p-2.5 text-sm">{a.expected_answer}</p>
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">Candidate said</p>
              <p className="rounded-lg border border-line bg-surface p-2.5 text-sm">{a.candidate_answer || '(no answer)'}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {a.matched_points.map((p) => (
              <Badge key={`m-${p}`} tone="emerald"><CheckCircle2 size={11} /> {p}</Badge>
            ))}
            {a.missing_points.map((p) => (
              <Badge key={`x-${p}`} tone="rose"><XCircle size={11} /> {p}</Badge>
            ))}
          </div>
        </div>
      ))}
      <div><button className={btnGhost} onClick={onRestart}><RotateCcw size={14} /> New screening</button></div>
    </div>
  );
}
