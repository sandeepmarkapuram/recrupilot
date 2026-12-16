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
