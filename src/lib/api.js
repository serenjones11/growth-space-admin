import { supabase } from "./supabaseClient";
import { resizeImage, thumbPathOf } from "./images";
import { bookingDateState, localISODate, monthKey, today as todayDate } from "./dates";

/* Live lab-group lookup, replacing the old hardcoded LAB_GROUP_ID_BY_NAME/
   LAB_GROUP_NAME_BY_ID maps now that admins can read lab_groups directly
   and self-registered (pending) PIs need to show up correctly too.
   Populated by fetchLabGroups() (called at the top of fetchAdminData()) -
   every admin-side read/write of a lab group name<->id goes through this
   cache rather than a hardcoded snapshot of the seed data. The anonymous
   Request Space form never touches this cache - it always resolves a real
   id itself (via listLabGroups()/findOrCreateLabGroup()) before calling
   into anything here, since RLS wouldn't let it populate this cache. */
let labGroupCache = { idByName: {}, nameById: {}, piById: {} };

function setLabGroupCache(rows) {
  const idByName = {}, nameById = {}, piById = {};
  rows.forEach((r) => {
    idByName[r.name] = r.id;
    nameById[r.id] = r.name;
    piById[r.id] = r.pi_name;
  });
  labGroupCache = { idByName, nameById, piById };
}

/* Admin-side: ALL lab groups, verified and pending - this is what the
   Dashboard/Inventory/Requisitions displays and the pending-PIs review
   panel need. Admins already have direct RLS read access to lab_groups,
   no RPC needed. */
export async function fetchLabGroups() {
  const { data, error } = await supabase.from("lab_groups").select("*").order("pi_name");
  if (error) throw error;
  setLabGroupCache(data);
  return data.map((r) => ({
    id: r.id, name: r.name, piName: r.pi_name, piEmail: r.pi_email,
    isVerified: r.is_verified, createdAt: r.created_at,
  }));
}

/* Public/anonymous-safe: verified lab groups only, via the SECURITY DEFINER
   list_lab_groups() RPC (anon can't read lab_groups directly under RLS).
   Used exclusively by the Request Space form's PI picker - never by the
   admin side, which must see pending entries too. */
export async function listLabGroups() {
  const { data, error } = await supabase.rpc("list_lab_groups");
  if (error) throw error;
  return data.map((r) => ({ id: r.id, name: r.name, piName: r.pi_name }));
}

/* Resolves (or creates, unverified) a lab group for a PI by name/email via
   the find_or_create_lab_group() RPC. Used by the Request Space form both
   when a PI fills the form in themselves and when a researcher picks "My
   PI isn't listed". */
export async function findOrCreateLabGroup(piName, piEmail) {
  const { data, error } = await supabase.rpc("find_or_create_lab_group", {
    p_pi_name: piName,
    p_pi_email: piEmail || null,
  });
  if (error) throw error;
  return data;
}

/* Admin review actions for pending (is_verified = false) lab groups. Both
   are plain authenticated writes - admins already have full RLS access to
   lab_groups/requisitions/bookings, no dedicated RPC needed. */
export async function approveLabGroup(id) {
  const { error } = await supabase.from("lab_groups").update({ is_verified: true }).eq("id", id);
  if (error) throw error;
}

/* Re-points every requisition/booking referencing the pending lab group to
   the chosen existing one, then deletes the now-unreferenced pending row.
   (lab_group_id is ON DELETE SET NULL on both tables, so a plain delete
   wouldn't actually fail - this is still the right call for a duplicate
   pending PI specifically, since merging keeps their history correctly
   attributed to the real, existing lab group instead of just orphaning it.) */
export async function mergeLabGroup(fromId, intoId) {
  let res = await supabase.from("requisitions").update({ lab_group_id: intoId }).eq("lab_group_id", fromId);
  if (res.error) throw res.error;
  res = await supabase.from("bookings").update({ lab_group_id: intoId }).eq("lab_group_id", fromId);
  if (res.error) throw res.error;
  res = await supabase.from("lab_groups").delete().eq("id", fromId);
  if (res.error) throw res.error;
}

/* Direct PI management (Dashboard's "Edit PIs" panel) - distinct from the
   self-registration flow (find_or_create_lab_group): these are trusted
   admin actions, so new entries are verified immediately, no pending
   review needed. */
export async function addLabGroup(name, piName, piEmail) {
  const { error } = await supabase.from("lab_groups").insert({ name, pi_name: piName, pi_email: nullIfEmpty(piEmail), is_verified: true });
  if (error) throw error;
}

export async function updateLabGroup(id, { name, piName, piEmail }) {
  const { error } = await supabase.from("lab_groups").update({ name, pi_name: piName, pi_email: nullIfEmpty(piEmail) }).eq("id", id);
  if (error) throw error;
}

/* lab_group_id is ON DELETE SET NULL on requisitions/bookings/profiles, so
   this doesn't need a merge target - a departed PI can just be removed
   directly, and their historical requisitions/bookings keep existing with
   the reference cleared (see the ON DELETE SET NULL comments in
   schema.sql). */
export async function deleteLabGroup(id) {
  const { error } = await supabase.from("lab_groups").delete().eq("id", id);
  if (error) throw error;
}

const UNIT_FILES_BUCKET = "unit-files";

/* Signed URLs (not public ones - the bucket is private, admin-only), for
   every path in one request. Returns { path: url }; a stale/missing object
   just has no entry, so it can't break the whole fetch. */
/* Signed URLs are kept (per browser) for a week and reused until a day
   before they expire. The address of a photo then stays the same between
   visits, so the browser can show it from its own cache instead of
   downloading it again every time the app loads. Cleared on sign-out. */
const SIGNED_CACHE_KEY = "gs-signed-urls";
const SIGNED_TTL = 7 * 24 * 3600; // seconds
function readSignedCache() {
  try { return JSON.parse(localStorage.getItem(SIGNED_CACHE_KEY) || "{}"); } catch { return {}; }
}
function writeSignedCache(cache) {
  try { localStorage.setItem(SIGNED_CACHE_KEY, JSON.stringify(cache)); } catch { /* storage blocked - just not reused */ }
}
export function clearSignedUrlCache() {
  try { localStorage.removeItem(SIGNED_CACHE_KEY); } catch { /* ignore */ }
}
async function trySignedUrls(paths) {
  const wanted = [...new Set(paths.filter(Boolean))];
  if (!wanted.length) return {};
  const now = Date.now();
  const cache = readSignedCache();
  for (const k of Object.keys(cache)) if (cache[k].exp - now < 24 * 3600 * 1000) delete cache[k];
  const out = {};
  const missing = wanted.filter((p) => { if (cache[p]) { out[p] = cache[p].url; return false; } return true; });
  if (missing.length) {
    try {
      const { data, error } = await supabase.storage.from(UNIT_FILES_BUCKET).createSignedUrls(missing, SIGNED_TTL);
      if (!error) {
        for (const d of data) {
          if (d.error || !d.signedUrl) continue;
          out[d.path] = d.signedUrl;
          cache[d.path] = { url: d.signedUrl, exp: now + SIGNED_TTL * 1000 };
        }
      }
    } catch { /* leave missing ones out */ }
  }
  writeSignedCache(cache);
  return out;
}

