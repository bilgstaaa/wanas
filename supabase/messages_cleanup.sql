-- Run after supabase/schema.sql and supabase/admin_dashboard.sql.
-- Both functions are callable only with the server-side service_role key.

create index if not exists messages_created_at_idx
  on public.messages (created_at);

create or replace function public.cleanup_expired_messages()
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  deleted_count bigint;
begin
  delete from public.messages
  where created_at < pg_catalog.now() - interval '24 hours';

  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

create or replace function public.admin_purge_all_messages()
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  deleted_count bigint;
begin
  delete from public.messages;

  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.cleanup_expired_messages() from public, anon, authenticated;
revoke all on function public.admin_purge_all_messages() from public, anon, authenticated;
grant execute on function public.cleanup_expired_messages() to service_role;
grant execute on function public.admin_purge_all_messages() to service_role;

-- Enable pg_cron in Supabase before scheduling this job. Run once in SQL Editor:
-- select cron.schedule(
--   'cleanup-expired-messages',
--   '0 * * * *',
--   $$select public.cleanup_expired_messages();$$
-- );
