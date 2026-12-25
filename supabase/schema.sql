-- My Pigeon Rescue — cloud save schema (v1.23)
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- One row per player. Row level security keeps every save private to its owner.

create table if not exists public.game_saves (
  user_id uuid primary key references auth.users (id) on delete cascade,
  save jsonb not null,
  saved_at_ms bigint not null,
  updated_at timestamptz not null default now()
);

alter table public.game_saves enable row level security;

drop policy if exists "Players read their own save" on public.game_saves;
create policy "Players read their own save"
  on public.game_saves for select
  using (auth.uid() = user_id);

drop policy if exists "Players create their own save" on public.game_saves;
create policy "Players create their own save"
  on public.game_saves for insert
  with check (auth.uid() = user_id);

drop policy if exists "Players update their own save" on public.game_saves;
create policy "Players update their own save"
  on public.game_saves for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- v1.28: newer-save-wins write. A slow device can never overwrite a save with a higher saved_at_ms.
-- Re-run this file in the SQL Editor if you already created the table before v1.28.
create or replace function public.put_game_save(p_save jsonb, p_saved_at_ms bigint)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_rows int;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  insert into public.game_saves (user_id, save, saved_at_ms, updated_at)
  values (v_uid, p_save, p_saved_at_ms, now())
  on conflict (user_id) do update
    set save = excluded.save,
        saved_at_ms = excluded.saved_at_ms,
        updated_at = now()
    where public.game_saves.saved_at_ms <= excluded.saved_at_ms;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

revoke all on function public.put_game_save(jsonb, bigint) from public;
grant execute on function public.put_game_save(jsonb, bigint) to authenticated;
