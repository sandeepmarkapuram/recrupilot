/**
 * Shared Groq helpers. Active models are discovered from GET /openai/v1/models (cached in memory)
 * so retired model IDs never need to be hardcoded. `GROQ_MODEL` overrides chat model selection.
 */
const BASE = 'https://api.groq.com/openai/v1';
const CACHE_MS = 30 * 60 * 1000;
const MAX_OUTPUT_TOKENS = 800; // stays under free-tier OTPM limits
const WHISPER_PREFERENCES = ['whisper-large-v3-turbo', 'whisper-large-v3'];

export class GroqError extends Error {
  constructor(
    message: string,
    readonly status = 502,
  ) {
    super(message);
  }
}

interface ModelEntry {
  id: string;
  active?: boolean;
}

let cache: { ids: string[]; at: number } | null = null;

const apiKey = () => {
  const k = process.env.GROQ_API_KEY;
  if (!k || k.startsWith('YOUR_')) throw new GroqError('GROQ_API_KEY is not set', 503);
  return k;
};

async function listModels(force = false): Promise<string[]> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.ids;
  const res = await fetch(`${BASE}/models`, { headers: { Authorization: `Bearer ${apiKey()}` } });
  if (!res.ok) throw new GroqError(`Groq models list failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as { data: ModelEntry[] };
  const ids = body.data.filter((m) => m.active !== false).map((m) => m.id);
  cache = { ids, at: Date.now() };
  return ids;
}

const EXCLUDED = /whisper|tts|guard|prompt-guard|orpheus|embed|vision-only/i;
const AVOID = 'qwen/qwen3.8-27b';
const PREFERRED = [/8b/i, /70b/i, /llama-4/i, /llama-3\.3/i, /gemma/i, /mixtral/i, /gpt-oss/i];

const rank = (id: string) => {
  const i = PREFERRED.findIndex((re) => re.test(id));
  return i === -1 ? PREFERRED.length : i;
};

/** Ordered candidate chat models: explicit GROQ_MODEL first, then discovered active models by preference. */
export async function resolveChatModels(): Promise<string[]> {
  const ids = (await listModels()).filter((id) => !EXCLUDED.test(id));
  let candidates = ids.filter((id) => id !== AVOID).sort((a, b) => rank(a) - rank(b));
  if (!candidates.length && ids.includes(AVOID)) candidates = [AVOID];
  const explicit = process.env.GROQ_MODEL?.trim();
  if (explicit) candidates = [explicit, ...candidates.filter((m) => m !== explicit)];
  if (!candidates.length) throw new GroqError('No active Groq chat models available');
  return candidates;
}

export async function resolveWhisperModel(): Promise<string> {
  const ids = await listModels();
  for (const pref of WHISPER_PREFERENCES) if (ids.includes(pref)) return pref;
  const any = ids.find((id) => /whisper/i.test(id));
  if (!any) throw new GroqError('No active Groq Whisper model available');
  return any;
}

export interface ChatOptions {
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
  temperature?: number;
  json?: boolean;
}

/** Returns the assistant message content. Falls through candidate models on 404 or 429. */
export async function groqChatCompletion(opts: ChatOptions): Promise<string> {
  const models = await resolveChatModels();
  let lastErr = '';
  for (const model of models) {
    const res = await fetch(`${BASE}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: opts.temperature ?? 0,
        max_tokens: MAX_OUTPUT_TOKENS,
        ...(opts.json === false ? {} : { response_format: { type: 'json_object' } }),
        messages: opts.messages,
      }),
    });
    if (res.ok) {
      const body = (await res.json()) as { choices: { message: { content: string } }[] };
      console.log(`Groq chat succeeded with model ${model}`);
      return body.choices[0].message.content;
    }
    const errBody = await res.text();
    console.error(`Groq chat error ${res.status} (model ${model}):`, errBody);
    lastErr = `(${res.status}): ${errBody.slice(0, 200)}`;
    if (res.status !== 404 && res.status !== 429) throw new GroqError(`Groq chat failed ${lastErr}`);
  }
  throw new GroqError(`Groq chat failed on all models ${lastErr}`);
}

export async function groqTranscribeAudio(file: { buffer: Buffer; mimetype: string; originalname?: string }): Promise<string> {
  const model = await resolveWhisperModel();
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }), file.originalname || 'audio.webm');
  form.append('model', model);
  const res = await fetch(`${BASE}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey()}` },
    body: form,
  });
  if (!res.ok) {
    const errBody = await res.text();
    console.error(`Groq transcription error ${res.status} (model ${model}):`, errBody);
    throw new GroqError(`Groq transcription failed (${res.status}): ${errBody.slice(0, 200)}`);
  }
  return ((await res.json()) as { text: string }).text.trim();
}
