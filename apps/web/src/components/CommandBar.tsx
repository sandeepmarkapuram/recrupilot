import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Loader2, Mic, Send, Sparkles, Square, Volume2 } from 'lucide-react';
import { WORKER_URL } from '../lib/supabase';
import type { CommandResult } from '../lib/types';
import { Badge, btnPrimary, inputCls } from './ui';

const EXAMPLES = [
  'Source 5 Lead SDETs with Playwright in Bengaluru',
  'Assign Priya to Acme FinTech',
  'Move Priya to Client Interview',
];

/** Normalises whatever shape the worker returns into an action badge + message. */
function parseResult(data: unknown): CommandResult {
  if (typeof data === 'string') return { message: data, raw: data };
  const d = (data ?? {}) as Record<string, unknown>;
  const pick = (...keys: string[]): string | undefined => {
    for (const k of keys) if (typeof d[k] === 'string' && d[k]) return d[k] as string;
    return undefined;
  };
  const parsed = d.parsed as Record<string, unknown> | undefined;
  return {
    action:
      pick('action', 'intent') ??
      (typeof parsed?.action === 'string' ? parsed.action : undefined) ??
      (typeof parsed?.intent === 'string' ? parsed.intent : undefined),
    message: pick('response', 'reply', 'message', 'spoken_response', 'text'),
    raw: data,
  };
}

export function CommandBar() {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [result, setResult] = useState<CommandResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);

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

  const send = async (path: 'text' | 'voice', init: RequestInit) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${WORKER_URL}/api/command/${path}`, { method: 'POST', ...init });
      if (!res.ok) throw new Error(`Worker responded ${res.status}`);
      const type = res.headers.get('content-type') ?? '';
      const parsed = parseResult(type.includes('json') ? await res.json() : await res.text());
      setResult(parsed);
      if (parsed.message) speak(parsed.message);
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e.message : 'Command failed');
    } finally {
      setBusy(false);
    }
  };

  const submitText = (command: string) => {
    const value = command.trim();
    if (!value || busy) return;
    setText(value);
    void send('text', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: value, command: value }),
    });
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
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunks.current = [];
      mr.ondataavailable = (ev) => ev.data.size > 0 && chunks.current.push(ev.data);
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        const blob = new Blob(chunks.current, { type: mr.mimeType || 'audio/webm' });
        const form = new FormData();
        form.append('audio', blob, 'command.webm');
        void send('voice', { body: form });
      };
      recorder.current = mr;
      mr.start();
      setRecording(true);
      setError(null);
    } catch {
      setError('Microphone access was denied or is unavailable.');
    }
  };

  return (
    <header className="border-b border-line bg-surface px-4 py-3 backdrop-blur md:px-6" aria-label="AI Command Center">
      <form onSubmit={onSubmit} className="flex items-center gap-2">
        <Sparkles size={18} className="hidden shrink-0 text-indigo-300 sm:block" />
        <input
          aria-label="AI command"
          className={inputCls}
          placeholder="Ask RecruPilot… e.g. “Source 5 Lead SDETs with Playwright in Bengaluru”"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={busy || recording}
        />
        <button
          type="button"
          onClick={() => void toggleRecording()}
          disabled={busy}
          aria-label={recording ? 'Stop recording' : 'Start voice command'}
          aria-pressed={recording}
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line transition ${
            recording ? 'recording bg-rose-500 text-white' : 'bg-surface text-fg hover:bg-surface-strong'
          }`}
        >
          {recording ? <Square size={14} /> : <Mic size={16} />}
        </button>
        <button type="submit" className={btnPrimary} disabled={busy || recording || !text.trim()}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          <span className="hidden sm:inline">Run</span>
        </button>
      </form>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => submitText(ex)}
            disabled={busy || recording}
            className="rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-muted transition hover:border-indigo-400/40 hover:text-fg disabled:opacity-50"
          >
            {ex}
          </button>
        ))}
      </div>

      <div aria-live="polite" data-testid="command-response">
        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
            {error}
          </p>
        )}
        {result && (
          <div className="glass mt-3 flex items-start gap-3 px-3 py-2.5">
            {result.action && <Badge tone="emerald">{result.action}</Badge>}
            <p className="flex-1 text-sm">{result.message ?? 'Command accepted.'}</p>
            {result.message && (
              <button
                aria-label="Replay spoken response"
                onClick={() => speak(result.message as string)}
                className={`rounded-md p-1 hover:bg-white/10 ${speaking ? 'text-emerald-300' : 'text-muted'}`}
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
