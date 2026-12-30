-- Run after supabase/schema.sql and supabase/visitor_profiles.sql.
-- Keep SUPABASE_SERVICE_ROLE_KEY server-only; the Next.js IP-check route uses it.

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  role text not null
    constraint admin_users_role_check check (role in ('super_admin', 'moderator')),
  can_view_chats boolean not null default false,
  can_view_reports boolean not null default false,
  can_ban_ips boolean not null default false,
  can_manage_admins boolean not null default false,
  can_manage_settings boolean not null default false,
  can_view_visitor_profiles boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.admin_users
  add column if not exists can_view_visitor_profiles boolean not null default false;

create unique index if not exists admin_users_email_lower_idx
  on public.admin_users (lower(email));

create table if not exists public.admin_2fa_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  email text not null,
  otp_hash text not null,
  pending_session_ciphertext text not null,
  expires_at timestamptz not null,
  resend_available_at timestamptz not null,
  attempts_remaining integer not null default 5
    constraint admin_2fa_attempts_check
      check (attempts_remaining between 0 and 5),
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists admin_2fa_challenges_user_created_idx
  on public.admin_2fa_challenges (user_id, created_at desc);
create index if not exists admin_2fa_challenges_cleanup_idx
  on public.admin_2fa_challenges (expires_at, consumed_at);

alter table public.admin_2fa_challenges enable row level security;

create table if not exists public.user_sessions_ip (
  user_id uuid primary key references auth.users (id) on delete cascade,
  ip_address inet not null,
  user_agent text,
  last_activity_at timestamptz not null default now()
);

create index if not exists user_sessions_ip_address_idx
  on public.user_sessions_ip (ip_address);

create table if not exists public.banned_ips (
  ip_address inet primary key,
  reason text not null
    constraint banned_ips_reason_length check (
      char_length(btrim(reason)) between 1 and 2000
    ),
  banned_by uuid not null references public.admin_users (user_id) on delete restrict,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.admin_users (user_id) on delete restrict,
  action text not null,
  target_type text not null,
  target_id text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_logs_created_at_idx
  on public.admin_audit_logs (created_at desc);
create index if not exists admin_audit_logs_admin_id_idx
  on public.admin_audit_logs (admin_id, created_at desc);

create table if not exists public.system_settings (
  singleton boolean primary key default true check (singleton),
  maintenance_mode boolean not null default false,
  read_only_mode boolean not null default false,
  allow_guest_login boolean not null default true,
  maintenance_message_ar text not null default '',
  maintenance_message_en text not null default '',
  maintenance_message_fr text not null default '',
  maintenance_ends_at timestamptz,
  max_concurrent_users integer not null default 500
    constraint system_settings_max_concurrent_users_check
      check (max_concurrent_users between 1 and 100000),
  announcement_text text not null default '',
  announcement_type text not null default 'info'
    constraint system_settings_announcement_type_check
      check (announcement_type in ('info', 'warning', 'urgent')),
  announcement_expires_at timestamptz,
  max_messages_per_minute integer not null default 30
    constraint system_settings_message_rate_check
      check (max_messages_per_minute between 1 and 300),
  matchmaking_cooldown_seconds integer not null default 5
    constraint system_settings_match_cooldown_check
      check (matchmaking_cooldown_seconds between 0 and 3600),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.admin_users (user_id) on delete set null
);

alter table public.system_settings
  add column if not exists max_messages_per_minute integer not null default 30;
alter table public.system_settings
  add column if not exists matchmaking_cooldown_seconds integer not null default 5;
alter table public.system_settings
  add column if not exists read_only_mode boolean not null default false,
  add column if not exists allow_guest_login boolean not null default true,
  add column if not exists maintenance_message_ar text not null default '',
  add column if not exists maintenance_message_en text not null default '',
  add column if not exists maintenance_message_fr text not null default '',
  add column if not exists maintenance_ends_at timestamptz,
  add column if not exists max_concurrent_users integer not null default 500,
  add column if not exists announcement_type text not null default 'info',
  add column if not exists announcement_expires_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.system_settings'::regclass
      and conname = 'system_settings_message_rate_check'
  ) then
    alter table public.system_settings
      add constraint system_settings_message_rate_check
      check (max_messages_per_minute between 1 and 300);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.system_settings'::regclass
      and conname = 'system_settings_match_cooldown_check'
  ) then
    alter table public.system_settings
      add constraint system_settings_match_cooldown_check
      check (matchmaking_cooldown_seconds between 0 and 3600);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.system_settings'::regclass
      and conname = 'system_settings_max_concurrent_users_check'
  ) then
    alter table public.system_settings
      add constraint system_settings_max_concurrent_users_check
      check (max_concurrent_users between 1 and 100000);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.system_settings'::regclass
      and conname = 'system_settings_announcement_type_check'
  ) then
    alter table public.system_settings
      add constraint system_settings_announcement_type_check
      check (announcement_type in ('info', 'warning', 'urgent'));
  end if;
end;
$$;

create table if not exists public.moderation_terms (
  id uuid primary key default gen_random_uuid(),
  term text not null
    constraint moderation_terms_length check (
      char_length(btrim(term)) between 1 and 120
    ),
  created_by uuid not null references public.admin_users (user_id) on delete restrict,
  created_at timestamptz not null default now()
);

create unique index if not exists moderation_terms_lower_term_idx
  on public.moderation_terms (lower(btrim(term)));

create table if not exists public.blocked_content_terms (
  id uuid primary key default gen_random_uuid(),
  pattern text not null
    constraint blocked_content_terms_pattern_length check (
      char_length(btrim(pattern)) between 2 and 200
    ),
  match_type text not null default 'phrase'
    constraint blocked_content_terms_type_check check (
      match_type in ('phrase', 'link')
    ),
  is_active boolean not null default true,
  created_by uuid not null references public.admin_users (user_id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint blocked_content_terms_url_shape check (
    match_type <> 'link'
    or (
      position(' ' in pattern) = 0
      and position('.' in pattern) > 0
    )
  )
);

create unique index if not exists blocked_content_terms_match_unique_idx
  on public.blocked_content_terms (match_type, lower(btrim(pattern)));

create table if not exists public.matchmaking_rate_limits (
  user_id uuid primary key references auth.users (id) on delete cascade,
  last_requested_at timestamptz not null
);

create index if not exists messages_sender_created_idx
  on public.messages (sender_id, created_at desc);

insert into public.system_settings (singleton)
values (true)
on conflict (singleton) do nothing;

alter table public.reports
  add column if not exists status text not null default 'pending';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.reports'::regclass
      and conname = 'reports_status_check'
  ) then
    alter table public.reports
      add constraint reports_status_check
      check (status in ('pending', 'reviewed', 'dismissed'));
  end if;
end;
$$;

create index if not exists reports_status_created_at_idx
  on public.reports (status, created_at desc);

create table if not exists public.user_warnings (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  issued_by uuid not null references public.admin_users (user_id) on delete restrict,
  message text not null
    constraint user_warnings_message_length check (
      char_length(btrim(message)) between 1 and 1000
    ),
  acknowledged_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists user_warnings_user_created_at_idx
  on public.user_warnings (user_id, created_at desc);

create or replace function public.is_active_admin()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.admin_users as admin
    where admin.user_id = (select auth.uid())
      and admin.is_active
  );
$$;

create or replace function public.is_active_super_admin()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.admin_users as admin
    where admin.user_id = (select auth.uid())
      and admin.is_active
      and admin.role = 'super_admin'
  );
$$;

create or replace function public.has_admin_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.admin_users as admin
    where admin.user_id = (select auth.uid())
      and admin.is_active
      and (
        admin.role = 'super_admin'
        or case p_permission
          when 'can_view_chats' then admin.can_view_chats
          when 'can_view_reports' then admin.can_view_reports
          when 'can_ban_ips' then admin.can_ban_ips
          when 'can_manage_admins' then admin.can_manage_admins
          when 'can_manage_settings' then admin.can_manage_settings
          when 'can_view_visitor_profiles' then admin.can_view_visitor_profiles
          else false
        end
      )
  );
$$;

revoke all on function public.is_active_admin() from public, anon;
revoke all on function public.is_active_super_admin() from public, anon;
revoke all on function public.has_admin_permission(text) from public, anon;
grant execute on function public.is_active_admin() to authenticated;
grant execute on function public.is_active_super_admin() to authenticated;
grant execute on function public.has_admin_permission(text) to authenticated;

create or replace function public.get_public_announcement()
returns text
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select nullif(settings.announcement_text, '')
  from public.system_settings as settings
  where settings.singleton
    and (
      settings.announcement_expires_at is null
      or settings.announcement_expires_at > now()
    );
$$;

revoke all on function public.get_public_announcement() from public, anon, authenticated;
grant execute on function public.get_public_announcement() to anon, authenticated;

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

alter table public.admin_users enable row level security;
alter table public.user_sessions_ip enable row level security;
alter table public.banned_ips enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.system_settings enable row level security;
alter table public.moderation_terms enable row level security;
alter table public.user_warnings enable row level security;
alter table public.blocked_content_terms enable row level security;
alter table public.matchmaking_rate_limits enable row level security;
alter table public.reports enable row level security;
alter table public.chat_rooms enable row level security;
alter table public.messages enable row level security;

