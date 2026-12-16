import type { Express, Request, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireAuth, requireCapability } from './authMiddleware.js';
import { CANDIDATE_STATUSES, normalizeRole, type CandidateStatus } from './permissions.js';

const CLIENT_STATUSES = ['active', 'prospect', 'inactive'];
const TEXT_FIELDS = ['industry', 'location', 'website', 'contact_name', 'contact_email', 'contact_phone', 'commission_terms', 'notes'] as const;

/** Candidate status -> the Pipeline board stage it implies (statuses before submission leave the stage alone). */
const STAGE_FOR_STATUS: Partial<Record<CandidateStatus, string>> = {
  Screening: 'AI Voice Screen',
  'Submitted to Client': 'Submitted to Client',
  Interviewing: 'Client Interview',
  Offered: 'Offer',
  Joined: 'Hired',
};

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function registerClientRoutes(app: Express, supabase: SupabaseClient | null) {
  const auth = requireAuth(supabase);
  const manageClients = requireCapability('canManageClients');
  const mapToClient = requireCapability('canMapToClient');
  const fail = (res: Response, e: unknown) =>
    res.status(e instanceof HttpError ? e.status : 500).json({ error: e instanceof Error ? e.message : 'Request failed' });
  const db = () => supabase!;

  /** Validates the editable client fields. Returns the row patch, or throws a 400. */
  const clientPatch = (body: Record<string, unknown> | undefined, creating: boolean) => {
    const patch: Record<string, unknown> = {};
    if (body?.name !== undefined || creating) {
      const name = str(body?.name);
      if (!name) throw new HttpError(400, 'Client name is required.');
      patch.name = name;
    }
    for (const f of TEXT_FIELDS) if (body?.[f] !== undefined) patch[f] = str(body[f]) || null;
    if (body?.status !== undefined) {
      const status = str(body.status).toLowerCase();
      if (!CLIENT_STATUSES.includes(status)) throw new HttpError(400, `status must be one of ${CLIENT_STATUSES.join(', ')}.`);
      patch.status = status;
    }
    return patch;
  };

  app.get('/api/clients', auth, async (req: Request, res: Response) => {
    try {
      const org = req.auth!.organizationId;
      const [clients, jobs, cands] = await Promise.all([
        db().from('clients').select('*').eq('organization_id', org).order('name'),
        db().from('job_orders').select('client_id, status').eq('organization_id', org),
        db().from('candidates').select('client_id').eq('organization_id', org).not('client_id', 'is', null),
      ]);
      for (const r of [clients, jobs, cands]) if (r.error) throw new Error(r.error.message);
      const openJobs = new Map<string, number>();
      for (const j of jobs.data ?? []) {
        if (String(j.status).toLowerCase() !== 'closed') openJobs.set(String(j.client_id), (openJobs.get(String(j.client_id)) ?? 0) + 1);
      }
      const mapped = new Map<string, number>();
      for (const c of cands.data ?? []) mapped.set(String(c.client_id), (mapped.get(String(c.client_id)) ?? 0) + 1);
      res.json({
        clients: (clients.data ?? []).map((c) => ({
          ...c,
          open_job_orders: openJobs.get(String(c.id)) ?? 0,
          mapped_candidates: mapped.get(String(c.id)) ?? 0,
        })),
      });
    } catch (e) {
      fail(res, e);
    }
  });

  app.post('/api/clients', auth, manageClients, async (req: Request, res: Response) => {
    try {
      const row = { ...clientPatch(req.body, true), organization_id: req.auth!.organizationId };
      const { data, error } = await db().from('clients').insert(row).select().single();
      if (error) throw new Error(error.message);
      res.status(201).json({ client: { ...data, open_job_orders: 0, mapped_candidates: 0 } });
    } catch (e) {
      fail(res, e);
    }
  });

  app.patch('/api/clients/:id', auth, manageClients, async (req: Request, res: Response) => {
    try {
      const patch = clientPatch(req.body, false);
      if (!Object.keys(patch).length) throw new HttpError(400, 'Nothing to update.');
      const { data, error } = await db()
        .from('clients')
        .update(patch)
        .eq('id', String(req.params.id))
        .eq('organization_id', req.auth!.organizationId)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new HttpError(404, 'Client not found.');
      res.json({ client: data });
    } catch (e) {
      fail(res, e);
    }
  });

  app.post('/api/candidates/:id/map', auth, mapToClient, async (req: Request, res: Response) => {
    try {
      const org = req.auth!.organizationId;
      const role = normalizeRole(req.auth!.role);
      const candidateId = String(req.params.id);
      const clientId = str(req.body?.client_id);
      const jobOrderId = str(req.body?.job_order_id) || null;
      const requestedRecruiter = str(req.body?.assigned_recruiter_id) || null;
      const status = str(req.body?.status);
      const notes = str(req.body?.notes) || null;
      if (!isUuid(clientId)) throw new HttpError(400, 'client_id is required.');
      if (jobOrderId && !isUuid(jobOrderId)) throw new HttpError(400, 'job_order_id is invalid.');
      if (requestedRecruiter && !isUuid(requestedRecruiter)) throw new HttpError(400, 'assigned_recruiter_id is invalid.');
      if (status && !(CANDIDATE_STATUSES as readonly string[]).includes(status)) {
        throw new HttpError(400, `status must be one of ${CANDIDATE_STATUSES.join(', ')}.`);
      }

      const { data: cand, error: cErr } = await db()
        .from('candidates')
        .select('id, status, assigned_recruiter_id')
        .eq('id', candidateId)
        .eq('organization_id', org)
        .maybeSingle();
      if (cErr) throw new Error(cErr.message);
      if (!cand) throw new HttpError(404, 'Candidate not found.');

      const { data: client } = await db().from('clients').select('id').eq('id', clientId).eq('organization_id', org).maybeSingle();
      if (!client) throw new HttpError(404, 'Client not found.');
      if (jobOrderId) {
        const { data: job } = await db().from('job_orders').select('id').eq('id', jobOrderId).eq('client_id', clientId).eq('organization_id', org).maybeSingle();
        if (!job) throw new HttpError(404, 'Job order not found for this client.');
      }

      // Only an HR Manager may assign or reassign to anyone; a recruiter keeps an existing owner or becomes the owner.
      let recruiterId: string | null = cand.assigned_recruiter_id ? String(cand.assigned_recruiter_id) : null;
      if (role === 'hr_manager') {
        if (requestedRecruiter) recruiterId = requestedRecruiter;
      } else {
        if (requestedRecruiter && requestedRecruiter !== req.auth!.userId) {
          throw new HttpError(403, 'Only an HR Manager can assign a candidate to another recruiter.');
        }
        recruiterId = recruiterId ?? req.auth!.userId;
      }
      if (recruiterId) {
        const { data: rec } = await db().from('team_members').select('id').eq('id', recruiterId).eq('organization_id', org).eq('is_active', true).maybeSingle();
        if (!rec) throw new HttpError(404, 'Recruiter not found in your organization.');
      }

      const newStatus = (status || String(cand.status ?? 'New')) as CandidateStatus;
      const { data: updated, error: uErr } = await db()
        .from('candidates')
        .update({ client_id: clientId, match_job_order_id: jobOrderId, assigned_recruiter_id: recruiterId, status: newStatus })
        .eq('id', candidateId)
        .eq('organization_id', org)
        .select()
        .single();
      if (uErr) throw new Error(uErr.message);

      // Upsert by (candidate, client) so the mapping shows on the Pipeline board; stage only moves for stage-implying statuses.
      const stage = STAGE_FOR_STATUS[newStatus];
      const { data: existing } = await db().from('client_submissions').select('id, notes').eq('candidate_id', candidateId).eq('client_id', clientId).maybeSingle();
      const base = { organization_id: org, candidate_id: candidateId, client_id: clientId, job_order_id: jobOrderId, recruiter_id: recruiterId, status: newStatus };
      const { data: submission, error: sErr } = existing
        ? await db()
            .from('client_submissions')
            .update({ ...base, ...(stage ? { stage } : {}), notes: notes ?? existing.notes })
            .eq('id', existing.id)
            .select()
            .single()
        : await db().from('client_submissions').insert({ ...base, stage: stage ?? 'Sourced', notes }).select().single();
      if (sErr) throw new Error(sErr.message);

      res.json({ candidate: updated, submission });
    } catch (e) {
      fail(res, e);
    }
  });
}
