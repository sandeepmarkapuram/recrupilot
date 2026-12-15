-- Milestone 3: multi-tenant auth. Organizations, team members, per-row tenancy and org-scoped RLS.

create table if not exists organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists team_members (
  id uuid primary key references auth.users(id) on delete cascade,
  organization_id uuid not null references organizations(id) on delete cascade,
  email text not null,
  full_name text not null,
  role text not null default 'recruiter' check (role in ('super_admin', 'admin', 'org_admin', 'team_lead', 'recruiter')),
  is_active boolean not null default true,
  is_super_admin boolean not null default false,
  must_reset_password boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists team_members_org_idx on team_members (organization_id);

-- The caller's organization, readable inside RLS policies and column defaults.
create or replace function public.current_org_id() returns uuid
language sql stable security definer set search_path = public as $$
  select organization_id from team_members where id = auth.uid() and is_active
$$;

alter table organizations enable row level security;
alter table team_members enable row level security;
drop policy if exists "org members read own org" on organizations;
create policy "org members read own org" on organizations for select to authenticated using (id = public.current_org_id());
drop policy if exists "org members read directory" on team_members;
create policy "org members read directory" on team_members for select to authenticated
  using (id = auth.uid() or organization_id = public.current_org_id());
-- Writes to organizations / team_members go through the worker (service role) only.

do $$
declare t text;
begin
  foreach t in array array['clients','job_orders','candidates','client_submissions','recruiter_tasks','eod_reviews','command_logs','screening_templates','screening_sessions']
  loop
    execute format('alter table %I add column if not exists organization_id uuid references organizations(id) on delete cascade default public.current_org_id()', t);
    execute format('create index if not exists %I on %I (organization_id)', t || '_org_idx', t);
    execute format('drop policy if exists "dev anon all" on %I', t);
    execute format('drop policy if exists "org isolation" on %I', t);
    execute format('create policy "org isolation" on %I for all to authenticated using (organization_id = public.current_org_id()) with check (organization_id = public.current_org_id())', t);
  end loop;
end $$;

-- A profile URL is unique per agency, not globally.
alter table candidates drop constraint if exists candidates_profile_url_key;
create unique index if not exists candidates_org_profile_url_key on candidates (organization_id, profile_url);
