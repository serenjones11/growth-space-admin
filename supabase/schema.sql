-- ============================================================================
-- GrowSpace — Supabase schema
-- ============================================================================
-- Run this in Supabase → SQL Editor → New query, on a fresh project.
-- It's split into clearly labelled sections so you can run it all at once
-- now, or step through section-by-section while you're learning it.
--
-- Design notes (read this before running):
-- 1. Units keep their human-readable IDs ("GC-041", "RTR-03") as the primary
--    key, matching how the app already refers to them everywhere.
-- 2. The old React prototype modelled a cabinet's occupant and a reftech
--    room's bookings as two different shapes. Here they're unified into one
--    `bookings` table — a cabinet just happens to only ever have one active
--    row at a time. This also finally gives every booking a real, permanent
--    link back to the requisition that created it (the prototype had to
--    fake this after the fact with a "backfill" hack — that whole problem
--    disappears once there's a real database).
-- 3. Enums are used for fields with a fixed, known set of values (status,
--    discipline, unit type). Everything else that might reasonably grow
--    over time (light cycles, document types) is left as free text.
-- 4. `units.is_out_of_service` is the ONLY independently-set occupancy fact
--    stored on a unit. "Free" vs "occupied" is never stored — it's always
--    computed at query time from `bookings`, via the `unit_current_bookings`
--    / `unit_current_occupancy` views below (section 8). Storing a
--    free/occupied column invites drift between it and the actual booking
--    rows; the old prototype had exactly this problem and had to patch over
--    it with a "backfill" reconciliation hack.
-- 5. "Overdue" is not just "booking end_date has passed" — a booking only
--    counts as overdue if its end date has passed AND its linked
--    requisition hasn't been marked `completed` yet. A booking whose date
--    range ended but whose requisition was already completed is just
--    history, not something an admin needs to chase. See
--    `unit_current_bookings` in section 8.
-- 6. CO2 is a property of a *unit* (`units.co2_control`, already modelled),
--    not something duplicated onto a requisition. A future "CO2 required"
--    field on the request form should filter/match against
--    `units.co2_control` when picking a candidate unit — it should not
--    become its own column on `requisitions`.
-- 7. Auth: real login (Microsoft Entra ID SSO) isn't wired up yet — that's
--    a later piece of work for this org. Until it lands, the public Request
--    Space form needs to be submittable without a logged-in user. See the
--    RLS note in section 11 for exactly how that's handled, and what to
--    tighten once Entra ID is live.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 0. EXTENSIONS
-- ----------------------------------------------------------------------------
create extension if not exists pgcrypto;   -- gives us gen_random_uuid()


-- ----------------------------------------------------------------------------
-- 1. ENUMS
-- ----------------------------------------------------------------------------
-- 'owner': everything 'admin' can do, plus managing users (Settings page,
-- manage-users Edge Function). The app shows 'admin' as "User".
create type user_role        as enum ('admin', 'researcher', 'owner');
create type unit_type        as enum ('cabinet', 'reftech');
create type discipline_type  as enum ('plant', 'insect');
create type requisition_status as enum ('pending', 'approved', 'declined', 'completed');
create type maintenance_status as enum ('completed', 'scheduled');

-- Note: there is deliberately no `unit_status` enum. A unit's free/occupied
-- state is never stored — see design note 4 above and section 8.


-- ----------------------------------------------------------------------------
-- 2. LAB GROUPS
-- ----------------------------------------------------------------------------
-- A real table instead of a hardcoded list in the frontend, so an admin can
-- add a new lab group without a code change.
create table lab_groups (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,        -- e.g. "Okafor Lab"
  pi_name      text not null,               -- e.g. "James Okafor"
  pi_email     text,                        -- used to de-duplicate self-registered PIs
  colour_hex   text,                        -- optional: pin a chart colour per lab
  -- Seeded rows are verified on creation. A lab group created via
  -- find_or_create_lab_group() (a PI self-registering, or a researcher
  -- picking "My PI isn't listed") starts unverified — see section 15.
  is_verified  boolean not null default true,
  created_at   timestamptz not null default now()
);


-- ----------------------------------------------------------------------------
-- 3. PROFILES  (one row per person who can log in)
-- ----------------------------------------------------------------------------
-- Supabase Auth already stores login identity in auth.users. This table adds
-- the app-specific bits: role, and (for researchers) which lab they're in.
-- Not wired up to real SSO yet (Entra ID, later) — this table and the trigger
-- below are ready and waiting for that, but nothing in the app creates
-- logged-in users today.
create table profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  full_name     text not null,
  role          user_role not null default 'researcher',
  -- ON DELETE SET NULL: deleting a lab group/PI (e.g. they've left) clears
  -- this reference instead of being blocked by it.
  lab_group_id  uuid references lab_groups(id) on delete set null,
  phone         text,
  created_at    timestamptz not null default now()
);

-- Auto-create a profile row the moment someone signs up, so you never have
-- to remember to do it manually.
create function handle_new_user()
returns trigger as $$
begin
  insert into profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email), 'researcher');
  return new;
end;
$$ language plpgsql security definer set search_path = public;

-- Only the trigger itself ever needs to run this — never a direct client
-- call — so it doesn't need to be reachable via the public RPC endpoint.
revoke execute on function handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure handle_new_user();


-- ----------------------------------------------------------------------------
-- 4. MAINTENANCE CATEGORIES  (admin-manageable, matches the app's "Manage
--    categories" feature — Calibration, Routine Maintenance, etc.)
-- ----------------------------------------------------------------------------
create table maintenance_categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  bg_hex      text not null default '#EFF6FF',
  ink_hex     text not null default '#1D4ED8',
  border_hex  text not null default '#C7DDFB',
  created_at  timestamptz not null default now()
);

insert into maintenance_categories (name, bg_hex, ink_hex, border_hex) values
  ('Calibration',         '#F5F3FF', '#6D28D9', '#DDD6FE'),
  ('Routine Maintenance', '#EFF6FF', '#1D4ED8', '#C7DDFB'),
  ('Inspection',          '#FEF9EC', '#92400E', '#FBE7B8'),
  ('Repair',               '#FDF2F2', '#B23A34', '#F5D0CE'),
  ('Cleaning',            '#ECFDF3', '#15803D', '#BBF0CE');


