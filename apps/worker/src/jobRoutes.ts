import { timingSafeEqual } from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import multer from 'multer';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireAuth, requireCapability } from './authMiddleware.js';
import { extractPdfText } from './resume.js';
import {
  ALL_SOURCING_PLATFORMS,
  ensureBucket,
  JD_STORAGE_BUCKET,
  missingJobFields,
  normalizeCriteria,
  runDueSchedules,
  runJobSourcing,
  SCHEDULE_FREQUENCIES,
  SourcingError,
  type JobRow,
  type ScheduleFrequency,
} from './sourcingEngine.js';

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const JD_EXT = /\.(pdf|docx?|txt)$/i;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Multipart fields arrive as strings; arrays / objects may be JSON-encoded. */
function parseJson(v: unknown): unknown {
  if (typeof v !== 'string') return v;
  try {
    return JSON.parse(v);
  } catch {
    return v.includes(',') ? v.split(',').map((s) => s.trim()) : v ? [v] : [];
  }
}

const num = (v: unknown): number | null => {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Text of an uploaded JD: PDFs via pdf-parse, everything else as UTF-8 (rejected when it is clearly binary, e.g. a .docx zip). */
async function extractJdText(file: Express.Multer.File): Promise<string> {
  if (/\.pdf$/i.test(file.originalname) || file.buffer.subarray(0, 5).toString('latin1') === '%PDF-') {
    return extractPdfText(file.buffer).catch(() => '');
  }
  const text = file.buffer.toString('utf8');
  const printable = text.replace(/[^\x09\x0a\x0d\x20-\x7e -￿]/g, '').length;
  return text.length && printable / text.length > 0.95 && !text.startsWith('PK') ? text.trim() : '';
}

export function registerJobRoutes(app: Express, supabase: SupabaseClient | null) {
  const auth = requireAuth(supabase);
  const manageClients = requireCapability('canManageClients');
  const recruiting = requireCapability('canAccessRecruitingWorkspace');
  const db = () => supabase!;
  const fail = (res: Response, e: unknown) => {
    const status = e instanceof HttpError || e instanceof SourcingError ? e.status : 500;
    res.status(status).json({ error: e instanceof Error ? e.message : 'Request failed', ...(e instanceof SourcingError && e.missing.length ? { missing: e.missing } : {}) });
  };

  /** Attaches client name, candidate count, readiness and schedule to job rows. */
  async function decorate(org: string, jobs: Record<string, unknown>[]) {
    if (!jobs.length) return [];
    const ids = jobs.map((j) => String(j.id));
    const [clients, cands, scheds] = await Promise.all([
      db().from('clients').select('id, name').eq('organization_id', org),
      db().from('candidates').select('job_order_id').eq('organization_id', org).in('job_order_id', ids),
      db().from('sourcing_schedules').select('*').eq('organization_id', org).in('job_order_id', ids),
    ]);
    for (const r of [clients, cands, scheds]) if (r.error) throw new Error(r.error.message);
    const names = new Map((clients.data ?? []).map((c) => [String(c.id), String(c.name)]));
    const counts = new Map<string, number>();
    for (const c of cands.data ?? []) counts.set(String(c.job_order_id), (counts.get(String(c.job_order_id)) ?? 0) + 1);
    const schedByJob = new Map((scheds.data ?? []).map((s) => [String(s.job_order_id), s]));
    return jobs.map((j) => ({
      ...j,
      target_criteria: normalizeCriteria(j.target_criteria),
      client_name: names.get(String(j.client_id)) ?? null,
      sourced_candidates_count: counts.get(String(j.id)) ?? 0,
      missing_fields: missingJobFields(j as Partial<JobRow>),
      is_sourcing_ready: missingJobFields(j as Partial<JobRow>).length === 0,
      sourcing_schedule: schedByJob.get(String(j.id)) ?? null,
    }));
  }

  app.get('/api/jobs', auth, async (req: Request, res: Response) => {
    try {
      const org = req.auth!.organizationId;
      const { data, error } = await db().from('job_orders').select('*').eq('organization_id', org).order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      res.json({ jobs: await decorate(org, data ?? []) });
    } catch (e) {
      fail(res, e);
    }
  });

  app.get('/api/clients/:clientId/jobs', auth, async (req: Request, res: Response) => {
    try {
      const org = req.auth!.organizationId;
      const { data, error } = await db().from('job_orders').select('*').eq('organization_id', org).eq('client_id', String(req.params.clientId)).order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      res.json({ jobs: await decorate(org, data ?? []) });
    } catch (e) {
      fail(res, e);
    }
  });

  /** Builds the row patch from JSON or multipart input, storing/parsing an attached JD file. */
  async function jobPatch(req: Request, creating: boolean) {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const org = req.auth!.organizationId;
    const patch: Record<string, unknown> = {};
    if (b.designation !== undefined) patch.designation = str(b.designation) || null;
    if (b.title !== undefined && str(b.title)) patch.title = str(b.title);
    if (b.location !== undefined) patch.location = str(b.location) || null;
    if (b.status !== undefined && str(b.status)) patch.status = str(b.status);
    if (b.min_exp_years !== undefined) patch.min_exp_years = num(b.min_exp_years);
    if (b.max_exp_years !== undefined) patch.max_exp_years = num(b.max_exp_years);
    if (b.salary_budget !== undefined) patch.salary_budget = str(b.salary_budget) || null;
    if (b.target_criteria !== undefined) patch.target_criteria = normalizeCriteria(parseJson(b.target_criteria));
    if (b.jd_text !== undefined) patch.jd_text = str(b.jd_text) || null;
    if (b.sourcing_platforms !== undefined) {
      const picked = (parseJson(b.sourcing_platforms) as unknown[]).map(String).filter((p) => (ALL_SOURCING_PLATFORMS as readonly string[]).includes(p));
      patch.sourcing_platforms = picked;
    } else if (creating) patch.sourcing_platforms = [...ALL_SOURCING_PLATFORMS];

    const min = patch.min_exp_years as number | null | undefined;
    const max = patch.max_exp_years as number | null | undefined;
    if (min != null && max != null && max < min) throw new HttpError(400, 'max_exp_years must be greater than or equal to min_exp_years.');
    if (min != null && min < 0) throw new HttpError(400, 'Experience cannot be negative.');

    const file = req.file;
    if (file) {
      if (!JD_EXT.test(file.originalname)) throw new HttpError(400, 'JD file must be a PDF, DOC, DOCX or TXT.');
      const safe = file.originalname.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-120);
      const path = `${org}/${Date.now()}-${safe}`;
      await ensureBucket(db(), JD_STORAGE_BUCKET);
      const { error } = await db().storage.from(JD_STORAGE_BUCKET).upload(path, file.buffer, { contentType: file.mimetype || 'application/octet-stream', upsert: false });
      if (error) throw new Error(`Storing JD file failed: ${error.message}`);
      patch.jd_storage_path = path;
      patch.jd_file_name = file.originalname;
      const extracted = await extractJdText(file);
      if (extracted) patch.jd_text = extracted.slice(0, 60_000);
    }
    return patch;
  }

  app.post('/api/clients/:clientId/jobs', auth, manageClients, upload.single('jd_file'), async (req: Request, res: Response) => {
    try {
      const org = req.auth!.organizationId;
      const clientId = String(req.params.clientId);
      const { data: client } = await db().from('clients').select('id').eq('id', clientId).eq('organization_id', org).maybeSingle();
      if (!client) throw new HttpError(404, 'Client not found.');
      const patch = await jobPatch(req, true);
      const title = str(patch.title) || str(patch.designation);
      if (!title) throw new HttpError(400, 'designation is required.');
      const { data, error } = await db()
        .from('job_orders')
        .insert({ ...patch, title, status: patch.status ?? 'Open', client_id: clientId, organization_id: org, created_by: req.auth!.userId })
        .select()
        .single();
      if (error) throw new Error(error.message);
      res.status(201).json({ job: (await decorate(org, [data]))[0] });
    } catch (e) {
      fail(res, e);
    }
  });

  app.patch('/api/jobs/:jobId', auth, manageClients, upload.single('jd_file'), async (req: Request, res: Response) => {
    try {
      const org = req.auth!.organizationId;
      const patch = await jobPatch(req, false);
      if (patch.designation && !patch.title) patch.title = patch.designation;
      if (!Object.keys(patch).length) throw new HttpError(400, 'Nothing to update.');
      const { data, error } = await db().from('job_orders').update(patch).eq('id', String(req.params.jobId)).eq('organization_id', org).select().maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new HttpError(404, 'Job order not found.');
      res.json({ job: (await decorate(org, [data]))[0] });
    } catch (e) {
      fail(res, e);
    }
  });

  app.post('/api/jobs/:jobId/source', auth, recruiting, async (req: Request, res: Response) => {
    if (!supabase) {
      res.status(503).json({ error: 'Sourcing needs Supabase credentials in apps/worker/.env.' });
      return;
    }
    try {
      const max = num(req.body?.maxCandidates ?? req.body?.max_candidates);
      const platforms = Array.isArray(req.body?.platforms) ? (req.body.platforms as unknown[]).map(String) : undefined;
      res.json(
        await runJobSourcing({
          supabase,
          organizationId: req.auth!.organizationId,
          jobId: String(req.params.jobId),
          sourcedByUserId: req.auth!.userId,
          maxCandidates: max ?? 5,
          platforms,
        }),
      );
    } catch (e) {
      fail(res, e);
    }
  });

  /* ------------------------------ schedules ------------------------------ */

  app.get('/api/jobs/:jobId/schedule-sourcing', auth, async (req: Request, res: Response) => {
    try {
      const { data, error } = await db().from('sourcing_schedules').select('*').eq('job_order_id', String(req.params.jobId)).eq('organization_id', req.auth!.organizationId).maybeSingle();
      if (error) throw new Error(error.message);
      res.json({ schedule: data ?? null });
    } catch (e) {
      fail(res, e);
    }
  });

  app.post('/api/jobs/:jobId/schedule-sourcing', auth, recruiting, async (req: Request, res: Response) => {
    try {
      const org = req.auth!.organizationId;
      const frequency = str(req.body?.frequency) as ScheduleFrequency;
      if (!(frequency in SCHEDULE_FREQUENCIES)) throw new HttpError(400, `frequency must be one of ${Object.keys(SCHEDULE_FREQUENCIES).join(', ')}.`);
      const perRun = num(req.body?.maxCandidatesPerRun);
      if (perRun != null && (perRun < 1 || perRun > 25)) throw new HttpError(400, 'maxCandidatesPerRun must be between 1 and 25.');
      const { data: job } = await db().from('job_orders').select('*').eq('id', String(req.params.jobId)).eq('organization_id', org).maybeSingle();
      if (!job) throw new HttpError(404, 'Job order not found.');
      const missing = missingJobFields(job as JobRow);
      if (missing.length) throw new HttpError(400, `Job order is missing mandatory fields: ${missing.join(', ')}.`);
      const row = {
        organization_id: org,
        job_order_id: job.id,
        scheduled_by: req.auth!.userId,
        frequency,
        max_candidates_per_run: Math.round(perRun ?? 5),
        is_active: req.body?.isActive === undefined ? true : Boolean(req.body.isActive),
        next_run_at: new Date().toISOString(),
      };
      const { data, error } = await db().from('sourcing_schedules').upsert(row, { onConflict: 'job_order_id' }).select().single();
      if (error) throw new Error(error.message);
      res.json({ schedule: data });
    } catch (e) {
      fail(res, e);
    }
  });

  app.delete('/api/sourcing-schedules/:id', auth, recruiting, async (req: Request, res: Response) => {
    try {
      const { data, error } = await db().from('sourcing_schedules').delete().eq('id', String(req.params.id)).eq('organization_id', req.auth!.organizationId).select('id');
      if (error) throw new Error(error.message);
      if (!data?.length) throw new HttpError(404, 'Schedule not found.');
      res.json({ deleted: true });
    } catch (e) {
      fail(res, e);
    }
  });

  /** Cron entry point: a matching `x-cron-secret` header, or a signed-in Manager / Employee. */
  app.post(
    '/api/sourcing/run-due',
    (req: Request, res: Response, next: NextFunction) => {
      const secret = process.env.CRON_SECRET?.trim();
      const given = req.header('x-cron-secret') ?? '';
      if (secret && !secret.startsWith('YOUR_') && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
        next();
        return;
      }
      auth(req, res, (err?: unknown) => (err ? next(err) : recruiting(req, res, next)));
    },
    async (_req: Request, res: Response) => {
      if (!supabase) {
        res.status(503).json({ error: 'Scheduled sourcing needs Supabase credentials in apps/worker/.env.' });
        return;
      }
      try {
        const runs = await runDueSchedules(supabase);
        res.json({ ran: runs.length, runs });
      } catch (e) {
        fail(res, e);
      }
    },
  );
}
