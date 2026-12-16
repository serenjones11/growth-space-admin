-- Floor maps (the Map page): each floor can be linked to one of the redrawn
-- building plans in src/lib/floorPlans.js, and each room in the managed rooms
-- list to an area on that plan. A unit shows on the map in its room's area.
-- Moving a unit on the map goes through move_unit(), which also logs the move
-- in Recent activity.
alter table floors add column if not exists map_plan text unique
  check (map_plan in ('LG', 'L1', 'L2A', 'L3'));
alter table rooms add column if not exists map_area text;

-- Plans for the floors that exist today (the code is fixed; label may vary).
update floors set map_plan = code where code in ('LG', 'L1', 'L2A', 'L3') and map_plan is null;
update floors set map_plan = 'L2A' where code = 'LEVEL2LA' and not exists (select 1 from floors where map_plan = 'L2A');
update floors set map_plan = 'L3' where code = 'LEVEL3' and not exists (select 1 from floors where map_plan = 'L3');

-- Link today's rooms to their plan areas where the name says which room it
-- is. Anything else stays unlinked until someone drags one of its units onto
-- the right room on the map (which links it).
update rooms r set map_area = v.area
from floors f, (values
  ('LG', '^(room|reftech) lg\.?0?1$', '01'),
  ('LG', '^(room|reftech) lg\.?0?3$', '03'),
  ('LG', '^(room|reftech) lg\.?0?7$', '07'),
  ('LG', '^(room|reftech) lg\.?50$', '50'),
  ('LG', '^(room|reftech) lg\.?46a$', '46a'),
  ('LG', '^(room|reftech) lg\.?47a$', '47a'),
  ('LG', '^(room|reftech) lg\.?44$', '44'),
  ('L1', '^(room|reftech) 1?\.?32$', '132'),
  ('L2A', '^corridor outside 227$', 'C227'),
  ('L2A', '^(room )?227$', '227'),
  ('L2A', '^(room )?237( cabinet area|-\d+)?$', '237'),
  ('L3', '^(cabinet area|room) 323$', '323'),
  ('L3', '^(cabinet area|room) 332$', '332'),
  ('L3', '^(room|reftech) 325$', '325'),
  ('L3', '^(room|reftech) 321a$', '321a')
) as v(plan, pattern, area)
where f.code = r.floor and f.map_plan = v.plan and r.map_area is null and lower(r.name) ~ v.pattern;

-- Moves a unit to another floor/room and logs it (admins only). Used by the
-- Map page, including its Undo.
create or replace function move_unit(p_unit_id text, p_floor text, p_room text)
returns void as $$
declare
  u units;
  from_label text;
  to_label text;
begin
  if not is_admin() then raise exception 'Only admins can move units.'; end if;
  select * into u from units where id = p_unit_id for update;
  if not found then raise exception 'Unit % not found.', p_unit_id; end if;
  if u.floor is not distinct from p_floor and u.room is not distinct from p_room then return; end if;
  select coalesce(label, u.floor) into from_label from floors where code = u.floor;
  select coalesce(label, p_floor) into to_label from floors where code = p_floor;
  update units set floor = p_floor, room = p_room where id = p_unit_id;
  perform log_activity('unit_moved', u.id || ' moved to ' || coalesce(nullif(p_room, ''), coalesce(to_label, p_floor)),
    'From ' || concat_ws(', ', coalesce(from_label, u.floor), nullif(u.room, '')) || ' to ' || concat_ws(', ', coalesce(to_label, p_floor), nullif(p_room, '')),
    u.id, null);
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function move_unit(text, text, text) from public, anon;
grant execute on function move_unit(text, text, text) to authenticated;
