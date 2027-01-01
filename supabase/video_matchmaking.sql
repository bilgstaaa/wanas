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
alter table public.video_matchmaking_queue
  add column if not exists language_code text,
  add column if not exists country_code text,
  add column if not exists preferred_language text,
  add column if not exists preferred_country text,
  add column if not exists preferred_languages text[] not null default '{}'::text[],
  add column if not exists preferred_countries text[] not null default '{}'::text[],
  add column if not exists fallback_used boolean not null default false;

update public.video_matchmaking_queue
set preferred_languages = array[preferred_language]
where cardinality(preferred_languages) = 0
  and preferred_language in ('ar', 'en', 'fr');

update public.video_matchmaking_queue
set preferred_countries = array[preferred_country]
where cardinality(preferred_countries) = 0
  and preferred_country in (
    'EG', 'SA', 'AE', 'MA', 'DZ', 'TN', 'JO', 'LB', 'IQ', 'KW', 'QA',
    'BH', 'OM', 'PS', 'SD', 'LY', 'YE', 'SY', 'MR', 'SO', 'DJ', 'KM'
  );

update public.video_matchmaking_queue
set preferred_language = null,
    preferred_country = null
where preferred_language is not null
   or preferred_country is not null;
create index if not exists video_matchmaking_queue_waiting_idx
  on public.video_matchmaking_queue (queued_at)
  where status = 'waiting';

create index if not exists video_matchmaking_queue_room_idx
  on public.video_matchmaking_queue (room_id)
  where status = 'matched';

drop index if exists public.video_matchmaking_queue_user_idx;

alter table public.video_matchmaking_queue enable row level security;
revoke all on public.video_matchmaking_queue from anon, authenticated;

alter table public.reports
  add column if not exists evidence text[] not null default '{}'::text[];

drop function if exists public.report_video_participant(uuid, text);

