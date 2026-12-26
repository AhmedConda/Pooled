-- Pooled: accounts and saved analyses.
-- Run once in your Supabase project: Dashboard › SQL Editor › New query › paste › Run.
-- Safe to run again: it only creates what is missing and replaces the policies and functions.
--
-- Who can do what (enforced by the database, not just the page):
--   * Signed-out visitors: nothing.
--   * A signed-in user: read their own profile; read, add, change and delete only their own analyses.
--   * The plan column (free / pro) can only be changed by you, from the dashboard or a server
--     function using the secret key. Never put that key in the website.

-- ---------------------------------------------------------------- profiles: one row per user
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  plan        text not null default 'free' check (plan in ('free', 'pro')),
  created_at  timestamptz not null default now()
);
alter table public.profiles enable row level security;

drop policy if exists "Users read their own profile" on public.profiles;
create policy "Users read their own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

-- A profile is made automatically when someone signs up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users who signed up before this script ran also get a profile.
insert into public.profiles (id) select id from auth.users on conflict (id) do nothing;

-- ---------------------------------------------------------------- analyses: saved meta-analyses
create table if not exists public.analyses (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  type        text not null check (type in ('binary', 'continuous', 'proportion', 'mean', 'generic', 'netbin', 'netcont', 'cor', 'rate', 'inc')),
  k           integer check (k between 0 and 2000),
  summary     text check (char_length(summary) <= 300),
  doc         jsonb not null check (pg_column_size(doc) <= 524288),   -- the .pooled.json file, at most 512 KB
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.analyses
  drop constraint if exists analyses_type_check,
  add constraint analyses_type_check
    check (type in ('binary', 'continuous', 'proportion', 'mean', 'generic', 'netbin', 'netcont', 'cor', 'rate', 'inc'));
create index if not exists analyses_user_updated on public.analyses (user_id, updated_at desc);
alter table public.analyses enable row level security;

drop policy if exists "Users read their own analyses" on public.analyses;
create policy "Users read their own analyses" on public.analyses
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users add their own analyses" on public.analyses;
create policy "Users add their own analyses" on public.analyses
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users change their own analyses" on public.analyses;
create policy "Users change their own analyses" on public.analyses
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users delete their own analyses" on public.analyses;
create policy "Users delete their own analyses" on public.analyses
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Keep updated_at honest, and stop an analysis being moved to another user.
create or replace function public.analyses_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  return new;
end $$;
drop trigger if exists analyses_touch on public.analyses;
create trigger analyses_touch before insert or update on public.analyses
  for each row execute function public.analyses_touch();

-- A cap per user, so one account cannot fill the free database. To change a plan's number, change it here and in CAP in
-- assets/account.js. People already over a lower number keep what they saved; they only cannot add more.
create or replace function public.analyses_quota()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  n   integer;
  cap integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 1));   -- one at a time, so saves at once cannot pass together
  select case when p.plan = 'pro' then 5000 else 200 end into cap
    from public.profiles p where p.id = new.user_id;
  select count(*) into n from public.analyses a where a.user_id = new.user_id;
  if n >= coalesce(cap, 200) then
    raise exception 'quota: % saved analyses is the limit for this plan', coalesce(cap, 200)
      using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists analyses_quota on public.analyses;
create trigger analyses_quota before insert on public.analyses
  for each row execute function public.analyses_quota();

-- ---------------------------------------------------------------- deleting an account
-- Did this session start in the last 10 minutes? The page asks before it deletes anything, and signs the person in again if not.
create or replace function public.signed_in_lately()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.sessions s
    where s.id = (auth.jwt() ->> 'session_id')::uuid and s.user_id = auth.uid() and s.created_at > now() - interval '10 minutes')
$$;

-- A signed-in user can delete their own account; their profile and analyses go with it. Not from a session that was left open:
-- it must have started in the last 15 minutes, 5 more than the page asks for, because the page removes the pictures in between.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.sessions s
      where s.id = (auth.jwt() ->> 'session_id')::uuid and s.user_id = auth.uid() and s.created_at > now() - interval '15 minutes') then
    raise exception 'sign in again before deleting the account' using errcode = '42501';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

-- ---------------------------------------------------------------- what the website's key may touch
-- New Supabase projects need these grants for the Data API (from 30 Oct 2026).
revoke all on public.profiles, public.analyses from anon;
revoke all on public.profiles from authenticated;
revoke all on public.analyses from authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.analyses to authenticated;
revoke execute on function public.handle_new_user(), public.analyses_quota(), public.analyses_touch() from public, anon, authenticated;
revoke execute on function public.delete_my_account(), public.signed_in_lately() from public, anon;
grant execute on function public.delete_my_account(), public.signed_in_lately() to authenticated;