/* Storage keys only allow a limited character set - keep the original
   name readable but swap anything else (spaces, brackets, accents) for "-". */
export function safeFileName(name) {
  const cleaned = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w.-]+/g, "-").replace(/-+/g, "-").replace(/-\./g, ".").replace(/^-|-$/g, "");
  return cleaned || "file";
}

function nullIfEmpty(v) {
  return v === "" || v === undefined ? null : v;
}
function numOrNull(v) {
  return v === "" || v === undefined || v === null ? null : Number(v);
}
// Postgres `time` comes back as "06:30:00"; <input type="time"> wants "06:30".
function hhmm(v) {
  return v ? String(v).slice(0, 5) : "";
}

/* ---------------------------------------------------------------------- */
/* Historical lab usage (dashboard trend chart)                           */
/* ---------------------------------------------------------------------- */

const LAB_USAGE_WINDOW_START = new Date(2022, 8, 1); // Sep 2022
const LAB_USAGE_WINDOW_END = new Date(2100, 11, 1); // Dec 2100 - matches the date pickers' range elsewhere in the app
const LAB_USAGE_WINDOW_MONTHS =
  (LAB_USAGE_WINDOW_END.getFullYear() - LAB_USAGE_WINDOW_START.getFullYear()) * 12
  + (LAB_USAGE_WINDOW_END.getMonth() - LAB_USAGE_WINDOW_START.getMonth()) + 1;

function labUsageWindow() {
  const labels = [], fullLabels = [], keys = [];
  for (let i = 0; i < LAB_USAGE_WINDOW_MONTHS; i++) {
    const d = new Date(LAB_USAGE_WINDOW_START.getFullYear(), LAB_USAGE_WINDOW_START.getMonth() + i, 1);
    labels.push(d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }));
    fullLabels.push(d.toLocaleDateString("en-GB", { month: "short", year: "numeric" }));
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return { labels, fullLabels, keys };
}

/* Real per-lab-group, per-month occupied-unit counts, computed from actual
   booking history - replaces the old mock generator's random series. A lab
   group's count for a month is the number of distinct units it had a
   booking in that overlaps any day of that month (regardless of the
   linked requisition's status - history stays history even once a
   requisition is completed). On a freshly-live database most months will
   legitimately show near-zero until real usage accumulates; that's
   correct, not a bug. */
export async function fetchLabUsageHistory() {
  const { labels, fullLabels, keys } = labUsageWindow();
  const { data, error } = await supabase.from("bookings").select("unit_id, lab_group_id, start_date, end_date");
  if (error) throw error;
  // Relies on labGroupCache already being populated - fetchAdminData() calls
  // fetchLabGroups() before this, which is the only caller of this function.
  const series = computeLabUsage(data, labGroupCache.nameById, keys);
  return { labels, fullLabels, keys, series };
}

/* { labName: [count per month key] } - distinct units each lab group had a
   booking in during each month. "YYYY-MM" keys compare as strings, so a
   booking overlaps a month when it starts in or before it and ends in or
   after it. */
export function computeLabUsage(bookings, labNameById, keys) {
  const series = {};
  Object.values(labNameById).forEach((lab) => { series[lab] = new Array(keys.length).fill(0); });
  keys.forEach((key, i) => {
    const unitsByLab = {};
    bookings.forEach((b) => {
      const lab = labNameById[b.lab_group_id];
      if (!lab) return;
      if (monthKey(b.start_date) > key || monthKey(b.end_date) < key) return;
      (unitsByLab[lab] ||= new Set()).add(b.unit_id);
    });
    Object.entries(unitsByLab).forEach(([lab, unitSet]) => {
      if (series[lab]) series[lab][i] = unitSet.size;
    });
  });
  return series;
}

/* ---------------------------------------------------------------------- */
/* Reads                                                                   */
/* ---------------------------------------------------------------------- */

export async function fetchMaintenanceCategories() {
  const { data, error } = await supabase.from("maintenance_categories").select("*").order("name");
  if (error) throw error;
  return data.map((c) => ({ id: c.id, name: c.name, bg: c.bg_hex, ink: c.ink_hex, border: c.border_hex }));
}

function mapUnitRow(u) {
  return {
    id: u.id,
    type: u.type,
    // Research area(s) the unit is labelled for: [], ["plant"], ["insect"]
    // or both (a shared reftech room). Set on the add/edit form.
    disciplines: u.disciplines || [],
    floor: u.floor,
    room: u.room,
    // Spot on the floor plan (Map page), null = laid out automatically.
    mapX: u.map_x ?? null,
    mapY: u.map_y ?? null,
    manufacturer: u.manufacturer,
    model: u.model,
    serialNumber: u.serial_number,
    assetNumber: u.asset_number,
    tscanId: u.tscan_id,
    shelves: u.shelves,
    lightingType: u.lighting_type,
    ballasts: u.ballasts,
    co2Control: u.co2_control,
    dimmingControl: u.dimming_control,
    availableLightCycles: u.available_light_cycles,
    installDate: u.install_date,
    tempRange: [Number(u.temp_min), Number(u.temp_max)],
    humidityRange: [Number(u.humidity_min), Number(u.humidity_max)],
    serviceFrequencyMonths: u.service_frequency_months,
    nextServiceDue: u.next_service_due,
    photoDataUrl: u.photo_url,
    isOutOfService: u.is_out_of_service,
    notes: u.notes || "",
    acknowledgedClashBookingIds: u.acknowledged_clash_booking_ids || [],
    // What the unit is currently set to (all optional) - shown on its tile.
    settings: {
      dayTemp: u.set_day_temp,
      nightTemp: u.set_night_temp,
      humidity: u.set_humidity,
      lightCycle: u.set_light_cycle || "",
      lightIntensity: u.set_light_intensity,
      dawnTime: hhmm(u.set_dawn_time),
      duskTime: hhmm(u.set_dusk_time),
    },
    addedRecently: false,
  };
}

