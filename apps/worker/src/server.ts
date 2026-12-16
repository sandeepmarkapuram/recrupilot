import 'dotenv/config';
import cors from 'cors';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { extractPdfText, parseResume, ResumeError, saveResumeCandidate, scoreMatch, type MatchAnalysis } from './resume.js';
import { gradeScreening, saveSession, ScreeningError, transcribeAudio, type QaPair } from './screening.js';
import { groqChatCompletion, groqTranscribeAudio } from './groq.js';
import { requireAuth, requireCapability } from './authMiddleware.js';
import { registerAuthRoutes } from './teamRoutes.js';
import { registerClientRoutes } from './clientRoutes.js';
import { registerJobRoutes } from './jobRoutes.js';
import { runDueSchedules } from './sourcingEngine.js';
import { runPlaywrightSourcing, type SourcingRequest } from './sourcer.js';

/** Treats empty values and `YOUR_…` placeholders as unset. */
const env = (key: string): string | undefined => {
  const v = process.env[key]?.trim();
  return v && !v.startsWith('YOUR_') ? v : undefined;
};

const PORT = Number(process.env.PORT) || 8001;
const GROQ_API_KEY = env('GROQ_API_KEY');
const SUPABASE_URL = env('SUPABASE_URL');
const SUPABASE_KEY = env('SUPABASE_SERVICE_ROLE_KEY');

const supabase: SupabaseClient | null =
  SUPABASE_URL && SUPABASE_KEY && URL.canParse(SUPABASE_URL) ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

const STAGES = ['Sourced', 'AI Voice Screen', 'Submitted to Client', 'Client Interview', 'Offer', 'Hired'] as const;

interface ParsedCommand {
  action: 'source_candidates' | 'assign_client' | 'move_stage' | 'unknown';
  params: Record<string, string | number>;
  response: string;
}

/** Regex parser used when no Groq key is configured, and as a fallback if Groq fails. */
function parseLocally(text: string): ParsedCommand {
  const t = text.trim();
  let m = /source\s+(\d+)\s+(.+?)(?:\s+with\s+(.+?))?(?:\s+in\s+(.+))?$/i.exec(t);
  if (m) {
    const [, count, role, skills, location] = m;
    const params: Record<string, string | number> = { count: Number(count), role: role.trim() };
    if (skills) params.skills = skills.trim();
    if (location) params.location = location.trim();
    return {
      action: 'source_candidates',
      params,
      response: `Sourcing ${count} ${role.trim()}${skills ? ` with ${skills.trim()}` : ''}${location ? ` in ${location.trim()}` : ''}.`,
    };
  }
  m = /assign\s+(.+?)\s+to\s+(.+)$/i.exec(t);
  if (m) {
    return { action: 'assign_client', params: { candidate: m[1], client: m[2] }, response: `Assigning ${m[1]} to ${m[2]}.` };
  }
  m = /move\s+(.+?)\s+to\s+(.+)$/i.exec(t);
  if (m) {
    const stage = STAGES.find((s) => s.toLowerCase() === m![2].trim().toLowerCase());
    if (stage) return { action: 'move_stage', params: { candidate: m[1], stage }, response: `Moving ${m[1]} to ${stage}.` };
  }
  return { action: 'unknown', params: {}, response: `I couldn't map "${t}" to an action yet.` };
}

async function parseWithGroq(text: string): Promise<ParsedCommand> {
  const content = await groqChatCompletion({
      messages: [
        {
          role: 'system',
          content:
            'You parse recruiter commands for a recruitment CRM. Reply with JSON only: ' +
            '{"action": "source_candidates" | "assign_client" | "move_stage" | "unknown", "params": object, "response": string}. ' +
            `Valid stages: ${STAGES.join(', ')}. "response" is one short spoken confirmation sentence.`,
        },
        { role: 'user', content: text },
      ],
  });
  return JSON.parse(content) as ParsedCommand;
}

