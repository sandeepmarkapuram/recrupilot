-- Broadcast row changes to the web app's Realtime subscriptions.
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
