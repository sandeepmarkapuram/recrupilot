/**
 * Shared Groq helpers. Active models are discovered from GET /openai/v1/models (cached in memory)
 * so retired model IDs never need to be hardcoded. `GROQ_MODEL` overrides chat model selection.
 */
const BASE = 'https://api.groq.com/openai/v1';
const CACHE_MS = 10 * 60 * 1000;
const CHAT_PREFERENCES = ['llama-3.3', 'llama-3.1', 'llama-4', 'qwen', 'openai/gpt-oss'];
const NON_CHAT = /whisper|guard|tts|playai|orpheus|embed|distil-whisper/i;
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
const rejected = new Set<string>();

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

export async function resolveChatModel(): Promise<string> {
  const override = process.env.GROQ_MODEL?.trim();
  if (override) return override;
  const chat = (await listModels()).filter((id) => !NON_CHAT.test(id) && !rejected.has(id));
  for (const pref of CHAT_PREFERENCES) {
    const hit = chat.find((id) => id.toLowerCase().includes(pref));
    if (hit) return hit;
  }
  if (!chat.length) throw new GroqError('No active Groq chat model available');
  return chat[0];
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

/** Returns the assistant message content. Retries once with another model if the chosen one is not found. */
export async function groqChatCompletion(opts: ChatOptions, attempt = 0): Promise<string> {
  const model = await resolveChatModel();
  const res = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      temperature: opts.temperature ?? 0,
      ...(opts.json === false ? {} : { response_format: { type: 'json_object' } }),
      messages: opts.messages,
    }),
  });
  if (!res.ok) {
    const errBody = await res.text();
    console.error(`Groq chat error ${res.status} (model ${model}):`, errBody);
    if (attempt < 2 && !process.env.GROQ_MODEL && /model_not_found|decommissioned|does not exist/i.test(errBody)) {
      rejected.add(model);
      cache = null;
      return groqChatCompletion(opts, attempt + 1);
    }
    throw new GroqError(`Groq chat failed (${res.status}): ${errBody.slice(0, 200)}`);
  }
  const body = (await res.json()) as { choices: { message: { content: string } }[] };
  return body.choices[0].message.content;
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