revoke all on table
  public.admin_users,
  public.user_sessions_ip,
  public.banned_ips,
  public.admin_audit_logs,
  public.system_settings,
  public.moderation_terms,
  public.user_warnings,
  public.blocked_content_terms,
  public.matchmaking_rate_limits
from anon, authenticated;

grant select on public.admin_users to service_role;
grant select, insert, update, delete
  on public.admin_2fa_challenges to service_role;

grant select, delete on public.admin_users to authenticated;
grant insert (
  user_id, email, role, can_view_chats, can_view_reports, can_ban_ips,
  can_manage_admins, can_manage_settings, can_view_visitor_profiles, is_active
) on public.admin_users to authenticated;
grant update (
  email, role, can_view_chats, can_view_reports, can_ban_ips,
  can_manage_admins, can_manage_settings, can_view_visitor_profiles, is_active
) on public.admin_users to authenticated;
revoke all on table public.banned_ips from anon, authenticated;
grant select on public.admin_audit_logs to authenticated;
grant select, update (maintenance_mode, announcement_text)
  on public.system_settings to authenticated;
grant update (
  maintenance_mode,
  read_only_mode,
  allow_guest_login,
  maintenance_message_ar,
  maintenance_message_en,
  maintenance_message_fr,
  maintenance_ends_at,
  max_concurrent_users,
  announcement_text,
  announcement_type,
  announcement_expires_at,
  max_messages_per_minute,
  matchmaking_cooldown_seconds
) on public.system_settings to authenticated;
grant select, delete on public.moderation_terms to authenticated;
grant insert (term) on public.moderation_terms to authenticated;
grant select, delete on public.blocked_content_terms to authenticated;
grant insert (pattern, match_type, is_active)
  on public.blocked_content_terms to authenticated;
grant update (pattern, match_type, is_active)
  on public.blocked_content_terms to authenticated;
grant select on public.user_warnings to authenticated;
grant update (acknowledged_at) on public.user_warnings to authenticated;
revoke all on table public.chat_rooms, public.messages, public.reports
  from anon, authenticated;
grant select, insert (room_id, reporter_id, reported_user_id, reason),
  update (status) on public.reports to authenticated;
grant select on public.chat_rooms, public.messages to authenticated;
grant insert (room_id, sender_id, body) on public.messages to authenticated;
grant select on public.waiting_queue to authenticated;
revoke all on table public.chat_rooms, public.messages, public.reports from anon;

grant select on public.banned_ips to service_role;
grant select, insert, update on public.user_sessions_ip to service_role;

drop policy if exists admin_users_select on public.admin_users;
drop policy if exists admin_users_select_guard on public.admin_users;
drop policy if exists admin_users_insert on public.admin_users;
drop policy if exists admin_users_update on public.admin_users;
drop policy if exists admin_users_delete on public.admin_users;
drop policy if exists admin_users_guard on public.admin_users;
create policy admin_users_guard
  on public.admin_users as restrictive for all to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());
create policy admin_users_select_guard
  on public.admin_users as restrictive for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.has_admin_permission('can_manage_admins')
  );
create policy admin_users_select
  on public.admin_users for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.has_admin_permission('can_manage_admins')
  );
create policy admin_users_insert
  on public.admin_users for insert to authenticated
  with check (public.has_admin_permission('can_manage_admins'));
create policy admin_users_update
  on public.admin_users for update to authenticated
  using (public.has_admin_permission('can_manage_admins'))
  with check (public.has_admin_permission('can_manage_admins'));
create policy admin_users_delete
  on public.admin_users for delete to authenticated
  using (public.has_admin_permission('can_manage_admins'));

drop policy if exists waiting_queue_admin_guard on public.waiting_queue;
drop policy if exists waiting_queue_admin_read on public.waiting_queue;
create policy waiting_queue_admin_guard
  on public.waiting_queue as restrictive for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.has_admin_permission('can_view_chats')
  );
drop policy if exists user_sessions_ip_deny_clients on public.user_sessions_ip;
create policy user_sessions_ip_deny_clients
  on public.user_sessions_ip as restrictive for all to anon, authenticated
  using (false)
  with check (false);

drop policy if exists banned_ips_guard on public.banned_ips;
drop policy if exists banned_ips_select on public.banned_ips;
drop policy if exists banned_ips_insert on public.banned_ips;
drop policy if exists banned_ips_update on public.banned_ips;
drop policy if exists banned_ips_delete on public.banned_ips;
create policy banned_ips_guard
  on public.banned_ips as restrictive for all to authenticated
  using (public.has_admin_permission('can_ban_ips'))
  with check (public.has_admin_permission('can_ban_ips'));
create policy banned_ips_insert
  on public.banned_ips for insert to authenticated
  with check (public.has_admin_permission('can_ban_ips'));
create policy banned_ips_update
  on public.banned_ips for update to authenticated
  using (public.has_admin_permission('can_ban_ips'))
  with check (public.has_admin_permission('can_ban_ips'));
create policy banned_ips_delete
  on public.banned_ips for delete to authenticated
  using (public.has_admin_permission('can_ban_ips'));

drop policy if exists admin_audit_logs_guard on public.admin_audit_logs;
drop policy if exists admin_audit_logs_select on public.admin_audit_logs;
create policy admin_audit_logs_guard
  on public.admin_audit_logs as restrictive for all to anon, authenticated
  using (public.has_admin_permission('can_manage_admins'))
  with check (false);
create policy admin_audit_logs_select
  on public.admin_audit_logs for select to authenticated
  using (public.has_admin_permission('can_manage_admins'));

drop policy if exists system_settings_guard on public.system_settings;
drop policy if exists system_settings_select on public.system_settings;
drop policy if exists system_settings_update on public.system_settings;
create policy system_settings_guard
  on public.system_settings as restrictive for update to authenticated
  using (public.has_admin_permission('can_manage_settings'))
  with check (public.has_admin_permission('can_manage_settings'));
create policy system_settings_select
  on public.system_settings for select to authenticated
  using (public.is_active_admin());
create policy system_settings_update
  on public.system_settings for update to authenticated
  using (public.has_admin_permission('can_manage_settings'))
  with check (public.has_admin_permission('can_manage_settings'));

drop policy if exists user_warnings_read_own_guard on public.user_warnings;
drop policy if exists user_warnings_read_own on public.user_warnings;
drop policy if exists user_warnings_acknowledge_guard on public.user_warnings;
drop policy if exists user_warnings_acknowledge on public.user_warnings;
create policy user_warnings_read_own_guard
  on public.user_warnings as restrictive for select to authenticated
  using (user_id = (select auth.uid()));
create policy user_warnings_read_own
  on public.user_warnings for select to authenticated
  using (user_id = (select auth.uid()));
create policy user_warnings_acknowledge_guard
  on public.user_warnings as restrictive for update to authenticated
  using (
    user_id = (select auth.uid())
    and acknowledged_at is null
  )
  with check (
    user_id = (select auth.uid())
    and acknowledged_at is not null
  );
create policy user_warnings_acknowledge
  on public.user_warnings for update to authenticated
  using (
    user_id = (select auth.uid())
    and acknowledged_at is null
  )
  with check (
    user_id = (select auth.uid())
    and acknowledged_at is not null
  );

drop policy if exists moderation_terms_guard on public.moderation_terms;
drop policy if exists moderation_terms_select on public.moderation_terms;
drop policy if exists moderation_terms_insert on public.moderation_terms;
drop policy if exists moderation_terms_delete on public.moderation_terms;
create policy moderation_terms_guard
  on public.moderation_terms as restrictive for all to authenticated
  using (public.has_admin_permission('can_manage_settings'))
  with check (public.has_admin_permission('can_manage_settings'));
create policy moderation_terms_select
  on public.moderation_terms for select to authenticated
  using (public.has_admin_permission('can_manage_settings'));
create policy moderation_terms_insert
  on public.moderation_terms for insert to authenticated
  with check (public.has_admin_permission('can_manage_settings'));
create policy moderation_terms_delete
  on public.moderation_terms for delete to authenticated
  using (public.has_admin_permission('can_manage_settings'));

drop policy if exists blocked_content_terms_guard on public.blocked_content_terms;
drop policy if exists blocked_content_terms_select on public.blocked_content_terms;
drop policy if exists blocked_content_terms_insert on public.blocked_content_terms;
drop policy if exists blocked_content_terms_update on public.blocked_content_terms;
drop policy if exists blocked_content_terms_delete on public.blocked_content_terms;
create policy blocked_content_terms_guard
  on public.blocked_content_terms as restrictive for all to authenticated
  using (public.has_admin_permission('can_manage_settings'))
  with check (public.has_admin_permission('can_manage_settings'));
create policy blocked_content_terms_select
  on public.blocked_content_terms for select to authenticated
  using (public.has_admin_permission('can_manage_settings'));
create policy blocked_content_terms_insert
  on public.blocked_content_terms for insert to authenticated
  with check (public.has_admin_permission('can_manage_settings'));
create policy blocked_content_terms_update
  on public.blocked_content_terms for update to authenticated
  using (public.has_admin_permission('can_manage_settings'))
  with check (public.has_admin_permission('can_manage_settings'));
create policy blocked_content_terms_delete
  on public.blocked_content_terms for delete to authenticated
  using (public.has_admin_permission('can_manage_settings'));

