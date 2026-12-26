-- Pooled: saved projects (an extraction table with its graph figures).
-- Run after schema.sql: Dashboard › SQL Editor › New query › paste › Run.
-- Safe to run again: it only creates what is missing and replaces the policies and functions.
--
-- Who can do what (enforced by the database, not just the page):
--   * Signed-out visitors: nothing.
--   * A signed-in user: read, add, change and delete only their own projects and their own figure pictures.
--   * PDFs are refused by the bucket. A project keeps only where each number is in its paper.

-- ---------------------------------------------------------------- projects: one row per saved project
create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  studies     integer not null default 0 check (studies between 0 and 100000),
  outcomes    integer not null default 0 check (outcomes between 0 and 100000),
  figures     integer not null default 0 check (figures between 0 and 100),
  doc         jsonb not null check (jsonb_typeof(doc) = 'object' and pg_column_size(doc) <= 4194304),   -- the table and the figures' points, at most 4 MB
  files       text[] not null default '{}' check (cardinality(files) <= 100 and pg_column_size(files) <= 16384),   -- the names of its pictures in the bucket
  version     uuid not null default gen_random_uuid(),   -- new each time the contents change, so two computers never overwrite each other unseen
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists projects_user_updated on public.projects (user_id, updated_at desc);
alter table public.projects enable row level security;

drop policy if exists "Users read their own projects" on public.projects;
create policy "Users read their own projects" on public.projects
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users add their own projects" on public.projects;
create policy "Users add their own projects" on public.projects
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users change their own projects" on public.projects;
create policy "Users change their own projects" on public.projects
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users delete their own projects" on public.projects;
create policy "Users delete their own projects" on public.projects
  for delete to authenticated using ((select auth.uid()) = user_id);

-- The dates and the version come from the database, never from the page. A new name alone is not a new version.
create or replace function public.projects_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.version := gen_random_uuid();
  else
    new.id := old.id;
    new.user_id := old.user_id;
    new.created_at := old.created_at;
    if new.doc is distinct from old.doc or new.files is distinct from old.files then
      new.version := gen_random_uuid();
    else
      new.version := old.version;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists projects_touch on public.projects;
create trigger projects_touch before insert or update on public.projects
  for each row execute function public.projects_touch();

-- At most 50 projects for each person, so one account cannot fill the database. The same for every plan.
create or replace function public.projects_quota()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));   -- one at a time, so two saves at once cannot pass together
  if (select count(*) from public.projects p where p.user_id = new.user_id) >= 50 then
    raise exception 'project quota: 50 saved projects is the limit' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists projects_quota on public.projects;
create trigger projects_quota before insert on public.projects
  for each row execute function public.projects_quota();

-- At most 25 MB for each person, analyses and projects together: the free database holds 500 MB for everyone.
-- What is saved already counts as it lies on the disk, squeezed; what is being saved counts in full.
create or replace function public.account_room()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  who uuid := coalesce(old.user_id, new.user_id);   -- a change stays with its owner, whatever user_id it sends
  row_id uuid := coalesce(old.id, new.id);
begin
  perform pg_advisory_xact_lock(hashtextextended(who::text, 2));   -- one at a time, so two saves at once cannot pass together
  if pg_column_size(new.doc)
    + (select coalesce(sum(pg_column_size(a.doc)), 0) from public.analyses a where a.user_id = who and a.id <> row_id)
    + (select coalesce(sum(pg_column_size(p.doc)), 0) from public.projects p where p.user_id = who and p.id <> row_id) > 26214400 then
    raise exception 'account room: 25 MB is the limit for everything saved' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists analyses_room on public.analyses;
create trigger analyses_room before insert or update of doc on public.analyses
  for each row execute function public.account_room();
drop trigger if exists projects_room on public.projects;
create trigger projects_room before insert or update of doc on public.projects
  for each row execute function public.account_room();

-- ---------------------------------------------------------------- the pictures of the figures: a private bucket
-- Pictures only, 5 MB each. Each is <user id>/<SHA-256 of the picture>.<type>, so it never changes once it is there.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('figures', 'figures', false, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp', 'image/avif'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Room left: under 50 MB and 500 pictures for each person. It sees only the person's own pictures.
create or replace function public.figure_room()
returns boolean language sql stable security invoker set search_path = '' as $$
  select count(*) < 500 and coalesce(sum((o.metadata ->> 'size')::bigint), 0) < 52428800
    from storage.objects o
   where o.bucket_id = 'figures' and (storage.foldername(o.name))[1] = (select auth.uid())::text
$$;

drop policy if exists "Users read their own figures" on storage.objects;
create policy "Users read their own figures" on storage.objects
  for select to authenticated
  using (bucket_id = 'figures' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Users add their own figures" on storage.objects;
create policy "Users add their own figures" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'figures' and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f]{64}\.(png|jpg|webp|gif|bmp|avif)$' and (select public.figure_room()));
drop policy if exists "Users delete their own figures" on storage.objects;
create policy "Users delete their own figures" on storage.objects
  for delete to authenticated
  using (bucket_id = 'figures' and (storage.foldername(name))[1] = (select auth.uid())::text);
-- There is no policy for changing a picture, so nobody can.

-- ---------------------------------------------------------------- what the website's key may touch
revoke all on public.projects from anon, authenticated;
grant select, insert, delete on public.projects to authenticated;
grant update (title, studies, outcomes, figures, doc, files) on public.projects to authenticated;
revoke execute on function public.projects_touch(), public.projects_quota(), public.account_room() from public, anon, authenticated;
revoke execute on function public.figure_room() from public, anon;
grant execute on function public.figure_room() to authenticated;