function mapBookingRow(b) {
  return {
    id: b.id,
    unitId: b.unit_id,
    requisitionId: b.requisition_id,
    researcher: b.researcher_name,
    role: b.role,
    labGroup: labGroupCache.nameById[b.lab_group_id] || "",
    project: b.project_title,
    discipline: b.discipline,
    species: b.species || [],
    setTemp: b.set_temp,
    nightTemp: b.night_temp,
    setHumidity: b.set_humidity,
    lightCycle: b.light_cycle,
    dawnTime: hhmm(b.dawn_time),
    duskTime: hhmm(b.dusk_time),
    // Denormalized read-only from the linked requisition (b.requisitions is
    // the join added purely to scope the fetch to status='approved' rows -
    // see the query above), so the occupant bar can show it without a
    // separate lookup. Never written back from here - admin_notes is only
    // ever set via updateAdminNotes() directly on requisitions.
    adminNotes: b.requisitions?.admin_notes || "",
    // "pending" when an approved requisition's amendment is under review.
    requisitionStatus: b.requisitions?.status || null,
    requisitionCode: b.requisitions?.code || "",
    startDate: b.start_date,
    endDate: b.end_date,
    // When this booking row was actually created (i.e. when the
    // requisition was approved) - used for "recent activity" sorting
    // instead of startDate, which can be scheduled far in the future or
    // past and would otherwise sort as more/less "recent" than a real
    // action that just happened.
    createdAt: b.created_at,
  };
}

function mapDocumentRow(d) {
  return {
    id: d.id,
    unitId: d.unit_id,
    name: d.name,
    type: d.type,
    addedBy: d.profiles ? d.profiles.full_name : "Admin",
    date: d.date,
    storagePath: d.storage_path,
    url: null, // filled in after a signed-url pass in fetchAdminData
  };
}

function mapServiceLogRow(s) {
  return {
    id: s.id,
    unitId: s.unit_id,
    categoryId: s.category_id,
    category: s.maintenance_categories ? s.maintenance_categories.name : "",
    status: s.status,
    date: s.date,
    engineer: s.contractor || "",
    notes: s.notes || "",
    cost: s.cost,
  };
}

function mapRequisitionRow(r) {
  return {
    id: r.id,
    code: r.code || "",
    researcherId: r.researcher_id,
    researcher: r.researcher_name,
    email: r.email,
    role: r.role || "",
    emergencyNumber: r.emergency_number || "",
    labGroupId: r.lab_group_id,
    labGroup: labGroupCache.nameById[r.lab_group_id] || "",
    pi: r.pi_name || "",
    unitType: r.unit_type,
    discipline: r.discipline,
    species: r.species || [],
    containmentLevel: r.containment_level || "",
    spaceDescription: r.space_description || "",
    projectTitle: r.project_title,
    projectDesc: r.project_desc || "",
    setTemp: r.set_temp,
    nightTemp: r.night_temp,
    setHumidity: r.set_humidity,
    lightCycle: r.light_cycle || "",
    dawnTime: hhmm(r.dawn_time),
    duskTime: hhmm(r.dusk_time),
    pestConsent: r.pest_consent,
    invertebrateWelfareAck: r.invertebrate_welfare_ack,
    dimmingRequired: r.dimming_required,
    safetyCompliance: r.safety_compliance,
    preferredFloor: r.preferred_floor || "any",
    startDate: r.start_date,
    endDate: r.end_date,
    hazardNotes: r.hazard_notes || "",
    notes: r.notes || "",
    adminNotes: r.admin_notes || "",
    status: r.status,
    assignedUnitId: r.assigned_unit_id,
    submittedDate: r.submitted_date ? r.submitted_date.slice(0, 10) : null,
    decidedDate: r.decided_date ? r.decided_date.slice(0, 10) : null,
    completedDate: r.completed_date ? r.completed_date.slice(0, 10) : null,
    // Untruncated timestamps, kept alongside the date-only fields above
    // (which exist for <input type="date"> compatibility) so activity-feed
    // sorting can order same-day events correctly instead of treating every
    // status change as happening at midnight.
    submittedAt: r.submitted_date || null,
    decidedAt: r.decided_date || null,
    completedAt: r.completed_date || null,
    // Researcher amendments (see 20261010150000_requisition_amendments.sql):
    // amendedFields lists the DB columns changed since the last reviewed
    // version; amendedPrevious is that reviewed version, mapped like any
    // requisition (its stored values overlaid on this row's).
    amendedAt: r.amended_at || null,
    amendedFields: r.amended_fields || [],
    amendedPrevious: r.amended_previous
      ? mapRequisitionRow({ ...r, ...r.amended_previous, amended_previous: null })
      : null,
  };
}

/* Fetches everything an admin session needs in one go. Bookings are scoped
   to requisitions.status = 'approved' - a booking stops counting as active
   occupancy the moment its requisition is completed (or if it was never
   approved), matching the unit_current_bookings view's semantics. */
