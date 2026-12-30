create extension if not exists pgcrypto;

create table if not exists public.waiting_queue (
  user_id uuid primary key references auth.users (id) on delete cascade,
  preferred_language text,
  preferred_country text,
  queued_at timestamptz not null default now(),
  constraint waiting_queue_language_length check (
    preferred_language is null or char_length(preferred_language) between 2 and 35
  ),
  constraint waiting_queue_country_length check (
    preferred_country is null or char_length(preferred_country) = 2
  )
);

create index if not exists waiting_queue_preferences_idx
  on public.waiting_queue (preferred_language, preferred_country, queued_at);

create table if not exists public.chat_rooms (
  id uuid primary key default gen_random_uuid(),
  user_one_id uuid not null references auth.users (id) on delete cascade,
  user_two_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'active'
    constraint chat_rooms_status_check check (status in ('active', 'ended')),
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  constraint chat_rooms_distinct_users check (user_one_id <> user_two_id),
  constraint chat_rooms_ended_at_check check (
    (status = 'active' and ended_at is null)
    or (status = 'ended' and ended_at is not null)
  )
);

create index if not exists chat_rooms_user_one_active_idx
  on public.chat_rooms (user_one_id) where status = 'active';
create index if not exists chat_rooms_user_two_active_idx
  on public.chat_rooms (user_two_id) where status = 'active';
create unique index if not exists chat_rooms_active_pair_idx
  on public.chat_rooms (
    least(user_one_id, user_two_id),
    greatest(user_one_id, user_two_id)
  )
  where status = 'active';

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.chat_rooms (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  constraint messages_body_length check (
    char_length(btrim(body)) between 1 and 5000
  )
);

create index if not exists messages_room_created_idx
  on public.messages (room_id, created_at);

create table if not exists public.chat_message_reactions (
  room_id uuid not null references public.chat_rooms (id) on delete cascade,
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reaction text not null,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id),
  constraint chat_message_reactions_emoji_check check (
    reaction in ('❤️', '✨', '😂', '🙂', '😊')
  )
);

create index if not exists chat_message_reactions_room_idx
  on public.chat_message_reactions (room_id, message_id);

alter table public.chat_message_reactions replica identity full;

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.chat_rooms (id) on delete cascade,
  video_room_id uuid,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reported_user_id uuid not null references auth.users (id) on delete cascade,
  reason text not null,
  created_at timestamptz not null default now(),
  constraint reports_source_check check (
    (room_id is not null and video_room_id is null)
    or (room_id is null and video_room_id is not null)
  ),
  constraint reports_distinct_users check (reporter_id <> reported_user_id),
  constraint reports_reason_length check (
    char_length(btrim(reason)) between 1 and 2000
  )
);

alter table public.reports alter column room_id drop not null;
alter table public.reports add column if not exists video_room_id uuid;
alter table public.reports drop constraint if exists reports_source_check;
alter table public.reports add constraint reports_source_check check (
  (room_id is not null and video_room_id is null)
  or (room_id is null and video_room_id is not null)
);

create index if not exists reports_created_at_idx
  on public.reports (created_at desc);

create table if not exists public.blocked_sessions (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_user_id),
  constraint blocked_sessions_distinct_users check (blocker_id <> blocked_user_id)
);

comment on table public.blocked_sessions is
  'Account-level stranger blocks keyed by Supabase Auth user IDs; no browser or network identifiers are stored.';

alter table public.waiting_queue enable row level security;
alter table public.chat_rooms enable row level security;
alter table public.messages enable row level security;
alter table public.chat_message_reactions enable row level security;
alter table public.reports enable row level security;
alter table public.blocked_sessions enable row level security;

revoke all on table
  public.waiting_queue,
  public.chat_rooms,
  public.messages,
  public.chat_message_reactions,
  public.reports,
  public.blocked_sessions
from anon, authenticated;

grant select, delete on public.waiting_queue to authenticated;
grant select on public.chat_rooms to authenticated;
grant select, insert on public.messages to authenticated;
grant select, insert, update, delete
  on public.chat_message_reactions to authenticated;
grant select, insert on public.reports to authenticated;
grant select, insert, delete on public.blocked_sessions to authenticated;

drop policy if exists waiting_queue_read_own on public.waiting_queue;
create policy waiting_queue_read_own
  on public.waiting_queue for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists waiting_queue_delete_own on public.waiting_queue;
create policy waiting_queue_delete_own
  on public.waiting_queue for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists chat_rooms_read_participant on public.chat_rooms;
create policy chat_rooms_read_participant
  on public.chat_rooms for select to authenticated
  using (
    user_one_id = (select auth.uid())
    or user_two_id = (select auth.uid())
  );

drop policy if exists messages_read_room_participant on public.messages;
create policy messages_read_room_participant
  on public.messages for select to authenticated
  using (
    exists (
      select 1
      from public.chat_rooms as room
      where room.id = messages.room_id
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

drop policy if exists chat_message_reactions_read_room_participant
  on public.chat_message_reactions;
create policy chat_message_reactions_read_room_participant
  on public.chat_message_reactions for select to authenticated
  using (
    exists (
      select 1
      from public.messages as message
      join public.chat_rooms as room on room.id = message.room_id
      where message.id = chat_message_reactions.message_id
        and room.id = chat_message_reactions.room_id
        and (
          room.user_one_id = (select auth.uid())
          or room.user_two_id = (select auth.uid())
        )
    )
  );

drop policy if exists chat_message_reactions_insert_own_active_room
  on public.chat_message_reactions;
drop policy if exists chat_message_reactions_insert_own_room
  on public.chat_message_reactions;
create policy chat_message_reactions_insert_own_room
  on public.chat_message_reactions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.messages as message
      join public.chat_rooms as room on room.id = message.room_id
      where message.id = chat_message_reactions.message_id
        and room.id = chat_message_reactions.room_id
        and (
          room.user_one_id = (select auth.uid())
          or room.user_two_id = (select auth.uid())
        )
    )
  );

