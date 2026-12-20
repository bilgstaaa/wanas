-- Run after supabase/schema.sql and supabase/visitor_profiles.sql.
-- Country codes come from trusted hosting-edge headers; never store or return IP data here.

alter table public.visitor_profiles
  add column if not exists country_code text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.visitor_profiles'::regclass
      and conname = 'visitor_profiles_country_code_check'
  ) then
    alter table public.visitor_profiles
      add constraint visitor_profiles_country_code_check
      check (country_code is null or country_code ~ '^[A-Z]{2}$');
  end if;
end;
$$;

create or replace function public.link_visitor_profile_to_current_user(
  p_visitor_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_linked_user_id uuid;
begin
  if v_user_id is null then
    raise exception using
      errcode = '28000',
      message = 'Authentication is required to link a visitor profile.';
  end if;

  select profile.auth_user_id
    into v_linked_user_id
  from public.visitor_profiles as profile
  where profile.visitor_id = p_visitor_id
  for update;

  if not found then
    return false;
  end if;
  if v_linked_user_id = v_user_id then
    return true;
  end if;
  if v_linked_user_id is not null or exists (
    select 1
    from public.visitor_profiles as profile
    where profile.auth_user_id = v_user_id
  ) then
    return false;
  end if;

  update public.visitor_profiles
  set auth_user_id = v_user_id
  where visitor_id = p_visitor_id
    and auth_user_id is null;

  return found;
exception
  when unique_violation then
    return false;
end;
$$;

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
    and (room.user_one_id = v_user_id or room.user_two_id = v_user_id);

  if not found then
    raise exception using
      errcode = '42501',
      message = 'You are not a participant in this chat room.';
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

  select
    count(distinct case
      when room.user_one_id = v_peer_user_id then room.user_two_id
      else room.user_one_id
    end),
    count(*) filter (
      where room.created_at >=
        date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'
    ),
    count(*) filter (where room.created_at >= now() - interval '7 days'),
    count(*) filter (where room.created_at >= now() - interval '30 days')
  into
    v_total_chats_count,
    v_chats_today,
    v_chats_last_7d,
    v_chats_last_30d
  from public.chat_rooms as room
  where (
      room.user_one_id = v_peer_user_id
      or room.user_two_id = v_peer_user_id
    )
    and exists (
      select 1
      from public.messages as message
      where message.room_id = room.id
    );

  with peer_history as (
    select distinct case
        when room.user_one_id = v_peer_user_id then room.user_two_id
        else room.user_one_id
      end as peer_user_id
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
  ),
  country_counts as (
    select
      profile.country_code,
      count(*) as peer_count
    from peer_history
    join public.visitor_profiles as profile
      on profile.auth_user_id = peer_history.peer_user_id
    where profile.country_code is not null
    group by profile.country_code
    order by peer_count desc, profile.country_code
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
      when v_show_name then coalesce(nullif(btrim(v_display_name), ''), v_username)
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

comment on function public.link_visitor_profile_to_current_user(uuid) is
  'Links the current authenticated chat user to their locally-issued visitor profile UUID.';
comment on function public.get_peer_chat_passport(uuid) is
  'Returns a room participant only public identity fields and aggregate chat/country statistics; never returns IP data.';

revoke all on function public.link_visitor_profile_to_current_user(uuid)
  from public, anon, authenticated;
grant execute on function public.link_visitor_profile_to_current_user(uuid)
  to authenticated;

revoke all on function public.get_peer_chat_passport(uuid)
  from public, anon, authenticated;
grant execute on function public.get_peer_chat_passport(uuid)
  to authenticated;

notify pgrst, 'reload schema';
