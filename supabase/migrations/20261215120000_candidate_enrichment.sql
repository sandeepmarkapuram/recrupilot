-- Sourcer enrichment: AI summary, unknown experience allowed, dedupe on profile URL for upserts.
alter table candidates add column if not exists parsed_summary text;
alter table candidates alter column experience_years drop not null;
alter table candidates alter column experience_years drop default;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'candidates_profile_url_key') then
    alter table candidates add constraint candidates_profile_url_key unique (profile_url);
  end if;
end $$;
