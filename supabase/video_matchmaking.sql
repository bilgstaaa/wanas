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

create table if not exists public.video_settings (
  singleton boolean primary key default true check (singleton),
  maintenance_enabled boolean not null default false,
  maintenance_message text not null default 'ونَس فيديو متوقف مؤقتًا للصيانة.',
  maintenance_eta timestamptz,
  allow_admin_bypass boolean not null default true,
  updated_at timestamptz not null default clock_timestamp()
);

insert into public.video_settings (singleton)
values (true)
on conflict (singleton) do nothing;

alter table public.video_settings enable row level security;
revoke all on public.video_settings from anon, authenticated;

create table if not exists public.video_moderation_logs (
  id bigint generated always as identity primary key,
  admin_id uuid not null references auth.users (id) on delete restrict,
  action text not null,
  target_type text not null,
  target_id text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default clock_timestamp()
);

create index if not exists video_moderation_logs_created_at_idx
  on public.video_moderation_logs (created_at desc);

alter table public.video_moderation_logs enable row level security;
revoke all on public.video_moderation_logs from anon, authenticated;

create table if not exists public.video_user_bans (
  user_id uuid primary key references auth.users (id) on delete cascade,
  issued_by uuid not null references auth.users (id) on delete restrict,
  reason text not null,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz
);

alter table public.video_user_bans enable row level security;
revoke all on public.video_user_bans from anon, authenticated;

create table if not exists public.video_observer_sessions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null,
  user_a_id uuid not null references auth.users (id) on delete cascade,
  user_b_id uuid not null references auth.users (id) on delete cascade,
  requested_by uuid not null references auth.users (id) on delete restrict,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'rejected', 'ended', 'expired')),
  user_a_accepted boolean not null default false,
  user_b_accepted boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  ended_at timestamptz
);

create index if not exists video_observer_sessions_room_idx
  on public.video_observer_sessions (room_id, created_at desc);

alter table public.video_observer_sessions enable row level security;
revoke all on public.video_observer_sessions from anon, authenticated;

create or replace function public.video_admin_can_view()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.admin_users as admin
    where admin.user_id = auth.uid()
      and admin.is_active
      and (admin.role = 'super_admin' or admin.can_view_reports)
  );
$$;

create or replace function public.video_admin_can_manage_settings()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.admin_users as admin
    where admin.user_id = auth.uid()
      and admin.is_active
      and (admin.role = 'super_admin' or admin.can_manage_settings)
  );
$$;

revoke all on function public.video_admin_can_view() from public, anon, authenticated;
revoke all on function public.video_admin_can_manage_settings() from public, anon, authenticated;