drop policy if exists matchmaking_rate_limits_deny_clients
  on public.matchmaking_rate_limits;
create policy matchmaking_rate_limits_deny_clients
  on public.matchmaking_rate_limits as restrictive for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists reports_read_own on public.reports;
drop policy if exists reports_admin_read on public.reports;
drop policy if exists reports_admin_select on public.reports;
drop policy if exists reports_admin_update_status on public.reports;
drop policy if exists reports_read_guard on public.reports;
drop policy if exists reports_update_guard on public.reports;
drop policy if exists reports_insert_guard on public.reports;
drop policy if exists reports_delete_guard on public.reports;
create policy reports_read_guard
  on public.reports as restrictive for select to authenticated
  using (
    reporter_id = (select auth.uid())
    or public.has_admin_permission('can_view_reports')
  );
create policy reports_read_own
  on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()));
create policy reports_update_guard
  on public.reports as restrictive for update to authenticated
  using (public.has_admin_permission('can_view_reports'))
  with check (public.has_admin_permission('can_view_reports'));
create policy reports_admin_update_status
  on public.reports for update to authenticated
  using (public.has_admin_permission('can_view_reports'))
  with check (public.has_admin_permission('can_view_reports'));
create policy reports_insert_guard
  on public.reports as restrictive for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and reported_user_id <> (select auth.uid())
    and exists (
      select 1
      from public.chat_rooms as room
      where room.id = reports.room_id
        and (
          (room.user_one_id = (select auth.uid()) and room.user_two_id = reports.reported_user_id)
          or (room.user_two_id = (select auth.uid()) and room.user_one_id = reports.reported_user_id)
        )
    )
  );
create policy reports_delete_guard
  on public.reports as restrictive for delete to authenticated
  using (public.has_admin_permission('can_view_reports'));

drop policy if exists chat_rooms_participant_or_admin_guard on public.chat_rooms;
drop policy if exists chat_rooms_admin_read on public.chat_rooms;
drop policy if exists chat_rooms_admin_select on public.chat_rooms;
create policy chat_rooms_participant_or_admin_guard
  on public.chat_rooms as restrictive for select to authenticated
  using (
    user_one_id = (select auth.uid())
    or user_two_id = (select auth.uid())
    or public.has_admin_permission('can_view_chats')
  );

drop policy if exists messages_participant_or_admin_guard on public.messages;
drop policy if exists messages_admin_read on public.messages;
drop policy if exists messages_insert_participant_guard on public.messages;
create policy messages_participant_or_admin_guard
  on public.messages as restrictive for select to authenticated
  using (
    public.has_admin_permission('can_view_chats')
    or exists (
      select 1
      from public.chat_rooms as room
      where room.id = messages.room_id
        and (
          room.user_one_id = (select auth.uid())
          or room.user_two_id = (select auth.uid())
        )
    )
  );
create policy messages_insert_participant_guard
  on public.messages as restrictive for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1
      from public.chat_rooms as room
      where room.id = messages.room_id
        and room.status = 'active'
        and (
          room.user_one_id = (select auth.uid())
          or room.user_two_id = (select auth.uid())
        )
    )
  );

create or replace function public.protect_admin_user_changes()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if (select auth.uid()) is null and session_user in ('postgres', 'supabase_admin') then
    if tg_op = 'INSERT' then
      if new.role = 'super_admin' then
        return new;
      end if;
    end if;
  end if;

  if not public.has_admin_permission('can_manage_admins') then
    raise exception using errcode = '42501', message = 'Admin management permission required.';
  end if;

  if not public.is_active_super_admin() then
    if tg_op = 'UPDATE' then
      if old.role = 'super_admin' then
        raise exception using errcode = '42501', message = 'Only a super admin can modify a super admin.';
      end if;
    elsif tg_op = 'DELETE' then
      if old.role = 'super_admin' then
        raise exception using errcode = '42501', message = 'Only a super admin can modify a super admin.';
      end if;
    end if;

    if tg_op = 'DELETE' then
      return old;
    end if;

    if new.role <> 'moderator'
      or new.can_view_chats and not public.has_admin_permission('can_view_chats')
      or new.can_view_reports and not public.has_admin_permission('can_view_reports')
      or new.can_ban_ips and not public.has_admin_permission('can_ban_ips')
      or new.can_manage_admins and not public.has_admin_permission('can_manage_admins')
      or new.can_manage_settings and not public.has_admin_permission('can_manage_settings')
      or new.can_view_visitor_profiles
        and not public.has_admin_permission('can_view_visitor_profiles')
    then
      raise exception using errcode = '42501', message = 'Cannot grant admin privileges you do not have.';
    end if;

    if tg_op = 'UPDATE' then
      if new.user_id is distinct from old.user_id then
        raise exception using errcode = '42501', message = 'Changing an admin user ID requires a super admin.';
      end if;
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_admin_user_changes on public.admin_users;
create trigger protect_admin_user_changes
  before insert or update or delete on public.admin_users
  for each row execute function public.protect_admin_user_changes();

create or replace function public.set_banned_ip_admin()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if (select auth.uid()) is not null then
    new.banned_by := (select auth.uid());
  end if;
  return new;
end;
$$;

drop trigger if exists set_banned_ip_admin on public.banned_ips;
create trigger set_banned_ip_admin
  before insert or update on public.banned_ips
  for each row execute function public.set_banned_ip_admin();

create or replace function public.set_moderation_term_admin()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  new.term := btrim(new.term);
  new.created_by := (select auth.uid());
  return new;
end;
$$;

drop trigger if exists set_moderation_term_admin on public.moderation_terms;
create trigger set_moderation_term_admin
  before insert on public.moderation_terms
  for each row execute function public.set_moderation_term_admin();

create or replace function public.set_system_settings_audit_fields()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

drop trigger if exists set_system_settings_audit_fields on public.system_settings;
create trigger set_system_settings_audit_fields
  before update on public.system_settings
  for each row execute function public.set_system_settings_audit_fields();

create or replace function public.clear_queue_for_maintenance()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if (new.maintenance_mode and not old.maintenance_mode)
    or (new.read_only_mode and not old.read_only_mode)
  then
    delete from public.waiting_queue;
  end if;
  return new;
end;
$$;

drop trigger if exists clear_queue_for_maintenance on public.system_settings;
create trigger clear_queue_for_maintenance
  after update of maintenance_mode, read_only_mode on public.system_settings
  for each row execute function public.clear_queue_for_maintenance();

create or replace function public.set_blocked_content_term_admin()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  new.pattern := btrim(new.pattern);
  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
  elsif new.created_by is distinct from old.created_by then
    raise exception using errcode = '42501', message = 'Cannot change blocked content term creator.';
  end if;
  return new;
end;
$$;

drop trigger if exists set_blocked_content_term_admin
  on public.blocked_content_terms;
create trigger set_blocked_content_term_admin
  before insert or update on public.blocked_content_terms
  for each row execute function public.set_blocked_content_term_admin();

create or replace function public.enforce_message_limits_and_moderation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_limit integer;
  v_message_count integer;
  v_content_blocked boolean;
begin
  if new.sender_id is distinct from (select auth.uid()) then
    raise exception using errcode = '42501', message = 'Message sender must match the authenticated user.';
  end if;

  new.created_at := now();

  perform pg_advisory_xact_lock(
    918273646,
    hashtext(new.sender_id::text)
  );

  select settings.max_messages_per_minute
    into v_limit
  from public.system_settings as settings
  where settings.singleton;
  v_limit := coalesce(v_limit, 30);

  select count(*)::integer
    into v_message_count
  from public.messages as message
  where message.sender_id = new.sender_id
    and message.created_at > now() - interval '1 minute';

  if v_message_count >= v_limit then
    raise exception using
      errcode = 'P0001',
      message = 'RATE_LIMIT_MESSAGES: Please wait before sending more messages.';
  end if;

  select exists (
    select 1
    from public.blocked_content_terms as blocked
    where blocked.is_active
      and (
        (
          blocked.match_type = 'phrase'
          and position(lower(blocked.pattern) in lower(new.body)) > 0
        )
        or (
          blocked.match_type = 'link'
          and exists (
            select 1
            from regexp_matches(
              lower(new.body),
              '(https?://|www\.)[^[:space:]<>()]+',
              'g'
            ) as url_match(url_parts)
            where position(lower(blocked.pattern) in url_match.url_parts[1]) > 0
          )
        )
      )
  )
    into v_content_blocked;

  if v_content_blocked then
    raise exception using
      errcode = 'P0001',
      message = 'CONTENT_BLOCKED: This message contains content that is not allowed.';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_message_limits_and_moderation()
  from public, anon, authenticated;

drop trigger if exists enforce_message_limits_and_moderation on public.messages;
create trigger enforce_message_limits_and_moderation
  before insert on public.messages
  for each row execute function public.enforce_message_limits_and_moderation();

create or replace function public.write_admin_audit_log()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_admin_id uuid := (select auth.uid());
  v_before jsonb;
  v_after jsonb;
  v_target jsonb;
  v_target_id text;
