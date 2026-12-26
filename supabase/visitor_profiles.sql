-- Run after supabase/schema.sql. Keep profile and network data server-only.
create table if not exists public.visitor_profiles (
  visitor_id uuid primary key,
  auth_user_id uuid unique references auth.users (id) on delete set null,
  gender text not null
    constraint visitor_profiles_gender_check check (gender in ('boy', 'girl')),
  age_range text not null
    constraint visitor_profiles_age_range_check check (
      age_range in ('16-21', '22-28', '29-39', '40-49', '50-60')
    ),
  show_name boolean not null,
  display_name text,
  is_starred boolean not null default false,
  username text
    constraint visitor_profiles_username_format_check check (
      username is null or username ~ '^[A-Za-z0-9_]{3,24}$'
    ),
  country_code text,
  terms_accepted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint visitor_profiles_display_name_length_check check (
    display_name is null or char_length(btrim(display_name)) between 2 and 40
  )
);

alter table public.visitor_profiles
  add column if not exists is_starred boolean not null default false;

alter table public.visitor_profiles
  add column if not exists country_code text;

alter table public.visitor_profiles
  drop constraint if exists visitor_profiles_hidden_name_check;

create unique index if not exists visitor_profiles_username_lower_idx
  on public.visitor_profiles (lower(username))
  where username is not null;

create or replace function public.enforce_new_visitor_username_policy()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'UPDATE' then
    if new.username is not distinct from old.username then
      return new;
    end if;
  end if;

  if new.username is null then
    return new;
  end if;

  if char_length(new.username) not between 3 and 20
    or new.username !~ '^[a-z0-9]+(_{1,2}[a-z0-9]+)*$'
    or new.username !~ '[a-z]'
    or new.username = any(array[
      'admin', 'wanas', 'support', 'mod', 'moderator', 'official', 'system'
    ])
    or new.username ~ '(.)\1{4,}'
    or new.username ~ '(01234|12345|23456|34567|45678|56789|67890|98765|87654|76543|65432|54321|43210|abcde|bcdef|cdefg|defgh|efghi|fghij|ghijk|hijkl|ijklm|jklmn|klmno|lmnop|mnopq|nopqr|opqrs|pqrst|qrstu|rstuv|stuvw|tuvwx|uvwxy|vwxyz|zyxwv|yxwvu|xwvut|wvuts|vutsr|utsrq|tsrqp|srqpo|rqpon|qponm|ponml|onmlk|nmlkj|mlkji|lkjih|kjihg|jihgf|ihgfe|hgfed|gfedc|fedcb|edcba|qwerty|asdfgh|zxcvbn|poiuyt|lkjhgf|mnbvcx)' then
    raise exception 'Invalid username policy violation.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_new_visitor_username_policy()
  from public, anon, authenticated;

drop trigger if exists visitor_profiles_username_policy_trigger
  on public.visitor_profiles;
create trigger visitor_profiles_username_policy_trigger
  before insert or update on public.visitor_profiles
  for each row execute function public.enforce_new_visitor_username_policy();

create table if not exists public.visitor_profile_security (
  visitor_id uuid primary key
    references public.visitor_profiles (visitor_id) on delete cascade,
  ip_address inet,
  user_agent text,
  updated_at timestamptz not null default now()
);

create index if not exists visitor_profile_security_ip_idx
  on public.visitor_profile_security (ip_address)
  where ip_address is not null;

create table if not exists public.visitor_profile_identities (
  id uuid primary key default gen_random_uuid(),
  visitor_id uuid not null
    references public.visitor_profiles (visitor_id) on delete cascade,
  auth_user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null
    constraint visitor_profile_identities_provider_check
      check (provider in ('google', 'github')),
  provider_subject text not null,
  created_at timestamptz not null default now(),
  constraint visitor_profile_identities_auth_provider_unique
    unique (auth_user_id, provider),
  constraint visitor_profile_identities_provider_subject_unique
    unique (provider, provider_subject)
);

do $$
begin
  alter table public.visitor_profile_identities
    drop constraint if exists visitor_profile_identities_provider_check;
  alter table public.visitor_profile_identities
    add constraint visitor_profile_identities_provider_check
      check (provider in ('google', 'github'));
end $$;

comment on table public.visitor_profile_identities is
  'Server-only mapping for future Google or GitHub sign-in identities.';

alter table public.visitor_profiles enable row level security;
alter table public.visitor_profile_security enable row level security;
alter table public.visitor_profile_identities enable row level security;

revoke all on table
  public.visitor_profiles,
  public.visitor_profile_security,
  public.visitor_profile_identities
from public, anon, authenticated;

grant select, insert, update on table public.visitor_profiles to service_role;
grant select, insert, update on table public.visitor_profile_security to service_role;
grant select, insert, update, delete
  on table public.visitor_profile_identities to service_role;

create or replace function public.get_public_visitor_star(
  p_visitor_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select coalesce(
    (
      select profile.is_starred
      from public.visitor_profiles as profile
      where profile.visitor_id = p_visitor_id
    ),
    false
  );
$$;

comment on function public.get_public_visitor_star(uuid) is
  'Exposes only a visitor reward badge state for display in a matched chat.';

revoke all on function public.get_public_visitor_star(uuid)
  from public, anon, authenticated;
grant execute on function public.get_public_visitor_star(uuid)
  to anon, authenticated;

create or replace function public.upsert_visitor_profile(
  p_visitor_id uuid,
  p_gender text,
  p_age_range text,
  p_show_name boolean,
  p_display_name text,
  p_username text,
  p_ip_address inet,
  p_user_agent text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.visitor_profiles (
    visitor_id,
    gender,
    age_range,
    show_name,
    display_name,
    username,
    terms_accepted_at
  )
  values (
    p_visitor_id,
    p_gender,
    p_age_range,
    p_show_name,
    p_display_name,
    p_username,
    now()
  )
  on conflict (visitor_id) do update
    set gender = excluded.gender,
        age_range = excluded.age_range,
        show_name = excluded.show_name,
        display_name = excluded.display_name,
        username = excluded.username,
        terms_accepted_at = excluded.terms_accepted_at,
        updated_at = now();

  insert into public.visitor_profile_security (
    visitor_id,
    ip_address,
    user_agent,
    updated_at
  )
  values (
    p_visitor_id,
    p_ip_address,
    p_user_agent,
    now()
  )
  on conflict (visitor_id) do update
    set ip_address = excluded.ip_address,
        user_agent = excluded.user_agent,
        updated_at = excluded.updated_at;

  return true;
end;
$$;

revoke all on function public.upsert_visitor_profile(
  uuid, text, text, boolean, text, text, inet, text
) from public, anon, authenticated;
grant execute on function public.upsert_visitor_profile(
  uuid, text, text, boolean, text, text, inet, text
) to service_role;

create or replace function public.update_visitor_profile_display(
  p_visitor_id uuid,
  p_display_name text,
  p_username text,
  p_show_name boolean
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_updated boolean;
begin
  update public.visitor_profiles
  set display_name = p_display_name,
      username = p_username,
      show_name = p_show_name,
      updated_at = now()
  where visitor_id = p_visitor_id
  returning true into v_updated;

  return coalesce(v_updated, false);
end;
$$;

revoke all on function public.update_visitor_profile_display(
  uuid, text, text, boolean
) from public, anon, authenticated;
grant execute on function public.update_visitor_profile_display(
  uuid, text, text, boolean
) to service_role;

notify pgrst, 'reload schema';
