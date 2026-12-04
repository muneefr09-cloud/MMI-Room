-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- One row per progress record. Row-level security: each signed-in user sees and writes only their own rows.
create table if not exists public.progress (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null check (char_length(key) <= 200),
  value jsonb not null,
  updated bigint not null,           -- when the device made the change (last write wins on this)
  seen bigint not null default 0,    -- when the server stored it (devices pull rows newer than this)
  primary key (user_id, key)
);
create index if not exists progress_user_seen on public.progress (user_id, seen);

alter table public.progress enable row level security;

drop policy if exists "own rows: read" on public.progress;
drop policy if exists "own rows: insert" on public.progress;
drop policy if exists "own rows: update" on public.progress;
drop policy if exists "own rows: delete" on public.progress;
create policy "own rows: read"   on public.progress for select to authenticated using (user_id = auth.uid());
create policy "own rows: insert" on public.progress for insert to authenticated with check (user_id = auth.uid());
create policy "own rows: update" on public.progress for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows: delete" on public.progress for delete to authenticated using (user_id = auth.uid());

-- Last write wins on the server too: an older offline write never overwrites a newer row.
-- The server stamps "seen" itself, so a change made offline hours ago still reaches the other device.
create or replace function public.progress_stamp() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.updated < old.updated then return old; end if;
  new.seen := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  return new;
end $$;
drop trigger if exists progress_keep_newer on public.progress;
drop trigger if exists progress_stamp on public.progress;
create trigger progress_stamp before insert or update on public.progress
  for each row execute function public.progress_stamp();

revoke all on public.progress from anon;
grant select, insert, update, delete on public.progress to authenticated;
