import { randomBytes, randomInt } from 'node:crypto';
import type { Express, Request, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireAuth, requireCapability } from './authMiddleware.js';
import { APP_ROLES, ROLE_LABELS, normalizeRole, roleForDesignation } from './permissions.js';

const INVITE_ROLES: string[] = APP_ROLES;
const ALNUM = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 12 chars: `Rp#` + 9 random alphanumerics (always has upper, lower and digit-capable charset). */
export function generateTempPassword(): string {
  let tail = '';
  for (let i = 0; i < 9; i++) tail += ALNUM[randomInt(ALNUM.length)];
  return `Rp#${tail}`;
}

const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'agency';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Sends the welcome email through Resend. Returns false (never throws) when it is unconfigured or fails. */
async function sendWelcomeEmail(opts: { to: string; fullName: string; agency: string; tempPassword: string }): Promise<boolean> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key || key.startsWith('YOUR_')) return false;
  const loginUrl = (process.env.FRONTEND_URL ?? '').split(',')[0]?.trim() || 'http://localhost:5173';
  const html = `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto;padding:24px;color:#0f172a">
  <h2 style="margin:0 0 12px">Welcome to RecruPilot</h2>
  <p>Hi ${escapeHtml(opts.fullName)}, you have been invited to join <b>${escapeHtml(opts.agency)}</b>.</p>
  <table style="border-collapse:collapse;margin:16px 0">
    <tr><td style="padding:4px 12px 4px 0;color:#64748b">Login</td><td><a href="${escapeHtml(loginUrl)}">${escapeHtml(loginUrl)}</a></td></tr>
    <tr><td style="padding:4px 12px 4px 0;color:#64748b">Email</td><td>${escapeHtml(opts.to)}</td></tr>
    <tr><td style="padding:4px 12px 4px 0;color:#64748b">Temporary password</td><td><code style="background:#f1f5f9;padding:2px 6px;border-radius:4px">${escapeHtml(opts.tempPassword)}</code></td></tr>
  </table>
  <p style="color:#64748b;font-size:13px">You will be asked to choose a new password the first time you sign in.</p></div>`;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || 'RecruPilot <onboarding@resend.dev>',
        to: [opts.to],
        subject: `You're invited to ${opts.agency} on RecruPilot`,
        html,
      }),
    });
    if (!res.ok) console.warn('[resend] send failed:', res.status, await res.text().catch(() => ''));
    return res.ok;
  } catch (e) {
    console.warn('[resend] send failed:', e);
    return false;
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export function registerAuthRoutes(app: Express, supabase: SupabaseClient | null) {
  const auth = requireAuth(supabase);
  const manageEmployees = requireCapability('canManageEmployees');
  const noDb = (res: Response) => res.status(503).json({ error: 'Auth needs Supabase credentials in apps/worker/.env.' });
  const fail = (res: Response, e: unknown, status = 500) =>
    res.status(status).json({ error: e instanceof Error ? e.message : 'Request failed' });

  /** Public self-serve onboarding: new organization + its first Admin. */
  app.post('/api/auth/register-workspace', async (req: Request, res: Response) => {
    if (!supabase) return noDb(res);
    const agencyName = str(req.body?.agencyName);
    const fullName = str(req.body?.fullName);
    const email = str(req.body?.email).toLowerCase();
    const rawPassword = typeof req.body?.password === 'string' ? (req.body.password as string) : '';
    if (!agencyName || !fullName || !EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'agencyName, fullName and a valid email are required.' });
      return;
    }
    if (rawPassword.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }
    let orgId: string | null = null;
    try {
      const { data: org, error: orgErr } = await supabase
        .from('organizations')
        .insert({ name: agencyName, slug: `${slugify(agencyName)}-${randomBytes(3).toString('hex')}` })
        .select('id')
        .single();
      if (orgErr) throw new Error(orgErr.message);
      orgId = String(org.id);

      const { data: created, error: userErr } = await supabase.auth.admin.createUser({ email, password: rawPassword, email_confirm: true });
      if (userErr || !created.user) {
        await supabase.from('organizations').delete().eq('id', orgId);
        res.status(/already|registered|exists/i.test(userErr?.message ?? '') ? 409 : 400).json({ error: userErr?.message ?? 'Could not create user.' });
        return;
      }
      const { count } = await supabase.from('team_members').select('id', { count: 'exact', head: true }).eq('is_super_admin', true);
      const { error: memErr } = await supabase.from('team_members').insert({
        id: created.user.id,
        organization_id: orgId,
        email,
        full_name: fullName,
        role: 'hr_admin',
        must_reset_password: false,
        is_active: true,
        is_super_admin: (count ?? 0) === 0,
      });
      if (memErr) {
        await supabase.auth.admin.deleteUser(created.user.id);
        await supabase.from('organizations').delete().eq('id', orgId);
        throw new Error(memErr.message);
      }
      res.status(201).json({ organizationId: orgId, userId: created.user.id });
    } catch (e) {
      fail(res, e);
    }
  });

  /** Sets a new password for the signed-in user and clears the forced-reset flag. */
  app.post('/api/auth/complete-password-reset', auth, async (req: Request, res: Response) => {
    const newPassword = typeof req.body?.newPassword === 'string' ? (req.body.newPassword as string) : '';
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }
    try {
      const { error } = await supabase!.auth.admin.updateUserById(req.auth!.userId, { password: newPassword });
      if (error) throw new Error(error.message);
      const { error: upErr } = await supabase!.from('team_members').update({ must_reset_password: false }).eq('id', req.auth!.userId);
      if (upErr) throw new Error(upErr.message);
      res.json({ ok: true });
    } catch (e) {
      fail(res, e);
    }
  });

  const orgName = async (id: string) => {
    const { data } = await supabase!.from('organizations').select('name').eq('id', id).maybeSingle();
    return String(data?.name ?? 'your agency');
  };

  const APP_SETS = [['pulsepilot'], ['recrupilot'], ['pulsepilot', 'recrupilot']];
  /** Validates an allowed_apps array; returns the canonical set or null when invalid. */
  const parseApps = (v: unknown): string[] | null => {
    if (!Array.isArray(v)) return null;
    const set = new Set(v.map(String));
    return APP_SETS.find((s) => s.length === set.size && s.every((a) => set.has(a))) ?? null;
  };

  const TEAM_COLS = 'id, full_name, email, role, designation, phone, location, bio, is_active, allowed_apps, created_at';

  /** Directory: every member of the caller's organization. */
  app.get('/api/team', auth, async (req: Request, res: Response) => {
    try {
      const { data, error } = await supabase!
        .from('team_members')
        .select(TEAM_COLS)
        .eq('organization_id', req.auth!.organizationId)
        .order('created_at', { ascending: true });
      if (error) throw new Error(error.message);
      res.json({ members: data ?? [] });
    } catch (e) {
      fail(res, e);
    }
  });

  /** Self-service profile update: only the safe fields, plus an optional password change. */
  app.patch('/api/profile/me', auth, async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const forbidden = ['role', 'designation', 'organization_id', 'is_active'].filter((k) => body[k] !== undefined);
    if (forbidden.length) {
      res.status(403).json({ error: `You can't change ${forbidden.join(', ')} yourself.` });
      return;
    }
    const patch: Record<string, unknown> = {};
    if (body.full_name !== undefined) {
      const n = str(body.full_name);
      if (!n) {
        res.status(400).json({ error: 'Full name cannot be empty.' });
        return;
      }
      patch.full_name = n.slice(0, 120);
    }
    if (body.phone !== undefined) patch.phone = str(body.phone).slice(0, 40) || null;
    if (body.location !== undefined) patch.location = str(body.location).slice(0, 120) || null;
    if (body.bio !== undefined) patch.bio = str(body.bio).slice(0, 1000) || null;

    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    if (newPassword) {
      if (newPassword.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }
      if (!currentPassword) {
        res.status(400).json({ error: 'Enter your current password to set a new one.' });
        return;
      }
    }
    if (!Object.keys(patch).length && !newPassword) {
      res.status(400).json({ error: 'Nothing to update.' });
      return;
    }
    try {
      if (newPassword) {
        // Verify the current password on a throwaway client so the shared service client keeps no session.
        const { createClient } = await import('@supabase/supabase-js');
        const verifier = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { error: pwErr } = await verifier.auth.signInWithPassword({ email: req.auth!.email, password: currentPassword });
        if (pwErr) {
          res.status(400).json({ error: 'Current password is incorrect.' });
          return;
        }
        const { error: updErr } = await supabase!.auth.admin.updateUserById(req.auth!.userId, { password: newPassword });
        if (updErr) throw new Error(updErr.message);
        patch.must_reset_password = false;
      }
      const { data, error } = await supabase!.from('team_members').update(patch).eq('id', req.auth!.userId).select('*').single();
      if (error) throw new Error(error.message);
      res.json({ member: data, passwordChanged: Boolean(newPassword) });
    } catch (e) {
      fail(res, e);
    }
  });

  app.post('/api/team/invite', auth, manageEmployees, async (req: Request, res: Response) => {
    const fullName = str(req.body?.fullName);
    const email = str(req.body?.email).toLowerCase();
    const presetRole = roleForDesignation(str(req.body?.designation));
    let role = str(req.body?.role) || presetRole || 'recruiter';
    if (presetRole === 'hr_manager') role = 'hr_manager';
    if (!fullName || !EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'fullName and a valid email are required.' });
      return;
    }
    if (!INVITE_ROLES.includes(role)) {
      res.status(400).json({ error: `role must be one of ${INVITE_ROLES.join(', ')}.` });
      return;
    }
    const allowedApps = req.body?.allowed_apps === undefined ? ['pulsepilot'] : parseApps(req.body.allowed_apps);
    if (!allowedApps) {
      res.status(400).json({ error: 'allowed_apps must be ["pulsepilot"], ["recrupilot"] or both.' });
      return;
    }
    try {
      const tempPassword = generateTempPassword();
      const { data: created, error: userErr } = await supabase!.auth.admin.createUser({ email, password: tempPassword, email_confirm: true });
      if (userErr || !created.user) {
        res.status(/already|registered|exists/i.test(userErr?.message ?? '') ? 409 : 400).json({ error: userErr?.message ?? 'Could not create user.' });
        return;
      }
      const { data: member, error: memErr } = await supabase!
        .from('team_members')
        .insert({ id: created.user.id, organization_id: req.auth!.organizationId, email, full_name: fullName, role, designation: str(req.body?.designation).slice(0, 80) || ROLE_LABELS[role as keyof typeof ROLE_LABELS], must_reset_password: true, is_active: true, allowed_apps: allowedApps })
        .select()
        .single();
      if (memErr) {
        await supabase!.auth.admin.deleteUser(created.user.id);
        throw new Error(memErr.message);
      }
      const emailSent = await sendWelcomeEmail({ to: email, fullName, agency: await orgName(req.auth!.organizationId), tempPassword });
      res.status(201).json({ member, tempPassword, emailSent });
    } catch (e) {
      fail(res, e);
    }
  });

  /** Loads a member of the caller's own organization, or sends 404. */
  const ownMember = async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const { data, error } = await supabase!.from('team_members').select('*').eq('id', id).eq('organization_id', req.auth!.organizationId).maybeSingle();
    if (error) {
      fail(res, error);
      return null;
    }
    if (!data) {
      res.status(404).json({ error: 'Team member not found.' });
      return null;
    }
    return data as Record<string, unknown>;
  };

  app.patch('/api/team/:id', auth, manageEmployees, async (req: Request, res: Response) => {
    const patch: Record<string, unknown> = {};
    if (req.body?.role !== undefined) {
      const role = str(req.body.role);
      if (!INVITE_ROLES.includes(role)) {
        res.status(400).json({ error: `role must be one of ${INVITE_ROLES.join(', ')}.` });
        return;
      }
      patch.role = role;
    }
    if (req.body?.designation !== undefined) {
      const d = str(req.body.designation).slice(0, 80);
      patch.designation = d || null;
      const preset = roleForDesignation(d);
      if (preset === 'hr_manager') patch.role = 'hr_manager';
      else if (preset === 'recruiter' && patch.role === undefined) patch.role = 'recruiter';
    }
    if (req.body?.is_active !== undefined) {
      if (typeof req.body.is_active !== 'boolean') {
        res.status(400).json({ error: 'is_active must be a boolean.' });
        return;
      }
      patch.is_active = req.body.is_active;
    }
    if (req.body?.allowed_apps !== undefined) {
      const apps = parseApps(req.body.allowed_apps);
      if (!apps) {
        res.status(400).json({ error: 'allowed_apps must be ["pulsepilot"], ["recrupilot"] or both.' });
        return;
      }
      patch.allowed_apps = apps;
    }
    if (!Object.keys(patch).length) {
      res.status(400).json({ error: 'Nothing to update: send "role", "designation", "allowed_apps" and/or "is_active".' });
      return;
    }
    if (String(req.params.id) === req.auth!.userId && (patch.is_active === false || (patch.role !== undefined && patch.role !== normalizeRole(req.auth!.role)))) {
      res.status(400).json({ error: "You can't deactivate or change the role of your own account." });
      return;
    }
    try {
      if (!(await ownMember(req, res))) return;
      const { data, error } = await supabase!
        .from('team_members')
        .update(patch)
        .eq('id', String(req.params.id))
        .eq('organization_id', req.auth!.organizationId)
        .select()
        .single();
      if (error) throw new Error(error.message);
      res.json({ member: data });
    } catch (e) {
      fail(res, e);
    }
  });

  app.post('/api/team/:id/reset-temp-password', auth, manageEmployees, async (req: Request, res: Response) => {
    try {
      const m = await ownMember(req, res);
      if (!m) return;
      const tempPassword = generateTempPassword();
      const { error } = await supabase!.auth.admin.updateUserById(String(m.id), { password: tempPassword });
      if (error) throw new Error(error.message);
      const { error: upErr } = await supabase!.from('team_members').update({ must_reset_password: true }).eq('id', String(m.id));
      if (upErr) throw new Error(upErr.message);
      const emailSent = await sendWelcomeEmail({
        to: String(m.email),
        fullName: String(m.full_name),
        agency: await orgName(req.auth!.organizationId),
        tempPassword,
      });
      res.json({ tempPassword, emailSent });
    } catch (e) {
      fail(res, e);
    }
  });
}
