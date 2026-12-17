-- RecruPilot schema for Supabase PostgreSQL.
-- Run in the Supabase SQL editor. Column names match apps/web/src/lib/types.ts.

create extension if not exists "pgcrypto";

create table if not exists clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  industry text,
  created_at timestamptz not null default now()
);

create table if not exists job_orders (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  title text not null,
  location text,
  status text not null default 'Open',
  created_at timestamptz not null default now()
);

create table if not exists candidates (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  title text not null,
  portal text not null,
  skills text[] not null default '{}',
  experience_years numeric,
  profile_url text unique,
  location text,
  parsed_summary text,
  email text,
  resume_url text,
  resume_text text,
  phone text,
  match_score smallint check (match_score between 0 and 100),
  match_reasoning text,
  match_job_order_id uuid references job_orders(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists client_submissions (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references candidates(id) on delete cascade,
  client_id uuid not null references clients(id) on delete cascade,
  job_order_id uuid references job_orders(id) on delete set null,
  stage text not null default 'Sourced'
    check (stage in ('Sourced', 'AI Voice Screen', 'Submitted to Client', 'Client Interview', 'Offer', 'Hired')),
  notes text,
  created_at timestamptz not null default now(),
  unique (candidate_id, client_id)
);

create table if not exists recruiter_tasks (
  id uuid primary key default gen_random_uuid(),
  recruiter_name text not null,
  title text not null,
  target_count integer not null default 1 check (target_count > 0),
  progress_count integer not null default 0 check (progress_count >= 0),
  due_date date not null default current_date,
  created_at timestamptz not null default now()
);

create table if not exists eod_reviews (
  id uuid primary key default gen_random_uuid(),
  recruiter_name text not null,
  summary text not null,
  submitted_at timestamptz not null default now(),
  rating smallint check (rating between 1 and 5),
  tl_feedback text
);

create table if not exists command_logs (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('text', 'voice')),
  input text,
  action text,
  response text,
  created_at timestamptz not null default now()
);

create index if not exists client_submissions_stage_idx on client_submissions (stage);
create index if not exists recruiter_tasks_recruiter_idx on recruiter_tasks (lower(recruiter_name));
create index if not exists eod_reviews_recruiter_idx on eod_reviews (lower(recruiter_name));

-- Row Level Security.
-- DEV ONLY: these policies let the browser anon key read and write everything,
-- because the web app has no login yet. Replace with per-user policies before production.
alter table clients enable row level security;
alter table job_orders enable row level security;
alter table candidates enable row level security;
alter table client_submissions enable row level security;
alter table recruiter_tasks enable row level security;
alter table eod_reviews enable row level security;
alter table command_logs enable row level security;

do $$
declare t text;
begin
  foreach t in array array['clients','job_orders','candidates','client_submissions','recruiter_tasks','eod_reviews','command_logs']
  loop
    execute format('drop policy if exists "dev anon all" on %I', t);
    execute format('create policy "dev anon all" on %I for all to anon using (true) with check (true)', t);
  end loop;
end $$;
do $$
declare t text;
begin
  foreach t in array array['candidates','client_submissions','recruiter_tasks','eod_reviews','command_logs','clients','job_orders']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- AI Voice Screening (migration 20261215180000_voice_screening.sql)
create table if not exists screening_templates (
  id uuid primary key default gen_random_uuid(),
  job_order_id uuid references job_orders(id) on delete cascade,
  title text not null,
  questions jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists screening_sessions (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid references candidates(id) on delete cascade,
  job_order_id uuid references job_orders(id) on delete set null,
  template_id uuid references screening_templates(id) on delete set null,
  transcript_qa jsonb not null,
  overall_score integer,
  recommendation text,
  ai_summary text,
  created_at timestamptz not null default now()
);

alter table screening_templates enable row level security;
alter table screening_sessions enable row level security;
do $$
declare t text;
begin
  foreach t in array array['screening_templates','screening_sessions']
  loop
    execute format('drop policy if exists "dev anon all" on %I', t);
    execute format('create policy "dev anon all" on %I for all to anon, authenticated using (true) with check (true)', t);
  end loop;
end $$;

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
  designation text,
  phone text,
  location text,
  bio text,
  allowed_apps text[] not null default '{pulsepilot}',
  created_at timestamptz not null default now()
);
alter table team_members add column if not exists allowed_apps text[] not null default '{pulsepilot}';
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

-- Milestone 4: HR Admin / HR Manager / Recruiter roles, Clients CRM fields and candidate-to-client/recruiter mapping.

alter table team_members drop constraint if exists team_members_role_check;
alter table team_members add constraint team_members_role_check
  check (role in ('super_admin', 'admin', 'org_admin', 'hr_admin', 'hr_manager', 'team_lead', 'recruiter'));

alter table clients
  add column if not exists location text,
  add column if not exists website text,
  add column if not exists contact_name text,
  add column if not exists contact_email text,
  add column if not exists contact_phone text,
  add column if not exists commission_terms text,
  add column if not exists status text not null default 'active',
  add column if not exists notes text;
alter table clients drop constraint if exists clients_status_check;
alter table clients add constraint clients_status_check check (status in ('active', 'prospect', 'inactive'));

alter table candidates
  add column if not exists client_id uuid references clients(id) on delete set null,
  add column if not exists assigned_recruiter_id uuid references team_members(id) on delete set null,
  add column if not exists status text not null default 'New';
alter table candidates drop constraint if exists candidates_status_check;
alter table candidates add constraint candidates_status_check
  check (status in ('New', 'Screening', 'Shortlisted', 'Submitted to Client', 'Interviewing', 'Offered', 'Joined', 'Rejected'));
create index if not exists candidates_client_idx on candidates (client_id);
create index if not exists candidates_recruiter_idx on candidates (assigned_recruiter_id);

alter table client_submissions
  add column if not exists recruiter_id uuid references team_members(id) on delete set null,
  add column if not exists status text not null default 'New';

-- Job orders with mandatory sourcing fields, AI sourcing attribution, scheduled sourcing
-- (see supabase/migrations/20261217100000_job_orders_ai_sourcing.sql).
alter table job_orders
  add column if not exists designation text,
  add column if not exists min_exp_years numeric,
  add column if not exists max_exp_years numeric,
  add column if not exists salary_budget text,
  add column if not exists target_criteria jsonb not null default '{"company_tiers":[],"college_tiers":[],"keywords":[]}'::jsonb,
  add column if not exists jd_text text,
  add column if not exists jd_storage_path text,
  add column if not exists jd_file_name text,
  add column if not exists sourcing_platforms text[] not null default '{}',
  add column if not exists created_by uuid references team_members(id) on delete set null;

alter table candidates
  add column if not exists job_order_id uuid references job_orders(id) on delete set null,
  add column if not exists sourced_by uuid references team_members(id) on delete set null,
  add column if not exists source_platform text,
  add column if not exists source_profile_url text,
  add column if not exists resume_storage_path text,
  add column if not exists resume_is_generated boolean not null default false;
create index if not exists candidates_sourced_by_idx on candidates (sourced_by);
create index if not exists candidates_job_order_idx on candidates (job_order_id);

create table if not exists sourcing_schedules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade default public.current_org_id(),
  job_order_id uuid not null references job_orders(id) on delete cascade,
  scheduled_by uuid not null references team_members(id) on delete cascade,
  frequency text not null check (frequency in ('every_12h', 'daily', 'every_3d', 'weekly')),
  max_candidates_per_run int not null default 5 check (max_candidates_per_run between 1 and 25),
  is_active boolean not null default true,
  last_run_at timestamptz,
  next_run_at timestamptz not null default now(),
  last_run_summary jsonb,
  created_at timestamptz not null default now(),
  unique (job_order_id)
);
create index if not exists sourcing_schedules_due_idx on sourcing_schedules (is_active, next_run_at);
alter table sourcing_schedules enable row level security;
drop policy if exists "org isolation" on sourcing_schedules;
create policy "org isolation" on sourcing_schedules for all to authenticated
  using (organization_id = public.current_org_id()) with check (organization_id = public.current_org_id());

create unique index if not exists client_submissions_candidate_client_key on client_submissions (candidate_id, client_id);