drop policy if exists chat_message_reactions_update_own_active_room
  on public.chat_message_reactions;
drop policy if exists chat_message_reactions_update_own_room
  on public.chat_message_reactions;
create policy chat_message_reactions_update_own_room
  on public.chat_message_reactions for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.messages as message
      join public.chat_rooms as room on room.id = message.room_id
      where message.id = chat_message_reactions.message_id
        and room.id = chat_message_reactions.room_id
        and (
          room.user_one_id = (select auth.uid())
          or room.user_two_id = (select auth.uid())
        )
    )
  );

drop policy if exists chat_message_reactions_delete_own
  on public.chat_message_reactions;
create policy chat_message_reactions_delete_own
  on public.chat_message_reactions for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists reports_read_own on public.reports;
create policy reports_read_own
  on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()));

drop policy if exists reports_insert_room_participant on public.reports;
create policy reports_insert_room_participant
  on public.reports for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and reported_user_id <> (select auth.uid())
    and exists (
      select 1
      from public.chat_rooms as room
      where room.id = reports.room_id
        and (
          (
            room.user_one_id = (select auth.uid())
            and room.user_two_id = reports.reported_user_id
          )
          or (
            room.user_two_id = (select auth.uid())
            and room.user_one_id = reports.reported_user_id
          )
        )
    )
  );

drop policy if exists blocked_sessions_read_own on public.blocked_sessions;
create policy blocked_sessions_read_own
  on public.blocked_sessions for select to authenticated
  using (blocker_id = (select auth.uid()));

drop policy if exists blocked_sessions_insert_own on public.blocked_sessions;
create policy blocked_sessions_insert_own
  on public.blocked_sessions for insert to authenticated
  with check (
    blocker_id = (select auth.uid())
    and blocked_user_id <> (select auth.uid())
  );

drop policy if exists blocked_sessions_delete_own on public.blocked_sessions;
create policy blocked_sessions_delete_own
  on public.blocked_sessions for delete to authenticated
  using (blocker_id = (select auth.uid()));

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

  -- Serialize match requests so participants cannot be claimed by concurrent rooms.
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

revoke all on function public.match_stranger(text, text) from public, anon, authenticated;
grant execute on function public.match_stranger(text, text) to authenticated;

create or replace function public.end_chat_room(p_room_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := auth.uid();
  v_room_status text;
  v_is_participant boolean;
begin
  if v_user_id is null then
    raise exception using
      errcode = '28000',
      message = 'Authentication is required to end a chat room.';
  end if;

  select
    room.status,
    room.user_one_id = v_user_id or room.user_two_id = v_user_id
  into v_room_status, v_is_participant
  from public.chat_rooms as room
  where room.id = p_room_id
  for update;

  if not found or v_is_participant is not true then
    raise exception using
      errcode = '42501',
      message = 'You are not a participant in this chat room.';
  end if;

  if v_room_status = 'ended' then
    return false;
  end if;

  update public.chat_rooms
  set status = 'ended',
      ended_at = now()
  where id = p_room_id;

  return true;
end;
$$;

revoke all on function public.end_chat_room(uuid) from public, anon, authenticated;
grant execute on function public.end_chat_room(uuid) to authenticated;

create or replace function public.report_and_block_stranger(
  p_room_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := auth.uid();
  v_reported_user_id uuid;
begin
  if v_user_id is null then
    raise exception using
      errcode = '28000',
      message = 'Authentication is required to report a chat participant.';
  end if;

  if char_length(btrim(p_reason)) not between 1 and 2000 then
    raise exception using
      errcode = '22023',
      message = 'A report reason between 1 and 2000 characters is required.';
  end if;

  select
    case
      when room.user_one_id = v_user_id then room.user_two_id
      else room.user_one_id
    end
  into v_reported_user_id
  from public.chat_rooms as room
  where room.id = p_room_id
    and (room.user_one_id = v_user_id or room.user_two_id = v_user_id)
  for update;

  if v_reported_user_id is null then
    raise exception using
      errcode = '42501',
      message = 'You cannot report a participant outside your chat room.';
  end if;

  insert into public.reports (
    room_id,
    reporter_id,
    reported_user_id,
    reason
  )
  values (
    p_room_id,
    v_user_id,
    v_reported_user_id,
    btrim(p_reason)
  );

  insert into public.blocked_sessions (blocker_id, blocked_user_id)
  values (v_user_id, v_reported_user_id)
  on conflict (blocker_id, blocked_user_id) do nothing;

  update public.chat_rooms
  set status = 'ended',
      ended_at = now()
  where id = p_room_id;

  return v_reported_user_id;
end;
$$;

revoke all on function public.report_and_block_stranger(uuid, text)
  from public, anon, authenticated;
grant execute on function public.report_and_block_stranger(uuid, text)
  to authenticated;

-- Disable "Allow public access" in Supabase Realtime settings for private room topics.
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
          and (
            room.user_one_id = (select auth.uid())
            or room.user_two_id = (select auth.uid())
          )
      )
    )
  );

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_message_reactions'
  ) then
    alter publication supabase_realtime
      add table public.chat_message_reactions;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_rooms'
  ) then
    alter publication supabase_realtime add table public.chat_rooms;
  end if;
end;
$$;
