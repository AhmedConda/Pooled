-- Pooled: how many messages an account can send from the Feedback page.
-- Run after schema.sql: Dashboard › SQL Editor › New query › paste › Run. Safe to run again.
--
-- The messages themselves are never kept here: supabase/functions/feedback mails them. This holds only who sent one and when,
-- for a day, so that nobody can flood the mailbox.

create table if not exists public.feedback_sent (
  user_id  uuid not null references auth.users (id) on delete cascade,
  sent_at  timestamptz not null default now()
);
create index if not exists feedback_sent_user on public.feedback_sent (user_id);
alter table public.feedback_sent enable row level security;   -- and no policy: only the function below reads or writes it

-- Counts one message for the person who is signed in, and gives the address to answer them at.
-- At most 5 a day for each person and 80 for everyone together, because the mail service sends 100 a day.
create or replace function public.feedback_turn()
returns text language plpgsql security definer set search_path = '' as $$
declare
  address text;
begin
  select u.email into address from auth.users u where u.id = auth.uid();
  if address is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('feedback', 3));   -- one at a time, so two at once cannot pass together
  delete from public.feedback_sent where sent_at < now() - interval '1 day';
  if (select count(*) from public.feedback_sent f where f.user_id = auth.uid()) >= 5 or (select count(*) from public.feedback_sent) >= 80 then
    raise exception 'feedback limit' using errcode = 'P0001';
  end if;
  insert into public.feedback_sent (user_id) values (auth.uid());
  return address;
end $$;

revoke all on public.feedback_sent from public, anon, authenticated;
revoke execute on function public.feedback_turn() from public, anon;
grant execute on function public.feedback_turn() to authenticated;
