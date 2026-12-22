-- A room on the map can have no word name: an empty map_room_names.name
-- means "show just the room's code" (e.g. "237"). No row still means the
-- floor plan's own name.
alter table map_room_names drop constraint if exists map_room_names_name_check;
