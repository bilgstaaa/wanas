-- Run after schema.sql, visitor_profiles.sql, admin_dashboard.sql,
-- and chat_passport.sql.
-- Rooms/messages are removed after 24 hours. Compact, private aggregates keep
-- the chat passport and seven-day dashboard activity accurate without retaining
-- message text or raw peer IDs.

alter table public.chat_rooms
  add column if not exists expires_at timestamptz;

update public.chat_rooms
set expires_at = created_at + interval '24 hours'
where expires_at is null;

alter table public.chat_rooms
  alter column expires_at set default (now() + interval '24 hours'),
  alter column expires_at set not null;

alter table public.messages
  add column if not exists expires_at timestamptz;

update public.messages
set expires_at = created_at + interval '24 hours'
where expires_at is null;

alter table public.messages
  alter column expires_at set default (now() + interval '24 hours'),
  alter column expires_at set not null;

create index if not exists chat_rooms_expires_at_idx
  on public.chat_rooms (expires_at);

create index if not exists messages_expires_at_idx
  on public.messages (expires_at);

-- Preserve report metadata while allowing the room and its messages to expire.
do $$
declare
  v_constraint record;
begin
  for v_constraint in
    select constraint_row.conname
    from pg_constraint as constraint_row
    where constraint_row.conrelid = 'public.reports'::regclass
      and constraint_row.contype = 'f'
      and constraint_row.confrelid = 'public.chat_rooms'::regclass
  loop
    execute format(
      'alter table public.reports drop constraint %I',
      v_constraint.conname
    );
  end loop;
end;
$$;

comment on column public.reports.room_id is
  'Historical room UUID retained with the report after the 24-hour chat transcript expires.';

create table if not exists public.chat_passport_peer_history (
  user_id uuid not null references auth.users (id) on delete cascade,
  peer_key text not null,
  country_code text,
  constraint chat_passport_peer_history_peer_key_check
    check (peer_key ~ '^[0-9a-f]{32}$'),
  constraint chat_passport_peer_history_country_code_check
    check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  primary key (user_id, peer_key)
);

create table if not exists public.chat_passport_activity (
  user_id uuid not null references auth.users (id) on delete cascade,
  room_key text not null,
  room_created_at timestamptz not null,
  constraint chat_passport_activity_room_key_check
    check (room_key ~ '^[0-9a-f]{32}$'),
  primary key (user_id, room_key)
);

create index if not exists chat_passport_activity_user_date_idx
  on public.chat_passport_activity (user_id, room_created_at desc);

alter table public.chat_passport_peer_history enable row level security;
alter table public.chat_passport_activity enable row level security;

revoke all on table
  public.chat_passport_peer_history,
  public.chat_passport_activity
from public, anon, authenticated;

create or replace function public.purge_expired_chats()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_deleted_messages bigint := 0;
  v_deleted_rooms bigint := 0;
begin
  perform pg_advisory_xact_lock(17431, 24001);
  v_now := clock_timestamp();

  with expiring_rooms as (
    select room.id, room.user_one_id, room.user_two_id, room.created_at
    from public.chat_rooms as room
    where room.expires_at <= v_now
       or exists (
         select 1
         from public.messages as message
         where message.room_id = room.id
           and message.expires_at <= v_now
       )
  ),
  peer_rows as (
    select
      room.user_one_id as user_id,
      md5(room.user_two_id::text) as peer_key,
      peer_profile.country_code
    from expiring_rooms as room
    left join public.visitor_profiles as peer_profile
      on peer_profile.auth_user_id = room.user_two_id
    where exists (
      select 1 from public.messages as message where message.room_id = room.id
    )
    union all
    select
      room.user_two_id as user_id,
      md5(room.user_one_id::text) as peer_key,
      peer_profile.country_code
    from expiring_rooms as room
    left join public.visitor_profiles as peer_profile
      on peer_profile.auth_user_id = room.user_one_id
    where exists (
      select 1 from public.messages as message where message.room_id = room.id
    )
  ),
  unique_peer_rows as (
    select
      peer_rows.user_id,
      peer_rows.peer_key,
      max(peer_rows.country_code) as country_code
    from peer_rows
    group by peer_rows.user_id, peer_rows.peer_key
  )
  insert into public.chat_passport_peer_history (
    user_id,
    peer_key,
    country_code
  )
  select
    unique_peer_rows.user_id,
    unique_peer_rows.peer_key,
    unique_peer_rows.country_code
  from unique_peer_rows
  on conflict (user_id, peer_key) do update
    set country_code = coalesce(
      excluded.country_code,
      public.chat_passport_peer_history.country_code
    );

  with expiring_rooms as (
    select room.id, room.user_one_id, room.user_two_id, room.created_at
    from public.chat_rooms as room
    where room.expires_at <= v_now
       or exists (
         select 1
         from public.messages as message
         where message.room_id = room.id
           and message.expires_at <= v_now
       )
  )
  insert into public.chat_passport_activity (
    user_id,
    room_key,
    room_created_at
  )
  select participant.user_id, md5(room.id::text), room.created_at
  from expiring_rooms as room
  cross join lateral (
    values (room.user_one_id), (room.user_two_id)
  ) as participant(user_id)
  where room.created_at >= v_now - interval '30 days'
    and exists (
      select 1 from public.messages as message where message.room_id = room.id
    )
  on conflict (user_id, room_key) do nothing;

  delete from public.messages as message
  using public.chat_rooms as room
  where message.room_id = room.id
    and (
      message.expires_at <= v_now
      or room.expires_at <= v_now
    );
  get diagnostics v_deleted_messages = row_count;

  delete from public.chat_rooms as room
  where room.expires_at <= v_now;
  get diagnostics v_deleted_rooms = row_count;

  delete from public.chat_passport_activity as activity
  where activity.room_created_at < v_now - interval '30 days';

  return jsonb_build_object(
    'deleted_rooms', v_deleted_rooms,
    'deleted_messages', v_deleted_messages
  );