export async function fetchAdminData() {
  // Must resolve before the Promise.all below - fetchLabUsageHistory() and
  // the row mappers used inside it all read the module-level
  // labGroupCache that this call populates.
  const labGroups = await fetchLabGroups();

  const [unitsRes, bookingsRes, serviceRes, reqRes, catsRes, docsRes, labUsageHistory, activityLogRes, roomsRes, manufacturersRes, lightCycles, floors, mapNamesRes] = await Promise.all([
    supabase.from("units").select("*"),
    // "pending" too: an approved requisition that's been amended keeps its
    // booking (and its unit stays occupied) while the amendment is reviewed.
    // Nothing else pending has a booking.
    supabase.from("bookings").select("*, requisitions!inner(status, admin_notes, code)").in("requisitions.status", ["approved", "pending"]),
    supabase.from("service_log").select("*, maintenance_categories(name)"),
    supabase.from("requisitions").select("*").order("submitted_date", { ascending: true }),
    fetchMaintenanceCategories(),
    supabase.from("documents").select("*, profiles(full_name)").order("date", { ascending: false }),
    fetchLabUsageHistory(),
    supabase.from("activity_log").select("*").order("created_at", { ascending: false }).limit(200),
    supabase.from("rooms").select("*").order("name"),
    supabase.from("manufacturers").select("*").order("name"),
    listLightCycleOptions(),
    listFloors(),
    supabase.from("map_room_names").select("plan, code, name"),
  ]);
  for (const res of [unitsRes, bookingsRes, serviceRes, reqRes, docsRes, activityLogRes, roomsRes, manufacturersRes]) {
    if (res.error) throw res.error;
  }

  const bookingsByUnit = {};
  bookingsRes.data.forEach((row) => {
    const b = mapBookingRow(row);
    (bookingsByUnit[b.unitId] ||= []).push(b);
  });
  const serviceByUnit = {};
  serviceRes.data.forEach((row) => {
    const s = mapServiceLogRow(row);
    (serviceByUnit[s.unitId] ||= []).push(s);
  });
  const documentsByUnit = {};
  docsRes.data.forEach((row) => {
    const d = mapDocumentRow(row);
    (documentsByUnit[d.unitId] ||= []).push(d);
  });

  const today = todayDate();
  const todayISO = localISODate();

  const units = unitsRes.data.map((row) => {
    const base = mapUnitRow(row);
    const bookings = bookingsByUnit[base.id] || [];
    const serviceLog = (serviceByUnit[base.id] || []).slice().sort((a, b) => (a.date < b.date ? 1 : -1));

    const documents = documentsByUnit[base.id] || [];

    if (base.type === "reftech") {
      return { ...base, status: base.isOutOfService ? "service" : "auto", bookings, serviceLog, documents };
    }

    // Cabinet: at most one active (approved, started) booking is the
    // occupant - mirrors currentBooking()'s fixed predicate in App.jsx
    // (started, regardless of whether the end date has passed). If a clash
    // leaves more than one current, the earliest-ending wins, so an overdue
    // booking isn't masked by a newer one that's still running.
    const current = bookings
      .filter((b) => b.startDate <= todayISO)
      .sort((a, b) => (a.endDate < b.endDate ? -1 : a.endDate > b.endDate ? 1 : 0))[0] || null;
    let status, urgency = null;
    if (base.isOutOfService) {
      status = "service";
    } else if (current) {
      status = "occupied";
      const state = bookingDateState(current.startDate, current.endDate, today);
      urgency = state === "overdue" || state === "warning" ? state : null;
    } else {
      status = "free";
    }
    // `bookings` is kept here too (not just on reftech units) so a free
    // cabinet with a future-dated approved booking can still show it as
    // upcoming instead of looking identical to one with nothing booked.
    return { ...base, status, urgency, occupant: current, bookings, serviceLog, documents };
  });

  // photoDataUrl holds a raw storage path from mapUnitRow (units.photo_url)
  // until here - the bucket is private, so what the UI actually needs is a
  // signed URL. Same for each document's storage_path. Resolved in one
  // batch after the main fetch rather than during it, so a slow/failing
  // signed-url call can't hold up everything else.
  const urls = await trySignedUrls(units.flatMap((u) => [u.photoDataUrl, thumbPathOf(u.photoDataUrl), ...u.documents.map((d) => d.storagePath)]));
  const unitsWithFiles = units.map((u) => ({
    ...u,
    photoPath: u.photoDataUrl || null,
    photoDataUrl: urls[u.photoDataUrl] || null,
    // Small copy for Inventory tiles (missing for photos added before these
    // existed until ensurePhotoThumbs() makes one).
    photoThumbUrl: urls[thumbPathOf(u.photoDataUrl)] || null,
    documents: u.documents.map((d) => ({ ...d, url: urls[d.storagePath] || null })),
  }));

  const requests = reqRes.data.map(mapRequisitionRow);

  const categories = catsRes.map((c) => c.name);
  const categoryColors = {};
  const categoryIdByName = {};
  catsRes.forEach((c) => {
    categoryColors[c.name] = { bg: c.bg, ink: c.ink, border: c.border };
    categoryIdByName[c.name] = c.id;
  });

  const activityLog = activityLogRes.data.map((row) => ({
    id: row.id,
    type: row.type,
    title: row.title,
    subtitle: row.subtitle || "",
    unitId: row.unit_id,
    requisitionId: row.requisition_id,
    createdAt: row.created_at,
  }));

  const rooms = roomsRes.data.map((r) => ({ id: r.id, floor: r.floor, type: r.type, name: r.name, mapArea: r.map_area || null }));
  const manufacturers = manufacturersRes.data.map((m) => ({ id: m.id, name: m.name }));

  // Map room names, keyed "plan:code". Not fatal if missing - the map then
  // shows the plans' own names.
  if (mapNamesRes.error) console.error(mapNamesRes.error);
  const mapRoomNames = Object.fromEntries((mapNamesRes.data || []).map((r) => [`${r.plan}:${r.code}`, r.name]));

  return { units: unitsWithFiles, requests, categories, categoryColors, categoryIdByName, labUsageHistory, labGroups, activityLog, rooms, manufacturers, lightCycles, floors, mapRoomNames };
}

/* ---------------------------------------------------------------------- */
/* Storage (unit photos, requisition/unit documents)                      */
/* ---------------------------------------------------------------------- */

/* Replacing a photo uploads a new object under a fresh timestamped path
   (rather than overwriting the old one in place) then deletes the old
   object - this way a failed upload never leaves the unit's existing
   photo half-overwritten. */
export async function uploadUnitPhoto(unitId, file) {
  const { data: existing } = await supabase.from("units").select("photo_url").eq("id", unitId).single();
  const oldPath = existing?.photo_url || null;

  // Shrunk before upload: ~1600px (plenty for the full-size view, ~250 KB
  // instead of a phone's ~2.5 MB) plus a ~500px copy for Inventory tiles.
  // Paths are unique per upload, so browsers may cache them indefinitely.
  let main = file, thumb = null;
  try {
    main = await resizeImage(file, 1600, 0.82);
    thumb = await resizeImage(file, 500, 0.75);
  } catch (err) {
    console.error("Couldn't resize photo - uploading the original", err);
  }
  const ext = main !== file ? "jpg" : (file.name.includes(".") ? safeFileName(file.name.split(".").pop()) : "") || "jpg";
  const path = `photos/${unitId}/${Date.now()}.${ext}`;
  const opts = { upsert: true, cacheControl: "31536000", contentType: main.type || undefined };
  const { error: uploadError } = await supabase.storage.from(UNIT_FILES_BUCKET).upload(path, main, opts);
  if (uploadError) throw uploadError;
  if (thumb) await supabase.storage.from(UNIT_FILES_BUCKET).upload(thumbPathOf(path), thumb, { upsert: true, cacheControl: "31536000", contentType: "image/jpeg" });

  const { error } = await supabase.from("units").update({ photo_url: path }).eq("id", unitId);
  if (error) throw error;

  if (oldPath && oldPath !== path) {
    await supabase.storage.from(UNIT_FILES_BUCKET).remove([oldPath, thumbPathOf(oldPath)]);
  }
}

