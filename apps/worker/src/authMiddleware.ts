import type { NextFunction, Request, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { permissionsFor, type Permissions } from './permissions.js';

export interface AuthContext {
  userId: string;
  email: string;
  organizationId: string;
  role: string;
  isSuperAdmin: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

/** Verifies the Bearer JWT, loads the caller's team_members row and attaches `req.auth`. */
export function requireAuth(supabase: SupabaseClient | null) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!supabase) {
      res.status(503).json({ error: 'Auth needs Supabase credentials in apps/worker/.env.' });
      return;
    }
    const token = /^Bearer\s+(.+)$/i.exec(req.header('authorization') ?? '')?.[1];
    if (!token) {
      res.status(401).json({ error: 'Missing Authorization bearer token.' });
      return;
    }
    try {
      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data.user) {
        res.status(401).json({ error: 'Invalid or expired session.' });
        return;
      }
      const { data: m, error: mErr } = await supabase
        .from('team_members')
        .select('organization_id, role, is_active, is_super_admin')
        .eq('id', data.user.id)
        .maybeSingle();
      if (mErr) throw new Error(mErr.message);
      if (!m) {
        res.status(403).json({ error: 'No team profile for this account.' });
        return;
      }
      if (!m.is_active) {
        res.status(403).json({ error: 'This account has been deactivated.' });
        return;
      }
      req.auth = {
        userId: data.user.id,
        email: data.user.email ?? '',
        organizationId: String(m.organization_id),
        role: String(m.role),
        isSuperAdmin: Boolean(m.is_super_admin),
      };
      next();
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Auth check failed' });
    }
  };
}

/** Use after requireAuth: only callers whose role grants the capability pass (others get 403). */
export function requireCapability(cap: Exclude<keyof Permissions, 'role'>) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth || !permissionsFor(req.auth.role)[cap]) {
      res.status(403).json({ error: 'Your role does not allow this action.' });
      return;
    }
    next();
  };
}