create or replace function public.get_public_video_maintenance()
returns table (
  maintenance_enabled boolean,
  maintenance_message text,
  maintenance_eta timestamptz
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select
    settings.maintenance_enabled
      and not (
        settings.allow_admin_bypass
        and exists (
          select 1
          from public.admin_users as admin
          where admin.user_id = auth.uid()
            and admin.is_active
            and admin.role = 'super_admin'
        )
      ),
    settings.maintenance_message,
    settings.maintenance_eta
  from public.video_settings as settings
  where settings.singleton;
$$;

revoke all on function public.get_public_video_maintenance()
  from public, anon, authenticated;
grant execute on function public.get_public_video_maintenance()
  to anon, authenticated;

create or replace function public.admin_get_video_settings()
returns table (
  maintenance_enabled boolean,
  maintenance_message text,
  maintenance_eta timestamptz,
  allow_admin_bypass boolean,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.video_admin_can_view() then
    raise exception using errcode = '42501', message = 'Video moderation permission required.';
  end if;

  return query
    select settings.maintenance_enabled, settings.maintenance_message,
      settings.maintenance_eta, settings.allow_admin_bypass, settings.updated_at
    from public.video_settings as settings
    where settings.singleton;
end;
$$;

create or replace function public.admin_update_video_settings(
  p_maintenance_enabled boolean,
  p_maintenance_message text,
  p_maintenance_eta timestamptz,
  p_allow_admin_bypass boolean
)
returns table (
  maintenance_enabled boolean,
  maintenance_message text,
  maintenance_eta timestamptz,
  allow_admin_bypass boolean,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_admin_id uuid := auth.uid();
  v_row public.video_settings%rowtype;
begin
  if not public.video_admin_can_manage_settings() then
    raise exception using errcode = '42501', message = 'Video settings permission required.';
  end if;
  if p_maintenance_enabled is null
    or p_allow_admin_bypass is null
    or p_maintenance_message is null
    or char_length(p_maintenance_message) > 2000
  then
    raise exception using errcode = '22023', message = 'Invalid video maintenance settings.';
  end if;

  update public.video_settings as settings
  set maintenance_enabled = p_maintenance_enabled,
      maintenance_message = btrim(p_maintenance_message),
      maintenance_eta = p_maintenance_eta,
      allow_admin_bypass = p_allow_admin_bypass,
      updated_at = clock_timestamp()
  where settings.singleton
  returning settings.* into v_row;

  insert into public.video_moderation_logs
    (admin_id, action, target_type, target_id, details)
  values (
    v_admin_id,
    'video_maintenance_updated',
    'video_settings',
    'singleton',
    jsonb_build_object(
      'maintenance_enabled', v_row.maintenance_enabled,
      'maintenance_eta', v_row.maintenance_eta,
      'allow_admin_bypass', v_row.allow_admin_bypass
    )
  );

  return query select v_row.maintenance_enabled, v_row.maintenance_message,
    v_row.maintenance_eta, v_row.allow_admin_bypass, v_row.updated_at;
end;
$$;

revoke all on function public.admin_get_video_settings()
  from public, anon, authenticated;
grant execute on function public.admin_get_video_settings() to authenticated;
revoke all on function public.admin_update_video_settings(boolean, text, timestamptz, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_update_video_settings(boolean, text, timestamptz, boolean)
  to authenticated;

create or replace function public.admin_list_active_video_rooms()
returns table (
  room_id uuid,
  session_a_id uuid,
  session_b_id uuid,
  user_a_id uuid,
  user_b_id uuid,
  started_at timestamptz,
  user_a_connected boolean,
  user_b_connected boolean
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.video_admin_can_view() then
    raise exception using errcode = '42501', message = 'Video moderation permission required.';
  end if;

  return query
    select a.room_id, a.session_id, b.session_id, a.user_id, b.user_id,
      least(a.queued_at, b.queued_at),
      a.last_seen_at > clock_timestamp() - interval '45 seconds',
      b.last_seen_at > clock_timestamp() - interval '45 seconds'
    from public.video_matchmaking_queue as a
    join public.video_matchmaking_queue as b
      on b.room_id = a.room_id
      and b.session_id = a.peer_session_id
      and b.peer_session_id = a.session_id
      and b.user_id = a.peer_user_id
      and b.peer_user_id = a.user_id
    where a.status = 'matched'
      and b.status = 'matched'
      and a.expires_at > clock_timestamp()
      and b.expires_at > clock_timestamp()
      and a.session_id::text < b.session_id::text
    order by a.queued_at;
end;
$$;

revoke all on function public.admin_list_active_video_rooms()
  from public, anon, authenticated;
grant execute on function public.admin_list_active_video_rooms() to authenticated;

create or replace function public.admin_list_video_reports(p_status text default null)
returns table (
  id uuid,
  video_room_id uuid,
  reporter_id uuid,
  reported_user_id uuid,
  reason text,
  evidence text[],
  status text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.video_admin_can_view() then
    raise exception using errcode = '42501', message = 'Video moderation permission required.';
  end if;
  if p_status is not null
    and p_status not in ('pending', 'reviewed', 'dismissed')
  then
    raise exception using errcode = '22023', message = 'Invalid video report status.';
  end if;

  return query
    select report.id, report.video_room_id, report.reporter_id,
      report.reported_user_id, report.reason, report.evidence,
      report.status, report.created_at
    from public.reports as report
    where report.video_room_id is not null
      and (p_status is null or report.status = p_status)
    order by report.created_at desc
    limit 500;
end;
$$;

create or replace function public.admin_set_video_report_status(
  p_report_id uuid,
  p_status text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_changed integer;
begin
  if not public.video_admin_can_view() then
    raise exception using errcode = '42501', message = 'Video moderation permission required.';
  end if;
  if p_status is null or p_status not in ('pending', 'reviewed', 'dismissed') then
    raise exception using errcode = '22023', message = 'Invalid video report status.';
  end if;

  update public.reports
  set status = p_status
  where id = p_report_id and video_room_id is not null;
  get diagnostics v_changed = row_count;
  if v_changed > 0 then
    insert into public.video_moderation_logs
      (admin_id, action, target_type, target_id, details)
    values (auth.uid(), 'video_report_status_updated', 'video_report',
      p_report_id::text, jsonb_build_object('status', p_status));
  end if;
  return v_changed > 0;
end;
$$;

create or replace function public.admin_moderate_video_user(
  p_user_id uuid,
  p_action text,
  p_reason text default ''
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_changed integer;
begin
  if not public.video_admin_can_view() then
    raise exception using errcode = '42501', message = 'Video moderation permission required.';
  end if;
  if p_user_id is null
    or p_action is null
    or p_action not in ('ban', 'unban')
    or char_length(coalesce(p_reason, '')) > 1000
  then
    raise exception using errcode = '22023', message = 'Invalid video user moderation request.';
  end if;

  if p_action = 'ban' then
    insert into public.video_user_bans (user_id, issued_by, reason)
    values (p_user_id, auth.uid(), coalesce(nullif(btrim(p_reason), ''), 'Video safety moderation'))
    on conflict (user_id) do update
      set issued_by = excluded.issued_by,
          reason = excluded.reason,
          created_at = clock_timestamp(),
          expires_at = null;
    delete from public.video_matchmaking_queue as queue
    where queue.user_id = p_user_id
      or queue.peer_user_id = p_user_id;
    v_changed := 1;
  else
    delete from public.video_user_bans
    where user_id = p_user_id;
    get diagnostics v_changed = row_count;
  end if;

  insert into public.video_moderation_logs
    (admin_id, action, target_type, target_id, details)
  values (
    auth.uid(),
    case when p_action = 'ban' then 'video_user_banned' else 'video_user_unbanned' end,
    'video_user',
    p_user_id::text,
    jsonb_build_object('reason', coalesce(p_reason, ''))
  );
  return v_changed > 0;
end;
$$;

create or replace function public.admin_list_video_bans()
returns table (
  user_id uuid,
  reason text,
  issued_by uuid,
  created_at timestamptz,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.video_admin_can_view() then
    raise exception using errcode = '42501', message = 'Video moderation permission required.';
  end if;

  return query
    select ban.user_id, ban.reason, ban.issued_by, ban.created_at, ban.expires_at
    from public.video_user_bans as ban
    order by ban.created_at desc;
end;
$$;

create or replace function public.admin_force_end_video_session(p_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_room_id uuid;
  v_deleted integer;
begin
  if not public.video_admin_can_view() then
    raise exception using errcode = '42501', message = 'Video moderation permission required.';
  end if;
  select queue.room_id into v_room_id
  from public.video_matchmaking_queue as queue
  where queue.session_id = p_session_id and queue.status = 'matched'
  limit 1;
  if v_room_id is null then return false; end if;

  update public.video_observer_sessions
  set status = 'ended', ended_at = clock_timestamp()
  where room_id = v_room_id and status in ('pending', 'active');
  delete from public.video_matchmaking_queue where room_id = v_room_id;
  get diagnostics v_deleted = row_count;
  insert into public.video_moderation_logs
    (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'video_session_force_ended', 'video_room',
    v_room_id::text, jsonb_build_object('session_id', p_session_id));
  return v_deleted > 0;
end;
$$;

create or replace function public.admin_request_video_observation(p_room_id uuid)
returns table (observer_session_id uuid, expires_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_admin_id uuid := auth.uid();
  v_a public.video_matchmaking_queue%rowtype;
  v_b public.video_matchmaking_queue%rowtype;
  v_observer_id uuid;
  v_expiry timestamptz := clock_timestamp() + interval '90 seconds';
begin
  if not public.video_admin_can_view() then
    raise exception using errcode = '42501', message = 'Video moderation permission required.';
  end if;

  select * into v_a from public.video_matchmaking_queue as queue
  where queue.room_id = p_room_id and queue.status = 'matched'
    and queue.expires_at > clock_timestamp()
  order by queue.session_id::text
  limit 1;
  select * into v_b from public.video_matchmaking_queue as queue
  where queue.room_id = p_room_id and queue.status = 'matched'
    and queue.session_id <> v_a.session_id
    and queue.peer_session_id = v_a.session_id
    and queue.peer_user_id = v_a.user_id
    and queue.expires_at > clock_timestamp()
  limit 1;
  if v_a.session_id is null or v_b.session_id is null
    or v_a.peer_session_id <> v_b.session_id
    or v_a.peer_user_id <> v_b.user_id
  then
    raise exception using errcode = '22023', message = 'The video room is no longer active.';
  end if;

  insert into public.video_observer_sessions (
    room_id, user_a_id, user_b_id, requested_by, expires_at
  )
  values (
    p_room_id, v_a.user_id, v_b.user_id, v_admin_id, v_expiry
  )
  returning id into v_observer_id;

  insert into public.video_moderation_logs
    (admin_id, action, target_type, target_id, details)
  values (v_admin_id, 'video_observation_requested', 'video_room',
    p_room_id::text, jsonb_build_object('observer_session_id', v_observer_id));

  return query select v_observer_id, v_expiry;
end;
$$;

drop function if exists public.video_get_pending_observer_requests(uuid);
create function public.video_get_pending_observer_requests(p_session_id uuid)
returns table (observer_session_id uuid, expires_at timestamptz, status text)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not exists (
    select 1 from public.video_matchmaking_queue as queue
    where queue.session_id = p_session_id
      and queue.user_id = auth.uid()
      and queue.status = 'matched'
      and queue.expires_at > clock_timestamp()
  ) then
    raise exception using errcode = '42501', message = 'An active video session is required.';
  end if;

  return query
    select request.id, request.expires_at, request.status
    from public.video_observer_sessions as request
    join public.video_matchmaking_queue as queue
      on queue.room_id = request.room_id
      and queue.session_id = p_session_id
      and queue.user_id in (request.user_a_id, request.user_b_id)
      and queue.status = 'matched'
      and queue.expires_at > clock_timestamp()
    where request.status in ('pending', 'active')
      and request.expires_at > now()
      and request.room_id = queue.room_id;
end;
$$;

create or replace function public.video_respond_to_observer_request(
  p_observer_session_id uuid,
  p_session_id uuid,
  p_accept boolean
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_request public.video_observer_sessions%rowtype;
  v_user_id uuid := auth.uid();
  v_new_status text;
begin
  if p_accept is null then
    raise exception using errcode = '22023', message = 'An observation response is required.';
  end if;
  select request.* into v_request
  from public.video_observer_sessions as request
  join public.video_matchmaking_queue as queue
    on queue.room_id = request.room_id
    and queue.session_id = p_session_id
    and queue.user_id = v_user_id
    and queue.status = 'matched'
    and queue.expires_at > now()
  where request.id = p_observer_session_id
    and request.status = 'pending'
    and request.expires_at > now()
    and v_user_id in (request.user_a_id, request.user_b_id)
  for update of request;

  if v_request.id is null then
    raise exception using errcode = '42501', message = 'The observation request is no longer valid.';
  end if;
  if not p_accept then
    update public.video_observer_sessions
    set status = 'rejected', ended_at = clock_timestamp()
    where id = p_observer_session_id;
    insert into public.video_moderation_logs
      (admin_id, action, target_type, target_id, details)
    values (
      v_request.requested_by,
      'video_observation_declined',
      'video_room',
      v_request.room_id::text,
      jsonb_build_object(
        'observer_session_id', p_observer_session_id,
        'participant_id', v_user_id
      )
    );
    return false;
  end if;

  update public.video_observer_sessions
  set user_a_accepted = user_a_accepted or user_a_id = v_user_id,
      user_b_accepted = user_b_accepted or user_b_id = v_user_id
  where id = p_observer_session_id
  returning case
    when user_a_accepted and user_b_accepted then 'active'
    else 'pending'
  end into v_new_status;

  if v_new_status = 'active' then
    update public.video_observer_sessions
    set status = 'active', accepted_at = clock_timestamp()
    where id = p_observer_session_id;
    insert into public.video_moderation_logs
      (admin_id, action, target_type, target_id, details)
    values (
      v_request.requested_by,
      'video_observation_started',
      'video_room',
      v_request.room_id::text,
      jsonb_build_object('observer_session_id', p_observer_session_id)
    );
  end if;
  return v_new_status = 'active';
end;
$$;

create or replace function public.admin_get_video_observation_state(
  p_observer_session_id uuid
)
returns table (
  observer_session_id uuid,
  room_id uuid,
  user_a_id uuid,
  user_b_id uuid,
  status text,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.video_admin_can_view() then
    raise exception using errcode = '42501', message = 'Video moderation permission required.';
  end if;

  update public.video_observer_sessions as request
  set status = 'expired', ended_at = clock_timestamp()
  where request.id = p_observer_session_id
    and request.status in ('pending', 'active')
    and request.expires_at <= clock_timestamp();

  update public.video_observer_sessions as request
  set expires_at = clock_timestamp() + interval '5 minutes'
  where request.id = p_observer_session_id
    and request.status = 'active'
    and request.expires_at > clock_timestamp();

  return query
    select request.id, request.room_id, request.user_a_id, request.user_b_id,
      request.status, request.expires_at
    from public.video_observer_sessions as request
    where request.id = p_observer_session_id;
end;
$$;

create or replace function public.admin_end_video_observation(p_observer_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_request public.video_observer_sessions%rowtype;
begin
  if not public.video_admin_can_view() then
    raise exception using errcode = '42501', message = 'Video moderation permission required.';
  end if;

  update public.video_observer_sessions
  set status = 'ended', ended_at = clock_timestamp()
  where id = p_observer_session_id
    and status in ('pending', 'active')
  returning * into v_request;
  if v_request.id is null then return false; end if;

  insert into public.video_moderation_logs
    (admin_id, action, target_type, target_id, details)
  values (
    auth.uid(), 'video_observation_ended', 'video_room',
    v_request.room_id::text,
    jsonb_build_object('observer_session_id', p_observer_session_id)
  );
  return true;
end;
$$;

create or replace function public.video_stop_observer_session(
  p_observer_session_id uuid,
  p_session_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_request public.video_observer_sessions%rowtype;
begin
  update public.video_observer_sessions as request
  set status = 'ended', ended_at = clock_timestamp()
  where request.id = p_observer_session_id
    and request.status in ('pending', 'active')
    and exists (
      select 1 from public.video_matchmaking_queue as queue
      where queue.room_id = request.room_id
        and queue.session_id = p_session_id
        and queue.user_id = auth.uid()
    )
  returning * into v_request;
  if v_request.id is not null then
    insert into public.video_moderation_logs
      (admin_id, action, target_type, target_id, details)
    values (
      v_request.requested_by,
      'video_observation_stopped_by_participant',
      'video_room',
      v_request.room_id::text,
      jsonb_build_object(
        'observer_session_id', p_observer_session_id,
        'participant_id', auth.uid()
      )
    );
  end if;
  return v_request.id is not null;
end;
$$;

create or replace function public.is_video_observer_channel_member(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.video_observer_sessions as request
    where p_topic = 'wanas:video-observer:' || request.id::text
      and request.status in ('pending', 'active')
      and request.expires_at > now()
      and (
        (
          public.video_admin_can_view()
          and request.status in ('pending', 'active')
        )
        or (
          request.status = 'active'
          and request.accepted_at is not null
          and exists (
          select 1
          from public.video_matchmaking_queue as queue
          where queue.room_id = request.room_id
            and queue.user_id = auth.uid()
            and queue.user_id in (request.user_a_id, request.user_b_id)
            and queue.status = 'matched'
            and queue.expires_at > now()
          )
        )
      )
  );
$$;

drop function if exists public.is_video_observer_request_signal(text, jsonb);
create or replace function public.is_video_observer_request_signal(
  p_topic text,
  p_event text,
  p_payload jsonb
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select
    public.video_admin_can_view()
    and p_event = 'admin_observe_request'
    and exists (
      select 1
      from public.video_observer_sessions as request
      join public.video_matchmaking_queue as queue
        on queue.room_id = request.room_id
        and queue.status = 'matched'
        and queue.expires_at > now()
      where p_topic = 'wanas:video:' || request.room_id::text
        and request.id::text = p_payload ->> 'observer_session_id'
        and request.status = 'pending'
        and request.expires_at > now()
    );
$$;

revoke all on function public.is_video_observer_channel_member(text)
  from public, anon, authenticated;
revoke all on function public.is_video_observer_request_signal(text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.is_video_observer_channel_member(text)
  to authenticated;
grant execute on function public.is_video_observer_request_signal(text, text, jsonb)
  to authenticated;

create or replace function public.enforce_video_user_ban()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.status = 'matched' and exists (
    select 1 from public.video_user_bans as ban
    where ban.user_id = new.user_id
      and (ban.expires_at is null or ban.expires_at > clock_timestamp())
  ) then
    raise exception using errcode = '42501', message = 'Video access is restricted for this account.';
  end if;
  return new;
end;
$$;

drop trigger if exists video_user_ban_guard on public.video_matchmaking_queue;
create trigger video_user_ban_guard
  before insert or update of status, user_id
  on public.video_matchmaking_queue
  for each row execute function public.enforce_video_user_ban();

revoke all on function public.admin_list_video_reports(text)
  from public, anon, authenticated;
grant execute on function public.admin_list_video_reports(text) to authenticated;
revoke all on function public.admin_set_video_report_status(uuid, text)
  from public, anon, authenticated;
grant execute on function public.admin_set_video_report_status(uuid, text) to authenticated;
revoke all on function public.admin_moderate_video_user(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.admin_moderate_video_user(uuid, text, text) to authenticated;
revoke all on function public.admin_list_video_bans()
  from public, anon, authenticated;
grant execute on function public.admin_list_video_bans() to authenticated;
revoke all on function public.admin_force_end_video_session(uuid)
  from public, anon, authenticated;
grant execute on function public.admin_force_end_video_session(uuid) to authenticated;
revoke all on function public.admin_request_video_observation(uuid)
  from public, anon, authenticated;
grant execute on function public.admin_request_video_observation(uuid) to authenticated;
revoke all on function public.video_get_pending_observer_requests(uuid)
  from public, anon, authenticated;
grant execute on function public.video_get_pending_observer_requests(uuid) to authenticated;
revoke all on function public.video_respond_to_observer_request(uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.video_respond_to_observer_request(uuid, uuid, boolean)
  to authenticated;
revoke all on function public.admin_get_video_observation_state(uuid)
  from public, anon, authenticated;
grant execute on function public.admin_get_video_observation_state(uuid) to authenticated;
revoke all on function public.admin_end_video_observation(uuid)
  from public, anon, authenticated;
grant execute on function public.admin_end_video_observation(uuid) to authenticated;
revoke all on function public.video_stop_observer_session(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.video_stop_observer_session(uuid, uuid)
  to authenticated;

drop policy if exists video_room_admin_observe_request_send on realtime.messages;
create policy video_room_admin_observe_request_send
  on realtime.messages for insert to authenticated
  with check (
    realtime.messages.extension = 'broadcast'
    and public.is_video_observer_request_signal(
      (select realtime.topic()),
      realtime.messages.event,
      realtime.messages.payload
    )
  );

drop policy if exists video_observer_channel_receive on realtime.messages;
create policy video_observer_channel_receive
  on realtime.messages for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select public.is_video_observer_channel_member((select realtime.topic())))
  );

drop policy if exists video_observer_channel_send on realtime.messages;
create policy video_observer_channel_send
  on realtime.messages for insert to authenticated
  with check (
    realtime.messages.extension = 'broadcast'
    and (select public.is_video_observer_channel_member((select realtime.topic())))
  );

notify pgrst, 'reload schema';