/* Makes the small tile copy for any photo that doesn't have one yet (photos
   uploaded before these existed): downloads the photo once, shrinks it in
   the browser and stores the copy next to it. Returns how many it made. */
export async function ensurePhotoThumbs(units) {
  let made = 0;
  for (const u of units) {
    if (!u.photoPath || !u.photoDataUrl || u.photoThumbUrl) continue;
    try {
      const res = await fetch(u.photoDataUrl);
      if (!res.ok) continue;
      const thumb = await resizeImage(await res.blob(), 500, 0.75);
      const { error } = await supabase.storage.from(UNIT_FILES_BUCKET).upload(thumbPathOf(u.photoPath), thumb, { upsert: true, cacheControl: "31536000", contentType: "image/jpeg" });
      if (!error) made++;
    } catch (err) {
      console.error("Couldn't make a tile photo for", u.id, err);
    }
  }
  return made;
}

/* Clears a unit's photo and deletes the stored file (the DB first, so a
   failed delete never leaves the unit pointing at a missing file). */
export async function removeUnitPhoto(unitId) {
  const { data: existing } = await supabase.from("units").select("photo_url").eq("id", unitId).single();
  const oldPath = existing?.photo_url || null;
  const { error } = await supabase.from("units").update({ photo_url: null }).eq("id", unitId);
  if (error) throw error;
  if (oldPath) await supabase.storage.from(UNIT_FILES_BUCKET).remove([oldPath, thumbPathOf(oldPath)]);
}

export async function addUnitDocument(unitId, file, name, type, addedByUserId) {
  const path = `documents/${unitId}/${Date.now()}-${safeFileName(file.name)}`;
  const { error: uploadError } = await supabase.storage.from(UNIT_FILES_BUCKET).upload(path, file, { upsert: true });
  if (uploadError) throw uploadError;
  const { error } = await supabase
    .from("documents")
    .insert({ unit_id: unitId, name, type, storage_path: path, added_by: addedByUserId });
  if (error) throw error;
}

/* Removes both the DB row and the underlying storage object - leaving an
   orphaned file in the bucket would be silently wasted storage with no way
   to find it again once its only reference (the row) is gone. */
export async function removeUnitDocument(docId) {
  const { data, error: selectError } = await supabase.from("documents").select("storage_path").eq("id", docId).single();
  if (selectError) throw selectError;
  const { error } = await supabase.from("documents").delete().eq("id", docId);
  if (error) throw error;
  if (data?.storage_path) {
    await supabase.storage.from(UNIT_FILES_BUCKET).remove([data.storage_path]);
  }
}

/* ---------------------------------------------------------------------- */
/* Writes                                                                  */
/* ---------------------------------------------------------------------- */

/* isNew inserts (so an ID that's already taken fails instead of silently
   overwriting that unit); otherwise updates the existing row. A changed ID
   (originalId -> data.id) is renamed by rename_unit(), which moves the
   unit's bookings, requisitions, maintenance and documents with it - after
   the other fields are saved, so if either step fails, saving again from
   the same form still works (the unit keeps its old ID until the rename). */
export async function saveUnit(data, { isNew = false, originalId = null } = {}) {
  const currentId = !isNew && originalId ? originalId : data.id;
  const row = {
    id: data.id,
    type: data.type,
    disciplines: data.disciplines || [],
    floor: data.floor,
    room: data.room,
    manufacturer: data.manufacturer,
    model: data.model,
    serial_number: nullIfEmpty(data.serialNumber),
    asset_number: nullIfEmpty(data.assetNumber),
    tscan_id: nullIfEmpty(data.tscanId),
    shelves: data.type === "cabinet" ? numOrNull(data.shelves) : null,
    lighting_type: data.lightingType,
    ballasts: data.ballasts,
    co2_control: !!data.co2Control,
    dimming_control: !!data.dimmingControl,
    install_date: nullIfEmpty(data.installDate),
    temp_min: data.tempRange[0],
    temp_max: data.tempRange[1],
    humidity_min: data.humidityRange[0],
    humidity_max: data.humidityRange[1],
    set_day_temp: numOrNull(data.settings?.dayTemp),
    set_night_temp: numOrNull(data.settings?.nightTemp),
    set_humidity: numOrNull(data.settings?.humidity),
    set_light_cycle: nullIfEmpty(data.settings?.lightCycle),
    set_light_intensity: numOrNull(data.settings?.lightIntensity),
    set_dawn_time: nullIfEmpty(data.settings?.dawnTime),
    set_dusk_time: nullIfEmpty(data.settings?.duskTime),
  };
  if (data.status !== undefined) row.is_out_of_service = data.status === "service";
  if (!isNew) delete row.id;
  const { error } = isNew
    ? await supabase.from("units").insert(row)
    : await supabase.from("units").update(row).eq("id", currentId);
  if (error) {
    if (isNew && error.code === "23505") throw new Error(`A unit with the ID "${data.id}" already exists.`);
    throw error;
  }
  if (currentId !== data.id) {
    const { error: renameError } = await supabase.rpc("rename_unit", { p_old: currentId, p_new: data.id });
    if (renameError) throw renameError;
  }
}

export async function updateUnitNotes(unitId, notes) {
  const { error } = await supabase.from("units").update({ notes: nullIfEmpty(notes) }).eq("id", unitId);
  if (error) throw error;
}

/* Marks bookings on a cabinet as approved to overlap - see the
   acknowledged_clash_booking_ids column comment for why it's specific
   bookings rather than a bare boolean. approve_unit_overlap() adds them to
   the ones already approved in one statement, so two admins doing this at
   once can't overwrite each other's. */
export async function acknowledgeClash(unitId, bookingIds) {
  const { error } = await supabase.rpc("approve_unit_overlap", { p_unit_id: unitId, p_booking_ids: bookingIds });
  if (error) throw error;
}

/* After a requisition is assigned to a cabinet already booked for its
   dates (two researchers sharing it): approve the overlap between its
   booking - made by the sync_booking_from_requisition trigger, and looked
   up by the function - and otherBookingIds. */
export async function markCabinetShared(unitId, requisitionId, otherBookingIds) {
  const { error } = await supabase.rpc("approve_unit_overlap", {
    p_unit_id: unitId, p_booking_ids: otherBookingIds, p_requisition_id: requisitionId,
  });
  if (error) throw error;
}

/* bookings/service_log/documents cascade-delete with the unit. requisitions
   referencing it via assigned_unit_id keep existing (ON DELETE SET NULL) -
   see supabase/schema.sql's requisitions table comment. The caller is
   responsible for checking the unit has no active booking first (the app
   blocks the delete with a message in that case rather than relying on a
   DB-level guard). */