end;
$$;

revoke all on function public.purge_expired_chats()
  from public, anon, authenticated;
grant execute on function public.purge_expired_chats() to service_role;

create or replace function public.get_peer_chat_passport(
  p_room_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_peer_user_id uuid;
  v_profile_id uuid;
  v_show_name boolean := false;
  v_display_name text;
  v_username text;
  v_is_starred boolean := false;
  v_country_code text;
  v_total_chats_count bigint := 0;
  v_chats_today bigint := 0;
  v_chats_last_7d bigint := 0;
  v_chats_last_30d bigint := 0;
  v_top_countries jsonb := '[]'::jsonb;
begin
  if v_user_id is null then
    raise exception using
      errcode = '28000',
      message = 'Authentication is required to view a chat passport.';
  end if;

  select case
      when room.user_one_id = v_user_id then room.user_two_id
      else room.user_one_id
    end
    into v_peer_user_id
  from public.chat_rooms as room
  where room.id = p_room_id
    and room.expires_at > now()
    and (room.user_one_id = v_user_id or room.user_two_id = v_user_id);

  if not found then
    raise exception using
      errcode = '42501',
      message = 'You are not a participant in an unexpired chat room.';
  end if;

  select
    profile.visitor_id,
    profile.show_name,
    profile.display_name,
    profile.username,
    profile.is_starred,
    profile.country_code
  into
    v_profile_id,
    v_show_name,
    v_display_name,
    v_username,
    v_is_starred,
    v_country_code
  from public.visitor_profiles as profile
  where profile.auth_user_id = v_peer_user_id;

  with peer_keys as (
    select distinct md5(
      case
        when room.user_one_id = v_peer_user_id then room.user_two_id::text
        else room.user_one_id::text
      end
    ) as peer_key
    from public.chat_rooms as room
    where (
        room.user_one_id = v_peer_user_id
        or room.user_two_id = v_peer_user_id
      )
      and exists (
        select 1
        from public.messages as message
        where message.room_id = room.id
      )
    union
    select history.peer_key
    from public.chat_passport_peer_history as history
    where history.user_id = v_peer_user_id
  )
  select count(*)
    into v_total_chats_count
  from peer_keys;

  with chat_activity as (
    select md5(room.id::text) as room_key, room.created_at as room_created_at
    from public.chat_rooms as room
    where (
        room.user_one_id = v_peer_user_id
        or room.user_two_id = v_peer_user_id
      )
      and exists (
        select 1
        from public.messages as message
        where message.room_id = room.id
      )
    union
    select activity.room_key, activity.room_created_at
    from public.chat_passport_activity as activity
    where activity.user_id = v_peer_user_id
  )
  select
    count(*) filter (
      where activity.room_created_at >=
        date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'
    ),
    count(*) filter (
      where activity.room_created_at >= now() - interval '7 days'
    ),
    count(*) filter (
      where activity.room_created_at >= now() - interval '30 days'
    )
  into
    v_chats_today,
    v_chats_last_7d,
    v_chats_last_30d
  from chat_activity as activity;

  with peer_country_candidates as (
    select
      md5(
        case
          when room.user_one_id = v_peer_user_id then room.user_two_id::text
          else room.user_one_id::text
        end
      ) as peer_key,
      profile.country_code,
      true as is_live
    from public.chat_rooms as room
    join public.visitor_profiles as profile
      on profile.auth_user_id = case
        when room.user_one_id = v_peer_user_id then room.user_two_id
        else room.user_one_id
      end
    where (
        room.user_one_id = v_peer_user_id
        or room.user_two_id = v_peer_user_id
      )
      and exists (
        select 1
        from public.messages as message
        where message.room_id = room.id
      )
    union all
    select history.peer_key, history.country_code, false
    from public.chat_passport_peer_history as history
    where history.user_id = v_peer_user_id
  ),
  peer_countries as (
    select distinct on (candidate.peer_key)
      candidate.peer_key,
      candidate.country_code
    from peer_country_candidates as candidate
    order by
      candidate.peer_key,
      (candidate.country_code is not null) desc,
      candidate.is_live desc
  ),
  country_counts as (
    select
      peer.country_code,
      count(*) as peer_count
    from peer_countries as peer
    where peer.country_code is not null
    group by peer.country_code
    order by peer_count desc, peer.country_code
    limit 5
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'country_code', country_counts.country_code,
        'count', country_counts.peer_count
      )
      order by country_counts.peer_count desc, country_counts.country_code
    ),
    '[]'::jsonb
  )
  into v_top_countries
  from country_counts;

  return jsonb_build_object(
    'is_registered', v_profile_id is not null,
    'display_name', case
      when v_show_name then v_display_name
      else null
    end,
    'username', case
      when v_show_name then v_username
      else null
    end,
    'is_starred', coalesce(v_is_starred, false),
    'country_code', v_country_code,
    'total_chats_count', v_total_chats_count,
    'chats_today', v_chats_today,
    'chats_last_7d', v_chats_last_7d,
    'chats_last_30d', v_chats_last_30d,
    'top_countries', v_top_countries
  );