create or replace function public.report_video_participant(
  p_session_id uuid,
  p_reason text,
  p_screenshots text[],
  p_block_user boolean
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := auth.uid();
  v_peer_session_id uuid;
  v_peer_user_id uuid;
  v_room_id uuid;
  v_report_id uuid;
  v_now timestamptz := clock_timestamp();
begin
  if v_user_id is null then
    raise exception using
      errcode = '28000',
      message = 'Authentication is required to report a video participant.';
  end if;
  if p_session_id is null then
    raise exception using
      errcode = '22023',
      message = 'An active video session is required.';
  end if;
  if p_reason is null
    or char_length(btrim(p_reason)) not between 1 and 2000
  then
    raise exception using
      errcode = '22023',
      message = 'A report reason between 1 and 2000 characters is required.';
  end if;
  if p_screenshots is null
    or cardinality(p_screenshots) > 3
    or exists (
      select 1
      from unnest(p_screenshots) as screenshot(data_url)
      where screenshot.data_url is null
        or screenshot.data_url not like 'data:image/jpeg;base64,%'
        or char_length(screenshot.data_url) > 1000000
    )
    or p_block_user is null
  then
    raise exception using
      errcode = '22023',
      message = 'Invalid video report evidence or block preference.';
  end if;

  perform pg_advisory_xact_lock(918273645, 2);

  select queue.peer_session_id, queue.peer_user_id, queue.room_id
  into v_peer_session_id, v_peer_user_id, v_room_id
  from public.video_matchmaking_queue as queue
  where queue.session_id = p_session_id
    and queue.user_id = v_user_id
    and queue.status = 'matched'
    and queue.expires_at > v_now
  for update;

  if v_peer_session_id is null
    or v_peer_user_id is null
    or v_room_id is null
    or v_peer_user_id = v_user_id
    or not exists (
      select 1
      from public.video_matchmaking_queue as peer
      where peer.session_id = v_peer_session_id
        and peer.user_id = v_peer_user_id
        and peer.status = 'matched'
        and peer.peer_session_id = p_session_id
        and peer.peer_user_id = v_user_id
        and peer.room_id = v_room_id
        and peer.expires_at > v_now
    )
  then
    raise exception using
      errcode = '42501',
      message = 'An active matched video room is required to file this report.';
  end if;

  select report.id
  into v_report_id
  from public.reports as report
  where report.video_room_id = v_room_id
    and report.reporter_id = v_user_id;

  if v_report_id is null then
    insert into public.reports (
      video_room_id,
      reporter_id,
      reported_user_id,
      reason,
      evidence
    )
    values (
      v_room_id,
      v_user_id,
      v_peer_user_id,
      btrim(p_reason),
      p_screenshots
    )
    returning id into v_report_id;
  elsif cardinality(p_screenshots) > 0 then
    update public.reports
    set evidence = p_screenshots
    where id = v_report_id;
  end if;

  if p_block_user then
    insert into public.blocked_sessions (blocker_id, blocked_user_id)
    values (v_user_id, v_peer_user_id)
    on conflict (blocker_id, blocked_user_id) do nothing;
  end if;

  return v_report_id;
end;
$$;

revoke all on function public.report_video_participant(
  uuid, text, text[], boolean
)
  from public, anon, authenticated;
grant execute on function public.report_video_participant(
  uuid, text, text[], boolean
)
  to anon, authenticated;

drop function if exists public.start_video_matchmaking(uuid, uuid[]);
drop function if exists public.start_video_matchmaking(uuid, uuid[], text[]);
drop function if exists public.start_video_matchmaking(
  uuid, uuid[], text[], text, text, text, text
);
drop function if exists public.start_video_matchmaking(
  uuid, uuid[], text[], text, text, text[], text[]
);
create function public.start_video_matchmaking(
  p_session_id uuid,
  p_excluded_sessions uuid[],
  p_interests text[],
  p_language_code text,
  p_country_code text,
  p_preferred_languages text[],
  p_preferred_countries text[]
)
returns table (
  status text,
  room_id uuid,
  peer_session_id uuid,
  peer_user_id uuid,
  fallback_used boolean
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
  v_existing_fallback_used boolean;
  v_candidate_fallback_used boolean;
  v_fallback_used boolean;
  v_preferred_languages text[];
  v_preferred_countries text[];
  v_language_code text := nullif(lower(btrim(p_language_code)), '');
  v_country_code text := nullif(upper(btrim(p_country_code)), '');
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
  select coalesce(
    array_agg(distinct lower(btrim(selected.value))),
    '{}'::text[]
  )
  into v_preferred_languages
  from unnest(coalesce(p_preferred_languages, '{}'::text[])) as selected(value)
  where nullif(btrim(selected.value), '') is not null;

  select coalesce(
    array_agg(distinct upper(btrim(selected.value))),
    '{}'::text[]
  )
  into v_preferred_countries
  from unnest(coalesce(p_preferred_countries, '{}'::text[])) as selected(value)
  where nullif(btrim(selected.value), '') is not null;

  if v_language_code is not null
    and v_language_code not in ('ar', 'en', 'fr', 'es', 'de', 'tr', 'hi')
  then
    raise exception using
      errcode = '22023',
      message = 'Unsupported video matchmaking language.';
  end if;
  if v_country_code is not null and v_country_code !~ '^[A-Z]{2}$' then
    raise exception using
      errcode = '22023',
      message = 'Invalid video matchmaking country.';
  end if;
  if cardinality(v_preferred_languages) > 11 or exists (
    select 1
    from unnest(v_preferred_languages) as selected(value)
    where selected.value not in (
      'ar', 'en', 'fr', 'es', 'de', 'it', 'tr', 'pt', 'ru', 'id', 'nl'
    )
  ) then
    raise exception using
      errcode = '22023',
      message = 'Unsupported preferred video matchmaking language.';
  end if;
  if cardinality(v_preferred_countries) > 22 or exists (
    select 1
    from unnest(v_preferred_countries) as selected(value)
    where selected.value not in (
      'EG', 'SA', 'AE', 'MA', 'DZ', 'TN', 'JO', 'LB', 'IQ', 'KW', 'QA',
      'BH', 'OM', 'PS', 'SD', 'LY', 'YE', 'SY', 'MR', 'SO', 'DJ', 'KM'
    )
  ) then
    raise exception using
      errcode = '22023',
      message = 'Unsupported preferred video matchmaking country.';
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

  delete from public.video_matchmaking_queue as blocked
  where blocked.status = 'matched'
    and exists (
      select 1
      from public.blocked_sessions as block
      where (block.blocker_id = blocked.user_id and block.blocked_user_id = blocked.peer_user_id)
        or (block.blocker_id = blocked.peer_user_id and block.blocked_user_id = blocked.user_id)
    );

  update public.video_matchmaking_queue as waiting
  set fallback_used = true
  where waiting.status = 'waiting'
    and not waiting.fallback_used
    and (
      cardinality(waiting.preferred_languages) > 0
      or cardinality(waiting.preferred_countries) > 0
    )
    and waiting.queued_at <= v_now - interval '12 seconds';

  select
    queue.status,
    queue.room_id,
    queue.peer_session_id,
    queue.peer_user_id,
    queue.fallback_used
  into
    v_existing_status,
    v_existing_room_id,
    v_existing_peer_session_id,
    v_existing_peer_user_id,
    v_existing_fallback_used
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
        v_existing_peer_session_id, v_existing_peer_user_id,
        coalesce(v_existing_fallback_used, false);
    return;
  end if;

  insert into public.video_matchmaking_queue as current_session (
    session_id,
    user_id,
    status,
    interests,
    language_code,
    country_code,
    preferred_languages,
    preferred_countries,
    queued_at,
    last_seen_at,
    expires_at
  )
  values (
    p_session_id,
    v_user_id,
    'waiting',
    v_interests,
    v_language_code,
    v_country_code,
    v_preferred_languages,
    v_preferred_countries,
    v_now,
    v_now,
    v_now + interval '90 seconds'
  )
  on conflict (session_id) do update
    set last_seen_at = excluded.last_seen_at,
        expires_at = excluded.expires_at,
        interests = excluded.interests,
        language_code = excluded.language_code,
        country_code = excluded.country_code,
        preferred_languages = excluded.preferred_languages,
        preferred_countries = excluded.preferred_countries,
        fallback_used = current_session.fallback_used
          or (
            current_session.queued_at <= v_now - interval '12 seconds'
            and (
              cardinality(excluded.preferred_languages) > 0
              or cardinality(excluded.preferred_countries) > 0
            )
          )
  returning current_session.fallback_used
  into v_fallback_used;

  select
    candidate.session_id,
    candidate.user_id,
    candidate.fallback_used
      or (
        candidate.queued_at <= v_now - interval '12 seconds'
        and (
          cardinality(candidate.preferred_languages) > 0
          or cardinality(candidate.preferred_countries) > 0
        )
      )
  into
    v_candidate_session_id,
    v_candidate_user_id,
    v_candidate_fallback_used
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
    and (
      v_fallback_used
      or cardinality(v_preferred_languages) = 0
      or candidate.language_code = any(v_preferred_languages)
    )
    and (
      v_fallback_used
      or cardinality(v_preferred_countries) = 0
      or candidate.country_code = any(v_preferred_countries)
    )
    and (
      candidate.fallback_used
      or candidate.queued_at <= v_now - interval '12 seconds'
      or cardinality(candidate.preferred_languages) = 0
      or v_language_code = any(candidate.preferred_languages)
    )
    and (
      candidate.fallback_used
      or candidate.queued_at <= v_now - interval '12 seconds'
      or cardinality(candidate.preferred_countries) = 0
      or v_country_code = any(candidate.preferred_countries)
    )
    and not (
      candidate.session_id = any(
        coalesce(p_excluded_sessions, '{}'::uuid[])
      )
    )
    and not exists (
      select 1
      from public.blocked_sessions as block
      where (block.blocker_id = v_user_id and block.blocked_user_id = candidate.user_id)
        or (block.blocker_id = candidate.user_id and block.blocked_user_id = v_user_id)
    )
  order by
    (
      case
        when cardinality(v_preferred_languages) = 0
          or candidate.language_code = any(v_preferred_languages) then 1
        else 0
      end
      +
      case
        when cardinality(v_preferred_countries) = 0
          or candidate.country_code = any(v_preferred_countries) then 1
        else 0
      end
      +
      case
        when cardinality(candidate.preferred_languages) = 0
          or v_language_code = any(candidate.preferred_languages) then 1
        else 0
      end
      +
      case
        when cardinality(candidate.preferred_countries) = 0
          or v_country_code = any(candidate.preferred_countries) then 1
        else 0
      end
    ) desc,
    candidate.queued_at
  for update skip locked
  limit 1;

  if v_candidate_session_id is null then
    return query
      select 'waiting', null::uuid, null::uuid, null::uuid, v_fallback_used;
    return;
  end if;

  v_room_id := gen_random_uuid();

  update public.video_matchmaking_queue as candidate
  set status = 'matched',
      peer_session_id = p_session_id,
      peer_user_id = v_user_id,
      room_id = v_room_id,
      last_seen_at = v_now,
      expires_at = v_now + interval '90 seconds',
      fallback_used = v_candidate_fallback_used
  where candidate.session_id = v_candidate_session_id;

  update public.video_matchmaking_queue as current_session
  set status = 'matched',
      peer_session_id = v_candidate_session_id,
      peer_user_id = v_candidate_user_id,
      room_id = v_room_id,
      last_seen_at = v_now,
      expires_at = v_now + interval '90 seconds',
      fallback_used = v_fallback_used
  where current_session.session_id = p_session_id;

  return query
    select 'matched', v_room_id, v_candidate_session_id, v_candidate_user_id,
      v_fallback_used;
end;
$$;

drop function if exists public.start_video_matchmaking(uuid, uuid[], text[]);
create function public.start_video_matchmaking(
  p_session_id uuid,
  p_excluded_sessions uuid[] default '{}'::uuid[],
  p_interests text[] default '{}'::text[]
)
returns table (
  status text,
  room_id uuid,
  peer_session_id uuid,
  peer_user_id uuid,
  fallback_used boolean
)
language sql
security definer
set search_path = pg_catalog, public
as $$
  select *
  from public.start_video_matchmaking(
    p_session_id,
    p_excluded_sessions,
    p_interests,
    null::text,
    null::text,
    null::text[],
    null::text[]
  );
$$;

create function public.start_video_matchmaking(
  p_session_id uuid,
  p_excluded_sessions uuid[],
  p_interests text[],
  p_language_code text,
  p_country_code text,
  p_preferred_language text,
  p_preferred_country text
)
returns table (
  status text,
  room_id uuid,
  peer_session_id uuid,
  peer_user_id uuid,
  fallback_used boolean
)
language sql
security definer
set search_path = pg_catalog, public
as $$
  select *
  from public.start_video_matchmaking(
    p_session_id,
    p_excluded_sessions,
    p_interests,
    p_language_code,
    p_country_code,
    case
      when lower(btrim(p_preferred_language)) in ('ar', 'en', 'fr')
        then array[lower(btrim(p_preferred_language))]
      else '{}'::text[]
    end,
    case
      when upper(btrim(p_preferred_country)) in (
        'EG', 'SA', 'AE', 'MA', 'DZ', 'TN', 'JO', 'LB', 'IQ', 'KW', 'QA',
        'BH', 'OM', 'PS', 'SD', 'LY', 'YE', 'SY', 'MR', 'SO', 'DJ', 'KM'
      )
        then array[upper(btrim(p_preferred_country))]
      else '{}'::text[]
    end
  );
$$;

drop function if exists public.get_video_match_state(uuid);
create function public.get_video_match_state(p_session_id uuid)
returns table (
  status text,
  room_id uuid,
  peer_session_id uuid,
  peer_user_id uuid,
  fallback_used boolean
)
language sql
security definer
set search_path = pg_catalog, public
as $$
  select
    queue.status,
    queue.room_id,
    queue.peer_session_id,
    queue.peer_user_id,
    queue.fallback_used
  from public.video_matchmaking_queue as queue
  where queue.session_id = p_session_id
    and queue.user_id = auth.uid()
    and queue.expires_at > clock_timestamp();
$$;

drop function if exists public.cancel_video_matchmaking(uuid);
create function public.cancel_video_matchmaking(p_session_id uuid)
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

revoke all on function public.start_video_matchmaking(
  uuid, uuid[], text[], text, text, text[], text[]
)
  from public, anon, authenticated;
grant execute on function public.start_video_matchmaking(
  uuid, uuid[], text[], text, text, text[], text[]
)
  to anon, authenticated;

revoke all on function public.start_video_matchmaking(uuid, uuid[], text[])
  from public, anon, authenticated;
grant execute on function public.start_video_matchmaking(uuid, uuid[], text[])
  to anon, authenticated;

revoke all on function public.start_video_matchmaking(
  uuid, uuid[], text[], text, text, text, text
)
  from public, anon, authenticated;
grant execute on function public.start_video_matchmaking(
  uuid, uuid[], text[], text, text, text, text
)
  to anon, authenticated;

revoke all on function public.get_video_match_state(uuid)
  from public, anon, authenticated;
grant execute on function public.get_video_match_state(uuid)
  to anon, authenticated;

revoke all on function public.cancel_video_matchmaking(uuid)
  from public, anon, authenticated;
grant execute on function public.cancel_video_matchmaking(uuid)
  to anon, authenticated;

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
  to anon, authenticated;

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

notify pgrst, 'reload schema';