export async function deleteUnit(unitId) {
  const { error } = await supabase.from("units").delete().eq("id", unitId);
  if (error) throw error;
}

/* Diffs the whole-array callback the UI already uses (ServiceLogEditor
   always calls onUpdate with the complete new log for a unit) against the
   last-fetched log, translating add/edit/remove into real INSERT/UPDATE/
   DELETE. New entries carry a client-generated `svc-<timestamp>` id that
   never matches a real row, which is exactly the "is this new" signal. */
export async function saveServiceLog(unitId, newLog, oldLog, categoryIdByName, createdByUserId) {
  const oldIds = new Set(oldLog.map((e) => e.id));
  const newIds = new Set(newLog.map((e) => e.id));
  const toDelete = oldLog.filter((e) => !newIds.has(e.id)).map((e) => e.id);

  const toInsert = [];
  const toUpdate = [];
  for (const e of newLog) {
    const row = {
      unit_id: unitId,
      category_id: categoryIdByName[e.category] || null,
      status: e.status,
      date: e.date,
      contractor: nullIfEmpty(e.engineer),
      notes: e.notes,
      cost: numOrNull(e.cost),
    };
    if (oldIds.has(e.id)) toUpdate.push({ id: e.id, ...row });
    else toInsert.push({ ...row, created_by: createdByUserId });
  }

  if (toDelete.length) {
    const { error } = await supabase.from("service_log").delete().in("id", toDelete);
    if (error) throw error;
  }
  if (toInsert.length) {
    const { error } = await supabase.from("service_log").insert(toInsert);
    if (error) throw error;
  }
  for (const u of toUpdate) {
    const { id, ...rest } = u;
    const { error } = await supabase.from("service_log").update(rest).eq("id", id);
    if (error) throw error;
  }
}

const NEXT_CATEGORY_COLOR_PALETTE = [
  { bg: "#F5F3FF", ink: "#6D28D9", border: "#DDD6FE" },
  { bg: "#EFF6FF", ink: "#1D4ED8", border: "#C7DDFB" },
  { bg: "#FEF9EC", ink: "#92400E", border: "#FBE7B8" },
  { bg: "#FDF2F2", ink: "#B23A34", border: "#F5D0CE" },
  { bg: "#ECFDF3", ink: "#15803D", border: "#BBF0CE" },
  { bg: "#FDF4FF", ink: "#A21CAF", border: "#F5D0FE" },
  { bg: "#F0FDFA", ink: "#0F766E", border: "#99F6E4" },
];

export async function addMaintenanceCategory(name, existingCount) {
  const color = NEXT_CATEGORY_COLOR_PALETTE[existingCount % NEXT_CATEGORY_COLOR_PALETTE.length];
  const { error } = await supabase
    .from("maintenance_categories")
    .insert({ name, bg_hex: color.bg, ink_hex: color.ink, border_hex: color.border });
  if (error) throw error;
}

export async function removeMaintenanceCategory(name) {
  const { error } = await supabase.from("maintenance_categories").delete().eq("name", name);
  if (error) throw error;
}

export async function addRoom(floor, type, name, mapArea = null) {
  const { data, error } = await supabase.from("rooms").insert({ floor, type, name, map_area: mapArea }).select("id").single();
  if (error) throw error;
  return data.id;
}

/* Floor maps: links a room in the list to a room on its floor's plan
   (src/lib/floorPlans.js), or unlinks it (null). */
export async function setRoomMapArea(id, mapArea) {
  const { error } = await supabase.from("rooms").update({ map_area: mapArea }).eq("id", id);
  if (error) throw error;
}

/* Moves a unit to another floor/room and/or spot on the floor plan (the Map
   page; x/y null = laid out automatically). The move_unit RPC also logs a
   move to another room in Recent activity. */
export async function moveUnit(unitId, floor, room, x = null, y = null) {
  const { error } = await supabase.rpc("move_unit", { p_unit_id: unitId, p_floor: floor, p_room: room, p_x: x, p_y: y });
  if (error) throw error;
}

/* Renames a room on a floor plan. "" = no word name (the map shows just its
   code); null = back to the plan's own name. */
export async function setMapRoomName(plan, code, name) {
  const { error } = name != null
    ? await supabase.from("map_room_names").upsert({ plan, code, name: name.trim(), updated_at: new Date().toISOString() })
    : await supabase.from("map_room_names").delete().eq("plan", plan).eq("code", code);
  if (error) throw error;
}

export async function removeRoom(id) {
  const { error } = await supabase.from("rooms").delete().eq("id", id);
  if (error) throw error;
}

/* Renames carry through to units: units.room / units.manufacturer are free
   text (not foreign keys), so units using the old name are updated too -
   for rooms, only units on the same floor and of the same type. The list
   row is renamed first, so a duplicate-name error stops before any unit
   is touched. */
export async function renameRoom(id, floor, type, oldName, newName) {
  const { error } = await supabase.from("rooms").update({ name: newName }).eq("id", id);
  if (error) throw error;
  const { error: unitsError } = await supabase.from("units").update({ room: newName })
    .eq("floor", floor).eq("type", type).eq("room", oldName);
  if (unitsError) throw unitsError;
}

export async function renameManufacturer(id, oldName, newName) {
  const { error } = await supabase.from("manufacturers").update({ name: newName }).eq("id", id);
  if (error) throw error;
  const { error: unitsError } = await supabase.from("units").update({ manufacturer: newName }).eq("manufacturer", oldName);
  if (unitsError) throw unitsError;
}

/* Floors (managed list). Public read - the anonymous request form offers a
   preferred floor. `code` is the fixed key units/rooms/requisitions store;
   renaming changes only `label`. A floor with units on it can't be removed
   (foreign key), and its rooms go with it. */
export async function listFloors() {
  const { data, error } = await supabase.from("floors").select("*").order("sort_order").order("label");
  if (error) throw error;
  return data.map((f) => ({ code: f.code, label: f.label, sortOrder: f.sort_order, mapPlan: f.map_plan || null }));
}
export async function addFloor(code, label, sortOrder) {
  const { error } = await supabase.from("floors").insert({ code, label, sort_order: sortOrder });
  if (error) throw error;
}
export async function renameFloor(code, label) {
  const { error } = await supabase.from("floors").update({ label }).eq("code", code);
  if (error) throw error;
}
export async function removeFloor(code) {
  const { error } = await supabase.from("floors").delete().eq("code", code);
  if (error) {
    if (error.code === "23503") throw new Error("This floor still has units on it - move or remove them first.");
    throw error;
  }
}