end;
$$;

revoke all on function public.get_peer_chat_passport(uuid)
  from public, anon, authenticated;
grant execute on function public.get_peer_chat_passport(uuid)
  to authenticated;

create or replace function public.admin_get_dashboard_stats()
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

  perform public.purge_expired_chats();

  return query
  select
    case when public.has_admin_permission('can_view_chats')
      then (select count(*) from public.waiting_queue)
      else null::bigint
    end,
    case when public.has_admin_permission('can_view_chats')
      then (
        select count(*)
        from public.chat_rooms as room
        where room.status = 'active'
          and room.expires_at > now()
      )
      else null::bigint
    end,
    case when public.has_admin_permission('can_view_chats')
      then (
        select count(*)
        from public.chat_rooms as room
        where room.expires_at > now()
      )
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
  ),
  room_activity as (
    select md5(room.id::text) as room_key, room.created_at
    from public.chat_rooms as room
    union
    select distinct activity.room_key, activity.room_created_at
    from public.chat_passport_activity as activity
  )
  select
    days.activity_date,
    case
      when public.has_admin_permission('can_view_chats') then (
        select count(distinct activity.room_key)::bigint
        from room_activity as activity
        where activity.created_at >= days.activity_date::timestamptz
          and activity.created_at < (days.activity_date + 1)::timestamptz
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

drop function if exists public.admin_list_chat_rooms(text, text);
create function public.admin_list_chat_rooms(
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
    raise exception using
      errcode = '42501',
      message = 'Chat viewing permission required.';
  end if;
  if v_status not in ('all', 'active', 'ended') then
    raise exception using errcode = '22023', message = 'Invalid chat status filter.';
  end if;

  perform public.purge_expired_chats();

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

revoke all on function public.admin_list_chat_rooms(text, text)
  from public, anon, authenticated;
grant execute on function public.admin_list_chat_rooms(text, text)
  to authenticated;

drop function if exists public.admin_read_chat_room(uuid);
create function public.admin_read_chat_room(p_room_id uuid)
returns table (
  id uuid,
  room_id uuid,
  sender_id uuid,
  body text,
  created_at timestamptz,
  expires_at timestamptz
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
    select 1
    from public.chat_rooms as room
    where room.id = p_room_id
      and room.expires_at > now()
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
  select
    message.id,
    message.room_id,
    message.sender_id,
    message.body,
    message.created_at,
    message.expires_at
  from public.messages as message
  where message.room_id = p_room_id
    and message.expires_at > now()
  order by message.created_at asc;
end;
$$;

revoke all on function public.admin_read_chat_room(uuid)
  from public, anon, authenticated;
grant execute on function public.admin_read_chat_room(uuid)
  to authenticated;

drop function if exists public.admin_list_reports(text);
create function public.admin_list_reports(p_status text default 'all')
returns table (
  id uuid,
  reporter_id uuid,
  reported_user_id uuid,
  room_id uuid,
  video_room_id uuid,
  report_type text,
  room_expires_at timestamptz,
  reason text,
  status text,
  created_at timestamptz,
  reported_ip_address inet,
  room_active boolean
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
    room.expires_at,
    report.reason,
    report.status,
    report.created_at,
    case
      when public.has_admin_permission('can_ban_ips') then session.ip_address
      else null
    end,
    coalesce(room.status = 'active' and room.expires_at > now(), false)
  from public.reports as report
  left join public.user_sessions_ip as session
    on session.user_id = report.reported_user_id
  left join public.chat_rooms as room
    on room.id = report.room_id
  where v_status = 'all' or report.status = v_status
  order by report.created_at desc;
end;
$$;

revoke all on function public.admin_list_reports(text)
  from public, anon, authenticated;
grant execute on function public.admin_list_reports(text)
  to authenticated;

drop function if exists public.admin_read_report_chat(uuid);
create function public.admin_read_report_chat(p_report_id uuid)
returns table (
  id uuid,
  room_id uuid,
  sender_id uuid,
  body text,
  created_at timestamptz,
  expires_at timestamptz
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
  select
    message.id,
    message.room_id,
    message.sender_id,
    message.body,
    message.created_at,
    message.expires_at
  from public.messages as message
  join public.chat_rooms as room
    on room.id = message.room_id
  where message.room_id = v_room_id
    and room.expires_at > now()
    and message.expires_at > now()
  order by message.created_at asc;
end;
$$;

revoke all on function public.admin_read_report_chat(uuid)
  from public, anon, authenticated;
grant execute on function public.admin_read_report_chat(uuid)
  to authenticated;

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
    raise exception using
      errcode = '42501',
      message = 'Chat and IP-ban permissions are required.';
  end if;

  select room.user_one_id, room.user_two_id
    into v_user_one_id, v_user_two_id
  from public.chat_rooms as room
  where room.id = p_room_id
    and room.expires_at > now();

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
    and room.expires_at > now()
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

drop policy if exists chat_rooms_read_participant on public.chat_rooms;
create policy chat_rooms_read_participant
  on public.chat_rooms for select to authenticated
  using (
    expires_at > now()
    and (
      user_one_id = (select auth.uid())
      or user_two_id = (select auth.uid())
    )
  );

drop policy if exists messages_read_room_participant on public.messages;
create policy messages_read_room_participant
  on public.messages for select to authenticated
  using (
    expires_at > now()
    and exists (
      select 1
      from public.chat_rooms as room
      where room.id = messages.room_id
        and room.expires_at > now()
        and (
          room.user_one_id = (select auth.uid())
          or room.user_two_id = (select auth.uid())
        )
    )
  );

drop policy if exists messages_insert_active_participant on public.messages;
create policy messages_insert_active_participant
  on public.messages for insert to authenticated
  with check (
    expires_at > now()
    and sender_id = (select auth.uid())
    and exists (
      select 1
      from public.chat_rooms as room
      where room.id = messages.room_id
        and room.status = 'active'
        and room.expires_at > now()
        and (
          room.user_one_id = (select auth.uid())
          or room.user_two_id = (select auth.uid())
        )
    )
  );

drop policy if exists room_participants_realtime_receive on realtime.messages;
create policy room_participants_realtime_receive
  on realtime.messages for select to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and exists (
      select 1
      where (select realtime.topic()) = 'wanas:presence'
      or exists (
        select 1
        from public.chat_rooms as room
        where room.id::text = split_part((select realtime.topic()), ':', 2)
          and room.expires_at > now()
          and (
            room.user_one_id = (select auth.uid())
            or room.user_two_id = (select auth.uid())
          )
      )
    )
  );

drop policy if exists room_participants_realtime_send on realtime.messages;
create policy room_participants_realtime_send
  on realtime.messages for insert to authenticated
  with check (
    realtime.messages.extension in ('broadcast', 'presence')
    and (
      (select realtime.topic()) = 'wanas:presence'
      or exists (
        select 1
        from public.chat_rooms as room
        where room.id::text = split_part((select realtime.topic()), ':', 2)
          and room.status = 'active'
          and room.expires_at > now()
          and (
            room.user_one_id = (select auth.uid())
            or room.user_two_id = (select auth.uid())
          )
      )
    )
  );

notify pgrst, 'reload schema';

-- If pg_cron is unavailable, admin_get_dashboard_stats() and
-- admin_list_chat_rooms() invoke purge_expired_chats() when the dashboard opens.
do $$
begin
  execute 'create extension if not exists pg_cron';

  if to_regclass('cron.job') is null then
    raise notice 'pg_cron is unavailable; dashboard reads will purge expired chats.';
    return;
  end if;

  execute $schedule$
    select cron.unschedule(jobid)
    from cron.job
    where command = 'select public.purge_expired_chats();'
  $schedule$;

  execute $schedule$
    select cron.schedule(
      'purge-expired-chats-hourly',
      '0 * * * *',
      'select public.purge_expired_chats();'
    )
  $schedule$;
exception
  when others then
    raise notice 'Could not schedule pg_cron. Dashboard reads will purge expired chats: %',
      sqlerrm;
end;
$$;
