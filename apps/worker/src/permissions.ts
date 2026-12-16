/** Role normalisation and capability flags. Keep in sync with apps/web/src/lib/permissions.ts. */
export type AppRole = 'hr_admin' | 'hr_manager' | 'recruiter';

export const APP_ROLES: AppRole[] = ['hr_admin', 'hr_manager', 'recruiter'];

export const ROLE_LABELS: Record<AppRole, string> = {
  hr_admin: 'Admin',
  hr_manager: 'Manager',
  recruiter: 'Employee',
};

/** Display label for any stored role (legacy roles resolve to their tier). */
export function getRoleLabel(role: string | null | undefined): string {
  return ROLE_LABELS[normalizeRole(role)];
}

export const CANDIDATE_STATUSES = ['New', 'Screening', 'Shortlisted', 'Submitted to Client', 'Interviewing', 'Offered', 'Joined', 'Rejected'] as const;
export type CandidateStatus = (typeof CANDIDATE_STATUSES)[number];

/** Maps any stored role (including legacy ones) to one of the three app roles. */
export function normalizeRole(role: string | null | undefined): AppRole {
  switch (role) {
    case 'super_admin':
    case 'org_admin':
    case 'admin':
    case 'hr_admin':
      return 'hr_admin';
    case 'hr_manager':
    case 'team_lead':
      return 'hr_manager';
    case 'recruiter':
      return 'recruiter';
    default:
      return 'recruiter';
  }
}

export const DESIGNATION_PRESETS: Record<AppRole, string[]> = {
  hr_admin: ['Admin', 'Agency Owner'],
  hr_manager: ['Team Lead', 'HR Manager', 'Recruitment Manager', 'Delivery Manager', 'Account Director'],
  recruiter: ['Sr Recruiter', 'Associate Recruiter', 'Jr Recruiter', 'Trainer', 'Intern'],
};

/** Returns the permission tier matching a preset designation (case-insensitive), or null for custom titles. */
export function roleForDesignation(designation: string | null | undefined): AppRole | null {
  const d = (designation ?? '').trim().toLowerCase();
  if (!d) return null;
  for (const r of APP_ROLES) if (DESIGNATION_PRESETS[r].some((p) => p.toLowerCase() === d)) return r;
  return null;
}

/** Talent Pool, Pipeline, Voice Screen and Tasks & EOD are for Manager / Employee only; Admin (and legacy admin roles) are excluded. */
export function canAccessRecruitingWorkspace(rawRole: string | null | undefined): boolean {
  return normalizeRole(rawRole) !== 'hr_admin';
}

/** Where a user lands after login or when visiting `/`. */
export function defaultLandingRoute(rawRole: string | null | undefined): '/clients' | '/candidates' {
  return canAccessRecruitingWorkspace(rawRole) ? '/candidates' : '/clients';
}

export interface Permissions {
  role: AppRole;
  canManageEmployees: boolean;
  canAccessRecruitingWorkspace: boolean;
  canManageClients: boolean;
  canAccessTasksAndEod: boolean;
  canAssignTasks: boolean;
  canAddCandidates: boolean;
  canMapToClient: boolean;
  canAssignRecruiter: boolean;
  canChangeStatus: boolean;
}

/** `rawRole` is the stored role; a literal `super_admin` role also gets candidate-adding rights (for testing). */
export function permissionsFor(rawRole: string | null | undefined): Permissions {
  const role = normalizeRole(rawRole);
  const manager = role === 'hr_manager';
  const recruiter = role === 'recruiter';
  return {
    role,
    canManageEmployees: role === 'hr_admin',
    canAccessRecruitingWorkspace: manager || recruiter,
    canManageClients: role === 'hr_admin' || manager,
    canAccessTasksAndEod: manager || recruiter,
    canAssignTasks: manager,
    canAddCandidates: manager || recruiter || rawRole === 'super_admin',
    canMapToClient: manager || recruiter,
    canAssignRecruiter: manager,
    canChangeStatus: manager || recruiter,
  };
}