export async function addManufacturer(name) {
  const { error } = await supabase.from("manufacturers").insert({ name });
  if (error) throw error;
}

export async function removeManufacturer(id) {
  const { error } = await supabase.from("manufacturers").delete().eq("id", id);
  if (error) throw error;
}

/* Public-safe: unlike rooms, species_options has a public-select RLS policy
   (the picker it feeds appears on the anonymous request form, not just the
   admin side), so this is a plain select rather than an RPC. */
export async function listSpeciesOptions() {
  const { data, error } = await supabase.from("species_options").select("*").order("name");
  if (error) throw error;
  return data.map((r) => ({ id: r.id, discipline: r.discipline, name: r.name }));
}

export async function addSpeciesOption(discipline, name) {
  const { error } = await supabase.from("species_options").insert({ discipline, name });
  if (error) throw error;
}

export async function removeSpeciesOption(id) {
  const { error } = await supabase.from("species_options").delete().eq("id", id);
  if (error) throw error;
}

/* Renames carry through to requisitions/bookings of that discipline already
   listing the old name (see rename_species_option()). */
export async function renameSpeciesOption(id, name) {
  const { error } = await supabase.rpc("rename_species_option", { p_id: id, p_name: name });
  if (error) throw error;
}

/* Public read, like species_options - the request form offers this list. */
export async function listLightCycleOptions() {
  const { data, error } = await supabase.from("light_cycle_options").select("*").order("name");
  if (error) throw error;
  return data.map((r) => ({ id: r.id, name: r.name }));
}

export async function addLightCycleOption(name) {
  const { error } = await supabase.from("light_cycle_options").insert({ name });
  if (error) throw error;
}

/* Carries through to units, requisitions and bookings using the old name
   (see rename_light_cycle_option()). */
export async function renameLightCycleOption(id, name) {
  const { error } = await supabase.rpc("rename_light_cycle_option", { p_id: id, p_name: name });
  if (error) throw error;
}

export async function removeLightCycleOption(id) {
  const { error } = await supabase.from("light_cycle_options").delete().eq("id", id);
  if (error) throw error;
}

function requisitionFieldsToRow(payload) {
  return {
    researcher_name: payload.researcher,
    email: payload.email,
    role: nullIfEmpty(payload.role),
    emergency_number: nullIfEmpty(payload.emergencyNumber),
    // RequestSpacePage always resolves and supplies labGroupId directly
    // (it can't rely on the admin-only labGroupCache - an anonymous
    // submitter never populates it). RequisitionEditForm's admin edit path
    // still only knows the lab group's name, so falls back to the cache,
    // which IS populated for any session that can reach that form.
    lab_group_id: payload.labGroupId ?? labGroupCache.idByName[payload.labGroup] ?? null,
    pi_name: nullIfEmpty(payload.pi),
    unit_type: payload.unitType,
    discipline: payload.discipline,
    species: payload.species || [],
    containment_level: nullIfEmpty(payload.containmentLevel),
    space_description: nullIfEmpty(payload.spaceDescription),
    project_title: payload.projectTitle,
    project_desc: nullIfEmpty(payload.projectDesc),
    set_temp: numOrNull(payload.setTemp),
    night_temp: numOrNull(payload.nightTemp),
    set_humidity: numOrNull(payload.setHumidity),
    light_cycle: nullIfEmpty(payload.lightCycle),
    dawn_time: nullIfEmpty(payload.dawnTime),
    dusk_time: nullIfEmpty(payload.duskTime),
    pest_consent: !!payload.pestConsent,
    invertebrate_welfare_ack: !!payload.invertebrateWelfareAck,
    dimming_required: !!payload.dimmingRequired,
    safety_compliance: !!payload.safetyCompliance,
    preferred_floor: nullIfEmpty(payload.preferredFloor),
    start_date: payload.startDate,
    end_date: payload.endDate,
    hazard_notes: nullIfEmpty(payload.hazardNotes),
    notes: nullIfEmpty(payload.notes),
  };
}

export async function submitRequisition(payload, researcherId) {
  const row = { ...requisitionFieldsToRow(payload), researcher_id: researcherId || null, status: "pending" };
  const { error } = await supabase.from("requisitions").insert(row);
  if (error) throw error;
}

/* A requisition's booking is a denormalized snapshot of it (occupancy, the
   timeline and the unit tiles read bookings). It's kept in sync by the
   sync_booking_from_requisition() trigger whenever an approved requisition
   is written - so approving, editing and moving a requisition below are
   each one write, and the booking can't be left half-updated. */
export async function editRequisition(reqId, updates) {
  const { error } = await supabase.from("requisitions").update(requisitionFieldsToRow(updates)).eq("id", reqId);
  if (error) throw error;
}

/* Deliberately separate from requisitionFieldsToRow/editRequisition - this
   is the only code path that ever writes admin_notes, so the anonymous
   Request Space submission path can never include it (there's no shared
   column list for a crafted request to piggyback on). */
export async function updateAdminNotes(reqId, adminNotes) {
  const { error } = await supabase.from("requisitions").update({ admin_notes: nullIfEmpty(adminNotes) }).eq("id", reqId);
  if (error) throw error;
}

/* Matches the prototype's amend behaviour: editing an existing requisition
   through the Request Space wizard also kicks it back to pending review. */
export async function amendRequisition(reqId, payload) {
  const row = {
    ...requisitionFieldsToRow(payload),
    status: "pending",
    decided_date: null,
    decided_by: null,
    submitted_date: new Date().toISOString(),
  };
  const { error } = await supabase.from("requisitions").update(row).eq("id", reqId);
  if (error) throw error;
}

/* Approving sets the unit; the trigger creates the booking (or, for an
   amended requisition that was already approved, updates its existing one).
   Declining an amendment to an approved requisition restores the approved
   version via decline_amendment() instead. */
export async function decideRequisition(req, decision, unitId, decidedByUserId) {
  if (decision === "declined" && req.amendedPrevious?.status === "approved") {
    const { error } = await supabase.rpc("decline_amendment", { p_requisition_id: req.id });
    if (error) throw error;
    return;
  }
  const approved = decision === "approved" && unitId;
  const { error } = await supabase
    .from("requisitions")
    .update({
      status: approved ? "approved" : "declined",
      assigned_unit_id: approved ? unitId : null,
      decided_date: new Date().toISOString(),
      decided_by: decidedByUserId,
    })
    .eq("id", req.id);
  if (error) throw error;
}

