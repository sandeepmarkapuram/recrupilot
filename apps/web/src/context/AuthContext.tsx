import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { apiFetch, apiJson } from '../lib/api';
import { setTenantOrgId } from '../lib/tenant';
import { resetStores } from '../lib/useTable';
import { permissionsFor, ROLE_LABELS, type Permissions } from '../lib/permissions';

export type MemberRole = 'super_admin' | 'admin' | 'org_admin' | 'hr_admin' | 'hr_manager' | 'team_lead' | 'recruiter';

export interface Profile {
  id: string;
  organization_id: string;
  email: string;
  full_name: string;
  role: MemberRole;
  is_active: boolean;
  is_super_admin: boolean;
  must_reset_password: boolean;
  designation?: string | null;
  phone?: string | null;
  location?: string | null;
  bio?: string | null;
  allowed_apps?: string[] | null;
}

export const ROLE_LABEL: Record<MemberRole, string> = {
  super_admin: ROLE_LABELS.hr_admin,
  admin: ROLE_LABELS.hr_admin,
  org_admin: ROLE_LABELS.hr_admin,
  hr_admin: ROLE_LABELS.hr_admin,
  hr_manager: ROLE_LABELS.hr_manager,
  team_lead: ROLE_LABELS.hr_manager,
  recruiter: ROLE_LABELS.recruiter,
};

interface AuthState {
  /** True when Supabase isn't configured: the app runs on demo data with no login. */
  isDemo: boolean;
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  organizationName: string;
  isAdmin: boolean;
  permissions: Permissions;
  /** Set when the signed-in user has no usable team profile (or is deactivated). */
  accessError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  registerWorkspace: (input: { agencyName: string; fullName: string; email: string; password: string }) => Promise<void>;
  completePasswordReset: (newPassword: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Re-reads the signed-in user's profile row (after a profile edit). */
  refreshProfile: () => Promise<void>;
}

const ADMIN_ROLES: MemberRole[] = ['super_admin', 'admin', 'org_admin', 'hr_admin'];

/** Admin roles always get in; everyone else needs 'recrupilot' in allowed_apps. */
export function hasRecruPilotAccess(p: Profile | null): boolean {
  if (!p) return false;
  if (ADMIN_ROLES.includes(p.role) || p.is_super_admin) return true;
  return (p.allowed_apps ?? []).includes('recrupilot');
}

const DEMO_PROFILE: Profile = {
  id: 'demo',
  organization_id: 'demo',
  email: 'demo@recrupilot.local',
  full_name: 'Demo User',
  role: 'hr_manager',
  is_active: true,
  is_super_admin: false,
  must_reset_password: false,
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(supabase ? null : DEMO_PROFILE);
  const [organizationName, setOrganizationName] = useState(supabase ? '' : 'Demo Agency');
  const [loading, setLoading] = useState(supabase !== null);
  const [accessError, setAccessError] = useState<string | null>(null);

  const loadProfile = useCallback(async (userId: string) => {
    if (!supabase) return;
    const { data, error } = await supabase.from('team_members').select('*').eq('id', userId).maybeSingle();
    if (error || !data) {
      setProfile(null);
      setTenantOrgId(null);
      setAccessError(error?.message ?? 'No team profile exists for this account. Ask your admin to invite you.');
      return;
    }
    const p = data as Profile;
    if (!p.is_active) {
      setProfile(null);
      setTenantOrgId(null);
      setAccessError('This account has been deactivated. Contact your agency admin.');
      await supabase.auth.signOut();
      return;
    }
    const { data: org } = await supabase.from('organizations').select('name').eq('id', p.organization_id).maybeSingle();
    setTenantOrgId(p.organization_id);
    setOrganizationName(String(org?.name ?? ''));
    setAccessError(null);
    setProfile(p);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === 'SIGNED_OUT' || !next) {
        resetStores();
        setTenantOrgId(null);
        setProfile(null);
        setOrganizationName('');
        setLoading(false);
        return;
      }
      if (event === 'TOKEN_REFRESHED') return;
      // Defer: supabase-js forbids awaiting other supabase calls inside this callback.
      setTimeout(() => {
        void loadProfile(next.user.id).finally(() => {
          if (!cancelled) setLoading(false);
        });
      }, 0);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) return;
    setAccessError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(error.message);
  }, []);

  const registerWorkspace = useCallback(
    async (input: { agencyName: string; fullName: string; email: string; password: string }) => {
      await apiJson('/api/auth/register-workspace', 'POST', input);
      await signIn(input.email, input.password);
    },
    [signIn],
  );

  const completePasswordReset = useCallback(
    async (newPassword: string) => {
      await apiJson('/api/auth/complete-password-reset', 'POST', { newPassword });
      // The worker changed the password server-side; re-read the session and profile.
      if (supabase) {
        await supabase.auth.refreshSession();
        const { data } = await supabase.auth.getUser();
        if (data.user) await loadProfile(data.user.id);
      }
    },
    [loadProfile],
  );

  const refreshProfile = useCallback(async () => {
    if (supabase && session) await loadProfile(session.user.id);
  }, [loadProfile, session]);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      isDemo: supabase === null,
      loading,
      session,
      profile,
      organizationName,
      isAdmin: profile ? permissionsFor(profile.role).role === 'hr_admin' : false,
      permissions: permissionsFor(profile?.role),
      accessError,
      signIn,
      registerWorkspace,
      completePasswordReset,
      signOut,
      refreshProfile,
    }),
    [loading, session, profile, organizationName, accessError, signIn, registerWorkspace, completePasswordReset, signOut, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

export { apiFetch };