/** Coerces regex- or Groq-parsed params into a SourcingRequest. */
function toSourcingRequest(params: Record<string, unknown>): SourcingRequest {
  const skills = params.skills;
  return {
    role: String(params.role ?? params.title ?? 'Software Engineer'),
    skills: Array.isArray(skills)
      ? skills.map(String)
      : typeof skills === 'string'
        ? skills.split(/,|\band\b|&/i).map((s) => s.trim()).filter(Boolean)
        : [],
    location: typeof params.location === 'string' ? params.location : undefined,
    count: Number(params.count ?? 5) || 5,
  };
}

/** One sourcing run at a time: each run drives a real browser against public sites. */
let sourcingRun: Promise<unknown> | null = null;

function startSourcing(request: SourcingRequest, organizationId: string): boolean {
  if (sourcingRun) return false;
  sourcingRun = runPlaywrightSourcing(request, { supabase, groqApiKey: GROQ_API_KEY, organizationId })
    .then((r) =>
      console.log(
        `[sourcer] ${r.request.role}: raw=${r.raw_count} kept=${r.candidates.length} saved=${r.saved} enrichment=${r.enrichment}`,
        JSON.stringify(r.sources),
        r.save_error ? `save_error=${r.save_error}` : '',
      ),
    )
    .catch((e) => console.error('[sourcer] run failed:', e))
    .finally(() => {
      sourcingRun = null;
    });
  return true;
}

async function handleCommand(text: string, channel: 'text' | 'voice', organizationId: string) {
  let parsed: ParsedCommand;
  let engine = 'local';
  if (GROQ_API_KEY) {
    try {
      parsed = await parseWithGroq(text);
      engine = 'groq';
    } catch (e) {
      console.warn('Groq parse failed, using local parser:', e);
      parsed = parseLocally(text);
    }
  } else {
    parsed = parseLocally(text);
  }
  if (parsed.action === 'source_candidates') {
    parsed.response = startSourcing(toSourcingRequest(parsed.params), organizationId)
      ? `${parsed.response} Searching GitHub, LinkedIn and Stack Overflow now; results will land in the talent pool.`
      : 'A sourcing run is already in progress. Try again when it finishes.';
  }
  if (supabase) {
    const { error } = await supabase
      .from('command_logs')
      .insert({ organization_id: organizationId, channel, input: text, action: parsed.action, response: parsed.response });
    if (error) console.warn('command_logs insert failed:', error.message);
  }
  return { ...parsed, transcript: text, engine };
}

const app = express();
const ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  ...(process.env.FRONTEND_URL ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean),
];
app.use(cors({ origin: (origin, cb) => cb(null, !origin || ALLOWED_ORIGINS.includes(origin)) }));
app.use(express.json({ limit: '1mb' }));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

const RESUME_BUCKET = 'resumes';
let bucketReady = false;

/** Creates the private `resumes` bucket on first use. */
async function ensureResumeBucket(sb: SupabaseClient) {
  if (bucketReady) return;
  const { data } = await sb.storage.getBucket(RESUME_BUCKET);
  if (!data) {
    const { error } = await sb.storage.createBucket(RESUME_BUCKET, { public: false });
    if (error && !/already exists/i.test(error.message)) throw new ResumeError(`Creating resumes bucket failed: ${error.message}`, 500);
  }
  bucketReady = true;
}

/** Uploads the original PDF and returns its storage path. */
async function storeResumePdf(sb: SupabaseClient, organizationId: string, fileName: string, buffer: Buffer): Promise<string> {
  await ensureResumeBucket(sb);
  const safe = (fileName || 'resume.pdf').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-120) || 'resume.pdf';
  const path = `${organizationId}/${Date.now()}-${safe}`;
  const { error } = await sb.storage.from(RESUME_BUCKET).upload(path, buffer, { contentType: 'application/pdf', upsert: false });
  if (error) throw new ResumeError(`Storing resume PDF failed: ${error.message}`, 500);
  return path;
}

const auth = requireAuth(supabase);
const recruiting = requireCapability('canAccessRecruitingWorkspace');
registerAuthRoutes(app, supabase);
registerClientRoutes(app, supabase);
registerJobRoutes(app, supabase);

app.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'recrupilot-worker', groq: Boolean(GROQ_API_KEY), supabase: Boolean(supabase) });
});