/* Moves an approved requisition to a different unit (e.g. the original
   cabinet has to go out of service); its booking follows via the trigger. */
export async function reassignRequisitionUnit(reqId, newUnitId) {
  const { error } = await supabase.from("requisitions").update({ assigned_unit_id: newUnitId }).eq("id", reqId);
  if (error) throw error;
}

/* Does NOT delete the booking row - completing a requisition is what makes
   its booking stop counting as active occupancy (fetchAdminData only pulls
   bookings from status='approved' requisitions). The row stays as history. */
export async function completeRequisition(reqId, completedByUserId) {
  const { error } = await supabase
    .from("requisitions")
    .update({ status: "completed", completed_date: new Date().toISOString(), completed_by: completedByUserId })
    .eq("id", reqId);
  if (error) throw error;
}

/* Undoes completeRequisition - for an accidental "Complete" click. No
   booking needs recreating: completing never deleted it, only the
   requisition's status controlled whether it counted as active (see the
   bookings fetch above), so flipping status back is sufficient. */
export async function revertRequisitionToActive(reqId) {
  const { error } = await supabase
    .from("requisitions")
    .update({ status: "approved", completed_date: null, completed_by: null })
    .eq("id", reqId);
  if (error) throw error;
}

/* bookings.requisition_id is ON DELETE CASCADE, so this also removes the
   requisition's booking (if any) - unlike deleting a unit or PI, there's
   nothing left for that booking to be a record of once its requisition is
   gone. */
export async function deleteRequisition(reqId) {
  const { error } = await supabase.from("requisitions").delete().eq("id", reqId);
  if (error) throw error;
}

/* ---------------------------------------------------------------------- */
/* Full backup (Dashboard button) - see src/lib/backup.js                 */
/* ---------------------------------------------------------------------- */

/* Everything the backup workbook needs, read fresh and unfiltered (not
   from what's on screen). Raw rows - backup.js turns them into readable
   columns. */
export async function fetchBackupData() {
  const [units, requisitions, bookings, serviceLog, profiles, labGroups] = await Promise.all([
    supabase.from("units").select("*").order("id"),
    supabase.from("requisitions").select("*").order("code"),
    supabase.from("bookings").select("*, requisitions(status, code)"),
    supabase.from("service_log").select("*, maintenance_categories(name)").order("date", { ascending: false }),
    supabase.from("profiles").select("id, full_name"),
    supabase.from("lab_groups").select("id, name, pi_name"),
  ]);
  for (const res of [units, requisitions, bookings, serviceLog, profiles, labGroups]) {
    if (res.error) throw res.error;
  }
  return {
    units: units.data, requisitions: requisitions.data, bookings: bookings.data,
    serviceLog: serviceLog.data, profiles: profiles.data, labGroups: labGroups.data,
  };
}

/* Notes that the signed-in person has the app open, for the "last active"
   dates owners see on the Settings page. Only ever stamps the caller's own row. */
export async function touchLastSeen() {
  const { error } = await supabase.rpc("touch_last_seen");
  if (error) throw error;
}

/* The shared "Last full backup" date - the newest backup_log row. */
export async function fetchLastBackup() {
  const { data, error } = await supabase.from("backup_log").select("created_at, created_by").order("created_at", { ascending: false }).limit(1);
  if (error) throw error;
  return data[0] ? { at: data[0].created_at } : null;
}

export async function recordBackup(userId) {
  const { error } = await supabase.from("backup_log").insert({ created_by: userId });
  if (error) throw error;
}

/* ---------------------------------------------------------------------- */
/* Users (Settings page)                                                  */
/* ---------------------------------------------------------------------- */

/* Creating/removing logins needs the service-role key, so it goes through
   the manage-users Edge Function, which checks the caller is an owner
   (listing is open to any admin). Each call returns the updated user list. */
async function manageUsers(body) {
  const { data, error } = await supabase.functions.invoke("manage-users", { body });
  if (error) {
    // The function's own message ("Only owners can...") is in the response body.
    let message = error.message;
    try {
      const payload = await error.context.json();
      if (payload?.error) message = payload.error;
    } catch { /* not JSON - keep the generic message */ }
    throw new Error(message);
  }
  return data.users;
}

export const listUsers = () => manageUsers({ action: "list" });
export const createUser = ({ fullName, email, role, password }) => manageUsers({ action: "create", fullName, email, role, password });
export const setUserRole = (userId, role) => manageUsers({ action: "setRole", userId, role });
export const resetUserPassword = (userId, password) => manageUsers({ action: "resetPassword", userId, password });
export const removeUser = (userId) => manageUsers({ action: "remove", userId });

/* The signed-in user's own account. full_name is one of the two profile
   columns users may update themselves (see the profiles grants). */
export async function updateOwnName(userId, fullName) {
  const { error } = await supabase.from("profiles").update({ full_name: fullName }).eq("id", userId);
  if (error) throw error;
}

/* "Forgot password?" on the sign-in form: Supabase emails a link back to
   this site, which opens SetNewPasswordScreen. It says nothing about
   whether the address has an account. The site's address must be in the
   Supabase project's Auth -> URL Configuration redirect list. */
export async function sendPasswordReset(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
  if (error) throw error;
}

export async function changeOwnPassword(password) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}

/* The signed-in admin's email preferences (notification_preferences). No
   row means the defaults - every email, every research area - which is
   also what's returned here, so the form always shows the real state. */
export const DEFAULT_NOTIFICATION_PREFS = {
  newRequisition: true, amendedRequisition: true, endDateReminder: true, disciplineScope: "all",
};

export async function fetchOwnNotificationPrefs(userId) {
  const { data, error } = await supabase.from("notification_preferences")
    .select("notify_new_requisition, notify_amended_requisition, notify_end_date_reminder, discipline_scope")
    .eq("admin_id", userId).maybeSingle();
  if (error) throw error;
  if (!data) return { ...DEFAULT_NOTIFICATION_PREFS };
  return {
    newRequisition: data.notify_new_requisition,
    amendedRequisition: data.notify_amended_requisition,
    endDateReminder: data.notify_end_date_reminder,
    disciplineScope: data.discipline_scope,
  };
}

export async function saveOwnNotificationPrefs(userId, prefs) {
  const { error } = await supabase.from("notification_preferences").upsert({
    admin_id: userId,
    notify_new_requisition: !!prefs.newRequisition,
    notify_amended_requisition: !!prefs.amendedRequisition,
    notify_end_date_reminder: !!prefs.endDateReminder,
    discipline_scope: prefs.disciplineScope,
  });
  if (error) throw error;
}
