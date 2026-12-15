import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AudioLines, Bot, Cpu, History, Keyboard, Loader2, Mic, RotateCcw, Send, Sparkles, Square, Volume2, WifiOff } from 'lucide-react';
import { WORKER_URL, supabase } from '../lib/supabase';
import { apiFetch } from '../lib/api';
import { demoCommandLogs } from '../lib/demo';
import { actionLabel, timeAgo } from '../lib/format';
import { pushLocal, useTable } from '../lib/useTable';
import { toast } from '../lib/toast';
import type { CommandLog, CommandResult } from '../lib/types';
import { Badge, btnPrimary, type Tone } from './ui';

const EXAMPLES = [
  'Source 5 Lead SDETs with Playwright in Bengaluru',
  'Assign Priya to Acme FinTech',
  'Move Priya to Client Interview',
];

const BAR_COUNT = 32;

/** Normalises whatever shape the worker returns into an action badge + message. */
function parseResult(data: unknown): CommandResult {
  if (typeof data === 'string') return { message: data, raw: data };
  const d = (data ?? {}) as Record<string, unknown>;
  const str = (k: string) => (typeof d[k] === 'string' && d[k] ? (d[k] as string) : undefined);
  const parsed = d.parsed as Record<string, unknown> | undefined;
  return {
    action:
      str('action') ?? str('intent') ??
      (typeof parsed?.action === 'string' ? parsed.action : undefined) ??
      (typeof parsed?.intent === 'string' ? parsed.intent : undefined),
    message: str('response') ?? str('reply') ?? str('message') ?? str('spoken_response') ?? str('text'),
    engine: str('engine'),
    transcript: str('transcript'),
    raw: data,
  };
}

type WorkerHealth = { online: boolean; groq: boolean };

type Engine = { label: string; tone: Tone; Icon: typeof Cpu; live: boolean };

function engineFor(opts: {
  recording: boolean;
  busy: boolean;
  channel: 'text' | 'voice';
  result: CommandResult | null;
  health: WorkerHealth | null;
}): Engine {
  const { recording, busy, channel, result, health } = opts;
  if (recording) return { label: 'Whisper STT', tone: 'cyan', Icon: AudioLines, live: true };
  if (busy && channel === 'voice') return { label: 'Whisper STT', tone: 'cyan', Icon: AudioLines, live: true };
  if (busy) return health?.groq ? { label: 'Groq Llama 3.3', tone: 'violet', Icon: Bot, live: true } : { label: 'Local parser', tone: 'slate', Icon: Cpu, live: true };
  if (result?.action === 'source_candidates') return { label: 'Playwright Sourcer', tone: 'emerald', Icon: Sparkles, live: true };
  if (health && !health.online) return { label: 'Worker offline', tone: 'rose', Icon: WifiOff, live: false };
  if (result?.engine === 'groq' || (!result && health?.groq)) return { label: 'Groq Llama 3.3', tone: 'violet', Icon: Bot, live: false };
  return { label: 'Local parser', tone: 'slate', Icon: Cpu, live: false };
}

/** Bars driven by a live AnalyserNode; DOM is updated directly each frame so React does not re-render. */
function Equalizer({ stream }: { stream: MediaStream }) {
  const bars = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.75;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    let raf = 0;
    const tick = () => {
      analyser.getByteFrequencyData(data);
      for (let i = 0; i < BAR_COUNT; i++) {
        // Mirror around the centre so the shape reads like a voice waveform.
        const bin = Math.abs(i - BAR_COUNT / 2) * 1.6 + 1;
        const v = data[Math.min(data.length - 1, Math.floor(bin))] / 255;
        const el = bars.current[i];
        if (el) el.style.transform = `scaleY(${Math.max(0.08, v).toFixed(3)})`;
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      void ctx.close();
    };
  }, [stream]);

  return (
    <div aria-hidden="true" className="flex h-7 flex-1 items-center justify-center gap-[3px]">
      {Array.from({ length: BAR_COUNT }, (_, i) => (
        <span
          key={i}
          ref={(el) => {
            bars.current[i] = el;
          }}
          className="eq-bar h-full w-[3px] rounded-full bg-gradient-to-t from-indigo-500 via-cyan-400 to-emerald-300"
          style={{ transform: 'scaleY(0.08)' }}
        />
      ))}
    </div>
  );
}

