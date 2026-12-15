-- AI Voice Screening: recruiter question templates and graded interview sessions.
create table if not exists screening_templates (
  id uuid primary key default gen_random_uuid(),
  job_order_id uuid references job_orders(id) on delete cascade,
  title text not null,
  -- array of { id, question, expected_answer, weight }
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

create index if not exists screening_sessions_candidate_idx on screening_sessions (candidate_id);
create index if not exists screening_templates_job_idx on screening_templates (job_order_id);

alter table screening_templates enable row level security;
alter table screening_sessions enable row level security;

-- DEV ONLY: same open policies as the other tables (the web app has no login yet).
do $$
declare t text;
begin
  foreach t in array array['screening_templates','screening_sessions']
  loop
    execute format('drop policy if exists "dev anon all" on %I', t);
    execute format('create policy "dev anon all" on %I for all to anon, authenticated using (true) with check (true)', t);
  end loop;
end $$;
