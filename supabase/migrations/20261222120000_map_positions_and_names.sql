-- Map page, part 2: where exactly in its room each unit stands, and
-- renameable map rooms.
--
-- units.map_x / map_y: the unit's spot on its floor plan (plan units, the
-- centre of its square). Null = not placed by hand; the map then lays it out
-- in a grid inside its room. The map also ignores a spot that's no longer
-- inside the unit's room (e.g. its room was changed on the edit form).
alter table units add column if not exists map_x real;
alter table units add column if not exists map_y real;

-- map_room_names: a name shown on the map in place of the plan's own for a
-- room (e.g. 237 "Ancil CERs" -> "Invertebrate ecology"). The room's code
-- stays. No row = the plan's name.
create table if not exists map_room_names (
  plan        text not null check (plan in ('LG', 'L1', 'L2A', 'L3')),
  code        text not null,
  name        text not null check (length(btrim(name)) > 0),
  updated_at  timestamptz not null default now(),
  primary key (plan, code)
);
alter table map_room_names enable row level security;
create policy "admin read map_room_names" on map_room_names for select to authenticated using (is_admin());
create policy "admin write map_room_names" on map_room_names for all to authenticated using (is_admin()) with check (is_admin());

-- move_unit gains the spot. A move to another room is logged; a new spot
-- in the same room isn't.
drop function if exists move_unit(text, text, text);
create or replace function move_unit(p_unit_id text, p_floor text, p_room text, p_x real default null, p_y real default null)
returns void as $$
declare
  u units;
  from_label text;
  to_label text;
begin
  if not is_admin() then raise exception 'Only admins can move units.'; end if;
  select * into u from units where id = p_unit_id for update;
  if not found then raise exception 'Unit % not found.', p_unit_id; end if;
  if u.floor is not distinct from p_floor and u.room is not distinct from p_room then
    update units set map_x = p_x, map_y = p_y where id = p_unit_id;
    return;
  end if;
  select coalesce(label, u.floor) into from_label from floors where code = u.floor;
  select coalesce(label, p_floor) into to_label from floors where code = p_floor;
  update units set floor = p_floor, room = p_room, map_x = p_x, map_y = p_y where id = p_unit_id;
  perform log_activity('unit_moved', u.id || ' moved to ' || coalesce(nullif(p_room, ''), coalesce(to_label, p_floor)),
    'From ' || concat_ws(', ', coalesce(from_label, u.floor), nullif(u.room, '')) || ' to ' || concat_ws(', ', coalesce(to_label, p_floor), nullif(p_room, '')),
    u.id, null);
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function move_unit(text, text, text, real, real) from public, anon;
grant execute on function move_unit(text, text, text, real, real) to authenticated;
