-- Apply after supabase/schema.sql and supabase/admin_dashboard.sql.
-- Adds tiered matchmaking and an aggregate-only, admin-authorized WANAS Tree RPC.

alter table public.waiting_queue
  add column if not exists last_seen_at timestamptz not null default now();

alter table public.chat_rooms
  add column if not exists match_language text,
  add column if not exists match_country text,
  add column if not exists match_tier text,
  add column if not exists average_wait_seconds integer;

alter table public.system_settings
  add column if not exists matchmaking_fallback_delay_seconds integer not null default 15,
  add column if not exists allow_any_country_fallback boolean not null default true;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.system_settings'::regclass
      and conname = 'system_settings_match_fallback_delay_check'
  ) then
    alter table public.system_settings
      add constraint system_settings_match_fallback_delay_check
      check (matchmaking_fallback_delay_seconds between 0 and 3600);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.chat_rooms'::regclass
      and conname = 'chat_rooms_match_tier_check'
  ) then
    alter table public.chat_rooms
      add constraint chat_rooms_match_tier_check
      check (match_tier is null or match_tier in ('exact', 'same_language_any'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.chat_rooms'::regclass
      and conname = 'chat_rooms_average_wait_check'
  ) then
    alter table public.chat_rooms
      add constraint chat_rooms_average_wait_check
      check (average_wait_seconds is null or average_wait_seconds >= 0);
  end if;
end;
$$;

create index if not exists waiting_queue_last_seen_at_idx
  on public.waiting_queue (last_seen_at);

create index if not exists chat_rooms_match_branch_active_idx
  on public.chat_rooms (match_language, match_country)
  where status = 'active';

create index if not exists chat_rooms_recent_pair_cooldown_idx
  on public.chat_rooms (
    least(user_one_id, user_two_id),
    greatest(user_one_id, user_two_id),
    ended_at desc
  )
  where status = 'ended';

create index if not exists chat_rooms_match_history_idx
  on public.chat_rooms (created_at desc)
  where match_tier is not null;

grant update (
  matchmaking_fallback_delay_seconds,
  allow_any_country_fallback
) on public.system_settings to authenticated;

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
  v_fallback_delay integer;
  v_allow_fallback boolean;
  v_maintenance_mode boolean;
  v_read_only_mode boolean;
  v_allow_guest_login boolean;
  v_max_concurrent_users integer;
  v_concurrent_user_count integer;
  v_queued_at timestamptz;
  v_candidate_queued_at timestamptz;
  v_match_tier text;
  v_now timestamptz;
begin
  if v_user_id is null then
    raise exception using
      errcode = '28000',
      message = 'Authentication is required to match with a stranger.';
  end if;

  if v_language is null or char_length(v_language) not between 2 and 35 then
    raise exception using
      errcode = '22023',
      message = 'A language between 2 and 35 characters is required.';
  end if;

  if v_country is not null and char_length(v_country) <> 2 then
    raise exception using
      errcode = '22023',
      message = 'Country must be a two-letter code.';
  end if;

  perform pg_advisory_xact_lock(918273645, 1);
  v_now := clock_timestamp();

  delete from public.waiting_queue as queue
  where queue.last_seen_at < v_now - interval '90 seconds';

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
      and v_last_request_at + make_interval(secs => v_cooldown) > v_now
    then
      raise exception using
        errcode = 'P0001',
        message = 'RATE_LIMIT_MATCH: Please wait before starting another match.';
    end if;

    insert into public.matchmaking_rate_limits (user_id, last_requested_at)
    values (v_user_id, v_now)
    on conflict (user_id) do update
      set last_requested_at = excluded.last_requested_at;
  end if;

  insert into public.waiting_queue as current_queue (
    user_id,
    preferred_language,
    preferred_country
  )
  values (v_user_id, v_language, v_country)
  on conflict (user_id) do update
    set preferred_language = excluded.preferred_language,
        preferred_country = excluded.preferred_country,
        last_seen_at = v_now
    where current_queue.preferred_language
        is distinct from excluded.preferred_language
       or current_queue.preferred_country
        is distinct from excluded.preferred_country
       or current_queue.last_seen_at <= v_now - interval '15 seconds';

  select queue.queued_at
    into v_queued_at
  from public.waiting_queue as queue
  where queue.user_id = v_user_id
  for update;

  select queue.user_id, queue.queued_at
    into v_candidate_id, v_candidate_queued_at
  from public.waiting_queue as queue
  where queue.user_id <> v_user_id
    and queue.preferred_language = v_language
    and queue.preferred_country is not distinct from v_country
    and not exists (
      select 1
      from public.chat_rooms as room
      where room.status = 'active'
        and (room.user_one_id = queue.user_id or room.user_two_id = queue.user_id)
    )
    and not exists (
      select 1
      from public.blocked_sessions as block
      where (block.blocker_id = v_user_id and block.blocked_user_id = queue.user_id)
         or (block.blocker_id = queue.user_id and block.blocked_user_id = v_user_id)
    )
    and not exists (
      select 1
      from public.user_sessions_ip as session
      join public.banned_ips as ban on ban.ip_address = session.ip_address
      where session.user_id = queue.user_id
        and (ban.expires_at is null or ban.expires_at > v_now)
    )
    and not exists (
      select 1
      from public.chat_rooms as previous_room
      where previous_room.status = 'ended'
        and previous_room.ended_at > v_now - interval '60 seconds'
        and least(previous_room.user_one_id, previous_room.user_two_id)
          = least(v_user_id, queue.user_id)
        and greatest(previous_room.user_one_id, previous_room.user_two_id)
          = greatest(v_user_id, queue.user_id)
    )
  order by queue.queued_at asc, queue.user_id asc
  limit 1
  for update skip locked;

  if v_candidate_id is not null then
    v_match_tier := 'exact';
  else
    select
      settings.matchmaking_fallback_delay_seconds,
      settings.allow_any_country_fallback
      into v_fallback_delay, v_allow_fallback
    from public.system_settings as settings
    where settings.singleton;
    v_fallback_delay := coalesce(v_fallback_delay, 15);
    v_allow_fallback := coalesce(v_allow_fallback, true);

    if v_allow_fallback then
      select queue.user_id, queue.queued_at
        into v_candidate_id, v_candidate_queued_at
      from public.waiting_queue as queue
      where queue.user_id <> v_user_id
        and queue.preferred_language = v_language
        and (
          (v_country is null and queue.preferred_country is not null)
          or (v_country is not null and queue.preferred_country is null)
        )
        and v_queued_at <= v_now - make_interval(secs => v_fallback_delay)
        and queue.queued_at <= v_now - make_interval(secs => v_fallback_delay)
        and not exists (
          select 1
          from public.chat_rooms as room
          where room.status = 'active'
            and (room.user_one_id = queue.user_id or room.user_two_id = queue.user_id)
        )
        and not exists (
          select 1
          from public.blocked_sessions as block
          where (block.blocker_id = v_user_id and block.blocked_user_id = queue.user_id)
             or (block.blocker_id = queue.user_id and block.blocked_user_id = v_user_id)
        )
        and not exists (
          select 1
          from public.user_sessions_ip as session
          join public.banned_ips as ban on ban.ip_address = session.ip_address
          where session.user_id = queue.user_id
            and (ban.expires_at is null or ban.expires_at > v_now)
        )
        and not exists (
          select 1
          from public.chat_rooms as previous_room
          where previous_room.status = 'ended'
            and previous_room.ended_at > v_now - interval '60 seconds'
            and least(previous_room.user_one_id, previous_room.user_two_id)
              = least(v_user_id, queue.user_id)
            and greatest(previous_room.user_one_id, previous_room.user_two_id)
              = greatest(v_user_id, queue.user_id)
        )
      order by queue.queued_at asc, queue.user_id asc
      limit 1
      for update skip locked;

      if v_candidate_id is not null then
        v_match_tier := 'same_language_any';
      end if;
    end if;
  end if;

  if v_candidate_id is null then
    return query select null::uuid, false;
    return;
  end if;

  insert into public.chat_rooms (
    user_one_id,
    user_two_id,
    match_language,
    match_country,
    match_tier,
    average_wait_seconds
  )
  values (
    v_user_id,
    v_candidate_id,
    v_language,
    coalesce(v_country, 'ANY'),
    v_match_tier,
    greatest(
      0,
      round(
        (
          extract(epoch from (v_now - v_queued_at))
          + extract(epoch from (v_now - v_candidate_queued_at))
        ) / 2
      )::integer
    )
  )
  returning id into v_room_id;

  delete from public.waiting_queue as queue
  where queue.user_id in (v_user_id, v_candidate_id);

  return query select v_room_id, true;
end;
$$;

revoke all on function public.match_stranger(text, text)
  from public, anon, authenticated;
grant execute on function public.match_stranger(text, text) to authenticated;

create or replace function public.cancel_matchmaking()
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := auth.uid();
  v_room_id uuid;
begin
  if v_user_id is null then
    raise exception using
      errcode = '28000',
      message = 'Authentication is required to cancel matchmaking.';
  end if;

  perform pg_advisory_xact_lock(918273645, 1);

  select room.id
    into v_room_id
  from public.chat_rooms as room
  where room.status = 'active'
    and (room.user_one_id = v_user_id or room.user_two_id = v_user_id)
  order by room.created_at desc
  limit 1;

  delete from public.waiting_queue as queue
  where queue.user_id = v_user_id;

  return v_room_id;
end;
$$;

revoke all on function public.cancel_matchmaking()
  from public, anon, authenticated;
grant execute on function public.cancel_matchmaking() to authenticated;

create or replace function public.admin_get_wanas_tree()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_tree jsonb;
begin
  if not public.has_admin_permission('can_view_chats') then
    raise exception using
      errcode = '42501',
      message = 'Chat viewing permission required.';
  end if;

  delete from public.waiting_queue as queue
  where queue.last_seen_at < v_now - interval '90 seconds';

  with queue_counts as (
    select
      coalesce(nullif(upper(queue.preferred_language), ''), 'UNKNOWN') as language_code,
      coalesce(nullif(upper(queue.preferred_country), ''), 'ANY') as country_code,
      count(*)::bigint as waiting_count
    from public.waiting_queue as queue
    where queue.last_seen_at >= v_now - interval '90 seconds'
    group by 1, 2
  ),
  room_counts as (
    select
      coalesce(nullif(upper(room.match_language), ''), 'UNKNOWN') as language_code,
      coalesce(nullif(upper(room.match_country), ''), 'UNKNOWN') as country_code,
      count(*)::bigint as active_rooms
    from public.chat_rooms as room
    where room.status = 'active'
    group by 1, 2
  ),
  branches as (
    select
      coalesce(queue.language_code, room.language_code) as language_code,
      coalesce(queue.country_code, room.country_code) as country_code,
      coalesce(queue.waiting_count, 0)::bigint as waiting_count,
      coalesce(room.active_rooms, 0)::bigint as active_rooms
    from queue_counts as queue
    full outer join room_counts as room
      using (language_code, country_code)
  )
  select jsonb_build_object(
    'generated_at', v_now,
    'summary', jsonb_build_object(
      'waiting_count', (
        select count(*)::bigint
        from public.waiting_queue as queue
        where queue.last_seen_at >= v_now - interval '90 seconds'
      ),
      'active_rooms', (
        select count(*)::bigint
        from public.chat_rooms as room
        where room.status = 'active'
      ),
      'exact_match_percentage', (
        select round(
          100.0 * count(*) filter (where room.match_tier = 'exact')
            / nullif(count(*), 0),
          1
        )
        from public.chat_rooms as room
        where room.created_at >= v_now - interval '24 hours'
          and room.match_tier is not null
      ),
      'average_wait_seconds', (
        select round(avg(room.average_wait_seconds), 1)
        from public.chat_rooms as room
        where room.created_at >= v_now - interval '24 hours'
          and room.average_wait_seconds is not null
      )
    ),
    'branches', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'language_code', branch.language_code,
            'country_code', branch.country_code,
            'waiting_count', branch.waiting_count,
            'active_rooms', branch.active_rooms,
            'status', case
              when branch.waiting_count > 0 and branch.active_rooms > 0 then 'both'
              when branch.active_rooms > 0 then 'active'
              else 'waiting'
            end
          )
          order by branch.language_code, branch.country_code
        )
        from branches as branch
      ),
      '[]'::jsonb
    )
  )
  into v_tree;

  return v_tree;
end;
$$;

revoke all on function public.admin_get_wanas_tree()
  from public, anon, authenticated;
grant execute on function public.admin_get_wanas_tree() to authenticated;

comment on function public.admin_get_wanas_tree() is
  'Returns aggregate matchmaking counts only; requires active admin chat-view permission.';

notify pgrst, 'reload schema';