function RecordingTimer() {
  const [s, setS] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setS((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);
  return <span className="font-mono text-xs tabular-nums text-rose-300">{`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}</span>;
}

function HistoryPopover({ onRun, onClose }: { onRun: (text: string) => void; onClose: () => void }) {
  const logs = useTable<CommandLog>('command_logs', demoCommandLogs);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest('[data-history-toggle]')) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const items = logs.rows.slice(0, 25);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Command history"
      className="glass anim-pop absolute right-0 top-full z-40 mt-2 w-[min(92vw,420px)] overflow-hidden"
    >
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <p className="text-sm font-semibold">Command history</p>
        <span className="text-xs text-muted">{logs.isDemo ? 'This session' : 'command_logs'}</span>
      </div>
      {logs.loading ? (
        <div className="grid gap-2 p-3">
          {[0, 1, 2].map((i) => <div key={i} className="skeleton h-12" />)}
        </div>
      ) : logs.error ? (
        <p className="p-4 text-sm text-rose-300">Could not load history: {logs.error}</p>
      ) : items.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted">No commands yet.</p>
      ) : (
        <ul className="max-h-80 divide-y divide-line overflow-y-auto">
          {items.map((log) => (
            <li key={log.id}>
              <button
                onClick={() => log.input && onRun(log.input)}
                disabled={!log.input}
                className="group flex w-full items-start gap-3 px-4 py-2.5 text-left transition hover:bg-white/5"
              >
                <span className="mt-0.5 text-muted">{log.channel === 'voice' ? <Mic size={14} /> : <Keyboard size={14} />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{log.input ?? '(no transcript)'}</span>
                  <span className="mt-1 flex items-center gap-2">
                    <Badge tone={log.action === 'unknown' ? 'slate' : 'emerald'}>{actionLabel(log.action)}</Badge>
                    <span className="text-[11px] text-muted">{timeAgo(log.created_at)}</span>
                  </span>
                </span>
                <RotateCcw size={14} className="mt-1 text-muted opacity-0 transition group-hover:opacity-100" aria-label="Run again" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CommandBar() {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [channel, setChannel] = useState<'text' | 'voice'>('text');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [result, setResult] = useState<CommandResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [health, setHealth] = useState<WorkerHealth | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const recording = stream !== null;

  useEffect(() => {
    let live = true;
    const check = () =>
      fetch(`${WORKER_URL}/`)
        .then((r) => r.json() as Promise<{ groq?: boolean }>)
        .then((d) => live && setHealth({ online: true, groq: Boolean(d.groq) }))
        .catch(() => live && setHealth({ online: false, groq: false }));
    void check();
    const id = setInterval(check, 30_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, []);

  useEffect(
    () => () => {
      window.speechSynthesis?.cancel();
      recorder.current?.stream.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  const speak = (message: string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(message);
    utter.onstart = () => setSpeaking(true);
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utter);
  };

  const send = async (path: 'text' | 'voice', init: RequestInit, input: string | null) => {
    setBusy(true);
    setChannel(path);
    setError(null);
    try {
      const res = await apiFetch(`/api/command/${path}`, { method: 'POST', ...init });
      const type = res.headers.get('content-type') ?? '';
      const body: unknown = type.includes('json') ? await res.json() : await res.text();
      if (!res.ok) {
        const msg = (body as { error?: string })?.error;
        throw new Error(msg ?? `Worker responded ${res.status}`);
      }
      const parsed = parseResult(body);
      setResult(parsed);
      if (parsed.message) speak(parsed.message);
      if (parsed.action === 'source_candidates') toast('Playwright sourcer started. New candidates will appear in the Talent Pool live.', 'info');
      // With Supabase on, the worker writes command_logs and Realtime delivers it; otherwise keep a session history.
      if (!supabase) {
        pushLocal<CommandLog>('command_logs', demoCommandLogs, {
          id: crypto.randomUUID(),
          channel: path,
          input: parsed.transcript ?? input,
          action: parsed.action ?? null,
          response: parsed.message ?? null,
          created_at: new Date().toISOString(),
        });
      }
    } catch (e) {
      setResult(null);
      setError(e instanceof TypeError ? `Can't reach the worker at ${WORKER_URL}. Is it running?` : e instanceof Error ? e.message : 'Command failed');
    } finally {
      setBusy(false);
    }
  };

  const submitText = (command: string) => {
    const value = command.trim();
    if (!value || busy) return;
    setText(value);
    setHistoryOpen(false);
    void send('text', { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: value, command: value }) }, value);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitText(text);
  };

  const toggleRecording = async () => {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(media);
      chunks.current = [];
      mr.ondataavailable = (ev) => ev.data.size > 0 && chunks.current.push(ev.data);
      mr.onstop = () => {
        media.getTracks().forEach((t) => t.stop());
        setStream(null);
        const blob = new Blob(chunks.current, { type: mr.mimeType || 'audio/webm' });
        const form = new FormData();
        form.append('audio', blob, 'command.webm');
        void send('voice', { body: form }, null);
      };
      recorder.current = mr;
      mr.start();
      setStream(media);
      setError(null);
      window.speechSynthesis?.cancel();
    } catch {
      setError('Microphone access was denied or is unavailable.');
    }
  };

  const closeHistory = useCallback(() => setHistoryOpen(false), []);
  const engine = engineFor({ recording, busy, channel, result, health });

  return (
    <header className="header-glow relative z-30 border-b border-line px-4 py-3 md:px-6 md:py-4" aria-label="AI Command Center">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-muted">
          <Sparkles size={13} className="text-indigo-300" /> AI Command Center
        </p>
        <div className="relative flex items-center gap-2">
          <Badge tone={engine.tone} className="transition-colors">
            {engine.live ? <span className="live-dot h-1.5 w-1.5 rounded-full bg-current" /> : <engine.Icon size={12} />}
            <span data-testid="engine-pill">{engine.label}</span>
          </Badge>
          <button
            type="button"
            data-history-toggle
            onClick={() => setHistoryOpen((o) => !o)}
            aria-expanded={historyOpen}
            aria-haspopup="dialog"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${
              historyOpen ? 'border-indigo-400/40 bg-indigo-500/10 text-indigo-300' : 'border-line text-muted hover:border-line-strong hover:text-fg'
            }`}
          >
            <History size={13} /> <span className="hidden sm:inline">History</span>
          </button>
          {historyOpen && <HistoryPopover onRun={submitText} onClose={closeHistory} />}
        </div>
      </div>

      <form
        onSubmit={onSubmit}
        className={`flex items-center gap-2 rounded-xl border bg-card p-1.5 pl-3 shadow-[var(--shadow)] transition ${
          recording ? 'border-rose-400/40' : 'border-line focus-within:border-indigo-400/50 focus-within:ring-2 focus-within:ring-indigo-500/15'
        }`}
      >
        {recording && stream ? (
          <>
            <span className="h-2 w-2 shrink-0 rounded-full bg-rose-500 live-dot" aria-hidden="true" />
            <span className="sr-only" role="status">Recording voice command</span>
            <Equalizer stream={stream} />
            <RecordingTimer />
          </>
        ) : (
          <input
            aria-label="AI command"
            className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-fg outline-none placeholder:text-muted"
            placeholder="Ask RecruPilot… e.g. “Source 5 Lead SDETs with Playwright in Bengaluru”"
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={busy}
          />
        )}
        <button
          type="button"
          onClick={() => void toggleRecording()}
          disabled={busy}
          aria-label={recording ? 'Stop recording' : 'Start voice command'}
          aria-pressed={recording}
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg border transition active:scale-95 disabled:opacity-50 ${
            recording ? 'recording border-rose-400/50 bg-rose-500 text-white' : 'border-line bg-surface text-fg hover:border-line-strong hover:bg-surface-strong'
          }`}
        >
          {recording ? <Square size={14} fill="currentColor" /> : <Mic size={16} />}
        </button>
        <button type="submit" className={`${btnPrimary} h-9`} disabled={busy || recording || !text.trim()}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={15} />}
          <span className="hidden sm:inline">{busy ? 'Running' : 'Run'}</span>
        </button>
      </form>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => submitText(ex)}
            disabled={busy || recording}
            className="rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-muted transition hover:-translate-y-px hover:border-indigo-400/40 hover:text-fg disabled:opacity-50"
          >
            {ex}
          </button>
        ))}
      </div>

      <div aria-live="polite" data-testid="command-response">
        {error && (
          <p role="alert" className="anim-rise mt-3 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
            {error}
          </p>
        )}
        {result && (
          <div className="glass anim-rise mt-3 flex items-start gap-3 px-3.5 py-3">
            <div className="flex flex-col gap-1.5">
              {result.action && <Badge tone={result.action === 'unknown' ? 'slate' : 'emerald'}>{actionLabel(result.action)}</Badge>}
            </div>
            <div className="min-w-0 flex-1">
              {result.transcript && channel === 'voice' && <p className="mb-0.5 truncate text-xs text-muted">“{result.transcript}”</p>}
              <p className="text-sm">{result.message ?? 'Command accepted.'}</p>
            </div>
            {result.message && (
              <button
                aria-label="Replay spoken response"
                onClick={() => speak(result.message as string)}
                className={`rounded-md p-1 transition hover:bg-white/10 ${speaking ? 'text-emerald-300' : 'text-muted'}`}
              >
                <Volume2 size={16} />
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