begin
  if v_admin_id is null then
    if session_user in ('postgres', 'supabase_admin')
      and tg_table_name = 'admin_users'
      and tg_op = 'INSERT'
    then
      v_admin_id := new.user_id;
    else
      raise exception using errcode = '42501', message = 'Authenticated admin action required for audit logging.';
    end if;
  end if;

  if tg_op <> 'INSERT' then
    v_before := to_jsonb(old);
  end if;
  if tg_op <> 'DELETE' then
    v_after := to_jsonb(new);
  end if;
  v_target := coalesce(v_after, v_before);
  v_target_id := coalesce(
    v_target ->> 'id',
    v_target ->> 'ip_address',
    v_target ->> 'user_id',
    v_target ->> 'singleton'
  );

  if tg_table_name = 'banned_ips' then
    v_target_id := '[redacted]';
    v_before := v_before - 'ip_address';
    v_after := v_after - 'ip_address';
  end if;

  insert into public.admin_audit_logs (
    admin_id,
    action,
    target_type,
    target_id,
    details
  )
  values (
    v_admin_id,
    lower(tg_op),
    tg_table_name,
    v_target_id,
    jsonb_build_object('before', v_before, 'after', v_after)
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

update public.admin_audit_logs
set target_id = case
      when target_type = 'banned_ips' then '[redacted]'
      else target_id
    end,
    details = details
      #- '{before,ip_address}'
      #- '{after,ip_address}'
      #- '{ip_address}'
where (target_type = 'banned_ips' and action in ('insert', 'update', 'delete'))
   or (target_type = 'chat_room' and details ? 'ip_address');

drop trigger if exists admin_users_audit on public.admin_users;
create trigger admin_users_audit
  after insert or update or delete on public.admin_users
  for each row execute function public.write_admin_audit_log();

drop trigger if exists moderation_terms_audit on public.moderation_terms;
create trigger moderation_terms_audit
  after insert or update or delete on public.moderation_terms
  for each row execute function public.write_admin_audit_log();

drop trigger if exists blocked_content_terms_audit on public.blocked_content_terms;
create trigger blocked_content_terms_audit
  after insert or update or delete on public.blocked_content_terms
  for each row execute function public.write_admin_audit_log();

drop trigger if exists banned_ips_audit on public.banned_ips;
create trigger banned_ips_audit
  after insert or update or delete on public.banned_ips
  for each row execute function public.write_admin_audit_log();

drop trigger if exists system_settings_audit on public.system_settings;
create trigger system_settings_audit
  after update on public.system_settings
  for each row execute function public.write_admin_audit_log();

drop trigger if exists reports_status_audit on public.reports;
create trigger reports_status_audit
  after update of status on public.reports
  for each row execute function public.write_admin_audit_log();

create or replace function public.match_stranger(
  p_language text default null,
  p_country text default null
)
returns table (room_id uuid, matched boolean)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := auth.uid();
  v_language text := nullif(lower(btrim(p_language)), '');
  v_country text := nullif(upper(btrim(p_country)), '');
  v_candidate_id uuid;
  v_room_id uuid;
  v_already_queued boolean;
  v_last_request_at timestamptz;
  v_cooldown integer;
  v_maintenance_mode boolean;
  v_read_only_mode boolean;
  v_allow_guest_login boolean;
  v_max_concurrent_users integer;
  v_concurrent_user_count integer;
begin
  if v_user_id is null then
    raise exception using
      errcode = '28000',
      message = 'Authentication is required to match with a stranger.';
  end if;

  if v_language is not null and char_length(v_language) not between 2 and 35 then
    raise exception using
      errcode = '22023',
      message = 'Language must contain between 2 and 35 characters.';
  end if;

  if v_country is not null and char_length(v_country) <> 2 then
    raise exception using
      errcode = '22023',
      message = 'Country must be a two-letter code.';
  end if;

  perform pg_advisory_xact_lock(918273645, 1);

  select room.id
    into v_room_id
  from public.chat_rooms as room
  where room.status = 'active'
    and (room.user_one_id = v_user_id or room.user_two_id = v_user_id)
  limit 1;

  if v_room_id is not null then
    delete from public.waiting_queue as queue
    where queue.user_id = v_user_id;

    return query select v_room_id, false;
    return;
  end if;

  select
    settings.maintenance_mode,
    settings.read_only_mode,
    settings.allow_guest_login,
    settings.max_concurrent_users
    into
      v_maintenance_mode,
      v_read_only_mode,
      v_allow_guest_login,
      v_max_concurrent_users
  from public.system_settings as settings
  where settings.singleton;

  if coalesce(v_maintenance_mode, false) then
    raise exception using
      errcode = 'P0001',
      message = 'المطابقة متوقفة مؤقتًا بسبب الصيانة.';
  end if;
  if coalesce(v_read_only_mode, false) then
    raise exception using
      errcode = 'P0001',
      message = 'READ_ONLY_MODE';
  end if;
  if coalesce(auth.jwt() ->> 'is_anonymous', 'false') = 'true'
    and not coalesce(v_allow_guest_login, true)
  then
    raise exception using
      errcode = 'P0001',
      message = 'GUEST_LOGIN_DISABLED';
  end if;

  select exists (
    select 1
    from public.waiting_queue as queue
    where queue.user_id = v_user_id
  )
    into v_already_queued;

  if not v_already_queued then
    select count(*)::integer
      into v_concurrent_user_count
    from (
      select queue.user_id
      from public.waiting_queue as queue
      union
      select room.user_one_id
      from public.chat_rooms as room
      where room.status = 'active'
      union
      select room.user_two_id
      from public.chat_rooms as room
      where room.status = 'active'
    ) as connected_users;

    if v_concurrent_user_count >= coalesce(v_max_concurrent_users, 500) then
      raise exception using
        errcode = 'P0001',
        message = 'MATCH_CAPACITY_REACHED';
    end if;

    select settings.matchmaking_cooldown_seconds
      into v_cooldown
    from public.system_settings as settings
    where settings.singleton;
    v_cooldown := coalesce(v_cooldown, 5);

    select limits.last_requested_at
      into v_last_request_at
    from public.matchmaking_rate_limits as limits
    where limits.user_id = v_user_id
    for update;

    if v_cooldown > 0
      and v_last_request_at is not null
      and v_last_request_at + make_interval(secs => v_cooldown) > now()
    then
      raise exception using
        errcode = 'P0001',
        message = 'RATE_LIMIT_MATCH: Please wait before starting another match.';
    end if;

    insert into public.matchmaking_rate_limits (user_id, last_requested_at)
    values (v_user_id, now())
    on conflict (user_id) do update
      set last_requested_at = excluded.last_requested_at;
  end if;

  insert into public.waiting_queue (
    user_id,
    preferred_language,
    preferred_country
  )
  values (v_user_id, v_language, v_country)
  on conflict (user_id) do update
    set preferred_language = excluded.preferred_language,
        preferred_country = excluded.preferred_country;

  select queue.user_id
    into v_candidate_id
  from public.waiting_queue as queue
  where queue.user_id <> v_user_id
    and not exists (
      select 1
      from public.chat_rooms as room
      where room.status = 'active'
        and (
          room.user_one_id = queue.user_id
          or room.user_two_id = queue.user_id
        )
    )
    and not exists (
      select 1
      from public.blocked_sessions as block
      where (
        block.blocker_id = v_user_id
        and block.blocked_user_id = queue.user_id
      )
      or (
        block.blocker_id = queue.user_id
        and block.blocked_user_id = v_user_id
      )
    )
    and not exists (
      select 1
      from public.user_sessions_ip as session
      join public.banned_ips as ban
        on ban.ip_address = session.ip_address
      where session.user_id = queue.user_id
        and (ban.expires_at is null or ban.expires_at > now())
    )
  order by
    (
      case
        when v_language is not null
          and queue.preferred_language = v_language then 1
        else 0
      end
      +
      case
        when v_country is not null
          and queue.preferred_country = v_country then 1
        else 0
      end
    ) desc,
    random()
  limit 1
  for update skip locked;

  if v_candidate_id is null then
    return query select null::uuid, false;
    return;
  end if;

  insert into public.chat_rooms (user_one_id, user_two_id)
  values (v_user_id, v_candidate_id)
  returning id into v_room_id;

  delete from public.waiting_queue as queue
  where queue.user_id in (v_user_id, v_candidate_id);

  return query select v_room_id, true;
end;
$$;

create or replace function public.remove_banned_users_from_queue()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.expires_at is null or new.expires_at > now() then
    delete from public.waiting_queue as queue
    using public.user_sessions_ip as session
    where session.user_id = queue.user_id
      and session.ip_address = new.ip_address;
  end if;
  return new;
end;
$$;

drop trigger if exists remove_banned_users_from_queue on public.banned_ips;
create trigger remove_banned_users_from_queue
  after insert or update on public.banned_ips
  for each row execute function public.remove_banned_users_from_queue();

create or replace function public.enforce_waiting_queue_ip_check()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_ip_address inet;
  v_ban_reason text;
  v_expires_at timestamptz;
begin
  if (select auth.uid()) is null or new.user_id <> (select auth.uid()) then
    raise exception using errcode = '42501', message = 'Authenticated user IP check required before matchmaking.';
  end if;

  select session.ip_address
    into v_ip_address
  from public.user_sessions_ip as session
  where session.user_id = new.user_id;

  if v_ip_address is null then
    raise exception using errcode = '42501', message = 'Complete the server IP check before matchmaking.';
  end if;

  select ban.reason, ban.expires_at
    into v_ban_reason, v_expires_at
  from public.banned_ips as ban
  where ban.ip_address = v_ip_address
    and (ban.expires_at is null or ban.expires_at > now())
  limit 1;

  if found then
    raise exception using
      errcode = '42501',
      message = case
        when v_expires_at is null then
          format('This IP address is permanently banned. Reason: %s', v_ban_reason)
        else
          format(
            'This IP address is banned until %s. Reason: %s',
            to_char(v_expires_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"'),
            v_ban_reason
          )
      end;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_waiting_queue_ip_check() from public, anon, authenticated;
drop trigger if exists waiting_queue_ip_check on public.waiting_queue;
create trigger waiting_queue_ip_check
  before insert or update on public.waiting_queue
  for each row execute function public.enforce_waiting_queue_ip_check();

-- Bootstrap the first admin by replacing the email below and running manually:
-- insert into public.admin_users (
--   user_id, email, role, can_view_chats, can_view_reports, can_ban_ips,
--   can_manage_admins, can_manage_settings, is_active
-- )
-- select id, email, 'super_admin', true, true, true, true, true, true
-- from auth.users
-- where lower(email) = lower('admin@example.com')
-- ;

drop function if exists public.admin_get_dashboard_stats();
create function public.admin_get_dashboard_stats()
returns table (
  queue_count bigint,
  active_rooms bigint,
  total_conversations bigint,
  pending_reports bigint,
  active_bans bigint,
  maintenance_mode boolean
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.is_active_admin() then
    raise exception using errcode = '42501', message = 'Active admin access required.';
  end if;

  return query
  select
    case when public.has_admin_permission('can_view_chats')
      then (select count(*) from public.waiting_queue)
      else null::bigint
    end,
    case when public.has_admin_permission('can_view_chats')
      then (select count(*) from public.chat_rooms as room where room.status = 'active')
      else null::bigint
    end,
    case when public.has_admin_permission('can_view_chats')
      then (select count(*) from public.chat_rooms)
      else null::bigint
    end,
    case when public.has_admin_permission('can_view_reports')
      then (select count(*) from public.reports as report where report.status = 'pending')
      else null::bigint
    end,
    case when public.has_admin_permission('can_ban_ips')
      then (
        select count(*)
        from public.banned_ips as ban
        where ban.expires_at is null or ban.expires_at > now()
      )
      else null::bigint
    end,
    (
      select settings.maintenance_mode
      from public.system_settings as settings
      where settings.singleton
    );
end;
$$;

create or replace function public.admin_list_visitor_profiles(
  p_search text default null,
  p_account_type text default 'all',
  p_age_range text default null,
  p_sort_by text default 'created_at',
  p_sort_direction text default 'desc',
  p_page_size integer default 30,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_search text := left(
    nullif(regexp_replace(btrim(coalesce(p_search, '')), '^@', ''), ''),
    120
  );
  v_account_type text := coalesce(nullif(lower(btrim(p_account_type)), ''), 'all');
  v_age_range text := nullif(btrim(p_age_range), '');
  v_sort_by text := coalesce(nullif(lower(btrim(p_sort_by)), ''), 'created_at');
  v_sort_direction text :=
    coalesce(nullif(lower(btrim(p_sort_direction)), ''), 'desc');
  v_page_size integer := greatest(1, least(coalesce(p_page_size, 30), 100));
  v_offset integer := coalesce(p_offset, 0);
  v_can_view_ip boolean;
  v_total_count bigint;
  v_filtered_count bigint;
  v_profiles jsonb;
begin
  if not public.has_admin_permission('can_view_visitor_profiles') then
    raise exception using
      errcode = '42501',
      message = 'Visitor profile viewing permission required.';
  end if;

  if v_account_type not in ('all', 'username', 'guest') then
    raise exception using errcode = '22023', message = 'Invalid account type filter.';
  end if;
  if v_age_range is not null
    and v_age_range not in ('16-21', '22-28', '29-39', '40-49', '50-60')
  then
    raise exception using errcode = '22023', message = 'Invalid age range filter.';
  end if;
  if v_sort_by not in ('created_at', 'updated_at', 'username', 'display_name') then
    raise exception using errcode = '22023', message = 'Invalid visitor profile sort field.';
  end if;
  if v_sort_direction not in ('asc', 'desc') then
    raise exception using errcode = '22023', message = 'Invalid visitor profile sort direction.';
  end if;
  if v_offset < 0 then
    raise exception using errcode = '22023', message = 'Visitor profile offset cannot be negative.';
  end if;

  v_can_view_ip := public.has_admin_permission('can_ban_ips');

  insert into public.admin_audit_logs (
    admin_id, action, target_type, target_id, details
  )
  values (
    (select auth.uid()),
    'view_list',
    'visitor_profiles',
    'page',
    jsonb_build_object(
      'account_type', v_account_type,
      'age_range', v_age_range,
      'sort_by', v_sort_by,
      'sort_direction', v_sort_direction,
      'page_size', v_page_size,
      'offset', v_offset
    )
  );

  select count(*)::bigint
    into v_total_count
  from public.visitor_profiles as profile;

  select count(*)::bigint
    into v_filtered_count
  from public.visitor_profiles as profile
  where (
      v_search is null
      or position(
        lower(v_search)
        in lower(concat_ws(' ', profile.username, profile.display_name))
      ) > 0
    )
    and (
      v_account_type = 'all'
      or (v_account_type = 'username' and profile.username is not null)
      or (v_account_type = 'guest' and profile.username is null)
    )
    and (v_age_range is null or profile.age_range = v_age_range);

  with filtered as (
    select
      profile.visitor_id,
      profile.gender,
      profile.age_range,
      profile.show_name,
      profile.display_name,
      profile.username,
      profile.is_starred,
      profile.terms_accepted_at,
      profile.created_at,
      profile.updated_at,
      security.ip_address
    from public.visitor_profiles as profile
    left join public.visitor_profile_security as security
      on v_can_view_ip
      and security.visitor_id = profile.visitor_id
    where (
        v_search is null
        or position(
          lower(v_search)
          in lower(concat_ws(' ', profile.username, profile.display_name))
        ) > 0
      )
      and (
        v_account_type = 'all'
        or (v_account_type = 'username' and profile.username is not null)
        or (v_account_type = 'guest' and profile.username is null)
      )
      and (v_age_range is null or profile.age_range = v_age_range)
  ),
  ranked as (
    select
      filtered.*,
      row_number() over (
        order by
          case when v_sort_by = 'created_at' and v_sort_direction = 'asc'
            then filtered.created_at end asc nulls last,
          case when v_sort_by = 'created_at' and v_sort_direction = 'desc'
            then filtered.created_at end desc nulls last,
          case when v_sort_by = 'updated_at' and v_sort_direction = 'asc'
            then filtered.updated_at end asc nulls last,
          case when v_sort_by = 'updated_at' and v_sort_direction = 'desc'
            then filtered.updated_at end desc nulls last,
          case when v_sort_by = 'username' and v_sort_direction = 'asc'
            then lower(filtered.username) end asc nulls last,
          case when v_sort_by = 'username' and v_sort_direction = 'desc'
            then lower(filtered.username) end desc nulls last,
          case when v_sort_by = 'display_name' and v_sort_direction = 'asc'
            then lower(filtered.display_name) end asc nulls last,
          case when v_sort_by = 'display_name' and v_sort_direction = 'desc'
            then lower(filtered.display_name) end desc nulls last,
          filtered.visitor_id
      ) as page_order
    from filtered
  ),
  paged as (
    select *
    from ranked
    where page_order > v_offset
      and page_order <= v_offset + v_page_size
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'visitor_id', paged.visitor_id,
        'gender', paged.gender,
        'age_range', paged.age_range,
        'show_name', paged.show_name,
        'display_name', paged.display_name,
        'username', paged.username,
        'is_starred', coalesce(paged.is_starred, false),
        'terms_accepted_at', paged.terms_accepted_at,
        'created_at', paged.created_at,
        'updated_at', paged.updated_at
      )
      || case
        when v_can_view_ip then jsonb_build_object('ip_address', paged.ip_address::text)
        else '{}'::jsonb
      end
      order by paged.page_order
    ),
    '[]'::jsonb
  )
    into v_profiles
  from paged;

  return jsonb_build_object(
    'total_count', v_total_count,
    'filtered_count', v_filtered_count,
    'profiles', v_profiles
  );
end;
$$;

comment on function public.admin_list_visitor_profiles(
  text, text, text, text, text, integer, integer
) is
  'Lists visitor profile fields for active admins with can_view_visitor_profiles; IP is included only with can_ban_ips.';

create or replace function public.admin_set_visitor_star(
  p_visitor_id uuid,
  p_is_starred boolean
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_updated boolean;
begin
  if not public.has_admin_permission('can_view_visitor_profiles') then
    raise exception using
      errcode = '42501',
      message = 'Visitor profile management permission required.';
  end if;

  update public.visitor_profiles
  set is_starred = p_is_starred,
      updated_at = now()
  where visitor_id = p_visitor_id
  returning true into v_updated;

  if coalesce(v_updated, false) then
    insert into public.admin_audit_logs (
      admin_id, action, target_type, target_id, details
    )
    values (
      (select auth.uid()),
      case when p_is_starred then 'award_star' else 'revoke_star' end,
      'visitor_profile',
      p_visitor_id::text,
      jsonb_build_object('is_starred', p_is_starred)
    );
  end if;

  return coalesce(v_updated, false);
end;
$$;

revoke all on function public.admin_set_visitor_star(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_set_visitor_star(uuid, boolean)
  to authenticated;

create or replace function public.admin_clear_visitor_username(
  p_visitor_id uuid
)
returns table (
  cleared boolean,
  previous_username text
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_previous_username text;
begin
  if not public.has_admin_permission('can_view_visitor_profiles') then
    raise exception using
      errcode = '42501',
      message = 'Visitor profile management permission required.';
  end if;

  select profile.username
    into v_previous_username
  from public.visitor_profiles as profile
  where profile.visitor_id = p_visitor_id
  for update;

  if not found or v_previous_username is null then
    return query select false, null::text;
    return;
  end if;

  update public.visitor_profiles as profile
  set username = null,
      updated_at = now()
  where profile.visitor_id = p_visitor_id;

  insert into public.admin_audit_logs (
    admin_id, action, target_type, target_id, details
  )
  values (
    (select auth.uid()),
    'clear_username',
    'visitor_profile',
    p_visitor_id::text,
    jsonb_build_object('previous_username', v_previous_username)
  );

  return query select true, v_previous_username;
end;
$$;

comment on function public.admin_clear_visitor_username(uuid) is
  'Clears a visitor username for an authorized dashboard admin and records the old username in the audit log.';

revoke all on function public.admin_clear_visitor_username(uuid)
  from public, anon, authenticated;
grant execute on function public.admin_clear_visitor_username(uuid)
  to authenticated;

create or replace function public.admin_get_activity_analytics()
returns table (
  activity_date date,
  conversations bigint,
  reports bigint
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.is_active_admin() then
    raise exception using errcode = '42501', message = 'Active admin access required.';
  end if;

  return query
  with days as (
    select generated.day::date as activity_date
    from generate_series(
      current_date - 6,
      current_date,
      interval '1 day'
    ) as generated(day)
  )
  select
    days.activity_date,
    case
      when public.has_admin_permission('can_view_chats') then (
        select count(*)::bigint
        from public.chat_rooms as room
        where room.created_at >= days.activity_date::timestamptz
          and room.created_at < (days.activity_date + 1)::timestamptz
      )
      else null::bigint
    end,
    case
      when public.has_admin_permission('can_view_reports') then (
        select count(*)::bigint
        from public.reports as report
        where report.created_at >= days.activity_date::timestamptz
          and report.created_at < (days.activity_date + 1)::timestamptz
      )
      else null::bigint
    end
  from days
  order by days.activity_date;
end;
$$;

drop function if exists public.admin_list_reports(text);
create function public.admin_list_reports(p_status text default 'all')
returns table (
  id uuid,
  reporter_id uuid,
  reported_user_id uuid,
  room_id uuid,
  video_room_id uuid,
  report_type text,
  reason text,
  status text,
  created_at timestamptz,
  reported_ip_address inet,
  room_active boolean,
  room_expires_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_status text := coalesce(nullif(lower(btrim(p_status)), ''), 'all');
begin
  if not public.has_admin_permission('can_view_reports') then
    raise exception using errcode = '42501', message = 'Report viewing permission required.';
  end if;
  if v_status not in ('all', 'pending', 'reviewed', 'dismissed') then
    raise exception using errcode = '22023', message = 'Invalid report status filter.';
  end if;

  insert into public.admin_audit_logs (
    admin_id, action, target_type, target_id, details
  )
  values (
    (select auth.uid()),
    'view_list',
    'reports',
    v_status,
    jsonb_build_object('status', v_status)
  );

  return query
  select
    report.id,
    report.reporter_id,
    report.reported_user_id,
    report.room_id,
    report.video_room_id,
    case when report.video_room_id is null then 'chat' else 'video' end,
    report.reason,
    report.status,
    report.created_at,
    case
      when public.has_admin_permission('can_ban_ips') then session.ip_address
      else null
    end,
    coalesce(room.status = 'active', false),
    room.expires_at
  from public.reports as report
  left join public.user_sessions_ip as session
    on session.user_id = report.reported_user_id
  left join public.chat_rooms as room
    on room.id = report.room_id
  where v_status = 'all' or report.status = v_status
  order by report.created_at desc;
end;
$$;

create or replace function public.admin_list_chat_rooms(
  p_search text default null,
  p_status text default 'all'
)
returns table (
  room_id uuid,
  user_one_id uuid,
  user_two_id uuid,
  status text,
  created_at timestamptz,
  ended_at timestamptz,
  expires_at timestamptz,
  has_reports boolean,
  has_flagged_words boolean
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_search text := nullif(btrim(p_search), '');
  v_status text := coalesce(nullif(lower(btrim(p_status)), ''), 'all');
begin
  if not public.has_admin_permission('can_view_chats') then
    raise exception using errcode = '42501', message = 'Chat viewing permission required.';
  end if;
  if v_status not in ('all', 'active', 'ended') then
    raise exception using errcode = '22023', message = 'Invalid chat status filter.';
  end if;

  insert into public.admin_audit_logs (
    admin_id, action, target_type, target_id, details
  )
  values (
    (select auth.uid()),
    'view_list',
    'chat_rooms',
    coalesce(v_search, v_status),
    jsonb_build_object('search', v_search, 'status', v_status)
  );

  return query
  select
    room.id,
    room.user_one_id,
    room.user_two_id,
    room.status,
    room.created_at,
    room.ended_at,
    room.expires_at,
    exists (
      select 1
      from public.reports as report
      where report.room_id = room.id
    ),
    exists (
      select 1
      from public.messages as message
      join public.moderation_terms as term
        on position(lower(term.term) in lower(message.body)) > 0
      where message.room_id = room.id
        and message.expires_at > now()
    )
  from public.chat_rooms as room
  where room.expires_at > now()
    and (v_status = 'all' or room.status = v_status)
    and (v_search is null or room.id::text ilike '%' || v_search || '%')
  order by room.created_at desc
  limit 500;
end;
$$;

drop function if exists public.admin_read_chat_room(uuid);
create function public.admin_read_chat_room(p_room_id uuid)
returns table (
  id uuid,
  room_id uuid,
  sender_id uuid,
  body text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.has_admin_permission('can_view_chats') then
    raise exception using errcode = '42501', message = 'Chat viewing permission required.';
  end if;
  if not exists (
    select 1 from public.chat_rooms as room where room.id = p_room_id
  ) then
    raise exception using errcode = 'P0002', message = 'Chat room not found.';
  end if;

  insert into public.admin_audit_logs (
    admin_id, action, target_type, target_id, details
  )
  values (
    (select auth.uid()),
    'read_messages',
    'chat_room',
    p_room_id::text,
    '{}'::jsonb
  );

  return query
  select message.id, message.room_id, message.sender_id, message.body, message.created_at
  from public.messages as message
  where message.room_id = p_room_id
  order by message.created_at asc;
end;
$$;

create or replace function public.admin_read_report_chat(p_report_id uuid)
returns table (
  id uuid,
  room_id uuid,
  sender_id uuid,
  body text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_room_id uuid;
begin
  if not public.has_admin_permission('can_view_reports') then
    raise exception using errcode = '42501', message = 'Report viewing permission required.';
  end if;

  select report.room_id
    into v_room_id
  from public.reports as report
  where report.id = p_report_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Report not found.';
  end if;

  insert into public.admin_audit_logs (
    admin_id, action, target_type, target_id, details
  )
  values (
    (select auth.uid()),
    'read_report_chat',
    'report',
    p_report_id::text,
    jsonb_build_object('room_id', v_room_id)
  );

  return query
  select message.id, message.room_id, message.sender_id, message.body, message.created_at
  from public.messages as message
  where message.room_id = v_room_id
  order by message.created_at asc;
end;
$$;

create or replace function public.admin_get_room_user_ips(p_room_id uuid)
returns table (user_id uuid, ip_address inet)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_one_id uuid;
  v_user_two_id uuid;
begin
  if not public.has_admin_permission('can_view_chats')
    or not public.has_admin_permission('can_ban_ips')
  then
    raise exception using errcode = '42501', message = 'Chat and IP-ban permissions are required.';
  end if;

  select room.user_one_id, room.user_two_id
    into v_user_one_id, v_user_two_id
  from public.chat_rooms as room
  where room.id = p_room_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'Chat room not found.';
  end if;

  insert into public.admin_audit_logs (
    admin_id, action, target_type, target_id, details
  )
  values (
    (select auth.uid()),
    'view_participant_ips',
    'chat_room',
    p_room_id::text,
    jsonb_build_object('user_one_id', v_user_one_id, 'user_two_id', v_user_two_id)
  );

  return query
  select session.user_id, session.ip_address
  from public.user_sessions_ip as session
  where session.user_id in (v_user_one_id, v_user_two_id);
end;
$$;

create or replace function public.admin_set_report_status(
  p_report_id uuid,
  p_status text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_updated_id uuid;
begin
  if not public.has_admin_permission('can_view_reports') then
    raise exception using errcode = '42501', message = 'Report viewing permission required.';
  end if;
  if p_status is null or p_status not in ('reviewed', 'dismissed') then
    raise exception using errcode = '22023', message = 'Invalid report status.';
  end if;

  update public.reports as report
  set status = p_status
  where report.id = p_report_id
  returning report.id into v_updated_id;

  if v_updated_id is null then
    raise exception using errcode = 'P0002', message = 'Report not found.';
  end if;
  return true;
end;
$$;

create or replace function public.admin_force_end_chat_room(p_room_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_status text;
  v_ended_at timestamptz;
begin
  if not public.has_admin_permission('can_view_chats') then
    raise exception using errcode = '42501', message = 'Chat viewing permission required.';
  end if;

  select room.status, room.ended_at
    into v_status, v_ended_at
  from public.chat_rooms as room
  where room.id = p_room_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Chat room not found.';
  end if;
  if v_status = 'ended' then
    return false;
  end if;

  update public.chat_rooms as room
  set status = 'ended',
      ended_at = now()
  where room.id = p_room_id;

  insert into public.admin_audit_logs (
    admin_id, action, target_type, target_id, details
  )
  values (
    (select auth.uid()),
    'force_end',
    'chat_room',
    p_room_id::text,
    jsonb_build_object('previous_status', v_status, 'ended_at', now())
  );

  return true;
end;
$$;

create or replace function public.admin_ban_ip(
  p_ip_address text,
  p_reason text,
  p_duration text,
  p_user_id uuid default null,
  p_room_id uuid default null,
  p_report_id uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_ip_address inet;
  v_session_ip inet;
  v_expires_at timestamptz;
  v_room_user_one_id uuid;
  v_room_user_two_id uuid;
  v_room_status text;
  v_reported_user_id uuid;
  v_report_room_id uuid;
  v_report_video_room_id uuid;
begin
  if not public.has_admin_permission('can_ban_ips') then
    raise exception using errcode = '42501', message = 'IP ban permission required.';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 1 and 2000 then
    raise exception using errcode = '22023', message = 'A ban reason is required.';
  end if;
  if p_duration is null or p_duration not in ('24h', '7d', 'permanent') then
    raise exception using errcode = '22023', message = 'Invalid IP ban duration.';
  end if;

  begin
    v_ip_address := btrim(p_ip_address)::inet;
  exception when invalid_text_representation then
    raise exception using errcode = '22023', message = 'Invalid IP address.';
  end;
  if v_ip_address is null then
    raise exception using errcode = '22023', message = 'Invalid IP address.';
  end if;
  if (family(v_ip_address) = 4 and masklen(v_ip_address) <> 32)
    or (family(v_ip_address) = 6 and masklen(v_ip_address) <> 128)
  then
    raise exception using errcode = '22023', message = 'A single IP address is required, not a network range.';
  end if;
  v_expires_at := case p_duration
    when '24h' then now() + interval '24 hours'
    when '7d' then now() + interval '7 days'
    else null
  end;

  if p_user_id is null then
    if p_room_id is not null or p_report_id is not null then
      raise exception using errcode = '22023', message = 'A user ID is required for contextual IP bans.';
    end if;
  else
    if p_report_id is not null then
      if not public.has_admin_permission('can_view_reports') then
        raise exception using errcode = '42501', message = 'Report viewing permission required.';
      end if;
      select report.reported_user_id, report.room_id, report.video_room_id
        into v_reported_user_id, v_report_room_id, v_report_video_room_id
      from public.reports as report
      where report.id = p_report_id;
      if not found
        or v_reported_user_id <> p_user_id
        or (
          v_report_video_room_id is null
          and (p_room_id is null or v_report_room_id is distinct from p_room_id)
        )
        or (
          v_report_video_room_id is not null
          and p_room_id is not null
        )
      then
        raise exception using errcode = '42501', message = 'The report does not match the ban target.';
      end if;
    else
      if p_room_id is null then
        raise exception using errcode = '22023', message = 'A chat room is required for a participant IP ban.';
      end if;
      if not public.has_admin_permission('can_view_chats') then
        raise exception using errcode = '42501', message = 'Chat viewing permission required.';
      end if;
    end if;

    select session.ip_address
      into v_session_ip
    from public.user_sessions_ip as session
    where session.user_id = p_user_id;
    if not found or v_session_ip <> v_ip_address then
      raise exception using errcode = 'P0002', message = 'The user''s recorded IP has changed or is unavailable.';
    end if;

    if p_room_id is not null then
      select room.user_one_id, room.user_two_id, room.status
        into v_room_user_one_id, v_room_user_two_id, v_room_status
      from public.chat_rooms as room
      where room.id = p_room_id
      for update;
      if not found
        or p_user_id not in (v_room_user_one_id, v_room_user_two_id)
      then
        raise exception using errcode = '42501', message = 'The user is not a participant in this room.';
      end if;
    end if;
  end if;

  insert into public.banned_ips (ip_address, reason, banned_by, expires_at)
  values (v_ip_address, btrim(p_reason), (select auth.uid()), v_expires_at)
  on conflict (ip_address) do update
    set reason = excluded.reason,
        expires_at = excluded.expires_at;

  if p_room_id is not null and v_room_status = 'active' then
    update public.chat_rooms as room
    set status = 'ended',
        ended_at = now()
    where room.id = p_room_id;

    insert into public.admin_audit_logs (
      admin_id, action, target_type, target_id, details
    )
    values (
      (select auth.uid()),
      'force_end_for_ip_ban',
      'chat_room',
      p_room_id::text,
      jsonb_build_object('user_id', p_user_id)
    );
  end if;

  return true;
end;
$$;

create or replace function public.admin_unban_ip(p_ip_address text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_ip_address inet;
  v_deleted integer;
begin
  if not public.has_admin_permission('can_ban_ips') then
    raise exception using errcode = '42501', message = 'IP ban permission required.';
  end if;

  begin
    v_ip_address := btrim(p_ip_address)::inet;
  exception when invalid_text_representation then
    raise exception using errcode = '22023', message = 'Invalid IP address.';
  end;
  if v_ip_address is null then
    raise exception using errcode = '22023', message = 'Invalid IP address.';
  end if;
  if (family(v_ip_address) = 4 and masklen(v_ip_address) <> 32)
    or (family(v_ip_address) = 6 and masklen(v_ip_address) <> 128)
  then
    raise exception using errcode = '22023', message = 'A single IP address is required, not a network range.';
  end if;

  delete from public.banned_ips as ban
  where ban.ip_address = v_ip_address;
  get diagnostics v_deleted = row_count;
  if v_deleted = 0 then
    raise exception using errcode = 'P0002', message = 'IP ban not found.';
  end if;
  return true;
end;
$$;

create or replace function public.admin_list_banned_ips()
returns table (
  ip_address inet,
  reason text,
  banned_by uuid,
  banned_by_email text,
  expires_at timestamptz,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.has_admin_permission('can_ban_ips') then
    raise exception using errcode = '42501', message = 'IP ban permission required.';
  end if;

  insert into public.admin_audit_logs (
    admin_id, action, target_type, target_id, details
  )
  values (
    (select auth.uid()),
    'view_list',
    'banned_ips',
    'active',
    '{}'::jsonb
  );

  return query
  select
    ban.ip_address,
    ban.reason,
    ban.banned_by,
    admin.email,
    ban.expires_at,
    ban.created_at
  from public.banned_ips as ban
  left join public.admin_users as admin
    on admin.user_id = ban.banned_by
  where ban.expires_at is null or ban.expires_at > now()
  order by ban.created_at desc;
end;
$$;

create or replace function public.admin_list_moderation_terms()
returns table (
  id uuid,
  term text,
  created_by uuid,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.has_admin_permission('can_manage_settings') then
    raise exception using errcode = '42501', message = 'Settings management permission required.';
  end if;

  insert into public.admin_audit_logs (
    admin_id, action, target_type, target_id, details
  )
  values (
    (select auth.uid()),
    'view_list',
    'moderation_terms',
    'all',
    '{}'::jsonb
  );

  return query
  select term.id, term.term, term.created_by, term.created_at
  from public.moderation_terms as term
  order by term.created_at desc;
end;
$$;

create or replace function public.admin_warn_reported_user(
  p_report_id uuid,
  p_message text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_warning_id uuid;
  v_message text := btrim(p_message);
begin
  if not public.has_admin_permission('can_view_reports') then
    raise exception using errcode = '42501', message = 'Report viewing permission required.';
  end if;
  if v_message is null or char_length(v_message) not between 1 and 1000 then
    raise exception using errcode = '22023', message = 'A warning message is required.';
  end if;

  select report.reported_user_id
    into v_user_id
  from public.reports as report
  where report.id = p_report_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Report not found.';
  end if;

  insert into public.user_warnings (
    report_id, user_id, issued_by, message
  )
  values (
    p_report_id, v_user_id, (select auth.uid()), v_message
  )
  returning id into v_warning_id;

  insert into public.admin_audit_logs (
    admin_id, action, target_type, target_id, details
  )
  values (
    (select auth.uid()),
    'warn',
    'reports',
    p_report_id::text,
    jsonb_build_object('user_id', v_user_id, 'warning_id', v_warning_id)
  );

  return v_warning_id;
end;
$$;

revoke all on function public.admin_get_dashboard_stats() from public, anon, authenticated;
revoke all on function public.admin_list_visitor_profiles(
  text, text, text, text, text, integer, integer
) from public, anon, authenticated;
revoke all on function public.admin_set_visitor_star(uuid, boolean)
  from public, anon, authenticated;
revoke all on function public.admin_clear_visitor_username(uuid)
  from public, anon, authenticated;
revoke all on function public.admin_get_activity_analytics()
  from public, anon, authenticated;
revoke all on function public.admin_list_reports(text) from public, anon, authenticated;
revoke all on function public.admin_list_chat_rooms(text, text) from public, anon, authenticated;
revoke all on function public.admin_read_chat_room(uuid) from public, anon, authenticated;
revoke all on function public.admin_read_report_chat(uuid) from public, anon, authenticated;
revoke all on function public.admin_get_room_user_ips(uuid) from public, anon, authenticated;
revoke all on function public.admin_set_report_status(uuid, text) from public, anon, authenticated;
revoke all on function public.admin_force_end_chat_room(uuid) from public, anon, authenticated;
revoke all on function public.admin_ban_ip(text, text, text, uuid, uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.admin_unban_ip(text) from public, anon, authenticated;
revoke all on function public.admin_list_banned_ips() from public, anon, authenticated;
revoke all on function public.admin_list_moderation_terms() from public, anon, authenticated;
revoke all on function public.admin_warn_reported_user(uuid, text)
  from public, anon, authenticated;

grant execute on function public.admin_get_dashboard_stats() to authenticated;
grant execute on function public.admin_list_visitor_profiles(
  text, text, text, text, text, integer, integer
) to authenticated;
grant execute on function public.admin_set_visitor_star(uuid, boolean)
  to authenticated;
grant execute on function public.admin_clear_visitor_username(uuid)
  to authenticated;
grant execute on function public.admin_get_activity_analytics()
  to authenticated;
grant execute on function public.admin_list_reports(text) to authenticated;
grant execute on function public.admin_list_chat_rooms(text, text) to authenticated;
grant execute on function public.admin_read_chat_room(uuid) to authenticated;
grant execute on function public.admin_read_report_chat(uuid) to authenticated;
grant execute on function public.admin_get_room_user_ips(uuid) to authenticated;
grant execute on function public.admin_set_report_status(uuid, text) to authenticated;
grant execute on function public.admin_force_end_chat_room(uuid) to authenticated;
grant execute on function public.admin_ban_ip(text, text, text, uuid, uuid, uuid)
  to authenticated;
grant execute on function public.admin_unban_ip(text) to authenticated;
grant execute on function public.admin_list_banned_ips() to authenticated;
grant execute on function public.admin_list_moderation_terms() to authenticated;
grant execute on function public.admin_warn_reported_user(uuid, text)
  to authenticated;

create or replace function public.broadcast_admin_dashboard_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, realtime
as $$
declare
  v_topic text;
  v_event text := 'dashboard_changed';
  v_user_id uuid;
begin
  case tg_table_name
    when 'waiting_queue' then v_topic := 'wanas:admin-chats';
    when 'chat_rooms' then v_topic := 'wanas:admin-chats';
    when 'moderation_terms' then v_topic := 'wanas:admin-chats';
    when 'blocked_content_terms' then
      v_topic := 'wanas:admin-settings';
      v_event := 'settings_changed';
    when 'reports' then v_topic := 'wanas:admin-reports';
    when 'banned_ips' then v_topic := 'wanas:admin-bans';
    when 'system_settings' then
      v_topic := 'wanas:admin-settings';
      v_event := 'settings_changed';
    when 'admin_users' then v_topic := 'wanas:admin-admins';
    when 'admin_audit_logs' then v_topic := 'wanas:admin-audit';
    when 'user_warnings' then
      if tg_op = 'DELETE' then
        v_user_id := old.user_id;
      else
        v_user_id := new.user_id;
      end if;
      perform realtime.send(
        payload => '{}'::jsonb,
        event => 'warning_changed',
        topic => 'wanas:user-warnings:' || v_user_id::text,
        private => true
      );
      return null;
    else
      return null;
  end case;

  perform realtime.send(
    payload => jsonb_build_object('source', tg_table_name),
    event => v_event,
    topic => v_topic,
    private => true
  );

  if tg_table_name = 'system_settings' then
    perform realtime.send(
      payload => '{}'::jsonb,
      event => 'status_changed',
      topic => 'wanas:admin-dashboard',
      private => true
    );
  end if;

  return null;
end;
$$;

revoke all on function public.broadcast_admin_dashboard_change()
  from public, anon, authenticated;

drop trigger if exists broadcast_waiting_queue_dashboard on public.waiting_queue;
create trigger broadcast_waiting_queue_dashboard
  after insert or update or delete on public.waiting_queue
  for each row execute function public.broadcast_admin_dashboard_change();

drop trigger if exists broadcast_chat_rooms_dashboard on public.chat_rooms;
create trigger broadcast_chat_rooms_dashboard
  after insert or update or delete on public.chat_rooms
  for each row execute function public.broadcast_admin_dashboard_change();

drop trigger if exists broadcast_reports_dashboard on public.reports;
create trigger broadcast_reports_dashboard
  after insert or update or delete on public.reports
  for each row execute function public.broadcast_admin_dashboard_change();

drop trigger if exists broadcast_banned_ips_dashboard on public.banned_ips;
create trigger broadcast_banned_ips_dashboard
  after insert or update or delete on public.banned_ips
  for each row execute function public.broadcast_admin_dashboard_change();

drop trigger if exists broadcast_system_settings_dashboard on public.system_settings;
create trigger broadcast_system_settings_dashboard
  after insert or update or delete on public.system_settings
  for each row execute function public.broadcast_admin_dashboard_change();

drop trigger if exists broadcast_admin_users_dashboard on public.admin_users;
create trigger broadcast_admin_users_dashboard
  after insert or update or delete on public.admin_users
  for each row execute function public.broadcast_admin_dashboard_change();

drop trigger if exists broadcast_admin_audit_dashboard on public.admin_audit_logs;
create trigger broadcast_admin_audit_dashboard
  after insert on public.admin_audit_logs
  for each row execute function public.broadcast_admin_dashboard_change();

drop trigger if exists broadcast_moderation_terms_dashboard on public.moderation_terms;
create trigger broadcast_moderation_terms_dashboard
  after insert or update or delete on public.moderation_terms
  for each row execute function public.broadcast_admin_dashboard_change();

drop trigger if exists broadcast_blocked_content_terms_dashboard
  on public.blocked_content_terms;
create trigger broadcast_blocked_content_terms_dashboard
  after insert or update or delete on public.blocked_content_terms
  for each row execute function public.broadcast_admin_dashboard_change();

drop trigger if exists broadcast_user_warnings on public.user_warnings;
create trigger broadcast_user_warnings
  after insert on public.user_warnings
  for each row execute function public.broadcast_admin_dashboard_change();

drop policy if exists admin_dashboard_realtime_receive on realtime.messages;
drop policy if exists admin_dashboard_status_receive on realtime.messages;
create policy admin_dashboard_status_receive
  on realtime.messages for select to authenticated
  using (
    (select realtime.topic()) = 'wanas:admin-dashboard'
    and public.is_active_admin()
  );

drop policy if exists admin_chats_realtime_receive on realtime.messages;
create policy admin_chats_realtime_receive
  on realtime.messages for select to authenticated
  using (
    (select realtime.topic()) = 'wanas:admin-chats'
    and public.has_admin_permission('can_view_chats')
  );

drop policy if exists admin_reports_realtime_receive on realtime.messages;
create policy admin_reports_realtime_receive
  on realtime.messages for select to authenticated
  using (
    (select realtime.topic()) = 'wanas:admin-reports'
    and public.has_admin_permission('can_view_reports')
  );

drop policy if exists admin_bans_realtime_receive on realtime.messages;
create policy admin_bans_realtime_receive
  on realtime.messages for select to authenticated
  using (
    (select realtime.topic()) = 'wanas:admin-bans'
    and public.has_admin_permission('can_ban_ips')
  );

drop policy if exists admin_settings_realtime_receive on realtime.messages;
create policy admin_settings_realtime_receive
  on realtime.messages for select to authenticated
  using (
    (select realtime.topic()) = 'wanas:admin-settings'
    and public.has_admin_permission('can_manage_settings')
  );

drop policy if exists admin_admins_realtime_receive on realtime.messages;
create policy admin_admins_realtime_receive
  on realtime.messages for select to authenticated
  using (
    (select realtime.topic()) = 'wanas:admin-admins'
    and public.has_admin_permission('can_manage_admins')
  );

drop policy if exists admin_audit_realtime_receive on realtime.messages;
create policy admin_audit_realtime_receive
  on realtime.messages for select to authenticated
  using (
    (select realtime.topic()) = 'wanas:admin-audit'
    and public.has_admin_permission('can_manage_admins')
  );

drop policy if exists user_warnings_realtime_receive on realtime.messages;
create policy user_warnings_realtime_receive
  on realtime.messages for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select realtime.topic()) = (
      'wanas:user-warnings:' || (select auth.uid())::text
    )
  );

notify pgrst, 'reload schema';
