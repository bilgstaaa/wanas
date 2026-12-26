-- Apply after supabase/admin_dashboard.sql on existing deployments.
-- Adds the French maintenance message to the settings table and public status RPC.

begin;

alter table public.system_settings
  add column if not exists maintenance_message_fr text not null default '';

grant update (maintenance_message_fr)
  on public.system_settings to authenticated;

drop function if exists public.get_public_runtime_status();
create function public.get_public_runtime_status()
returns table (
  maintenance_mode boolean,
  read_only_mode boolean,
  allow_guest_login boolean,
  maintenance_message_ar text,
  maintenance_message_en text,
  maintenance_message_fr text,
  maintenance_ends_at timestamptz,
  announcement_text text,
  announcement_type text,
  announcement_expires_at timestamptz
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select
    settings.maintenance_mode,
    settings.read_only_mode,
    settings.allow_guest_login,
    settings.maintenance_message_ar,
    settings.maintenance_message_en,
    settings.maintenance_message_fr,
    settings.maintenance_ends_at,
    case
      when settings.announcement_expires_at is null
        or settings.announcement_expires_at > now()
      then nullif(settings.announcement_text, '')
      else null
    end,
    settings.announcement_type,
    settings.announcement_expires_at
  from public.system_settings as settings
  where settings.singleton;
$$;

revoke all on function public.get_public_runtime_status()
  from public, anon, authenticated;
grant execute on function public.get_public_runtime_status()
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;
