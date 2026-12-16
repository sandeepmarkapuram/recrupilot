-- Client job orders with mandatory sourcing fields, multi-platform AI sourcing attribution and scheduled sourcing.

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