/** Runs a sourcing job and waits for the full result (GitHub + X-ray, enrichment, upsert). */
app.post('/api/source', auth, recruiting, async (req: Request, res: Response) => {
  if (sourcingRun) {
    res.status(409).json({ error: 'A sourcing run is already in progress.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (!body.role && !body.skills) {
    res.status(400).json({ error: 'Body needs "role" and/or "skills" (plus optional "location", "count").' });
    return;
  }
  const run = runPlaywrightSourcing(toSourcingRequest(body), { supabase, groqApiKey: GROQ_API_KEY, organizationId: req.auth!.organizationId });
  sourcingRun = run;
  try {
    res.json(await run);
  } catch (e) {
    res.status(500).json({ error: e instanceof Error ? e.message : 'Sourcing failed' });
  } finally {
    sourcingRun = null;
  }
});

app.post('/api/command/text', auth, recruiting, async (req: Request, res: Response) => {
  const text = String(req.body?.text ?? req.body?.command ?? '').trim();
  if (!text) {
    res.status(400).json({ error: 'Body must include "text".' });
    return;
  }
  try {
    res.json(await handleCommand(text, 'text', req.auth!.organizationId));
  } catch (e) {
    res.status(500).json({ error: e instanceof Error ? e.message : 'Command failed' });
  }
});

app.post('/api/command/voice', auth, recruiting, upload.single('audio'), async (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: 'Multipart field "audio" is required.' });
    return;
  }
  if (!GROQ_API_KEY) {
    res.status(503).json({ error: 'Voice commands need GROQ_API_KEY in apps/worker/.env.' });
    return;
  }
  try {
    const text = await groqTranscribeAudio(req.file);
    res.json(await handleCommand(text, 'voice', req.auth!.organizationId));
  } catch (e) {
    res.status(502).json({ error: e instanceof Error ? e.message : 'Voice command failed' });
  }
});

/** Parses an uploaded resume PDF with Groq, optionally scores it against a job order, and upserts the candidate. */
app.post('/api/candidates/upload-resume', auth, recruiting, upload.single('resume'), async (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: 'Multipart field "resume" (PDF) is required.' });
    return;
  }
  if (!GROQ_API_KEY || !supabase) {
    res.status(503).json({ error: 'Resume parsing needs GROQ_API_KEY and Supabase credentials in apps/worker/.env.' });
    return;
  }
  try {
    const jobOrderId = typeof req.body?.jobOrderId === 'string' ? req.body.jobOrderId.trim() : '';
    const text = await extractPdfText(req.file.buffer);
    if (text.length < 30) throw new ResumeError('No readable text found in this PDF (scanned image resumes are not supported).', 422);
    const parsed = await parseResume(text);

    let match: MatchAnalysis | null = null;
    if (jobOrderId) {
      const { data: job, error } = await supabase.from('job_orders').select('id, title, location').eq('id', jobOrderId).eq('organization_id', req.auth!.organizationId).maybeSingle();
      if (error) throw new ResumeError(`Job order lookup failed: ${error.message}`, 500);
      if (!job) throw new ResumeError('Job order not found.', 404);
      match = await scoreMatch(parsed, job);
    }
    const resumeUrl = await storeResumePdf(supabase, req.auth!.organizationId, req.file.originalname, req.file.buffer);
    const candidate = await saveResumeCandidate(supabase, req.auth!.organizationId, parsed, text, match, resumeUrl);
    res.json({ candidate, match });
  } catch (e) {
    const status = e instanceof ResumeError ? e.status : 500;
    res.status(status).json({ error: e instanceof Error ? e.message : 'Resume upload failed' });
  }
});

/** Downloads a candidate's original resume PDF, or a .txt of the parsed text for older records. */
app.get('/api/candidates/:id/resume', auth, recruiting, async (req: Request, res: Response) => {
  if (!supabase) {
    res.status(503).json({ error: 'Resume download needs Supabase credentials in apps/worker/.env.' });
    return;
  }
  try {
    const { data: c, error } = await supabase
      .from('candidates')
      .select('full_name, resume_url, resume_text')
      .eq('id', req.params.id)
      .eq('organization_id', req.auth!.organizationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!c) {
      res.status(404).json({ error: 'Candidate not found.' });
      return;
    }
    const base = String(c.full_name ?? 'resume').replace(/[^A-Za-z0-9._-]+/g, '_') || 'resume';
    if (c.resume_url) {
      const { data: blob, error: dlErr } = await supabase.storage.from(RESUME_BUCKET).download(String(c.resume_url));
      if (!dlErr && blob) {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${base}_resume.pdf"`);
        res.send(Buffer.from(await blob.arrayBuffer()));
        return;
      }
      if (!c.resume_text) throw new Error(dlErr?.message ?? 'Stored resume file is missing.');
    }
    if (c.resume_text) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${base}_resume.txt"`);
      res.send(String(c.resume_text));
      return;
    }
    res.status(404).json({ error: 'No resume on file for this candidate.' });
  } catch (e) {
    res.status(500).json({ error: e instanceof Error ? e.message : 'Resume download failed' });
  }
});

