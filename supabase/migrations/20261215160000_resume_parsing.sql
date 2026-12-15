-- Resume upload: contact details and AI job-match results.
alter table candidates add column if not exists email text;
alter table candidates add column if not exists phone text;
alter table candidates add column if not exists match_score smallint check (match_score between 0 and 100);
alter table candidates add column if not exists match_reasoning text;
alter table candidates add column if not exists match_job_order_id uuid references job_orders(id) on delete set null;
