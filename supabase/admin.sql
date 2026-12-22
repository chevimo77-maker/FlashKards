-- Free AI for people without their own API key, plus the admin dashboard. Run after schema.sql, in the
-- Supabase dashboard: SQL Editor > New query > paste > Run. Running it again keeps the saved settings.
--
-- The shared OpenRouter key lives in the `private` schema, which the API does not expose. No function that
-- a user can call returns it: only the `free-ai` Edge Function reads it, with the project's secret key.
--
-- Make someone an admin (once, after they created and confirmed their account):
--   insert into private.admins
--   select id from auth.users where email = 'you@example.com' and email_confirmed_at is not null
--   on conflict do nothing;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table if not exists private.ai_config (
  id boolean primary key default true check (id), -- a single row
  enabled boolean not null default false,
  api_key text,
  model text not null default 'google/gemma-4-31b-it:free' check (model ~ '^[A-Za-z0-9._/-]+:free$'),
  daily_limit int not null default 5 check (daily_limit between 1 and 1000),   -- photos per person and day
  total_limit int not null default 50 check (total_limit between 1 and 1000)   -- photos of everyone per day
);
insert into private.ai_config (id) values (true) on conflict do nothing;

create table if not exists private.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default (now() at time zone 'utc')::date
);
create index if not exists ai_usage_day_idx on private.ai_usage (day, user_id);

revoke all on all tables in schema private from public, anon, authenticated;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.admins where user_id = (select auth.uid()));
$$;

create or replace function private.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Only an admin can do this.' using errcode = '42501';
  end if;
end $$;

-- For every signed-in user: whether free AI is on and how many photos are left today.
create or replace function public.ai_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'admin', private.is_admin(),
    'enabled', c.enabled and c.api_key is not null,
    'limit', c.daily_limit,
    'left', greatest(0, least(
      c.daily_limit - count(u.id) filter (where u.user_id = (select auth.uid())),
      c.total_limit - count(u.id))))
  from private.ai_config c
  left join private.ai_usage u on u.day = (now() at time zone 'utc')::date
  group by c.id;
$$;

-- The dashboard. The key itself never comes back, only its last four characters.
create or replace function public.admin_ai() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'utc')::date;
begin
  perform private.require_admin();
  return (select jsonb_build_object(
    'enabled', c.enabled, 'key_hint', right(c.api_key, 4), 'model', c.model,
    'daily_limit', c.daily_limit, 'total_limit', c.total_limit,
    'users', (select count(*) from auth.users),
    'cards', (select count(*) from public.cards),
    'today', (select count(*) from private.ai_usage where day = today),
    'today_users', (select count(distinct user_id) from private.ai_usage where day = today),
    'week', (select count(*) from private.ai_usage where day > today - 7))
  from private.ai_config c);
end $$;

-- p_key null keeps the saved key.
create or replace function public.admin_save_ai(
  p_enabled boolean, p_model text, p_daily_limit int, p_total_limit int, p_key text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if p_key is not null and p_key !~ '^sk-or-[A-Za-z0-9_-]{20,}$' then
    raise exception 'This is not a complete OpenRouter key. It starts with sk-or- and is only shown when you create it.';
  end if;
  if p_model !~ '^[A-Za-z0-9._/-]+:free$' then
    raise exception 'The model must end in :free, so shared use can never cost money.';
  end if;
  if p_daily_limit is null or p_total_limit is null
     or p_daily_limit not between 1 and 1000 or p_total_limit not between 1 and 1000 then
    raise exception 'Limits must be between 1 and 1000.';
  end if;
  update private.ai_config set
    enabled = p_enabled, model = p_model, daily_limit = p_daily_limit, total_limit = p_total_limit,
    api_key = coalesce(p_key, api_key)
    where id; -- Supabase refuses updates without a where
  return public.admin_ai();
end $$;

create or replace function public.admin_remove_ai_key() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update private.ai_config set api_key = null, enabled = false where id;
  return public.admin_ai();
end $$;

-- Only for the Edge Function: counts one photo and hands over the key, or says why not.
create or replace function public.ai_reserve(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c private.ai_config;
  today date := (now() at time zone 'utc')::date;
  usage_id bigint;
begin
  select * into c from private.ai_config for update; -- one at a time, so limits hold under load
  if not c.enabled or c.api_key is null then return jsonb_build_object('error', 'off'); end if;
  if (select count(*) from private.ai_usage where day = today and user_id = p_user) >= c.daily_limit then
    return jsonb_build_object('error', 'user_limit');
  end if;
  if (select count(*) from private.ai_usage where day = today) >= c.total_limit then
    return jsonb_build_object('error', 'total_limit');
  end if;
  insert into private.ai_usage (user_id) values (p_user) returning id into usage_id;
  return jsonb_build_object('id', usage_id, 'key', c.api_key, 'model', c.model);
end $$;

-- Only for the Edge Function: a failed request does not count.
create or replace function public.ai_release(p_id bigint) returns void
language sql security definer set search_path = '' as $$
  delete from private.ai_usage where id = p_id;
$$;

-- Supabase may grant new functions to everyone, so take that back and grant one by one.
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.ai_status(), public.admin_ai(), public.admin_remove_ai_key(),
  public.admin_save_ai(boolean, text, int, int, text), public.ai_reserve(uuid), public.ai_release(bigint)
  from public, anon, authenticated;
grant execute on function public.ai_status(), public.admin_ai(), public.admin_remove_ai_key(),
  public.admin_save_ai(boolean, text, int, int, text) to authenticated;
grant execute on function public.ai_reserve(uuid), public.ai_release(bigint) to service_role;
