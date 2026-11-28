-- "Last active" dates for the Settings page's user list.
--
-- auth.users.last_sign_in_at only changes when someone types their password;
-- people stay signed in for weeks (the session refreshes itself), so it can
-- be weeks behind someone who uses the app daily. The app now records when
-- each signed-in person last opened it, here.
--
-- Only owners may read it (directly, or via the manage-users function, which
-- leaves the dates out for anyone else). Nobody writes it directly: the app
-- calls touch_last_seen(), which can only stamp the caller's own row.
create table if not exists user_last_seen (
  user_id       uuid primary key references profiles(id) on delete cascade,
  last_seen_at  timestamptz not null default now()
);

alter table user_last_seen enable row level security;
create policy "owner read user_last_seen" on user_last_seen for select to authenticated using (is_owner());

create or replace function touch_last_seen()
returns void
language sql
security definer
set search_path = public
as $$
  insert into user_last_seen (user_id, last_seen_at)
  select auth.uid(), now()
  where auth.uid() is not null and exists (select 1 from profiles where id = auth.uid())
  on conflict (user_id) do update set last_seen_at = excluded.last_seen_at;
$$;
revoke execute on function touch_last_seen() from public, anon;
grant execute on function touch_last_seen() to authenticated;

-- Start from the best record there is: the later of the last password
-- sign-in and the last time their session was refreshed.
insert into user_last_seen (user_id, last_seen_at)
select p.id, greatest(u.last_sign_in_at, (select max(coalesce(s.refreshed_at, s.updated_at)) from auth.sessions s where s.user_id = u.id))
from profiles p join auth.users u on u.id = p.id
where greatest(u.last_sign_in_at, (select max(coalesce(s.refreshed_at, s.updated_at)) from auth.sessions s where s.user_id = u.id)) is not null
on conflict (user_id) do nothing;
