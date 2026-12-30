create table if not exists public.video_matchmaking_queue (
  session_id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'waiting'
    check (status in ('waiting', 'matched')),
  interests text[] not null default '{}'::text[],
  peer_session_id uuid,
  peer_user_id uuid references auth.users (id) on delete cascade,
  room_id uuid,
  queued_at timestamptz not null default clock_timestamp(),
  last_seen_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default clock_timestamp() + interval '90 seconds',
  constraint video_matchmaking_queue_state_check check (
    (status = 'waiting' and peer_session_id is null and peer_user_id is null and room_id is null)
    or
    (status = 'matched' and peer_session_id is not null and peer_user_id is not null and room_id is not null)
  ),
  constraint video_matchmaking_queue_no_self_match check (
    peer_session_id is null or peer_session_id <> session_id
  )
);

alter table public.video_matchmaking_queue
  add column if not exists interests text[] not null default '{}'::text[];

create index if not exists video_matchmaking_queue_waiting_idx
  on public.video_matchmaking_queue (queued_at)
  where status = 'waiting';

create index if not exists video_matchmaking_queue_room_idx
  on public.video_matchmaking_queue (room_id)
  where status = 'matched';

create unique index if not exists video_matchmaking_queue_user_idx
  on public.video_matchmaking_queue (user_id);

alter table public.video_matchmaking_queue enable row level security;
revoke all on public.video_matchmaking_queue from anon, authenticated;