-- ----------------------------------------------------------------------------
-- 5. UNITS  (growth cabinets & Reftech rooms)
-- ----------------------------------------------------------------------------
-- Discipline (plant/insect) is not a unit column — it's purely a
-- requisition/booking-level concept (see requisitions and bookings below).
-- A cabinet isn't permanently "a plant cabinet" or "an insect cabinet"; it
-- grows whatever it's currently booked for, so any cabinet can be assigned
-- to any requisition regardless of discipline. What a unit is "doing"
-- right now is derived live from its current occupant/booking.
create table units (
  id                     text primary key,             -- "GC-041", "RTR-03"
  type                   unit_type not null,
  -- Research area(s) the unit is labelled for on its add/edit form: {plant},
  -- {insect} or both (a shared reftech room). Drives its tile pill and the
  -- inventory filter; doesn't restrict which requisitions it can take.
  disciplines            discipline_type[] not null default '{}',
  floor                  text not null,                 -- "LG","L1","L2A","L2B","L3"
  room                   text not null,
  manufacturer           text not null,
  model                  text not null,
  serial_number          text,
  asset_number           text,
  tscan_id               text,

  shelves                int,                           -- cabinets only
  lighting_type          text,
  ballasts               text,
  co2_control            boolean not null default false,
  dimming_control        boolean not null default false,
  available_light_cycles text[] default array[
    '8/16 h (L/D)', '12/12 h (L/D)', '16/8 h (L/D)', '24 h dark', 'Continuous light'
  ],

  temp_min               numeric not null default 4,
  temp_max               numeric not null default 40,
  humidity_min           numeric not null default 20,
  humidity_max           numeric not null default 95,

  -- The only occupancy fact ever stored on a unit — see design note 4.
  -- Free vs occupied is always computed, never stored (section 8).
  is_out_of_service      boolean not null default false,

  install_date           date,
  service_frequency_months int not null default 6,
  next_service_due       date,

  photo_url              text,                          -- Supabase Storage path
  notes                  text,                          -- freeform admin notes, shown above Maintenance History
  -- Bookings an admin has approved to overlap on this unit (cabinets only
  -- in practice): via "Approve clash", or by assigning a requisition to a
  -- cabinet already booked for its dates, to share it. Not a bare boolean:
  -- if a booking nobody approved joins the overlap, the warning reappears.
  acknowledged_clash_booking_ids uuid[] default array[]::uuid[],
  -- What the unit is currently set to, shown on its inventory tile (all
  -- optional). Light intensity in µmol/m²/s; dawn/dusk = lights on/off.
  set_day_temp           numeric,
  set_night_temp         numeric,
  set_humidity           numeric,
  set_light_cycle        text,
  set_light_intensity    numeric,
  set_dawn_time          time,
  set_dusk_time          time,

  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create index idx_units_floor on units(floor);
create index idx_units_type on units(type);
create index idx_units_out_of_service on units(is_out_of_service) where is_out_of_service;


-- ----------------------------------------------------------------------------
-- 6. REQUISITIONS  (the request-space form submissions + their lifecycle)
-- ----------------------------------------------------------------------------
create table requisitions (
  id                uuid primary key default gen_random_uuid(),
  -- Human-readable reference ("R26-0001"), assigned by a trigger on insert
  -- — see section 19. Never set directly by application code.
  code              text unique,

  -- who's asking
  researcher_id     uuid references profiles(id) on delete set null, -- who submitted it, IF logged in.
                                                          -- Null for now — no SSO yet, see
                                                          -- section 11's RLS note.
  researcher_name   text not null,
  email             text not null,
  role              text,                                -- "PhD Student", "Postdoc", ...
  emergency_number  text,
  -- ON DELETE SET NULL: deleting a PI/lab group clears this reference
  -- rather than being blocked by it or losing the requisition's history.
  lab_group_id      uuid references lab_groups(id) on delete set null,
  pi_name           text,

  -- what they need
  unit_type         unit_type not null,
  discipline        discipline_type not null,
  species           text[] default array[]::text[],
  containment_level text,
  space_description text,
  project_title     text not null,
  project_desc      text,

  -- environment
  -- Note: no `co2` column here on purpose — CO2 is a unit property
  -- (units.co2_control). See design note 6.
  set_temp          numeric,                             -- day temperature
  night_temp        numeric,
  set_humidity      numeric,
  light_cycle       text,
  dawn_time         time,                                -- photoperiod lights on
  dusk_time         time,                                -- photoperiod lights off
  pest_consent      boolean not null default false,      -- plant requisitions
  invertebrate_welfare_ack boolean not null default false, -- insect: read the Invertebrate Welfare Policy
  dimming_required  boolean not null default false,
  safety_compliance boolean not null default false,

  -- schedule
  preferred_floor   text,                                -- floor code, or 'any'
  start_date        date not null,
  end_date          date not null,

  -- free text
  hazard_notes      text,
  notes             text,
  -- Admin-only internal note (e.g. "TH may want to extend by 2 weeks"),
  -- distinct from the researcher's own `notes` above. Shown in small,
  -- deliberately understated text on the unit's occupant bar in Inventory.
  admin_notes       text,

  -- lifecycle
  status            requisition_status not null default 'pending',
  -- ON DELETE SET NULL: deleting a unit (see units' delete policy) clears
  -- this reference rather than being blocked by, or cascading away, the
  -- requisition's own history (researcher, PI, dates, status).
  assigned_unit_id  text references units(id) on delete set null deferrable initially immediate,
  submitted_date    timestamptz not null default now(),
  decided_date      timestamptz,
  decided_by        uuid references profiles(id) on delete set null,
  completed_date    timestamptz,
  completed_by      uuid references profiles(id) on delete set null,
  -- Set once the "ending soon" email has been queued - see section 21.
  end_date_reminder_sent_at timestamptz,
  -- Researcher amendments awaiting review - see section 24.
  amended_at        timestamptz,
  amended_fields    text[] not null default '{}',
  amended_previous  jsonb,

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  constraint end_after_start check (end_date >= start_date)
);

create index idx_requisitions_status on requisitions(status);
create index idx_requisitions_researcher on requisitions(researcher_id);
create index idx_requisitions_unit on requisitions(assigned_unit_id);


-- ----------------------------------------------------------------------------
-- 7. BOOKINGS  (one row per person's time in a unit — replaces the
--    prototype's split "cabinet occupant" vs "reftech bookings array")
-- ----------------------------------------------------------------------------
create table bookings (
  id              uuid primary key default gen_random_uuid(),
  unit_id         text not null references units(id) on delete cascade deferrable initially immediate,
  -- ON DELETE CASCADE (unlike unit/lab_group references elsewhere): a
  -- booking only exists as a direct consequence of the requisition that
  -- got it approved, so if the requisition itself is deleted there's
  -- nothing left for the booking to be a record of.
  requisition_id  uuid references requisitions(id) on delete cascade,      -- always set once created via the app

  researcher_name text not null,
  role            text,                                  -- "PhD Student", "Postdoc", ...
  -- ON DELETE SET NULL: deleting a PI/lab group clears this reference
  -- rather than being blocked by it or losing the booking's history.
  lab_group_id    uuid references lab_groups(id) on delete set null,
  project_title   text,
  discipline      discipline_type,
  -- Denormalized from the requisition at approval time (same reasoning as
  -- project_title/discipline above) — a Reftech room can hold several
  -- ongoing requisitions at once, and its inventory tile lists each one's
  -- species without a separate lookup.
  species         text[] default array[]::text[],

  set_temp        numeric,                               -- day temperature
  night_temp      numeric,
  set_humidity    numeric,
  light_cycle     text,
  dawn_time       time,
  dusk_time       time,

  start_date      date not null,
  end_date        date not null,

  created_at      timestamptz not null default now(),

  constraint booking_end_after_start check (end_date >= start_date)
);

create index idx_bookings_unit on bookings(unit_id);
create index idx_bookings_dates on bookings(start_date, end_date);
create index idx_bookings_requisition on bookings(requisition_id);

-- A cabinet can only hold one booking whose date range overlaps another —
-- Reftech rooms are allowed to stack multiple bookings, cabinets are not.
-- (Enforced in the application layer via unitAvailableForWindow-style checks,
-- since a DB-level exclusion constraint would need the unit's type looked up
-- per-row — doable with a trigger later if you want belt-and-braces safety.)


-- ----------------------------------------------------------------------------
-- 8. COMPUTED OCCUPANCY  (views — nothing here is stored; see design notes
--    4 and 5)
-- ----------------------------------------------------------------------------
-- A booking counts as "current" once its requisition has been approved and
-- its start date has arrived — and it STAYS current (even past its end
-- date) until the requisition is marked completed. That's what lets a
-- lapsed booking show up as overdue instead of silently freeing the unit.
create or replace view unit_current_bookings
with (security_invoker = true)
as
select
  b.*,
  r.status as requisition_status,
  (b.end_date < current_date) as is_overdue,
  (b.end_date >= current_date and b.end_date <= current_date + 2) as is_ending_soon
from bookings b
join requisitions r on r.id = b.requisition_id
where r.status = 'approved'
  and b.start_date <= current_date;

comment on view unit_current_bookings is
  'Bookings that currently occupy their unit: requisition approved (not yet completed) and already started. is_overdue means the end date has passed but nobody has completed the requisition yet — see design note 5 in this file.';

-- One row per unit with a single computed status — this is the direct
-- equivalent of the old prototype's `unit.status` ('free'/'occupied'/
-- 'service'), just computed instead of stored.
create or replace view unit_current_occupancy
with (security_invoker = true)
as
select
  u.id as unit_id,
  case
    when u.is_out_of_service then 'service'
    when exists (select 1 from unit_current_bookings b where b.unit_id = u.id) then 'occupied'
    else 'free'
  end as computed_status,
  exists (
    select 1 from unit_current_bookings b where b.unit_id = u.id and b.is_overdue
  ) as has_overdue_booking,
  exists (
    select 1 from unit_current_bookings b where b.unit_id = u.id and b.is_ending_soon
  ) as has_ending_soon_booking
from units u;

comment on view unit_current_occupancy is
  'Computed free/occupied/service status per unit. Never read units.is_out_of_service directly to answer "is this unit free" — always go through this view (or unit_current_bookings) so occupancy reflects live booking data.';


-- ----------------------------------------------------------------------------
-- 9. SERVICE LOG  (Maintenance History)
-- ----------------------------------------------------------------------------
create table service_log (
  id           uuid primary key default gen_random_uuid(),
  unit_id      text not null references units(id) on delete cascade deferrable initially immediate,
  category_id  uuid references maintenance_categories(id),
  status       maintenance_status not null default 'completed',
  date         date not null,
  contractor   text,
  notes        text,
  cost         numeric,
  created_by   uuid references profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);

create index idx_service_log_unit on service_log(unit_id);


-- ----------------------------------------------------------------------------
-- 10. DOCUMENTS  (PDFs attached to a unit)
-- ----------------------------------------------------------------------------
create table documents (
  id          uuid primary key default gen_random_uuid(),
  unit_id     text not null references units(id) on delete cascade deferrable initially immediate,
  name        text not null,
  type        text not null default 'Manual',   -- Manual / Certificate / Risk Assessment / ...
  storage_path text,                             -- path in the Supabase Storage bucket
  added_by    uuid references profiles(id) on delete set null,
  date        date not null default current_date,
  created_at  timestamptz not null default now()
);

create index idx_documents_unit on documents(unit_id);


-- ----------------------------------------------------------------------------
-- 11. keep updated_at fresh
-- ----------------------------------------------------------------------------
create function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql set search_path = public;

create trigger trg_units_updated_at
  before update on units for each row execute procedure set_updated_at();

create trigger trg_requisitions_updated_at
  before update on requisitions for each row execute procedure set_updated_at();


-- ----------------------------------------------------------------------------
-- 12. ROW LEVEL SECURITY
-- ----------------------------------------------------------------------------
-- Everything except requisitions is readable by any logged-in user
-- (researchers need to see availability too, once they log in), but only
-- admins can write to inventory/maintenance data.
--
-- *** Temporary, pre-SSO note ***
-- Entra ID SSO isn't wired up yet (see design note 7). Until it is, the
-- Request Space form is the one page non-admin users touch, and they have
-- no session at all — so `requisitions` gets an extra INSERT policy for the
-- `anon` role, with `researcher_id` required to be null (there's no
-- authenticated user to attach it to). Everything else stays locked to
-- `authenticated`/admin as before; the public form only ever needs to
-- create a requisition, never read or write anything else.
--
-- >>> Once Entra ID is live: drop the "public can submit a requisition"
-- policy below, require `researcher_id = auth.uid()` unconditionally on
-- insert, and start scoping the "amend my requisition" flow in the wizard
-- by the logged-in user. <<<

alter table lab_groups             enable row level security;
alter table profiles               enable row level security;
alter table maintenance_categories enable row level security;
alter table units                  enable row level security;
alter table requisitions           enable row level security;
alter table bookings               enable row level security;
alter table service_log            enable row level security;
alter table documents              enable row level security;

-- small helper so policies don't repeat this subquery everywhere
create function is_admin()
returns boolean as $$
  select exists (
    select 1 from profiles where id = auth.uid() and role in ('admin', 'owner')
  );
$$ language sql security definer stable set search_path = public;

-- Only `authenticated` needs to call this (it's evaluated as part of RLS
-- policies on their own queries). Revoke the default PUBLIC grant so it
-- isn't reachable by `anon` at all, then re-grant to `authenticated` only.
-- (`authenticated` being able to invoke it directly via the public RPC
-- endpoint is an accepted, low-risk tradeoff of this pattern — it only
-- returns a boolean, no row data.)
revoke execute on function is_admin() from public;
grant execute on function is_admin() to authenticated;

-- Owners only: may add/change/remove users (checked server-side by the
-- manage-users Edge Function; owners pass is_admin() too).
create function is_owner()
returns boolean as $$
  select exists (
    select 1 from profiles where id = auth.uid() and role = 'owner'
  );
$$ language sql security definer stable set search_path = public;
revoke execute on function is_owner() from public, anon;
grant execute on function is_owner() to authenticated;

-- --- read access ---
-- lab_groups is readable by any authenticated user — the request form's
-- lab-group dropdown needs it, and it isn't sensitive data. Everything
-- else here is admin/inventory data that a researcher never needs (they
-- only ever touch the request form), so it's gated on is_admin() rather
-- than just "authenticated" — see the note above requisitions' pre-SSO
-- insert policy for why this distinction matters once researchers also
-- log in via Entra ID. profiles is admin-or-self, so a user can still
-- read their own profile (role/lab group) to drive frontend routing.
-- (select auth.…()) is evaluated once per query rather than once per row.
create policy "read lab_groups"             on lab_groups             for select using ((select auth.role()) = 'authenticated');
create policy "read profiles"               on profiles               for select using (is_admin() or id = (select auth.uid()));
-- maintenance_categories, units, bookings, service_log and documents are
-- read through their "admin write" policies below (FOR ALL covers SELECT).

-- --- write access: admins only, for inventory/maintenance data ---
create policy "admin write lab_groups"             on lab_groups             for all using (is_admin()) with check (is_admin());
create policy "admin write maintenance_categories" on maintenance_categories for all using (is_admin()) with check (is_admin());
create policy "admin write units"                  on units                  for all using (is_admin()) with check (is_admin());
create policy "admin write bookings"               on bookings               for all using (is_admin()) with check (is_admin());
create policy "admin write service_log"            on service_log            for all using (is_admin()) with check (is_admin());
create policy "admin write documents"              on documents              for all using (is_admin()) with check (is_admin());

-- profiles: a user can update their own row, but the RLS policy alone only
-- restricts which ROW they can touch — not which COLUMNS. Without a
-- column-level grant too, a researcher could set their own `role` to
-- 'admin' via a direct API call. Revoke UPDATE entirely and grant it back
-- only on the columns a user should be able to change about themselves;
-- role and lab_group_id can then only be changed by an admin (via the
-- Supabase dashboard/SQL editor, which bypasses table grants and RLS as
-- the service role).
create policy "update own profile" on profiles for update
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke update on profiles from authenticated;
grant update (full_name, phone) on profiles to authenticated;

-- --- requisitions: the one researcher-writable table ---
create policy "read own or all requisitions" on requisitions for select using (
  is_admin() or researcher_id = (select auth.uid())
);
create policy "researcher creates own requisition" on requisitions for insert with check (
  researcher_id = (select auth.uid())
);
-- Temporary (pre-SSO): let an unauthenticated visitor submit the public
-- Request Space form. researcher_id must be null — there's no session to
-- attach it to yet. Remove once Entra ID SSO is live (see note above).
-- admin_notes must also be null: it's meant to be admin-authored only
-- (see its column comment), and RLS doesn't restrict individual column
-- VALUES on its own — a raw request straight to the REST API, bypassing
-- the app's own JS entirely, could otherwise plant fake admin-looking
-- text there. This is enforced here, not just by app code, for exactly
-- that reason.
create policy "public can submit a requisition (pre-SSO)" on requisitions for insert
  to anon
  with check (researcher_id is null and admin_notes is null);
create policy "admin updates any requisition" on requisitions for update using (
  is_admin()
) with check (is_admin());
create policy "researcher amends own pending requisition" on requisitions for update using (
  researcher_id = (select auth.uid()) and status = 'pending'
) with check (
  researcher_id = (select auth.uid()) and status = 'pending'
);
create policy "admin deletes any requisition" on requisitions for delete using (is_admin());


-- ----------------------------------------------------------------------------
-- 13. STORAGE  (unit photos and requisition/unit documents)
-- ----------------------------------------------------------------------------
-- Private bucket — photos/documents are inventory data, same access tier as
-- units/service_log/documents under the permission model above, not public.
insert into storage.buckets (id, name, public)
values ('unit-files', 'unit-files', false)
on conflict (id) do nothing;

create policy "admin read unit-files" on storage.objects
  for select using (bucket_id = 'unit-files' and is_admin());

create policy "admin write unit-files" on storage.objects
  for insert with check (bucket_id = 'unit-files' and is_admin());

create policy "admin update unit-files" on storage.objects
  for update using (bucket_id = 'unit-files' and is_admin())
  with check (bucket_id = 'unit-files' and is_admin());

create policy "admin delete unit-files" on storage.objects
  for delete using (bucket_id = 'unit-files' and is_admin());


-- ----------------------------------------------------------------------------
-- 14. SEED DATA — your 8 lab groups from the prototype, so the app has
--     something real to point at on day one. Replace/extend freely.
-- ----------------------------------------------------------------------------
insert into lab_groups (name, pi_name) values
  ('Okafor Lab',    'James Okafor'),
  ('Petrova Lab',   'Elena Petrova'),
  ('Chen Lab',      'Wei Chen'),
  ('Singh Lab',     'Amrit Singh'),
  ('Martins Lab',   'Sofia Martins'),
  ('Whitfield Lab', 'Rachel Whitfield'),
  ('Al-Farsi Lab',  'Yousef Al-Farsi'),
  ('Novak Lab',     'Tomas Novak');


-- ----------------------------------------------------------------------------
-- 15. LAB GROUP / PI LOOKUP FUNCTIONS
-- ----------------------------------------------------------------------------
-- Supports the Request Space form's PI field: a PI filling in the form
-- themselves (role = "PI / Academic Staff") has the requisition attached
-- directly to them, or a researcher filling it in on someone else's behalf
-- can pick "My PI isn't listed". Either way, if the PI isn't already in
-- the database, find_or_create_lab_group() creates a new row for them with
-- is_verified = false, checking first for a confident (exact, not fuzzy)
-- name or email match so the same PI submitting more than once doesn't
-- spawn duplicate pending rows. An admin reviews pending entries via the
-- app's pending-PIs view — approving (flip is_verified) or merging a
-- duplicate into an existing verified lab group both happen as plain
-- authenticated writes, no dedicated RPC needed, since admins already have
-- full RLS write access to lab_groups/requisitions/bookings.
--
-- The anonymous Request Space form can't read or write lab_groups directly
-- (RLS requires `authenticated` for reads, `is_admin()` for writes) — these
-- two SECURITY DEFINER functions give it a narrow, safe surface instead of
-- broadening the table's RLS itself. list_lab_groups() only ever returns
-- verified rows (it's for the public PI picker); admins list pending ones
-- by reading the table directly (`select * from lab_groups where not
-- is_verified`), which their existing RLS access already allows.
create or replace function list_lab_groups()
returns table(id uuid, name text, pi_name text)
language sql
security definer
stable
set search_path = public
as $$
  select id, name, pi_name from lab_groups where is_verified = true order by pi_name;
$$;

revoke execute on function list_lab_groups() from public;
grant execute on function list_lab_groups() to anon, authenticated;

create or replace function find_or_create_lab_group(p_pi_name text, p_pi_email text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_norm_name text;
  v_surname text;
  v_name text;
  v_suffix int := 0;
begin
  p_pi_name := trim(p_pi_name);
  if p_pi_name = '' then
    raise exception 'PI name must not be empty';
  end if;
  p_pi_email := nullif(trim(p_pi_email), '');

  -- Strongest identity signal first: an exact email match, verified or not
  -- (so the same not-yet-verified PI submitting again reuses their pending
  -- row instead of spawning another one).
  if p_pi_email is not null then
    select id into v_id from lab_groups where lower(pi_email) = lower(p_pi_email) limit 1;
    if v_id is not null then
      return v_id;
    end if;
  end if;

  -- Otherwise, an exact (whitespace/case-normalized) name match — avoids an
  -- obvious duplicate for the same PI. Deliberately NOT fuzzy/similarity
  -- matching: a near-miss (e.g. "J. Okafor" vs "James Okafor") still
  -- creates a new pending row rather than risking a wrong auto-merge —
  -- that's what the admin merge tool is for.
  v_norm_name := regexp_replace(lower(p_pi_name), '\s+', ' ', 'g');
  select id into v_id from lab_groups
    where regexp_replace(lower(pi_name), '\s+', ' ', 'g') = v_norm_name
    limit 1;
  if v_id is not null then
    -- Backfill the email if this row doesn't have one yet, so a later call
    -- with a differently-spelled name but the same email can still match
    -- by email instead of creating an avoidable duplicate.
    if p_pi_email is not null then
      update lab_groups set pi_email = p_pi_email where id = v_id and pi_email is null;
    end if;
    return v_id;
  end if;

  -- No confident match — create a new, unverified entry for an admin to
  -- review. Name matches the existing seed convention ("James Okafor" ->
  -- "Okafor Lab").
  v_surname := (regexp_match(p_pi_name, '(\S+)$'))[1];
  v_name := v_surname || ' Lab';
  while exists (select 1 from lab_groups where name = v_name) loop
    v_suffix := v_suffix + 1;
    v_name := v_surname || ' Lab ' || v_suffix;
  end loop;

  insert into lab_groups (name, pi_name, pi_email, is_verified)
    values (v_name, p_pi_name, p_pi_email, false)
    returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function find_or_create_lab_group(text, text) from public;
grant execute on function find_or_create_lab_group(text, text) to anon, authenticated;


-- ----------------------------------------------------------------------------
-- 16. ACTIVITY LOG  (durable events that live inference can't recover)
-- ----------------------------------------------------------------------------
-- The dashboard's "Recent activity" feed: one row per change, written by
-- triggers as it happens (whichever code path made it), so the feed shows
-- every event - not just each row's latest state - including ones whose
-- row is now gone (a deleted unit, PI or requisition). The triggers below
-- cover units added/removed, PIs added/removed and requisitions deleted;
-- section 30 covers everything else, with who made each change.
create table activity_log (
  id          uuid primary key default gen_random_uuid(),
  type        text not null,   -- e.g. 'requisition_moved', 'unit_edited', 'service_logged' - see section 30
  title       text not null,
  subtitle    text,
  -- Deliberately NOT foreign keys: this row must survive the referenced
  -- unit or requisition being deleted (that's the entire point of this table).
  unit_id     text,
  requisition_id uuid,
  actor_name  text,            -- who made the change, when someone signed in did
  created_at  timestamptz not null default now()
);
create index idx_activity_log_created_at on activity_log (created_at desc);

alter table activity_log enable row level security;
create policy "read activity_log" on activity_log for select using (is_admin());
-- No insert/update/delete policy for any client role — only the trigger
-- functions below write to it, running as SECURITY DEFINER (bypassing RLS
-- as the table owner, the same pattern as is_admin() itself).

create or replace function log_unit_insert()
returns trigger as $$
begin
  insert into activity_log (type, title, subtitle, unit_id, created_at)
  values (
    'unit_added',
    new.id || ' added to inventory',
    (case when new.type = 'reftech' then 'Reftech room' else 'Growth cabinet' end) || ' · ' || new.floor || ', ' || new.room,
    new.id,
    new.created_at
  );
  return new;
end;
$$ language plpgsql security definer set search_path = public;
create trigger trg_log_unit_insert after insert on units for each row execute procedure log_unit_insert();

create or replace function log_unit_delete()
returns trigger as $$
begin
  insert into activity_log (type, title, subtitle, unit_id, created_at)
  values (
    'unit_deleted',
    old.id || ' removed from inventory',
    (case when old.type = 'reftech' then 'Reftech room' else 'Growth cabinet' end) || ' · was ' || old.floor || ', ' || old.room,
    old.id,
    now()
  );
  return old;
end;
$$ language plpgsql security definer set search_path = public;
create trigger trg_log_unit_delete after delete on units for each row execute procedure log_unit_delete();

create or replace function log_lab_group_insert()
returns trigger as $$
begin
  insert into activity_log (type, title, subtitle, created_at)
  values (
    'lab_group_added',
    new.pi_name || ' added as a PI',
    new.name || (case when not new.is_verified then ' · pending review' else '' end),
    new.created_at
  );
  return new;
end;
$$ language plpgsql security definer set search_path = public;
create trigger trg_log_lab_group_insert after insert on lab_groups for each row execute procedure log_lab_group_insert();

create or replace function log_lab_group_delete()
returns trigger as $$
begin
  insert into activity_log (type, title, subtitle, created_at)
  values ('lab_group_deleted', old.pi_name || ' removed from PI list', old.name, now());
  return old;
end;
$$ language plpgsql security definer set search_path = public;
create trigger trg_log_lab_group_delete after delete on lab_groups for each row execute procedure log_lab_group_delete();

create or replace function log_requisition_delete()
returns trigger as $$
begin
  insert into activity_log (type, title, subtitle, created_at)
  values ('requisition_deleted', old.project_title || ' requisition deleted', old.researcher_name, now());
  return old;
end;
$$ language plpgsql security definer set search_path = public;
create trigger trg_log_requisition_delete after delete on requisitions for each row execute procedure log_requisition_delete();


-- ----------------------------------------------------------------------------
-- 17. ROOMS  (admin-manageable, same pattern as maintenance_categories)
-- ----------------------------------------------------------------------------
-- Previously a hardcoded frontend list (ROOMS_BY_FLOOR / REFTECH_ROOMS_BY_FLOOR
-- in App.jsx) with no way to add one beyond a redeploy, and no way to remove
-- one at all. units.room stays free text (deliberately not a foreign key to
-- this table) — a unit's room is a snapshot at creation time, so deleting a
-- room here must never cascade into or block existing units.
create table rooms (
  id          uuid primary key default gen_random_uuid(),
  floor       text not null,
  type        unit_type not null,
  name        text not null,
  created_at  timestamptz not null default now(),
  unique (floor, type, name)
);

alter table rooms enable row level security;
create policy "admin write rooms" on rooms for all using (is_admin()) with check (is_admin());

-- Seeded from the exact set the frontend previously hardcoded.
insert into rooms (floor, type, name) values
  ('LG',  'cabinet', 'Room LG.03'),
  ('LG',  'cabinet', 'Room LG.07'),
  ('L1',  'cabinet', 'Room 1.04'),
  ('L1',  'cabinet', 'Room 1.09'),
  ('L1',  'cabinet', 'Room 1.15'),
  ('L2A', 'cabinet', 'Room 2A.02'),
  ('L2A', 'cabinet', 'Room 2A.11'),
  ('L2B', 'cabinet', 'Room 2B.05'),
  ('L2B', 'cabinet', 'Room 2B.14'),
  ('L3',  'cabinet', 'Room 3.06'),
  ('L3',  'cabinet', 'Room 3.12'),
  ('L3',  'cabinet', 'Room 3.20'),
  ('LG',  'reftech', 'Reftech Room LG-A'),
  ('L1',  'reftech', 'Reftech Room 1-A'),
  ('L2A', 'reftech', 'Reftech Room 2A-A'),
  ('L2A', 'reftech', 'Reftech Room 2A-B'),
  ('L2B', 'reftech', 'Reftech Room 2B-A'),
  ('L3',  'reftech', 'Reftech Room 3-A'),
  ('L3',  'reftech', 'Reftech Room 3-B');


-- ----------------------------------------------------------------------------
-- 18. REQUISITION EMAIL NOTIFICATIONS
-- ----------------------------------------------------------------------------
-- Admins get emailed when a new requisition comes in; the requester gets
-- emailed once it's approved and assigned a unit. Sending itself happens in
-- the notify-requisition Edge Function (supabase/functions/notify-requisition),
-- which calls Resend — these triggers just fire it asynchronously via
-- pg_net whenever the right change happens, so no application code path can
-- forget to send the notification.
create extension if not exists pg_net with schema extensions;

-- Posts to the Edge Function, authenticated by a secret stored in Vault
-- (supabase_vault) rather than hardcoded here or passed from the client —
-- set separately via vault.create_secret('...', 'requisition_webhook_secret'),
-- never committed to a migration file. If it hasn't been set yet, skip
-- quietly: a requisition insert/update must never fail just because email
-- delivery isn't configured.
create or replace function notify_requisition_webhook(payload jsonb)
returns void as $$
declare
  v_secret text;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'requisition_webhook_secret';
  if v_secret is null then
    return;
  end if;
  perform net.http_post(
    url := 'https://ttyyttkdezvlyldtrcpx.supabase.co/functions/v1/notify-requisition',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret),
    body := payload
  );
end;
$$ language plpgsql security definer set search_path = public, net, vault;
revoke execute on function notify_requisition_webhook(jsonb) from public, anon, authenticated;

create or replace function trg_notify_new_requisition_fn()
returns trigger as $$
begin
  perform notify_requisition_webhook(jsonb_build_object('type', 'new_requisition', 'requisitionId', new.id));
  return new;
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function trg_notify_new_requisition_fn() from public, anon, authenticated;
create trigger trg_notify_new_requisition
  after insert on requisitions
  for each row execute procedure trg_notify_new_requisition_fn();

-- Fires on the initial approval/assignment, and again if an admin later
-- edits the dates or reassigns the unit on an already-approved
-- requisition — anything that would make the requester's email go stale.
-- Deliberately scoped to just the fields that email actually shows (not
-- every editable field, e.g. internal notes).
create or replace function trg_notify_requisition_assigned_fn()
returns trigger as $$
begin
  -- decline_amendment() (section 24) restoring an approval isn't a new one,
  -- and rename_unit() (section 28) moving it to the renamed unit isn't either.
  if current_setting('app.reverting_amendment', true) = 'on'
     or current_setting('app.renaming_unit', true) = 'on' then
    return new;
  end if;
  if new.status = 'approved' and new.assigned_unit_id is not null and (
    old.status is distinct from new.status
    or old.assigned_unit_id is distinct from new.assigned_unit_id
    or old.start_date is distinct from new.start_date
    or old.end_date is distinct from new.end_date
  ) then
    perform notify_requisition_webhook(jsonb_build_object('type', 'requisition_assigned', 'requisitionId', new.id));
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function trg_notify_requisition_assigned_fn() from public, anon, authenticated;
create trigger trg_notify_requisition_assigned
  after update on requisitions
  for each row execute procedure trg_notify_requisition_assigned_fn();


-- ----------------------------------------------------------------------------
-- 19. REQUISITION CODES  (human-readable reference — "R26-0001")
-- ----------------------------------------------------------------------------
-- A stable short reference researchers/admins can say out loud or search
-- for, instead of a UUID or "whichever one titled X". requisitions.code
-- (declared in section 6) is set by this trigger, never by application code.
create table requisition_code_counters (
  year      int primary key,
  next_seq  int not null default 1
);
-- Only ever touched by assign_requisition_code() below, a SECURITY DEFINER
-- trigger that runs as the table owner and so bypasses RLS regardless —
-- enabling RLS with no policies just stops it being directly exposed to
-- anon/authenticated over PostgREST.
alter table requisition_code_counters enable row level security;

-- BEFORE INSERT (not after) so new.code is set on the row as it's written,
-- in the same statement — no follow-up update needed. The UPDATE below
-- takes a row lock on that year's counter row, so concurrent submissions
-- in the same year can never be handed the same sequence number.
create or replace function assign_requisition_code()
returns trigger as $$
declare
  v_year int := extract(year from now())::int;
  v_seq  int;
begin
  insert into requisition_code_counters (year, next_seq) values (v_year, 1)
    on conflict (year) do nothing;

  update requisition_code_counters
    set next_seq = next_seq + 1
    where year = v_year
    returning next_seq - 1 into v_seq;

  new.code := 'R' || lpad((v_year % 100)::text, 2, '0') || '-' || lpad(v_seq::text, 4, '0');
  return new;
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function assign_requisition_code() from public, anon, authenticated;

create trigger trg_assign_requisition_code
  before insert on requisitions
  for each row execute procedure assign_requisition_code();


-- ----------------------------------------------------------------------------
-- 20. SPECIES OPTIONS  (admin-manageable, shown in the request form's
--     species picker)
-- ----------------------------------------------------------------------------
-- Previously hardcoded frontend consts (PLANT_SPECIES/INSECT_SPECIES).
-- Unlike rooms (admin-only read, since RoomField only appears in the admin
-- unit form), the species picker is used on the public anonymous request
-- form too, so this needs public SELECT rather than is_admin()-gated read.
create table species_options (
  id           uuid primary key default gen_random_uuid(),
  discipline   text not null check (discipline in ('plant', 'insect')),
  name         text not null,
  created_at   timestamptz not null default now(),
  unique (discipline, name)
);

alter table species_options enable row level security;
create policy "public read species_options" on species_options for select using (true);
create policy "admin write species_options" on species_options for all using (is_admin()) with check (is_admin());

insert into species_options (discipline, name) values
  ('plant', 'Arabidopsis thaliana'),
  ('plant', 'Triticum aestivum (Wheat)'),
  ('plant', 'Hordeum vulgare (Barley)'),
  ('plant', 'Physcomitrella patens (Moss)'),
  ('plant', 'Nicotiana benthamiana'),
  ('insect', 'Drosophila melanogaster'),
  ('insect', 'Tribolium castaneum'),
  ('insect', 'Bombyx mori'),
  ('insect', 'Apis mellifera'),
  ('insect', 'Tenebrio molitor')
on conflict (discipline, name) do nothing;


-- ----------------------------------------------------------------------------
-- 21. END-DATE REMINDER EMAILS  ("requisition ending soon", ~2 weeks out)
-- ----------------------------------------------------------------------------
-- Time-based rather than row-trigger-based like the section 18 emails, so it
-- runs daily via pg_cron. The UPDATE...RETURNING claims and marks-sent in one
-- statement inside one transaction, so "sent" can't be set without the
-- webhook having been enqueued, or vice versa. The 2-day window means a
-- missed daily run still catches it the next day; end_date_reminder_sent_at
-- IS NULL guarantees it only ever fires once per requisition.
create extension if not exists pg_cron;

create or replace function send_end_date_reminders()
returns void as $$
declare
  r record;
begin
  for r in
    update requisitions
    set end_date_reminder_sent_at = now()
    where status = 'approved'
      and end_date_reminder_sent_at is null
      and end_date between current_date + 13 and current_date + 14
    returning id
  loop
    perform notify_requisition_webhook(
      jsonb_build_object('type', 'end_date_reminder', 'requisitionId', r.id)
    );
  end loop;
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function send_end_date_reminders() from public, anon, authenticated;

select cron.schedule('send-end-date-reminders', '0 7 * * *', $$select send_end_date_reminders();$$);

-- Moving the end date (typically an extension) re-arms the reminder for the
-- new date. Recipients are admins, filtered by notification_preferences
-- (section 22) inside the Edge Function.
create or replace function reset_end_date_reminder()
returns trigger as $$
begin
  if new.end_date is distinct from old.end_date then
    new.end_date_reminder_sent_at := null;
  end if;
  return new;
end;
$$ language plpgsql set search_path = public;
revoke execute on function reset_end_date_reminder() from public, anon, authenticated;

create trigger trg_reset_end_date_reminder
  before update of end_date on requisitions
  for each row execute procedure reset_end_date_reminder();


-- ----------------------------------------------------------------------------
-- 22. NOTIFICATION PREFERENCES  (per-admin: which automated emails, and
--     which discipline to scope them to)
-- ----------------------------------------------------------------------------
-- A missing row means defaults (notify=true, scope='all') - enforced in
-- application code, not via a proactive insert trigger. Self-service only:
-- an admin manages their own settings, not anyone else's.
create table notification_preferences (
  admin_id                 uuid primary key references profiles(id) on delete cascade,
  notify_new_requisition   boolean not null default true,
  notify_end_date_reminder boolean not null default true,
  notify_amended_requisition boolean not null default true,
  discipline_scope         text not null default 'all' check (discipline_scope in ('all','plant','insect')),
  updated_at               timestamptz not null default now()
);

create trigger trg_notification_preferences_updated_at
  before update on notification_preferences for each row execute procedure set_updated_at();

alter table notification_preferences enable row level security;
create policy "read own notification_preferences" on notification_preferences
  for select using (admin_id = (select auth.uid()));
create policy "insert own notification_preferences" on notification_preferences
  for insert with check (is_admin() and admin_id = (select auth.uid()));
create policy "update own notification_preferences" on notification_preferences
  for update using (admin_id = (select auth.uid())) with check (admin_id = (select auth.uid()));


-- ----------------------------------------------------------------------------
-- 23. MANUFACTURERS  (admin-manageable, same pattern as rooms)
-- ----------------------------------------------------------------------------
-- Previously a hardcoded frontend list (MANUFACTURERS in App.jsx).
-- units.manufacturer stays free text (deliberately not a foreign key), so
-- removing a manufacturer here only stops it being offered for new units.
create table manufacturers (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  created_at  timestamptz not null default now()
);

alter table manufacturers enable row level security;
create policy "admin write manufacturers" on manufacturers for all using (is_admin()) with check (is_admin());

insert into manufacturers (name) values
  ('Conviron'), ('Percival'), ('Sanyo/Panasonic'), ('Snijders'), ('BioChambers')
on conflict (name) do nothing;

-- ----------------------------------------------------------------------------
-- 24. REQUISITION AMENDMENTS  (what a researcher's amendment changed)
-- ----------------------------------------------------------------------------
-- An amendment is the Request Space wizard's amend path - the only update
-- that sets submitted_date (admin "Edit details" edits never do). It records
-- which columns changed since the last reviewed version (amended_fields) and
-- that version's values (amended_previous), so pending review can show an
-- amendment as such with the changed fields in red. An amendment to an
-- approved requisition keeps its booking during review; declining it
-- (decline_amendment) restores the approved version. Admins are emailed.
create or replace function track_requisition_amendment()
returns trigger as $$
declare
  tracked constant text[] := array[
    'researcher_name', 'email', 'role', 'emergency_number', 'lab_group_id', 'pi_name',
    'unit_type', 'discipline', 'species', 'containment_level', 'space_description',
    'project_title', 'project_desc', 'set_temp', 'night_temp', 'set_humidity',
    'light_cycle', 'dawn_time', 'dusk_time', 'pest_consent', 'invertebrate_welfare_ack',
    'dimming_required', 'safety_compliance', 'preferred_floor', 'start_date', 'end_date',
    'hazard_notes', 'notes'
  ];
  o jsonb := to_jsonb(old);
  n jsonb := to_jsonb(new);
  prev jsonb;
  baseline jsonb;
  k text;
begin
  -- decline_amendment() restoring the reviewed version isn't an amendment.
  if current_setting('app.reverting_amendment', true) = 'on' then
    return new;
  end if;

  if new.submitted_date is not distinct from old.submitted_date then
    -- Not an amendment. Only admins may change the amendment record itself.
    if not is_admin() then
      new.amended_at := old.amended_at;
      new.amended_fields := old.amended_fields;
      new.amended_previous := old.amended_previous;
    end if;
    return new;
  end if;

  -- A second amendment before review builds on the first (compared against
  -- the same reviewed version); otherwise this starts a new review cycle.
  if old.status = 'pending' and old.amended_at is not null and old.amended_previous is not null then
    prev := old.amended_previous;
  else
    prev := jsonb_build_object(
      'status', old.status, 'decided_date', old.decided_date,
      'decided_by', old.decided_by, 'submitted_date', old.submitted_date
    );
  end if;

  new.amended_fields := '{}';
  foreach k in array tracked loop
    baseline := case when prev ? k then prev -> k else o -> k end;
    if (n -> k) is distinct from baseline then
      new.amended_fields := new.amended_fields || k;
      prev := prev || jsonb_build_object(k, baseline);
    else
      prev := prev - k;  -- changed back to what was reviewed
    end if;
  end loop;

  new.amended_previous := prev;
  new.amended_at := now();
  return new;
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function track_requisition_amendment() from public, anon, authenticated;

create trigger trg_track_requisition_amendment
  before update on requisitions
  for each row execute procedure track_requisition_amendment();

-- Admin email for an amendment, like the new-requisition one.
create or replace function trg_notify_requisition_amended_fn()
returns trigger as $$
begin
  if new.submitted_date is distinct from old.submitted_date
     and current_setting('app.reverting_amendment', true) is distinct from 'on' then
    perform notify_requisition_webhook(jsonb_build_object('type', 'requisition_amended', 'requisitionId', new.id));
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function trg_notify_requisition_amended_fn() from public, anon, authenticated;

create trigger trg_notify_requisition_amended
  after update on requisitions
  for each row execute procedure trg_notify_requisition_amended_fn();

-- Declining an amendment to an already-approved requisition keeps the
-- original approval: every amended field, the status, decision and
-- submitted date go back to the reviewed version. Its booking was never
-- changed by the amendment, so the unit stays as it was.
create or replace function decline_amendment(p_requisition_id uuid)
returns void as $$
declare
  r requisitions;
  restored requisitions;
begin
  if not is_admin() then
    raise exception 'Only admins can decline an amendment';
  end if;
  select * into r from requisitions where id = p_requisition_id for update;
  if r.id is null or r.status <> 'pending' or r.amended_previous ->> 'status' is distinct from 'approved' then
    raise exception 'This requisition has no amendment to an approved requisition awaiting review';
  end if;

  restored := jsonb_populate_record(r, r.amended_previous);
  perform set_config('app.reverting_amendment', 'on', true);
  update requisitions set
    researcher_name = restored.researcher_name, email = restored.email, role = restored.role,
    emergency_number = restored.emergency_number, lab_group_id = restored.lab_group_id,
    pi_name = restored.pi_name, unit_type = restored.unit_type, discipline = restored.discipline,
    species = restored.species, containment_level = restored.containment_level,
    space_description = restored.space_description, project_title = restored.project_title,
    project_desc = restored.project_desc, set_temp = restored.set_temp, night_temp = restored.night_temp,
    set_humidity = restored.set_humidity, light_cycle = restored.light_cycle,
    dawn_time = restored.dawn_time, dusk_time = restored.dusk_time,
    pest_consent = restored.pest_consent, invertebrate_welfare_ack = restored.invertebrate_welfare_ack,
    dimming_required = restored.dimming_required, safety_compliance = restored.safety_compliance,
    preferred_floor = restored.preferred_floor, start_date = restored.start_date,
    end_date = restored.end_date, hazard_notes = restored.hazard_notes, notes = restored.notes,
    status = restored.status, decided_date = restored.decided_date, decided_by = restored.decided_by,
    submitted_date = restored.submitted_date,
    amended_fields = '{}', amended_previous = null
  where id = p_requisition_id;
  perform set_config('app.reverting_amendment', 'off', true);
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function decline_amendment(uuid) from public, anon;
grant execute on function decline_amendment(uuid) to authenticated;


-- ----------------------------------------------------------------------------
-- 25. LIGHT CYCLE OPTIONS + RENAMING SPECIES / LIGHT CYCLES
-- ----------------------------------------------------------------------------
-- Admin-manageable light cycle list, previously hardcoded (LIGHT_CYCLES in
-- App.jsx). Public read, like species_options: the anonymous request form
-- offers it. Values stay free text wherever they're used (requisitions,
-- bookings, units) - a custom one-off cycle is still allowed on the form.
create table light_cycle_options (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  created_at  timestamptz not null default now()
);

alter table light_cycle_options enable row level security;
create policy "public read light_cycle_options" on light_cycle_options for select using (true);
create policy "admin write light_cycle_options" on light_cycle_options for all using (is_admin()) with check (is_admin());

insert into light_cycle_options (name) values
  ('8/16 h (L/D)'), ('12/12 h (L/D)'), ('16/8 h (L/D)'), ('24 h dark'), ('Continuous light')
on conflict (name) do nothing;

-- Renames carry through to records already using the old name, like rooms
-- and manufacturers do: a fixed misspelling is fixed everywhere. One
-- transaction each, so a clash with an existing name changes nothing.
create or replace function rename_species_option(p_id uuid, p_name text)
returns void as $$
declare
  opt species_options;
begin
  if not is_admin() then
    raise exception 'Only admins can rename species';
  end if;
  select * into opt from species_options where id = p_id;
  if opt.id is null then
    raise exception 'Species not found';
  end if;
  update species_options set name = p_name where id = p_id;
  update requisitions set species = array_replace(species, opt.name, p_name)
    where discipline::text = opt.discipline and opt.name = any(species);
  update bookings set species = array_replace(species, opt.name, p_name)
    where discipline::text = opt.discipline and opt.name = any(species);
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function rename_species_option(uuid, text) from public, anon;
grant execute on function rename_species_option(uuid, text) to authenticated;

create or replace function rename_light_cycle_option(p_id uuid, p_name text)
returns void as $$
declare
  old_name text;
begin
  if not is_admin() then
    raise exception 'Only admins can rename light cycles';
  end if;
  select name into old_name from light_cycle_options where id = p_id;
  if old_name is null then
    raise exception 'Light cycle not found';
  end if;
  update light_cycle_options set name = p_name where id = p_id;
  update units set set_light_cycle = p_name where set_light_cycle = old_name;
  update requisitions set light_cycle = p_name where light_cycle = old_name;
  update bookings set light_cycle = p_name where light_cycle = old_name;
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function rename_light_cycle_option(uuid, text) from public, anon;
grant execute on function rename_light_cycle_option(uuid, text) to authenticated;


-- ----------------------------------------------------------------------------
-- 26. BACKUP LOG  (when the Dashboard "Full backup" was last downloaded)
-- ----------------------------------------------------------------------------
-- One row per full backup an admin downloads. The newest row is the "Last
-- full backup" date shown next to the button, shared across all admins. The
-- backup file itself goes to the admin's computer and is never stored here.
create table backup_log (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  created_by   uuid references profiles(id) on delete set null
);

alter table backup_log enable row level security;
create policy "admin read backup_log" on backup_log for select using (is_admin());
create policy "admin insert backup_log" on backup_log for insert with check (is_admin() and created_by = (select auth.uid()));


-- ============================================================================
-- 27. REQUISITION WRITE GUARD + BOOKING SYNC, FK INDEXES
-- ============================================================================
-- The anonymous INSERT policy only checks researcher_id/admin_notes, and anon
-- holds column privileges on every column - so a crafted request could insert
-- a requisition that was already "approved" with a unit assigned. Anything
-- not coming from an admin over the API is reset to what a fresh submission
-- (or a researcher's own amendment) may set. Direct SQL, pg_cron and
-- SECURITY DEFINER functions (no API role) are left alone.
create or replace function guard_requisition_write()
returns trigger as $$
begin
  if coalesce(auth.role(), '') not in ('anon', 'authenticated') then
    return new;
  end if;
  if auth.role() = 'authenticated' and is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.assigned_unit_id := null;
    new.decided_date := null;
    new.decided_by := null;
    new.completed_date := null;
    new.completed_by := null;
    new.admin_notes := null;
    new.amended_at := null;
    new.amended_fields := '{}';
    new.amended_previous := null;
    new.end_date_reminder_sent_at := null;
    new.submitted_date := now();
    new.created_at := now();
  else
    new.researcher_id := old.researcher_id;
    new.code := old.code;
    new.assigned_unit_id := old.assigned_unit_id;
    new.decided_date := old.decided_date;
    new.decided_by := old.decided_by;
    new.completed_date := old.completed_date;
    new.completed_by := old.completed_by;
    new.admin_notes := old.admin_notes;
    new.end_date_reminder_sent_at := old.end_date_reminder_sent_at;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function guard_requisition_write() from public, anon, authenticated;

create trigger trg_guard_requisition_write
  before insert or update on requisitions
  for each row execute function guard_requisition_write();


-- Booking sync.
-- Approving used to be two client requests (write the booking, then the
-- requisition), and editing/moving an approved one likewise - a failure in
-- between left a booking for a pending requisition, or a stale booking. Now
-- the client only writes the requisition and this mirrors it onto its
-- booking in the same transaction. Only while approved: during an
-- amendment's review (status back to pending) the booking deliberately keeps
-- the approved version, and completed/declined bookings are history.
create or replace function sync_booking_from_requisition()
returns trigger as $$
begin
  if new.status <> 'approved' or new.assigned_unit_id is null then
    return null;
  end if;
  update bookings set
    unit_id = new.assigned_unit_id, researcher_name = new.researcher_name, role = new.role,
    lab_group_id = new.lab_group_id, project_title = new.project_title, discipline = new.discipline,
    species = coalesce(new.species, '{}'), set_temp = new.set_temp, night_temp = new.night_temp,
    set_humidity = new.set_humidity, light_cycle = new.light_cycle,
    dawn_time = new.dawn_time, dusk_time = new.dusk_time,
    start_date = new.start_date, end_date = new.end_date
  where requisition_id = new.id;
  if not found then
    insert into bookings (
      unit_id, requisition_id, researcher_name, role, lab_group_id, project_title, discipline,
      species, set_temp, night_temp, set_humidity, light_cycle, dawn_time, dusk_time,
      start_date, end_date
    ) values (
      new.assigned_unit_id, new.id, new.researcher_name, new.role, new.lab_group_id, new.project_title, new.discipline,
      coalesce(new.species, '{}'), new.set_temp, new.night_temp, new.set_humidity, new.light_cycle, new.dawn_time, new.dusk_time,
      new.start_date, new.end_date
    );
  end if;
  return null;
end;
$$ language plpgsql set search_path = public;
revoke execute on function sync_booking_from_requisition() from public, anon, authenticated;

create trigger trg_sync_booking_from_requisition
  after insert or update on requisitions
  for each row execute function sync_booking_from_requisition();

create index if not exists idx_backup_log_created_by on backup_log(created_by);
create index if not exists idx_bookings_lab_group on bookings(lab_group_id);
create index if not exists idx_documents_added_by on documents(added_by);
create index if not exists idx_profiles_lab_group on profiles(lab_group_id);
create index if not exists idx_requisitions_completed_by on requisitions(completed_by);
create index if not exists idx_requisitions_decided_by on requisitions(decided_by);
create index if not exists idx_requisitions_lab_group on requisitions(lab_group_id);
create index if not exists idx_service_log_category on service_log(category_id);
create index if not exists idx_service_log_created_by on service_log(created_by);

-- Trigger functions, never meant to be called over /rest/v1/rpc.
revoke execute on function log_lab_group_delete() from public, anon, authenticated;
revoke execute on function log_lab_group_insert() from public, anon, authenticated;
revoke execute on function log_requisition_delete() from public, anon, authenticated;
revoke execute on function log_unit_delete() from public, anon, authenticated;
revoke execute on function log_unit_insert() from public, anon, authenticated;
revoke execute on function set_updated_at() from public, anon, authenticated;


-- ============================================================================
-- 28. RENAMING A UNIT (its ID, from the edit CER form)
-- ============================================================================
-- units.id is what bookings, service_log, documents and requisitions point
-- to; their foreign keys are DEFERRABLE (INITIALLY IMMEDIATE, so normally
-- unchanged) so this can move the unit and every reference in one
-- transaction, checked at commit.
create or replace function rename_unit(p_old text, p_new text)
returns void as $$
begin
  if not is_admin() then
    raise exception 'Only admins can rename units';
  end if;
  p_new := trim(p_new);
  if p_new is null or p_new = '' then
    raise exception 'Enter a cabinet / room ID.';
  end if;
  if p_new = p_old then
    return;
  end if;
  if exists (select 1 from units where id = p_new) then
    raise exception 'A unit with the ID "%" already exists.', p_new;
  end if;

  set constraints bookings_unit_id_fkey, service_log_unit_id_fkey, documents_unit_id_fkey,
    requisitions_assigned_unit_id_fkey deferred;
  perform set_config('app.renaming_unit', 'on', true);
  update units set id = p_new where id = p_old;
  if not found then
    raise exception 'That unit wasn''t found.';
  end if;
  update bookings set unit_id = p_new where unit_id = p_old;
  update service_log set unit_id = p_new where unit_id = p_old;
  update documents set unit_id = p_new where unit_id = p_old;
  update requisitions set assigned_unit_id = p_new where assigned_unit_id = p_old;
  update activity_log set unit_id = p_new where unit_id = p_old; -- keeps feed links working
  perform set_config('app.renaming_unit', 'off', true);
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function rename_unit(text, text) from public, anon;
grant execute on function rename_unit(text, text) to authenticated;


-- ----------------------------------------------------------------------------
-- 29. APPROVING OVERLAPPING BOOKINGS ON A CABINET  ("Approve clash", sharing)
-- ----------------------------------------------------------------------------
-- Adds booking ids to units.acknowledged_clash_booking_ids in one UPDATE
-- (not a read-then-write from the browser, so two admins doing it at once
-- can't overwrite each other's). p_requisition_id adds that requisition's
-- booking too. SECURITY INVOKER: "admin write units" decides who can.
create or replace function approve_unit_overlap(p_unit_id text, p_booking_ids uuid[], p_requisition_id uuid default null)
returns void as $$
  update units set acknowledged_clash_booking_ids = array(
    select distinct x from unnest(
      coalesce(acknowledged_clash_booking_ids, '{}'::uuid[])
      || coalesce(p_booking_ids, '{}'::uuid[])
      || coalesce((select array_agg(b.id) from bookings b where b.requisition_id = p_requisition_id), '{}'::uuid[])
    ) as x
  )
  where id = p_unit_id;
$$ language sql security invoker set search_path = public;
revoke execute on function approve_unit_overlap(text, uuid[], uuid) from public, anon;
grant execute on function approve_unit_overlap(text, uuid[], uuid) to authenticated;


-- ----------------------------------------------------------------------------
-- 30. ACTIVITY LOG: EVERY CHANGE  (the dashboard's Recent activity)
-- ----------------------------------------------------------------------------
-- One activity_log row per change to requisitions (submitted, approved,
-- declined, completed, reverted, moved, re-dated, edited, amended, admin
-- notes), units (out of / back in service), maintenance (logged, scheduled,
-- done), documents and PIs. actor_name records who did it (not shown in
-- the feed). CER renames/edits, maintenance edits/deletions and staff
-- login changes are deliberately not logged.
-- Name of the signed-in person making the current change (null for a
-- signed-out researcher, a scheduled job or the service role).
create or replace function activity_actor()
returns text as $$
  select nullif(full_name, '') from profiles where id = auth.uid();
$$ language sql stable security definer set search_path = public;
revoke execute on function activity_actor() from public, anon, authenticated;

create or replace function log_activity(p_type text, p_title text, p_subtitle text, p_unit_id text, p_requisition_id uuid)
returns void as $$
begin
  insert into activity_log (type, title, subtitle, unit_id, requisition_id, actor_name)
  values (p_type, p_title, p_subtitle, p_unit_id, p_requisition_id, activity_actor());
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function log_activity(text, text, text, text, uuid) from public, anon, authenticated;

-- ---- Requisitions ----
create or replace function log_requisition_change()
returns trigger as $$
declare
  who text := coalesce(new.code || ' · ', '') || new.researcher_name;
  dates text := to_char(new.start_date, 'DD/MM/YYYY') || ' to ' || to_char(new.end_date, 'DD/MM/YYYY');
  -- Details an edit can change (dates and unit are logged on their own;
  -- lab_group_id alone changes when a duplicate PI is merged).
  details constant text[] := array[
    'researcher_name', 'email', 'role', 'emergency_number', 'pi_name', 'unit_type', 'discipline',
    'species', 'containment_level', 'space_description', 'project_title', 'project_desc',
    'set_temp', 'night_temp', 'set_humidity', 'light_cycle', 'dawn_time', 'dusk_time',
    'pest_consent', 'invertebrate_welfare_ack', 'dimming_required', 'safety_compliance',
    'preferred_floor', 'hazard_notes', 'notes'
  ];
  o jsonb;
  n jsonb;
  k text;
  edited boolean := false;
begin
  if tg_op = 'INSERT' then
    perform log_activity('requisition_submitted', 'New requisition - ' || new.project_title,
      who || coalesce(' · PI ' || new.pi_name, ''), null, new.id);
    return new;
  end if;

  -- A unit being renamed moves assigned_unit_id; that's logged as the rename.
  if current_setting('app.renaming_unit', true) = 'on' then
    return new;
  end if;

  if old.status is distinct from new.status then
    if new.status = 'pending' and new.amended_at is distinct from old.amended_at then
      perform log_activity('requisition_amended', 'Requisition amended - ' || new.project_title, who, new.assigned_unit_id, new.id);
    elsif old.status = 'pending' and new.status = 'approved' and current_setting('app.reverting_amendment', true) = 'on' then
      perform log_activity('amendment_declined', 'Amendment declined - ' || new.project_title, who || ' · kept the approved version', new.assigned_unit_id, new.id);
    elsif old.status = 'pending' and new.status = 'approved' and old.amended_previous ->> 'status' = 'approved' then
      perform log_activity('amendment_approved', 'Amendment approved - ' || new.project_title, who || ' · ' || coalesce(new.assigned_unit_id, '') || ', ' || dates, new.assigned_unit_id, new.id);
    elsif new.status = 'approved' and old.status = 'pending' then
      perform log_activity('requisition_approved', 'Requisition approved - ' || new.project_title, who || ' · assigned ' || coalesce(new.assigned_unit_id, 'no unit'), new.assigned_unit_id, new.id);
    elsif new.status = 'declined' then
      perform log_activity('requisition_declined', 'Requisition declined - ' || new.project_title, who, null, new.id);
    elsif new.status = 'completed' then
      perform log_activity('requisition_completed', 'Requisition completed - ' || new.project_title, who || coalesce(' · freed ' || new.assigned_unit_id, ''), new.assigned_unit_id, new.id);
    elsif old.status = 'completed' and new.status = 'approved' then
      perform log_activity('requisition_reverted', 'Requisition back to active - ' || new.project_title, who || coalesce(' · on ' || new.assigned_unit_id, ''), new.assigned_unit_id, new.id);
    else
      perform log_activity('requisition_edited', 'Requisition status changed to ' || new.status || ' - ' || new.project_title, who, new.assigned_unit_id, new.id);
    end if;
    return new;
  end if;

  -- A pending request amended again before review.
  if new.amended_at is distinct from old.amended_at and new.status = 'pending' then
    perform log_activity('requisition_amended', 'Requisition amended - ' || new.project_title, who, new.assigned_unit_id, new.id);
    return new;
  end if;

  if new.status = 'approved' and new.assigned_unit_id is distinct from old.assigned_unit_id then
    perform log_activity('requisition_moved', 'Requisition moved - ' || new.project_title,
      who || ' · ' || coalesce(old.assigned_unit_id, 'no unit') || ' to ' || coalesce(new.assigned_unit_id, 'no unit'), new.assigned_unit_id, new.id);
  end if;
  if new.start_date is distinct from old.start_date or new.end_date is distinct from old.end_date then
    perform log_activity('requisition_dates_changed', 'Dates changed - ' || new.project_title, who || ' · now ' || dates, new.assigned_unit_id, new.id);
  end if;

  o := to_jsonb(old);
  n := to_jsonb(new);
  foreach k in array details loop
    if o -> k is distinct from n -> k then edited := true; end if;
  end loop;
  if edited then
    perform log_activity('requisition_edited', 'Requisition details edited - ' || new.project_title, who, new.assigned_unit_id, new.id);
  end if;
  if new.admin_notes is distinct from old.admin_notes then
    perform log_activity('requisition_note', 'Admin notes updated - ' || new.project_title, who, new.assigned_unit_id, new.id);
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function log_requisition_change() from public, anon, authenticated;
create or replace trigger trg_log_requisition_change after insert or update on requisitions
  for each row execute procedure log_requisition_change();

-- ---- Units (added/removed are already logged by trg_log_unit_insert/delete;
-- renames and other edits are deliberately left out of the feed) ----
create or replace function log_unit_change()
returns trigger as $$
begin
  if old.is_out_of_service is distinct from new.is_out_of_service then
    if new.is_out_of_service then
      perform log_activity('unit_out_of_service', new.id || ' marked out of service', new.floor || ', ' || new.room, new.id, null);
    else
      perform log_activity('unit_in_service', new.id || ' back in service', new.floor || ', ' || new.room, new.id, null);
    end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function log_unit_change() from public, anon, authenticated;
create or replace trigger trg_log_unit_change after update on units
  for each row execute procedure log_unit_change();

-- ---- Maintenance: logged, scheduled, and scheduled work done (edits and
-- deletions are left out of the feed; the app re-saves every entry when one
-- changes, so only a real scheduled -> completed change is logged) ----
create or replace function log_service_change()
returns trigger as $$
declare
  cat text := (select name from maintenance_categories where id = new.category_id);
  what text := coalesce(cat, 'Maintenance') || coalesce(' · ' || nullif(new.contractor, ''), '');
begin
  if tg_op = 'INSERT' then
    if new.status = 'scheduled' then
      perform log_activity('service_scheduled', new.unit_id || ' maintenance scheduled for ' || to_char(new.date, 'DD/MM/YYYY'), what, new.unit_id, null);
    else
      perform log_activity('service_logged', new.unit_id || ' maintenance logged', what || coalesce(' · ' || nullif(new.notes, ''), ''), new.unit_id, null);
    end if;
  elsif old.status = 'scheduled' and new.status = 'completed' then
    perform log_activity('service_logged', new.unit_id || ' scheduled maintenance done', what, new.unit_id, null);
  end if;
  return null;
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function log_service_change() from public, anon, authenticated;
create or replace trigger trg_log_service_change after insert or update on service_log
  for each row execute procedure log_service_change();

-- ---- Documents ----
create or replace function log_document_change()
returns trigger as $$
begin
  if tg_op = 'INSERT' then
    perform log_activity('document_added', new.name || ' added to ' || new.unit_id, new.type, new.unit_id, null);
  else
    perform log_activity('document_removed', old.name || ' removed from ' || old.unit_id, old.type, old.unit_id, null);
  end if;
  return null;
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function log_document_change() from public, anon, authenticated;
create or replace trigger trg_log_document_change after insert or delete on documents
  for each row execute procedure log_document_change();

-- ---- PIs (added/removed are already logged) ----
create or replace function log_lab_group_change()
returns trigger as $$
begin
  if not old.is_verified and new.is_verified then
    perform log_activity('lab_group_approved', new.pi_name || ' approved as a PI', new.name, null, null);
  elsif (old.name, old.pi_name, old.pi_email) is distinct from (new.name, new.pi_name, new.pi_email) then
    perform log_activity('lab_group_edited', new.pi_name || '''s PI details updated', new.name, null, null);
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function log_lab_group_change() from public, anon, authenticated;
create or replace trigger trg_log_lab_group_change after update on lab_groups
  for each row execute procedure log_lab_group_change();



-- ----------------------------------------------------------------------------
-- 31. FLOORS  (managed list - add / rename / remove on the add/edit unit form)
-- ----------------------------------------------------------------------------
-- form), like rooms and manufacturers. Previously a hardcoded list in
-- App.jsx (FLOORS / FLOOR_LABEL) and in the notify-requisition email function.
--
-- `code` is the fixed key stored in units.floor, rooms.floor and
-- requisitions.preferred_floor; renaming a floor only changes `label`, so
-- nothing else needs rewriting. Public read: the anonymous request form
-- offers floors as a preference.
create table if not exists floors (
  code        text primary key,
  label       text not null unique,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

alter table floors enable row level security;
create policy "public read floors" on floors for select using (true);
create policy "admin write floors" on floors for all using (is_admin()) with check (is_admin());

insert into floors (code, label, sort_order) values
  ('LG', 'LG', 0), ('L1', 'Level 1', 1), ('L2A', 'Level 2a', 2), ('L2B', 'Level 2b', 3), ('L3', 'Level 3', 4)
on conflict (code) do nothing;

-- A floor that still has units can't be removed (the delete fails and the
-- app says why); its rooms list goes with it.
alter table units add constraint units_floor_fkey foreign key (floor) references floors (code) on update cascade on delete restrict;
alter table rooms add constraint rooms_floor_fkey foreign key (floor) references floors (code) on update cascade on delete cascade;


-- ============================================================================
-- 32. LAST ACTIVE  (owner-only "last active" dates on the Settings user list)
-- ============================================================================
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


-- ============================================================================
-- 33. FLOOR MAPS  (the Map page: floor plans, drag a unit to move it)
-- ============================================================================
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


-- ============================================================================
-- 34. MAP SPOTS AND ROOM NAMES  (where in its room a unit stands; renamed map rooms)
-- ============================================================================
-- (Section 33's move_unit is replaced here by the version with a spot.)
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
-- stays. No row = the plan's name; an empty name = just the code ("237").
-- (migration 20261223120000 dropped the original non-empty check)
create table if not exists map_room_names (
  plan        text not null check (plan in ('LG', 'L1', 'L2A', 'L3')),
  code        text not null,
  name        text not null,  -- '' = no word name: the map shows just the code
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


-- ============================================================================
-- End of schema. Next steps once this has run cleanly:
--   1. Supabase → Authentication → add your 4-6 admin users for now (magic
--      link is easiest); Entra ID SSO for researchers comes later.
--   2. Manually set the first user to role = 'owner' in the profiles table;
--      they can add everyone else from the app's Settings page.
--   3. Supabase → Storage → create a bucket called "unit-files" for photos/PDFs.
--   4. Swap the React app's mock generators for real Supabase queries —
--      remember to read occupancy through unit_current_occupancy /
--      unit_current_bookings, never units.is_out_of_service alone.
--   5. Email notifications (section 18): set two Edge Function secrets on
--      notify-requisition — RESEND_API_KEY (from resend.com) and
--      WEBHOOK_SECRET (must match the value passed to
--      vault.create_secret('<value>', 'requisition_webhook_secret') in the
--      database). Optionally NOTIFY_FROM_EMAIL once a sending domain is
--      verified in Resend, and APP_URL to link back into the app from the
--      admin notification email.
-- ============================================================================