/** Transcribes one recorded interview answer with Groq Whisper. */
app.post('/api/screening/transcribe', auth, recruiting, upload.single('audio'), async (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: 'Multipart field "audio" is required.' });
    return;
  }
  if (!GROQ_API_KEY) {
    res.status(503).json({ error: 'Transcription needs GROQ_API_KEY in apps/worker/.env. Type the answer instead.' });
    return;
  }
  try {
    res.json({ transcript: await transcribeAudio(req.file) });
  } catch (e) {
    res.status(e instanceof ScreeningError ? e.status : 502).json({ error: e instanceof Error ? e.message : 'Transcription failed' });
  }
});

/** Grades a finished screening against the recruiter's expected answers and stores the session. */
app.post('/api/screening/evaluate', auth, recruiting, async (req: Request, res: Response) => {
  const { candidateId, jobOrderId, templateId, qaPairs } = (req.body ?? {}) as Record<string, unknown>;
  if (typeof candidateId !== 'string' || !candidateId || !Array.isArray(qaPairs) || qaPairs.length === 0) {
    res.status(400).json({ error: 'Body needs "candidateId" and a non-empty "qaPairs" array.' });
    return;
  }
  if (!GROQ_API_KEY) {
    res.status(503).json({ error: 'Grading needs GROQ_API_KEY in apps/worker/.env.' });
    return;
  }
  const pairs: QaPair[] = (qaPairs as Record<string, unknown>[]).map((p) => ({
    question: String(p.question ?? ''),
    expected_answer: String(p.expected_answer ?? ''),
    candidate_answer: String(p.candidate_answer ?? ''),
    weight: Math.max(0, Number(p.weight) || 1),
  }));
  try {
    let role = 'the role';
    const jobId = typeof jobOrderId === 'string' && jobOrderId ? jobOrderId : null;
    if (supabase && jobId) {
      const { data } = await supabase.from('job_orders').select('title').eq('id', jobId).eq('organization_id', req.auth!.organizationId).maybeSingle();
      if (data?.title) role = String(data.title);
    }
    const result = await gradeScreening(role, pairs);
    let saved: { session: unknown; stageUpdated: boolean } | null = null;
    let saveError: string | undefined;
    if (supabase) {
      try {
        saved = await saveSession(supabase, { organizationId: req.auth!.organizationId, candidateId, jobOrderId: jobId, templateId: typeof templateId === 'string' && templateId ? templateId : null }, result);
      } catch (e) {
        saveError = e instanceof Error ? e.message : 'Saving failed';
      }
    }
    res.json({ ...result, session: saved?.session ?? null, stage_updated: saved?.stageUpdated ?? false, save_error: saveError });
  } catch (e) {
    res.status(e instanceof ScreeningError ? e.status : 500).json({ error: e instanceof Error ? e.message : 'Evaluation failed' });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`RecruPilot worker on http://localhost:${PORT} (groq: ${Boolean(GROQ_API_KEY)}, supabase: ${Boolean(supabase)})`);
});

// Scheduled AI sourcing: check for due schedules every 5 minutes (POST /api/sourcing/run-due does the same on demand).
if (supabase && GROQ_API_KEY) {
  let ticking = false;
  setInterval(() => {
    if (ticking) return;
    ticking = true;
    runDueSchedules(supabase)
      .catch((e) => console.error('Scheduled sourcing tick failed:', e))
      .finally(() => {
        ticking = false;
      });
  }, 5 * 60 * 1000).unref();
}