drop function if exists public.start_video_matchmaking(uuid, uuid[]);
create or replace function public.start_video_matchmaking(
  p_session_id uuid,
  p_excluded_sessions uuid[] default '{}'::uuid[],
  p_interests text[] default '{}'::text[]
)
returns table (
  status text,
  room_id uuid,
  peer_session_id uuid,
  peer_user_id uuid
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := auth.uid();
  v_now timestamptz;
  v_candidate_session_id uuid;
  v_candidate_user_id uuid;
  v_room_id uuid;
  v_existing_status text;
  v_existing_room_id uuid;
  v_existing_peer_session_id uuid;
  v_existing_peer_user_id uuid;
  v_interests text[] := coalesce(p_interests, '{}'::text[]);
begin
  if v_user_id is null then
    raise exception using
      errcode = '28000',
      message = 'Authentication is required for video matchmaking.';
  end if;

  if p_session_id is null then
    raise exception using
      errcode = '22023',
      message = 'A video session identifier is required.';
  end if;
  if coalesce(cardinality(p_excluded_sessions), 0) > 100 then
    raise exception using
      errcode = '22023',
      message = 'Too many excluded video sessions.';
  end if;
  if cardinality(v_interests) > 5 or exists (
    select 1
    from unnest(v_interests) as interest(value)
    where interest.value is null
      or interest.value not in (
        'music',
        'travel',
        'movies',
        'technology',
        'culture'
      )
  ) then
    raise exception using
      errcode = '22023',
      message = 'Unsupported video matchmaking interests.';
  end if;

  perform pg_advisory_xact_lock(918273645, 2);
  v_now := clock_timestamp();

  if exists (
    select 1
    from public.video_matchmaking_queue as queue
    where queue.session_id = p_session_id
      and queue.user_id <> v_user_id
  ) then
    raise exception using
      errcode = '42501',
      message = 'This video session belongs to another user.';
  end if;
  update public.video_matchmaking_queue as peer
  set status = 'waiting',
      peer_session_id = null,
      peer_user_id = null,
      room_id = null,
      last_seen_at = v_now,
      expires_at = v_now + interval '90 seconds'
  where peer.session_id in (
      select expired.peer_session_id
      from public.video_matchmaking_queue as expired
      where expired.status = 'matched'
        and expired.expires_at <= v_now
    )
    and peer.expires_at > v_now;

  delete from public.video_matchmaking_queue as expired
  where expired.expires_at <= v_now;

  if exists (
    select 1
    from public.video_matchmaking_queue as queue
    where queue.user_id = v_user_id
      and queue.session_id <> p_session_id
  ) then
    raise exception using
      errcode = 'P0001',
      message = 'This user already has an active video session.';
  end if;

  select
    queue.status,
    queue.room_id,
    queue.peer_session_id,
    queue.peer_user_id
  into
    v_existing_status,
    v_existing_room_id,
    v_existing_peer_session_id,
    v_existing_peer_user_id
  from public.video_matchmaking_queue as queue
  where queue.session_id = p_session_id
    and queue.user_id = v_user_id
  for update;

  if v_existing_status = 'matched' then
    update public.video_matchmaking_queue as current_session
    set last_seen_at = v_now,
        expires_at = v_now + interval '90 seconds'
    where current_session.session_id = p_session_id;

    return query
      select 'matched', v_existing_room_id,
        v_existing_peer_session_id, v_existing_peer_user_id;
    return;
  end if;

  insert into public.video_matchmaking_queue (
    session_id,
    user_id,
    status,
    interests,
    queued_at,
    last_seen_at,
    expires_at
  )
  values (
    p_session_id,
    v_user_id,
    'waiting',
    v_interests,
    v_now,
    v_now,
    v_now + interval '90 seconds'
  )
  on conflict (session_id) do update
    set last_seen_at = excluded.last_seen_at,
        expires_at = excluded.expires_at,
        interests = excluded.interests;

  select candidate.session_id, candidate.user_id
  into v_candidate_session_id, v_candidate_user_id
  from public.video_matchmaking_queue as candidate
  where candidate.status = 'waiting'
    and candidate.session_id <> p_session_id
    and candidate.user_id <> v_user_id
    and candidate.expires_at > v_now
    and (
      (
        cardinality(candidate.interests) = 0
        and cardinality(v_interests) = 0
      )
      or candidate.interests && v_interests
    )
    and not (
      candidate.session_id = any(
        coalesce(p_excluded_sessions, '{}'::uuid[])
      )
    )
  order by candidate.queued_at
  for update skip locked
  limit 1;

  if v_candidate_session_id is null then
    return query select 'waiting', null::uuid, null::uuid, null::uuid;
    return;
  end if;

  v_room_id := gen_random_uuid();

  update public.video_matchmaking_queue as candidate
  set status = 'matched',
      peer_session_id = p_session_id,
      peer_user_id = v_user_id,
      room_id = v_room_id,
      last_seen_at = v_now,
      expires_at = v_now + interval '90 seconds'
  where candidate.session_id = v_candidate_session_id;

  update public.video_matchmaking_queue as current_session
  set status = 'matched',
      peer_session_id = v_candidate_session_id,
      peer_user_id = v_candidate_user_id,
      room_id = v_room_id,
      last_seen_at = v_now,
      expires_at = v_now + interval '90 seconds'
  where current_session.session_id = p_session_id;

  return query
    select 'matched', v_room_id, v_candidate_session_id, v_candidate_user_id;
end;
$$;

create or replace function public.get_video_match_state(p_session_id uuid)
returns table (
  status text,
  room_id uuid,
  peer_session_id uuid,
  peer_user_id uuid
)
language sql
security definer
set search_path = pg_catalog, public
as $$
  select queue.status, queue.room_id, queue.peer_session_id, queue.peer_user_id
  from public.video_matchmaking_queue as queue
  where queue.session_id = p_session_id
    and queue.user_id = auth.uid()
    and queue.expires_at > clock_timestamp();
$$;

create or replace function public.cancel_video_matchmaking(p_session_id uuid)
returns table (
  peer_session_id uuid,
  peer_user_id uuid,
  room_id uuid
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := auth.uid();
  v_peer_session_id uuid;
  v_peer_user_id uuid;
  v_room_id uuid;
  v_now timestamptz := clock_timestamp();
begin
  if v_user_id is null then
    raise exception using
      errcode = '28000',
      message = 'Authentication is required to cancel video matchmaking.';
  end if;

  perform pg_advisory_xact_lock(918273645, 2);

  select queue.peer_session_id, queue.peer_user_id, queue.room_id
  into v_peer_session_id, v_peer_user_id, v_room_id
  from public.video_matchmaking_queue as queue
  where queue.session_id = p_session_id
    and queue.user_id = v_user_id
  for update;

  if v_peer_session_id is not null then
    delete from public.video_matchmaking_queue as peer
    where peer.session_id = v_peer_session_id
      and peer.user_id = v_peer_user_id
      and peer.room_id = v_room_id;
  end if;

  delete from public.video_matchmaking_queue as current_session
  where current_session.session_id = p_session_id
    and current_session.user_id = v_user_id;

  return query select v_peer_session_id, v_peer_user_id, v_room_id;
end;
$$;

revoke all on function public.start_video_matchmaking(uuid, uuid[], text[])
  from public, anon, authenticated;
grant execute on function public.start_video_matchmaking(uuid, uuid[], text[])
  to authenticated;

revoke all on function public.get_video_match_state(uuid)
  from public, anon, authenticated;
grant execute on function public.get_video_match_state(uuid)
  to authenticated;

revoke all on function public.cancel_video_matchmaking(uuid)
  from public, anon, authenticated;
grant execute on function public.cancel_video_matchmaking(uuid)
  to authenticated;

-- Supabase anonymous Auth sessions use the authenticated database role.
create or replace function public.is_video_matchmaking_room_member(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.video_matchmaking_queue as queue
    where p_topic = 'wanas:video:' || queue.room_id::text
      and queue.status = 'matched'
      and queue.user_id = auth.uid()
      and queue.expires_at > now()
  );
$$;

revoke all on function public.is_video_matchmaking_room_member(text)
  from public, anon, authenticated;
grant execute on function public.is_video_matchmaking_room_member(text)
  to authenticated;

drop policy if exists video_room_realtime_receive on realtime.messages;
create policy video_room_realtime_receive
  on realtime.messages for select to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and (select public.is_video_matchmaking_room_member((select realtime.topic())))
  );

drop policy if exists video_room_realtime_send on realtime.messages;
create policy video_room_realtime_send
  on realtime.messages for insert to authenticated
  with check (
    realtime.messages.extension in ('broadcast', 'presence')
    and (select public.is_video_matchmaking_room_member((select realtime.topic())))
  );
