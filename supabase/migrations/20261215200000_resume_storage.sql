-- Original resume PDFs live in the private Supabase Storage bucket `resumes` (created by the worker on first upload).
alter table candidates add column if not exists resume_url text;
alter table candidates add column if not exists resume_text text;
