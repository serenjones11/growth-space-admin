import { useState, useMemo, useRef, useEffect, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import {
  LayoutDashboard,
  Boxes,
  ClipboardList,
  LogOut,
  Search,
  PlusCircle,
  Pencil,
  Download,
  Check,
  Moon,
  Droplets,
  Wrench,
  Sun,
  CalendarClock,
  CheckCircle2,
  XCircle,
  Leaf,
  DoorOpen,
  X,
  Maximize2,
  Minimize2,
  ArrowUpRight,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ShieldAlert,
  AlertTriangle,
  Clock,
  History,
  MapPin,
  Save,
  PackagePlus,
  PackageMinus,
  UserPlus,
  UserMinus,
  FileText,
  Trash2,
  CalendarPlus,
  Refrigerator,
  Calendar,
  Menu,
  Settings,
  Eye,
  EyeOff,
  Camera,
  LayoutList,
  ImageIcon,
  RotateCw,
  Map as MapIcon,
  GripVertical,
  Move,
} from "lucide-react";
import { supabase } from "./lib/supabaseClient";
import { useSession } from "./lib/useSession";
import * as api from "./lib/api";
import { downloadFullBackup } from "./lib/backup";
import { PLANS, CHIP_H, MAX_ZOOM, UNIT_SIZE, areaTitle, clampToRoom, clampView, defaultRoomName, isDroppable, roomAt, spotInRoom, unitGrid, viewAround, zoomView } from "./lib/floorPlans";
import { downloadUsagePdf, summariseUsage } from "./lib/usageReport";
import { addDays, bookingDateState, daysUntil as daysFrom, earliestFreeStart, fmtGB, localISODate, rangesOverlap, today } from "./lib/dates";

/* ---------------------------------------------------------------------- */
/* Design tokens - dark sidebar / light workspace, warm-green readouts     */
/* ---------------------------------------------------------------------- */
const TOKENS = `
  :root {
    --bg: #F3F5F4;
    --surface: #FFFFFF;
    --surface-soft: #F1F5F3;
    --border: #E3E8E5;
    --ink: #16211D;
    --ink-soft: #5C6D65;
    --ink-faint: #93A29B;

    /* Same hue as Heather Whitney's line on the space-usage graph
       (OKABE_ITO[2], #009E73 - she's index 2 once lab groups are sorted
       by PI name). --accent uses that exact hex; --accent-dark is a
       darker step of the same hue, used for text links, icons, and other
       small accents that need to read against light backgrounds. */
    --accent: #009E73;
    --accent-dark: #007A5A;
    /* Solid button green - its own token (rather than reusing --accent-dark)
       so it can stay close to the brand green #61BC84 without also
       recoloring the text links/icons that share --accent-dark. Darkened
       just enough off #61BC84 for white button text to stay legible. */
    --btn-accent: #52A070;
    --accent-soft: #E1F7F0;
    --accent-ink: #053D2C;
    /* Was a green gradient - now the one solid button green everywhere. */
    --gradient: var(--btn-accent);

    --free: #2F8F5B;
    --free-soft: #E7F2EA;
    --occupied: #2E8BC9;
    --occupied-soft: #E4EDF6;
    --warning: #C77700;
    --warning-soft: #FBEDDD;
    --overdue: #D7263D;
    --overdue-soft: #FAE4E2;
    --service: #75786F;
    --service-soft: #ECEAE4;

    --sidebar-bg: #0E1A16;
    --sidebar-hover: rgba(255,255,255,0.06);
    --sidebar-active: #163826;
    --sidebar-text: #93A79E;
    --sidebar-text-dim: #5C6D65;

    --chip-bg: #0F1D18;
    --chip-label: #ABC0B5;
    --chip-temp: #4ADE80;
    --chip-rh: #60A5FA;
    --chip-cycle: #FBBF24;

    --tag-plant-bg: #ECFDF3; --tag-plant-ink: #15803D; --tag-plant-border: #BBF0CE;
    --tag-insect-bg: #FEF9EC; --tag-insect-ink: #92400E; --tag-insect-border: #FBE7B8;
    --tag-co2-bg: #EFF6FF; --tag-co2-ink: #1D4ED8; --tag-co2-border: #C7DDFB;
    --tag-dim-bg: #F5F3FF; --tag-dim-ink: #6D28D9; --tag-dim-border: #DDD6FE;
    --tag-neutral-bg: #F1F5F3; --tag-neutral-ink: #475569; --tag-neutral-border: #E2E8F0;

    --room-bg: #EFF6F2; --room-ink: #2B4A3A; --room-border: #D3E6DA;
  }
  .gc-app { font-family: 'Inter', sans-serif; background: var(--bg); color: var(--ink); }
  .gc-display { font-family: 'Plus Jakarta Sans', sans-serif; }
  .gc-mono { font-family: 'IBM Plex Mono', monospace; }
  .gc-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
  .gc-scroll::-webkit-scrollbar-thumb { background: var(--border); border-radius: 4px; }
  .gc-card { background: var(--surface); border: 1px solid var(--border); border-radius: 18px; }
  .gc-input {
    width: 100%; border: 1px solid var(--border); border-radius: 10px;
    padding: 9px 11px; font-size: 14px; background: var(--surface); outline: none;
    transition: border-color 0.15s, box-shadow 0.15s;
  }
  .gc-input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
  /* Every native <select> gets the same chevron the custom dropdown
     buttons (species picker, date picker, etc.) use, instead of each
     browser's own default arrow - one visual language for "this opens a
     list of options" everywhere on the form. */
  @media (max-width: 639px) { .gc-input { font-size: 16px; } }
  select.gc-input {
    appearance: none; -webkit-appearance: none; cursor: pointer;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%235C6D65' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
    background-repeat: no-repeat; background-position: right 10px center; background-size: 14px;
    padding-right: 32px;
  }
  /* Modern slider: thin two-tone track (filled portion painted by
     --gc-slider-fill, set inline per-instance) with a larger bordered
     thumb, in place of the browser's default thin grey scrubber.
     --gc-slider-color overrides the accent green per instance. */
  .gc-slider {
    -webkit-appearance: none; appearance: none; width: 100%; height: 6px; border-radius: 999px;
    background: linear-gradient(to right, var(--gc-slider-color, var(--accent)) 0%, var(--gc-slider-color, var(--accent)) var(--gc-slider-fill, 0%), var(--border) var(--gc-slider-fill, 0%), var(--border) 100%);
    outline: none; cursor: pointer;
  }
  .gc-slider::-webkit-slider-thumb {
    -webkit-appearance: none; width: 20px; height: 20px; border-radius: 50%;
    background: var(--surface); border: 3px solid var(--gc-slider-color, var(--accent)); box-shadow: 0 2px 6px rgba(22,33,29,0.25);
    cursor: pointer; transition: transform 0.12s;
  }
  .gc-slider::-webkit-slider-thumb:hover { transform: scale(1.12); }
  .gc-slider::-moz-range-track { height: 6px; border-radius: 999px; background: var(--border); }
  .gc-slider::-moz-range-progress { height: 6px; border-radius: 999px; background: var(--gc-slider-color, var(--accent)); }
  .gc-slider::-moz-range-thumb {
    width: 20px; height: 20px; border-radius: 50%; background: var(--surface); border: 3px solid var(--gc-slider-color, var(--accent));
    box-shadow: 0 2px 6px rgba(22,33,29,0.25); cursor: pointer; transition: transform 0.12s;
  }
  .gc-slider::-moz-range-thumb:hover { transform: scale(1.12); }
  .gc-clickable { cursor: pointer; transition: transform 0.12s ease, box-shadow 0.12s ease; }
  .gc-clickable:hover { transform: translateY(-2px); box-shadow: 0 10px 24px -14px rgba(22,33,29,0.16); }
  .gc-readout { background: var(--chip-bg); border-radius: 10px; padding: 9px 4px; text-align: center; }
  .gc-readout .lbl { color: var(--chip-label); font-size: 9px; font-weight: 700; letter-spacing: 0.07em; }
  .gc-readout .val { font-family: 'Plus Jakarta Sans', sans-serif; font-weight: 800; font-size: 16px; margin-top: 3px; }
  .gc-tag { font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px; border: 1px solid transparent; display: inline-flex; align-items: center; gap: 4px; }
`;

/* Live lab-group list, replacing the old hardcoded seed-data snapshot.
   Populated by applyLabGroups() from GrowthCabinetApp's data-loading effect
   (ALL lab groups - verified and pending - so a self-registered PI's
   requisitions/bookings still display correctly everywhere an admin looks,
   not just once approved). Every existing LAB_GROUPS/PI_BY_LAB/piDisplay()
   call site below needs no changes - they keep reading these same module
   bindings, just now backed by live data instead of a hardcoded snapshot.
   The anonymous Request Space form never reads these - its PI picker uses
   api.listLabGroups() directly (verified-only, RLS-safe for anon). */
let LAB_GROUPS = [];
let PI_BY_LAB = {};
function piDisplay(labGroup) { return `PI: ${PI_BY_LAB[labGroup] || labGroup}`; }
function applyLabGroups(rows) {
  LAB_GROUPS = rows.map((g) => g.name);
  PI_BY_LAB = Object.fromEntries(rows.map((g) => [g.name, g.piName]));
}
/* Insect Sciences icon: a cockroach, drawn to sit with the lucide set (same
   props: size, color, strokeWidth). Bold and simple so it stays recognisable
   at the 11-14px it's mostly shown at. */
function Cockroach({ size = 24, color = "currentColor", strokeWidth = 2, ...rest }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color}
      strokeWidth={strokeWidth * 0.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      <ellipse cx="12" cy="13.4" rx="4.1" ry="8.3" />
      <path d="M9.6 6.7h4.8" />
      <path d="M8.2 10Q12 13.4 15.8 10" />
      <path d="M12 11.7v9.9" />
      <path d="M10.2 5.4C9.2 3.2 7.7 2 5.9 1.5" />
      <path d="M13.8 5.4c1-2.2 2.5-3.4 4.3-3.9" />
      <path d="M5.6 6.6l2 2.7h.6" />
      <path d="M18.4 6.6l-2 2.7h-.6" />
      <path d="M7.9 11.6H5.5l-2 3.3" />
      <path d="M16.1 11.6h2.4l2 3.3" />
      <path d="M8.1 15.6 5.6 17l.3 4" />
      <path d="M15.9 15.6l2.5 1.4-.3 4" />
    </svg>
  );
}

/* The GrowSpace app icon (space grid: a 3x3 grid of spaces, the top-right one
   booked by a leaf) - same artwork as public/favicon.svg and the install icons. */
function AppLogo({ size = 40, ring = false }) {
  const cells = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) if (!(r === 0 && c === 2))
    cells.push(<rect key={`${r}${c}`} x={17 + c * 23} y={17 + r * 23} width="18" height="18" rx="5" fill={(r + c) % 2 ? "#2F6E4F" : "#52A070"} />);
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" className="flex-shrink-0 block"
      style={{ borderRadius: size * 0.22, boxShadow: ring ? "inset 0 0 0 1px rgba(255,255,255,0.14), 0 0 0 1px rgba(255,255,255,0.10)" : undefined }}>
      <rect width="100" height="100" rx="22" fill="#0E1A16" />
      {cells}
      <path d="M63 37C63 25 70 18 83 17C83 29 76 36 63 37Z" fill="#3FCF9B" />
    </svg>
  );
}

const DISCIPLINE_META = {
  plant: { label: "Plant Sciences", icon: Leaf, color: "#2F8F5B" },
  insect: { label: "Insect Sciences", icon: Cockroach, color: "#A6763F" },
};
/* A unit's research area label (units.disciplines) <-> the add/edit form's
   single dropdown, where "both" covers a shared reftech room. */
const UNIT_AREA_OPTIONS = [
  { value: "", label: "Not set", disciplines: [] },
  { value: "plant", label: "Plant Sciences", disciplines: ["plant"] },
  { value: "insect", label: "Insect Sciences", disciplines: ["insect"] },
  { value: "both", label: "Plant & Insect Sciences", disciplines: ["plant", "insect"] },
];
function unitAreaValue(disciplines = []) {
  const has = (d) => disciplines.includes(d);
  return has("plant") && has("insect") ? "both" : has("plant") ? "plant" : has("insect") ? "insect" : "";
}

// Spelt exactly as the seeded light_cycle_options rows, so a form filled in
// before the live list arrives still saves a value that's on the list.
const LIGHT_CYCLES = ["8/16h (L/D)", "12/12h (L/D)", "16/8h (L/D)", "24h dark", "Continuous light"];
// The admin-managed light cycle list (light_cycle_options), refreshed with
// the admin data on every reload; LIGHT_CYCLES is only the fallback until
// it loads. The public request form fetches its own copy.
let LIGHT_CYCLE_NAMES = LIGHT_CYCLES;
const isSet = (v) => v !== null && v !== undefined && v !== "";
// Day temp (stored as set_temp), night temp and humidity are each optional
// (always for reftech rooms), so any can be null. Shows only what was
// actually specified, or "Not specified".
function fmtTemps(dayTemp, nightTemp) {
  const parts = [isSet(dayTemp) ? `${dayTemp}°C day` : null, isSet(nightTemp) ? `${nightTemp}°C night` : null].filter(Boolean);
  return parts.length ? parts.join(" / ") : "Not specified";
}
// Unit tile TEMP readout: "20°C / 18°C" (day / night), or whichever one
// was given.
/* "HH:MM" -> fraction of the day (0-1), for the tile's day bar. */
function dayFraction(hhmm) {
  const [h, m] = String(hhmm).split(":").map(Number);
  return (h * 60 + (m || 0)) / 1440;
}
function fmtDawnDusk(dawn, dusk) {
  const parts = [dawn ? `Dawn ${dawn}` : null, dusk ? `Dusk ${dusk}` : null].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Not specified";
}
const LIGHTING_TYPES = ["LED", "Fluorescent", "LED + Fluorescent"];
const ROLES = ["PhD Student", "Postdoc", "Technician", "Masters Student", "PI / Academic Staff"];
const CONTAINMENT_LEVELS = ["Wild-Type", "GMO", "DEFRA"];

/* Floors - a managed list (floors table), loaded into these by applyFloors()
   before anything renders with them. Defaults until the first load. Units,
   rooms and requisitions store the floor's fixed `code`; FLOOR_LABEL gives
   its current name. */
let FLOORS = ["LG", "L1", "L2A", "L2B", "L3"];
let FLOOR_LABEL = { LG: "LG", L1: "Level 1", L2A: "Level 2a", L2B: "Level 2b", L3: "Level 3" };
let FLOOR_ROWS = FLOORS.map((code, i) => ({ code, label: FLOOR_LABEL[code], sortOrder: i }));
function applyFloors(rows) {
  if (!rows || !rows.length) return;
  FLOOR_ROWS = rows;
  FLOORS = rows.map((f) => f.code);
  FLOOR_LABEL = Object.fromEntries(rows.map((f) => [f.code, f.label]));
}

/* Strips everything but letters/digits and lowercases - lets a search
   match regardless of hyphens/spaces/case ("GC01" finds "GC-01"). */
function normalizeSearch(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
/* Today's local date at UTC midnight - the same form `new Date("YYYY-MM-DD")`
   gives booking dates, so they compare exactly (see src/lib/dates.js).
   Reassigned by refreshToday() when the date rolls over, so a tab left open
   overnight doesn't keep showing yesterday's statuses. */
let TODAY = today();
function refreshToday() {
  const next = today();
  if (next.getTime() === TODAY.getTime()) return false;
  TODAY = next;
  return true;
}
/* The approved bookings a cabinet already has across a date window - who a
   requisition assigned to it would share it with. Reftech rooms are
   multi-occupancy by design, so they never have any.
   ownRequisitionId: an amended, already-approved requisition still holds
   its own booking - that booking mustn't count against its own unit. */
function cabinetSharers(unit, startDate, endDate, ownRequisitionId = null) {
  if (unit.type === "reftech") return [];
  return (unit.bookings || []).filter((b) =>
    (!ownRequisitionId || b.requisitionId !== ownRequisitionId) && rangesOverlap(b.startDate, b.endDate, startDate, endDate));
}
function sharersText(sharers) {
  return sharers.map((b) => `${b.researcher} until ${fmtGB(b.endDate)}`).join(", ");
}
/* Units a requisition can be assigned to: right type, not out of service.
   Cabinets already booked for those dates are still offered (two
   researchers can share one) but listed separately as `shared`. */
function assignableUnits(units, req, excludeId = null) {
  const candidates = units.filter((u) => u.type === req.unitType && u.status !== "service" && u.id !== excludeId);
  const free = [], shared = [];
  candidates.forEach((u) => {
    const sharers = cabinetSharers(u, req.startDate, req.endDate, req.id);
    if (sharers.length) shared.push({ unit: u, sharers }); else free.push(u);
  });
  return { free, shared };
}
/* <option>s for a unit picker: free units, then cabinets that would be
   shared. freeSuffix(unit) adds a note to a free unit's label. */
function UnitOptions({ choices, freeSuffix = () => "" }) {
  return (
    <>
      {choices.free.map((u) => <option key={u.id} value={u.id}>{u.id} - {FLOOR_LABEL[u.floor]}, {u.room}{freeSuffix(u)}</option>)}
      {choices.shared.length > 0 && (
        <optgroup label="Already booked for these dates - would be shared">
          {choices.shared.map(({ unit: u, sharers }) => (
            <option key={u.id} value={u.id}>{u.id} - {FLOOR_LABEL[u.floor]}, {u.room} (with {sharersText(sharers)})</option>
          ))}
        </optgroup>
      )}
    </>
  );
}
/* When no unit is free for a requisition's whole requested window: the
   cabinets that free up soonest for a stay of the same length, earliest
   first - so the admin can suggest new dates instead of sharing. */
function nextAvailableUnits(units, req, limit = 3) {
  const length = daysFrom(req.endDate, new Date(req.startDate));
  return units
    .filter((u) => u.type === req.unitType && u.status !== "service")
    .map((u) => {
      const ranges = (u.bookings || []).filter((b) => b.requisitionId !== req.id);
      const start = earliestFreeStart(ranges, req.startDate, req.endDate);
      return { unit: u, start, end: addDays(start, length) };
    })
    .sort((a, b) => a.start.localeCompare(b.start) || a.unit.id.localeCompare(b.unit.id, undefined, { numeric: true }))
    .slice(0, limit);
}
function NextAvailableNotice({ units, req, choices }) {
  if (choices.free.length > 0) return null;
  const next = nextAvailableUnits(units, req);
  if (!next.length) return null;
  return (
    <div className="text-[11.5px] rounded-lg px-2.5 py-2" style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--ink)" }}>
      <div className="font-semibold mb-1">No unit is free for the whole of {fmtGB(req.startDate)} → {fmtGB(req.endDate)}. Next available for the same length:</div>
      <ul className="space-y-0.5">
        {next.map(({ unit, start, end }) => (
          <li key={unit.id}><span className="font-bold">{unit.id}</span> - {FLOOR_LABEL[unit.floor]}, {unit.room}: {fmtGB(start)} → {fmtGB(end)}</li>
        ))}
      </ul>
      <div className="mt-1" style={{ color: "var(--ink-soft)" }}>Change the dates with Edit details, or share a cabinet below.</div>
    </div>
  );
}
/* Shown under a unit picker when the chosen cabinet would be shared. */
function ShareNotice({ choices, unitId }) {
  const entry = choices.shared.find((s) => s.unit.id === unitId);
  if (!entry) return null;
  return (
    <p className="text-[11.5px] rounded-lg px-2.5 py-2" style={{ background: "var(--warning-soft)", color: "var(--ink)" }}>
      {unitId} is already booked for these dates by {entry.sharers.map((b) => `${b.researcher} (${fmtGB(b.startDate)} → ${fmtGB(b.endDate)})`).join(" and ")}. Assigning it here means sharing the cabinet.
    </p>
  );
}
/* Find the requisition index matching a booking/occupant record, so timeline & drawer bookings can link back */
function findRequisitionIndex(requests, o) {
  if (!o) return null;
  // Match by the real FK when we have it (every booking created via
  // decideRequisition carries one) - matching by researcher+dates instead
  // breaks the moment an admin edits a requisition's dates after
  // approval, since the booking's denormalized dates no longer line up
  // with the requisition's current ones.
  if (o.requisitionId) {
    const idx = requests.findIndex((r) => r.id === o.requisitionId);
    return idx === -1 ? null : idx;
  }
  const idx = requests.findIndex((r) => r.researcher === o.researcher && r.startDate === o.startDate && r.endDate === o.endDate);
  return idx === -1 ? null : idx;
}
/* A researcher's amendment awaiting review, as opposed to a brand-new
   requisition (see 20261010150000_requisition_amendments.sql). */
function isPendingAmendment(r) {
  return r.status === "pending" && !!r.amendedAt && !!r.amendedPrevious;
}
/* "New" / "Amended <date>" tag for a requisition awaiting review. */
function ReviewKindTag({ req }) {
  if (req.status !== "pending") return null;
  const amended = isPendingAmendment(req);
  return (
    <span className="text-[10.5px] font-bold uppercase tracking-wide rounded px-1.5 py-0.5 flex-shrink-0" style={amended ? { background: "var(--overdue-soft)", color: "var(--overdue)" } : { background: "var(--accent-soft)", color: "var(--accent-ink)" }}>
      {amended ? `Amended ${fmtGB(req.amendedAt.slice(0, 10))}` : "New"}
    </span>
  );
}

/* Shown above Approve/Decline for an amendment to an already-approved
   requisition, whose original booking stays in place during review. */
function AmendedApprovalNote({ req }) {
  if (!(req.status === "pending" && req.amendedPrevious?.status === "approved")) return null;
  return (
    <p className="text-[11.5px]" style={{ color: "var(--ink-soft)" }}>
      Already approved{req.assignedUnitId ? ` on ${req.assignedUnitId}` : ""} - approving updates that booking; declining keeps the original approved version.
    </p>
  );
}

/* Which Requisitions-page tab a given requisition belongs on. "Active" covers anything not yet
   closed out - still awaiting review, or approved and ongoing. "Completed" is anything closed:
   declined outright, or manually confirmed finished by an admin. */
function requisitionTab(status) {
  return status === "pending" || status === "approved" ? "pending" : "completed";
}
/* Only closed requisitions (the Completed tab) can be deleted, so an active
   one can't be deleted by a slip meant for "Mark as completed". */
function canDeleteRequisition(req) {
  return requisitionTab(req.status) === "completed";
}

/* Maintenance category pills are all the same neutral grey. */
const CATEGORY_GREY = { bg: "#F1F5F3", ink: "#5C6D65", border: "#E3E8E5" };
const DOCUMENT_TYPES = ["Manual", "Certificate", "Risk Assessment"];

/* ---------------------------------------------------------------------- */
/* Status helpers - unify cabinet (single occupant) & reftech (bookings)  */
/* ---------------------------------------------------------------------- */
function daysUntil(dateStr) { return daysFrom(dateStr, TODAY); }

/* For reftech rooms: a booking counts as "current" once it's started,
   regardless of whether its end date has passed - it only stops being
   current when its requisition is completed (which is enforced upstream,
   in src/lib/api.js's fetchAdminData: unit.bookings only ever contains
   bookings from status='approved' requisitions). This is what lets a
   lapsed-but-uncompleted booking show up as overdue instead of the room
   silently reading as free - see supabase/schema.sql's design note 5.
   When several are current, the earliest-ending one wins, so an overdue
   booking can't be hidden behind a newer one that's still running. */
function currentBooking(unit) {
  if (unit.type !== "reftech") return null;
  return currentBookingsList(unit).sort((a, b) => new Date(a.endDate) - new Date(b.endDate))[0] || null;
}
function upcomingBookings(unit) {
  if (!unit.bookings) return [];
  return unit.bookings.filter((b) => new Date(b.startDate) > TODAY).sort((a, b) => new Date(a.startDate) - new Date(b.startDate));
}
function unitOccupant(unit) {
  return unit.type === "cabinet" ? unit.occupant : currentBooking(unit);
}
/* Every currently-active booking on a unit, not just the first. A cabinet
   is meant to only ever have one (unit.occupant/currentBooking() reflect
   that assumption), but nothing in the schema enforces it - an admin can
   edit a requisition's dates into overlapping another approved booking on
   the same cabinet. This is what lets the unit detail page detect that
   and show both instead of silently hiding whichever one currentBooking()
   didn't pick. */
function currentBookingsList(unit) {
  return (unit.bookings || []).filter((b) => new Date(b.startDate) <= TODAY);
}
/* Whether every currently-overlapping booking was explicitly approved as
   sharing the cabinet ("Approve clash", or assigning a requisition to a
   cabinet already booked for its dates) - not a bare boolean, so a booking
   nobody approved joining makes this false again. */
function isClashAcknowledged(unit, currentList) {
  const acknowledged = new Set(unit.acknowledgedClashBookingIds || []);
  return currentList.length > 1 && currentList.every((b) => acknowledged.has(b.id));
}

const STATUS_META = {
  free: { label: "Free", color: "var(--free)", soft: "var(--free-soft)" },
  occupied: { label: "Occupied", color: "var(--occupied)", soft: "var(--occupied-soft)" },
  service: { label: "Out of Service", color: "var(--service)", soft: "var(--service-soft)" },
};

function displayStatus(unit) {
  if (unit.status === "service") return { key: "service", ...STATUS_META.service };

  if (unit.type === "reftech") {
    const cb = currentBooking(unit);
    if (!cb) return { key: "free", ...STATUS_META.free };
    return bookingStatus(cb);
  }

  if (unit.status === "occupied" && unit.urgency === "overdue")
    return { key: "overdue", label: "Overdue", color: "var(--overdue)", soft: "var(--overdue-soft)" };
  if (unit.status === "occupied" && unit.urgency === "warning")
    return { key: "warning", label: "Ending soon", color: "var(--warning)", soft: "var(--warning-soft)" };
  const m = STATUS_META[unit.status];
  return { key: unit.status, ...m };
}

/* Same overdue/warning/occupied colour language as displayStatus(), but for
   a single booking rather than a unit's current occupant - used by the
   dashboard timeline, which (unlike displayStatus) needs to plot upcoming
   bookings too, not just whichever one is current right now. */
function bookingStatus(booking) {
  const state = bookingDateState(booking.startDate, booking.endDate, TODAY);
  if (state === "upcoming") return { key: "upcoming", label: "Upcoming", color: "#009E73", soft: "var(--accent-soft)" };
  if (state === "overdue") return { key: "overdue", label: "Overdue", color: "var(--overdue)", soft: "var(--overdue-soft)" };
  if (state === "warning") return { key: "warning", label: "Ending soon", color: "var(--warning)", soft: "var(--warning-soft)" };
  return { key: "occupied", ...STATUS_META.occupied };
}

/* Strong status colours for the inventory tiles, unit view and status
   tags - based on the space usage graph's palette, deepened where needed so
   white text stays readable. `ink` is the text colour on a solid fill. */
const STATUS_STRONG = {
  current: { label: "Current", color: "#2E8BC9", ink: "#fff" },
  upcoming: { label: "Upcoming", color: "#009E73", ink: "#fff" },
  warning: { label: "Ending soon", color: "#C77700", ink: "#fff" },
  overdue: { label: "Overdue", color: "#D7263D", ink: "#fff" },
  pending: { label: "Pending review", color: "#5C6D65", ink: "#fff" },
  service: { label: "Out of service", color: "#4D4D4D", ink: "#fff" },
  free: { label: "Free", color: "#E3E8E5", ink: "#16211D" },
  completed: { label: "Completed", color: "#3F4A45", ink: "#fff" },
  declined: { label: "Declined", color: "#8B1E2F", ink: "#fff" },
};
// displayStatus()/bookingStatus() keys -> STATUS_STRONG keys.
const STRONG_KEY = { occupied: "current", upcoming: "upcoming", warning: "warning", overdue: "overdue", service: "service", free: "free" };
// Requisitions page cards awaiting review: grey-tinted with a mid-grey outline.
const PENDING_TINT = "#EDF0EE";
const PENDING_OUTLINE = "#8A9590";
// Dashboard timeline pending bars: white with a dashed dark-grey outline
// ("not booked yet").
const PENDING_DASH = "#4D4D4D";
/* A requisition's status in the same colours as its booking on the
   inventory: pending / declined / completed by status, and an approved one
   by its dates (upcoming, current, ending soon, overdue). */
function requisitionStrongStatus(r) {
  if (r.status === "pending" || r.status === "declined" || r.status === "completed") return STATUS_STRONG[r.status];
  return STATUS_STRONG[STRONG_KEY[bookingStatus({ startDate: r.startDate, endDate: r.endDate }).key]];
}
/* A booking's strong status - "pending" while its requisition's amendment
   is under review, otherwise from its dates. */
function bookingStrongStatus(b) {
  if (b.requisitionStatus === "pending") return STATUS_STRONG.pending;
  return STATUS_STRONG[STRONG_KEY[bookingStatus(b).key]];
}

/* ---------------------------------------------------------------------- */
/* Shared bits                                                            */
/* ---------------------------------------------------------------------- */
/* Icon pills replacing the old "All Areas / Plant Sciences / Insect
   Sciences" text dropdown wherever discipline is a filter (not a value
   being set on a requisition/unit) - a plant leaf, a bug, or both together
   for "all," instead of reading a sentence to find the right option. */
function DisciplineFilterPills({ value, onChange }) {
  const pills = [
    { key: "all", title: "All areas", color: "var(--ink-soft)", render: <span className="flex items-center" style={{ gap: 1 }}><Leaf size={12} /><Cockroach size={12} /></span> },
    { key: "plant", title: DISCIPLINE_META.plant.label, color: DISCIPLINE_META.plant.color, render: <Leaf size={14} /> },
    { key: "insect", title: DISCIPLINE_META.insect.label, color: DISCIPLINE_META.insect.color, render: <Cockroach size={14} /> },
  ];
  return (
    <div className="flex items-center gap-1.5">
      {pills.map((p) => {
        const active = value === p.key;
        return (
          <button
            key={p.key}
            type="button"
            onClick={() => onChange(p.key)}
            title={p.title}
            className="flex items-center justify-center rounded-full border flex-shrink-0"
            style={{ width: 34, height: 34, background: active ? p.color : "var(--surface)", color: active ? "#fff" : p.color, borderColor: p.color }}
          >
            {p.render}
          </button>
        );
      })}
    </div>
  );
}

function StatusTag({ unit, big = false }) {
  const s = displayStatus(unit);
  const strong = STATUS_STRONG[STRONG_KEY[s.key]] || STATUS_STRONG.current;
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full font-bold whitespace-nowrap flex-shrink-0"
      style={{
        background: strong.color, color: strong.ink,
        padding: big ? "5px 11px" : "3px 9px",
        fontSize: big ? 13 : 11,
      }}
    >
      {s.key === "free" ? "Free to book" : s.label}
    </span>
  );
}
/* Grey pill with just the discipline's icon (leaf / bug); the name is the
   tooltip and screen-reader label. */
function DisciplineIconPill({ discipline }) {
  const d = DISCIPLINE_META[discipline];
  if (!d) return null;
  return (
    <span className="gc-tag flex-shrink-0" style={{ background: CATEGORY_GREY.bg, color: CATEGORY_GREY.ink, borderColor: CATEGORY_GREY.border, padding: "3px 6px" }} title={d.label} aria-label={d.label}>
      <d.icon size={11} />
    </span>
  );
}
function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-xs font-medium block mb-1" style={{ color: "var(--ink-soft)" }}>{label}</span>
      {children}
    </label>
  );
}

const WEEKDAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
function isSameDate(a, b) { return !!a && !!b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }

/* Custom calendar popup replacing the browser's native type="date" input -
   that native control can't be restyled beyond its edges (the actual
   picker is drawn by the OS, not the page), so it never stopped looking
   dated no matter how the surrounding field was styled. This one is built
   entirely out of the app's own components/colours instead, the same way
   MonthPickerButton already does for month-only pickers. Still emits a
   plain {target:{value}} on change so every existing onChange={set(...)}
   call site works unmodified. */
function DateField({ label, value, onChange }) {
  const [open, setOpen] = useState(false);
  // Local-time dates throughout: the grid is built from local calendar days.
  const selected = value ? new Date(value + "T00:00:00") : null;
  const now = new Date();
  const [viewDate, setViewDate] = useState(selected || now);

  // eslint-disable-next-line react-hooks/exhaustive-deps -- reset the month shown only when (re)opening
  useEffect(() => { if (open) setViewDate(selected || new Date()); }, [open]);

  const pick = (d) => { onChange({ target: { value: localISODate(d) } }); setOpen(false); };

  const monthStart = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1);
  const leadingBlanks = (monthStart.getDay() + 6) % 7; // week starts Monday
  const daysInMonth = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 0).getDate();
  const cells = [...Array(leadingBlanks).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];

  return (
    // A div, not <Field>: Field is a <label>, and when a picked day's button
    // disappears as the calendar closes, the label forwards that click to
    // the trigger button and the calendar pops straight back open.
    <div className="block">
      <span className="text-xs font-medium block mb-1" style={{ color: "var(--ink-soft)" }}>{label}</span>
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="gc-input flex items-center gap-2 text-left"
          style={{ color: value ? "var(--ink)" : "var(--ink-faint)" }}
        >
          <Calendar size={15} style={{ color: "var(--ink-faint)", flexShrink: 0 }} />
          {value ? fmtGB(value) : "Select a date"}
        </button>
        {open && (
          <>
            <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
            <div
              className="absolute z-30 mt-2 rounded-2xl p-3.5"
              style={{ width: 268, background: "var(--surface)", border: "1px solid var(--border)", boxShadow: "0 18px 44px -18px rgba(22,33,29,0.35)" }}
            >
              <div className="flex items-center justify-between mb-2.5">
                <button type="button" onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1))} className="w-7 h-7 flex items-center justify-center rounded-lg" style={{ color: "var(--ink-soft)" }}><ChevronLeft size={14} /></button>
                <span className="gc-display text-xs font-bold">{viewDate.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</span>
                <button type="button" onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1))} className="w-7 h-7 flex items-center justify-center rounded-lg" style={{ color: "var(--ink-soft)" }}><ChevronRight size={14} /></button>
              </div>
              <div className="grid grid-cols-7 mb-1">
                {WEEKDAY_LETTERS.map((d, i) => <span key={i} className="text-[10px] font-bold text-center" style={{ color: "var(--ink-faint)" }}>{d}</span>)}
              </div>
              <div className="grid grid-cols-7 gap-y-1">
                {cells.map((d, i) => {
                  if (d === null) return <span key={i} />;
                  const cellDate = new Date(viewDate.getFullYear(), viewDate.getMonth(), d);
                  const isSelected = isSameDate(cellDate, selected);
                  const isToday = isSameDate(cellDate, now);
                  return (
                    <button
                      key={i} type="button" onClick={() => pick(cellDate)}
                      className="text-[12px] font-semibold rounded-lg mx-auto"
                      style={{
                        width: 30, height: 30,
                        background: isSelected ? "var(--accent)" : "transparent",
                        color: isSelected ? "#fff" : "var(--ink)",
                        border: isToday && !isSelected ? "1px solid var(--accent)" : "1px solid transparent",
                      }}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
              <button type="button" onClick={() => pick(new Date())} className="w-full mt-2.5 text-xs font-bold py-1.5 rounded-lg" style={{ background: "var(--surface-soft)", color: "var(--accent-dark)" }}>
                Today
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* Checkbox styled to match the height/border of the other gc-input fields
   it sits beside in a form grid, instead of a bare checkbox that needs a
   manual top-margin fudge to line up with its neighbours.
   Deliberately not built on Field: Field wraps its children in a <label>,
   and a label forwards every click inside it to its checkbox, so a click
   handler on anything in there fired twice and toggled straight back. Here
   the row itself is the one and only <label>, driving a normal checkbox. */
function CheckField({ label, checked, onChange }) {
  return (
    <div className="block">
      <span className="text-xs font-medium block mb-1" style={{ color: "var(--ink-soft)" }}>{label}</span>
      <label className="gc-input flex items-center gap-2 cursor-pointer" style={{ userSelect: "none" }}>
        <input type="checkbox" checked={checked} onChange={onChange} style={{ accentColor: "var(--accent)" }} />
        <span className="text-sm font-medium">{checked ? "Yes" : "No"}</span>
      </label>
    </div>
  );
}

/* Small inline-editable textarea with a save button that only appears once
   the text actually changes - used for both a requisition's admin notes
   and a unit's notes. onSave is expected to already handle its own errors
   (the withErrorAlert-wrapped handlers this is given elsewhere do). */
function NotesEditor({ label, value, onSave, placeholder }) {
  const [text, setText] = useState(value || "");
  const [saving, setSaving] = useState(false);
  const dirty = text !== (value || "");
  return (
    <Field label={label}>
      <textarea value={text} onChange={(e) => setText(e.target.value)} className="gc-input" rows={3} placeholder={placeholder} />
      {dirty && (
        <div className="flex gap-2 mt-2">
          <button
            disabled={saving}
            onClick={async () => { setSaving(true); try { await onSave(text); } finally { setSaving(false); } }}
            className="text-xs font-bold px-3 py-1.5 rounded-lg disabled:opacity-40"
            style={{ background: "var(--btn-accent)", color: "white" }}
          >
            {saving ? "Saving…" : "Save"}
          </button>
          <button onClick={() => setText(value || "")} className="text-xs font-semibold px-3 py-1.5 rounded-lg" style={{ color: "var(--ink-soft)" }}>Cancel</button>
        </div>
      )}
    </Field>
  );
}
function RoomChip({ unit, size = "md" }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-lg font-bold"
      style={{
        background: "var(--room-bg)", color: "var(--room-ink)", border: "1px solid var(--room-border)",
        padding: size === "md" ? "5px 11px" : "4px 8px",
        fontSize: size === "md" ? 13.5 : 12,
      }}
    >
      <MapPin size={size === "md" ? 14 : 12} style={{ color: "var(--accent)" }} />
      {unit.room}
    </span>
  );
}

/* ---------------------------------------------------------------------- */
/* Sidebar                                                                */
/* ---------------------------------------------------------------------- */
const NAV = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "inventory", label: "Inventory", icon: Boxes },
  { key: "map", label: "Map", icon: MapIcon },
  { key: "requisitions", label: "Requisitions", icon: ClipboardList },
];

// Fixed/off-canvas below `lg` (toggled by GrowthCabinetApp's mobile top bar +
// backdrop), back to a normal in-flow sticky column at `lg` and up - the
// desktop layout is unchanged, only the positioning strategy swaps at the
// breakpoint.
/* Touch swipe left/right on `ref`'s element (phones and tablets). Only a
   quick, clearly sideways swipe counts; it's ignored when it starts on a
   text box, inside something that scrolls sideways (timeline, charts,
   tables), or at the screen edge (the browser's own back gesture). */
function swipeBlocked(target, root) {
  for (let n = target; n && n !== root; n = n.parentElement) {
    if (n.matches && n.matches("input, textarea, select, [contenteditable], [data-no-swipe]")) return true;
    const ox = getComputedStyle(n).overflowX;
    if ((ox === "auto" || ox === "scroll") && n.scrollWidth > n.clientWidth + 2) return true;
  }
  return false;
}
function useSwipe(ref, onSwipe) {
  const handler = useRef(onSwipe);
  useEffect(() => { handler.current = onSwipe; });
  useEffect(() => {
    let start = null;
    const down = (e) => {
      start = null;
      const root = ref.current;
      if (!root || e.touches.length !== 1 || !root.contains(e.target)) return;
      const t = e.touches[0];
      if (t.clientX < 24 || t.clientX > window.innerWidth - 24 || swipeBlocked(e.target, root)) return;
      start = { x: t.clientX, y: t.clientY, at: Date.now() };
    };
    const up = (e) => {
      if (!start) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x, dy = t.clientY - start.y, quick = Date.now() - start.at < 700;
      start = null;
      if (quick && Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8 && handler.current) handler.current(dx < 0 ? "left" : "right");
    };
    document.addEventListener("touchstart", down, { passive: true });
    document.addEventListener("touchend", up, { passive: true });
    return () => {
      document.removeEventListener("touchstart", down);
      document.removeEventListener("touchend", up);
    };
  }, [ref]);
}

/* Full reload: fresh data plus the latest deployed version. There's no
   browser refresh button in an app saved to the home screen; the URL hash
   keeps you on the same page. */
function refreshApp() {
  window.location.reload();
}

function Sidebar({ page, setPage, pendingCount, mobileOpen, onClose }) {
  const go = (key) => {
    setPage(key);
    onClose && onClose();
  };
  return (
    <aside
      className={`w-72 lg:w-64 flex-shrink-0 h-screen fixed lg:sticky top-0 left-0 z-50 flex flex-col py-7 px-4 transform transition-transform duration-200 ease-in-out lg:translate-x-0 ${
        mobileOpen ? "translate-x-0" : "-translate-x-full"
      }`}
      style={{ background: "var(--sidebar-bg)" }}
    >
      <div className="flex items-center gap-3 px-2 pb-6 mb-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
        <button type="button" onClick={() => go("dashboard")} className="flex items-center gap-3 min-w-0 flex-1 text-left" title="Go to the dashboard">
          <AppLogo size={40} ring />
          <div className="min-w-0 flex-1">
            <div className="gc-display font-extrabold text-[15.5px] text-white leading-tight">GrowSpace</div>
            <div className="text-[10px] font-bold tracking-wider mt-0.5" style={{ color: "var(--sidebar-text-dim)" }}>Plant &amp; Insect CER Management System</div>
          </div>
        </button>
        <button onClick={onClose} className="lg:hidden p-2.5 -mr-2.5 -my-2 flex-shrink-0" style={{ color: "var(--sidebar-text)" }} aria-label="Close menu">
          <X size={20} />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto">
        {NAV.map(({ key, label, icon: Icon }) => {
          const active = page === key;
          return (
            <button
              key={key}
              onClick={() => go(key)}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-colors relative"
              style={{
                background: active ? "var(--sidebar-active)" : "transparent",
                color: active ? "var(--chip-temp)" : "var(--sidebar-text)",
                fontWeight: 600,
              }}
              onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = "var(--sidebar-hover)"; }}
              onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = "transparent"; }}
            >
              <Icon size={17} />
              {label}
              {key === "requisitions" && pendingCount > 0 && (
                <span
                  className="ml-auto text-[10px] rounded-full px-1.5 py-0.5 font-bold"
                  style={{ background: "#B23A34", color: "white" }}
                >
                  {pendingCount}
                </span>
              )}
            </button>
          );
        })}

        {/* Request Space is an action, not a page - set apart with a divider and CTA styling so it
            doesn't read as just another item in the nav list. */}
        <div className="pt-3 mt-3" style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }}>
          <button
            onClick={() => go("request")}
            className="w-full flex items-center justify-center gap-2.5 px-3.5 py-3 rounded-xl text-sm font-bold text-white"
            style={{ background: page === "request" ? "var(--gradient)" : "var(--btn-accent)" }}
          >
            <CalendarPlus size={16} />
            Request Space
          </button>
        </div>
      </nav>

      <div className="mt-4 pt-4 space-y-1" style={{ borderTop: "1px solid rgba(255,255,255,0.07)" }}>
        <button
          onClick={() => go("settings")}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold"
          style={{ background: page === "settings" ? "var(--sidebar-active)" : "transparent", color: page === "settings" ? "var(--chip-temp)" : "var(--sidebar-text)" }}
        >
          <Settings size={17} />
          Settings
        </button>
        <div className="flex items-center">
          <button
            onClick={() => { api.clearSignedUrlCache(); supabase.auth.signOut(); }}
            className="flex-1 min-w-0 flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm"
            style={{ color: "var(--sidebar-text)" }}
          >
            <LogOut size={17} />
            Log out
          </button>
          <button
            onClick={refreshApp}
            className="p-2 mr-1.5 rounded-lg flex-shrink-0 hover:bg-white/5"
            style={{ color: "var(--sidebar-text-dim)" }}
            aria-label="Refresh" title="Refresh (latest data and latest version)"
          >
            <RotateCw size={15} />
          </button>
        </div>
      </div>
    </aside>
  );
}

/* ---------------------------------------------------------------------- */
/* Activity feed (bookings, completed requisitions, new units, servicing) */
/* ---------------------------------------------------------------------- */
/* Icon and colour per activity_log type (see supabase/schema.sql's
   activity log section for when each is written). */
const ACT_GOOD = { color: "var(--free)", soft: "var(--free-soft)" };
const ACT_INFO = { color: "var(--occupied)", soft: "var(--occupied-soft)" };
const ACT_NEW = { color: "var(--accent)", soft: "var(--accent-soft)" };
const ACT_WARN = { color: "var(--warning)", soft: "var(--warning-soft)" };
const ACT_GONE = { color: "var(--critical, #b3261e)", soft: "var(--critical-soft, #fbe7e5)" };
const ACT_QUIET = { color: "var(--service)", soft: "var(--service-soft)" };
const ACTIVITY_META = {
  requisition_submitted: { icon: ClipboardList, ...ACT_NEW },
  requisition_approved: { icon: CheckCircle2, ...ACT_INFO },
  requisition_declined: { icon: XCircle, ...ACT_GONE },
  requisition_completed: { icon: CheckCircle2, ...ACT_GOOD },
  requisition_reverted: { icon: History, ...ACT_INFO },
  requisition_moved: { icon: MapPin, ...ACT_INFO },
  unit_moved: { icon: MapPin, ...ACT_QUIET },
  requisition_dates_changed: { icon: CalendarClock, ...ACT_INFO },
  requisition_edited: { icon: Pencil, ...ACT_QUIET },
  requisition_note: { icon: Pencil, ...ACT_QUIET },
  requisition_amended: { icon: Pencil, ...ACT_WARN },
  amendment_approved: { icon: CheckCircle2, ...ACT_INFO },
  amendment_declined: { icon: XCircle, ...ACT_WARN },
  requisition_deleted: { icon: Trash2, ...ACT_GONE },
  unit_added: { icon: PackagePlus, ...ACT_NEW },
  unit_deleted: { icon: PackageMinus, ...ACT_GONE },
  unit_out_of_service: { icon: AlertTriangle, ...ACT_WARN },
  unit_in_service: { icon: CheckCircle2, ...ACT_GOOD },
  service_logged: { icon: Wrench, ...ACT_QUIET },
  service_scheduled: { icon: Wrench, ...ACT_WARN },
  document_added: { icon: FileText, ...ACT_NEW },
  document_removed: { icon: Trash2, ...ACT_GONE },
  lab_group_added: { icon: UserPlus, ...ACT_NEW },
  lab_group_approved: { icon: UserPlus, ...ACT_GOOD },
  lab_group_edited: { icon: Pencil, ...ACT_QUIET },
  lab_group_deleted: { icon: UserMinus, ...ACT_GONE },
};
const ACTIVITY_FALLBACK = { icon: History, ...ACT_QUIET };

/* Recent activity = activity_log, newest first. Triggers write a row for
   every change as it happens (whoever made it, from whatever screen), so
   a requisition moved, re-dated, amended or reverted shows up each time -
   not just its latest state, which is all the feed could show when it was
   worked out from the current data. */
function buildActivityFeed(activityLog = []) {
  return activityLog
    .map((a) => ({
      type: a.type, date: a.createdAt, unitId: a.unitId, requisitionId: a.requisitionId,
      title: a.title, subtitle: a.subtitle,
    }))
    .filter((it) => it.date)
    .sort((a, b) => new Date(b.date) - new Date(a.date));
}

function ActivityRow({ item, onClick }) {
  const meta = ACTIVITY_META[item.type] || ACTIVITY_FALLBACK;
  const Icon = meta.icon;
  return (
    <button onClick={onClick} className="w-full flex items-center gap-3 text-left rounded-xl px-2 py-2 -mx-2 gc-clickable" style={{ background: "transparent" }}>
      <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: "var(--surface-soft)", color: "var(--ink-soft)" }}>
        <Icon size={15} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold truncate">{item.title}</div>
        <div className="text-xs truncate" style={{ color: "var(--ink-faint)" }}>{fmtGB(item.date)} · {item.subtitle}</div>
      </div>
      <ChevronRight size={15} style={{ color: "var(--ink-faint)" }} className="flex-shrink-0" />
    </button>
  );
}

/* ---------------------------------------------------------------------- */
/* Dashboard                                                              */
/* ---------------------------------------------------------------------- */
/* Colour-blind-safe palette (Okabe–Ito), extended so every PI gets a
   distinct colour instead of wrapping back to a duplicate past the 8th.
   Slots 0-7 are the unmodified original 8 (unchanged from before, so any
   PI already relying on one of these keeps the same colour); slots 8-15
   are a darker OKLCH-shifted variant of the same 8 hues, one per hue
   family, so a 9th+ PI still reads as a distinct colour rather than a
   generated/arbitrary one.
   Validated with the dataviz skill's validate_palette.js: the CVD
   (colour-blindness) separation and normal-vision separation checks both
   pass on every adjacent pair in this exact order (worst case ΔE 15.8
   CVD / 16.4 normal-vision, both clearing their floors) - the ordering
   of the eight dark slots specifically was chosen (of all 8! orderings)
   to maximize that worst-case gap, so don't reorder them without
   re-running the validator. Two dark slots (vermillion, blue) and gray/
   gray-dark fall outside the validator's light-surface "vivid line/bar"
   lightness band by design - they're meant to be genuinely darker for
   distinctness, which is fine for this app's actual use (filled circular
   badges with an overlaid text label, not thin chart strokes needing
   maximum surface contrast) and, if anything, gives more surface
   contrast on the one chart that does use them (LabUsageTrend). Every
   place a PI's colour appears also shows their name as text right next
   to it, so colour is a supplementary identity cue, never the only one. */
const OKABE_ITO = [
  "#E69F00", "#56B4E9", "#009E73", "#F0E442", "#0072B2", "#D55E00", "#CC79A7", "#4D4D4D",
  "#b0a300", "#00613b", "#0076a8", "#911a00", "#003773", "#a46100", "#8b3e6b", "#292929",
];
// Text colour for each swatch above when used as a solid badge fill - everything is white-on-colour
// except the yellows (both light and dark), which need dark text to stay readable (WCAG contrast
// checked directly: yellow-dark clears only 2.6:1 with white text vs >=4.5:1 needed).
// Humidity sliders on the request form use the same blue as the space
// usage graph (OKABE_ITO's "blue" slot).
const HUMIDITY_BLUE = OKABE_ITO[4];
const OKABE_ITO_TEXT = [
  "#fff", "#fff", "#fff", "#16211D", "#fff", "#fff", "#fff", "#fff",
  "#16211D", "#fff", "#fff", "#fff", "#fff", "#fff", "#fff", "#fff",
];

/* Custom month picker - trigger pill + popover grid grouped by year, styled to match the app
   instead of the browser's native <input type="month">. */
function MonthPickerButton({ label, value, keys, fullLabels, onSelect, align = "left" }) {
  const [open, setOpen] = useState(false);
  const yearRefs = useRef({});
  const valueIdx = keys.indexOf(value);
  const byYear = {};
  keys.forEach((k, i) => { const y = k.slice(0, 4); (byYear[y] = byYear[y] || []).push({ key: k, i }); });
  const years = Object.keys(byYear).sort((a, b) => b - a); // most recent year first

  // The list can span well over a century (2100 at the top) - jump straight
  // to the selected value's year (falling back to the current year) on
  // open instead of making an admin scroll down from the far end every time.
  useEffect(() => {
    if (!open) return;
    const targetYear = value ? value.slice(0, 4) : String(TODAY.getUTCFullYear());
    yearRefs.current[targetYear]?.scrollIntoView({ block: "start" });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- scroll only when opening

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 pl-3 pr-2.5 py-2 rounded-xl text-xs font-bold"
        style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--ink)" }}
      >
        <CalendarClock size={13} style={{ color: "var(--ink-faint)" }} />
        {valueIdx !== -1 ? fullLabels[valueIdx] : label}
        <ChevronDown size={12} style={{ color: "var(--ink-faint)", transform: open ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div
            className="gc-scroll absolute z-30 mt-2 rounded-2xl p-3.5"
            style={{ [align]: 0, width: 280, maxHeight: 280, overflowY: "auto", background: "var(--surface)", border: "1px solid var(--border)", boxShadow: "0 18px 44px -18px rgba(22,33,29,0.35)" }}
          >
            <div className="text-[10.5px] font-bold uppercase tracking-wide mb-2.5" style={{ color: "var(--ink-faint)" }}>{label}</div>
            {years.map((y) => (
              <div key={y} ref={(el) => { yearRefs.current[y] = el; }} className="mb-3 last:mb-0">
                <div className="text-[11px] font-bold mb-1.5" style={{ color: "var(--ink-soft)" }}>{y}</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {byYear[y].map(({ key, i }) => (
                    <button
                      key={key}
                      onClick={() => { onSelect(key); setOpen(false); }}
                      className="text-[11.5px] font-semibold py-1.5 rounded-lg"
                      style={{ background: key === value ? "var(--sidebar-bg)" : "var(--surface-soft)", color: key === value ? "#fff" : "var(--ink-soft)" }}
                    >
                      {fullLabels[i].split(" ")[0]}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* Width of an element in px, kept up to date - so charts can be drawn at
   their real size (text stays the same size however wide the screen is). */
function useElementWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/* Monthly units held per lab group, shared by the dashboard card, the full
   report and the PDF. The current month uses today's live count rather than
   the history query's snapshot. Counts every active booking (a reftech room
   can hold several). */
function usageData(units, labUsageHistory) {
  const allKeys = labUsageHistory.keys;
  const nowIdx = Math.max(0, allKeys.indexOf(monthKeyOf(TODAY)));
  const currentCounts = Object.fromEntries(LAB_GROUPS.map((lab) => [lab, units.reduce((sum, u) => sum + currentBookingsList(u).filter((b) => b.labGroup === lab).length, 0)]));
  const groups = LAB_GROUPS.map((lab, idx) => {
    const full = (labUsageHistory.series[lab] || []).slice();
    if (full[nowIdx] !== undefined) full[nowIdx] = currentCounts[lab];
    return { lab, name: PI_BY_LAB[lab] || lab, color: OKABE_ITO[idx % OKABE_ITO.length], full };
  });
  return { allKeys, nowIdx, currentCounts, groups };
}

/* Stacked columns: one per month, split by lab group, total on top. Hover or
   tap a column for its breakdown. `groups` carry `values` for the months shown. */
function UsageColumns({ labels, groups, height = 240 }) {
  const [ref, w] = useElementWidth();
  const [active, setActive] = useState(null);
  const shown = groups.filter((g) => g.values.some((v) => v > 0));
  const totals = labels.map((_, i) => shown.reduce((s, g) => s + (g.values[i] || 0), 0));
  const maxRaw = Math.max(1, ...totals);
  const step = Math.max(1, Math.ceil(maxRaw / 4));
  const maxV = step * Math.ceil(maxRaw / step);
  const PAD = { l: 28, r: 6, t: 20, b: 26 };
  const plotW = Math.max(1, w - PAD.l - PAD.r), plotH = height - PAD.t - PAD.b;
  const n = labels.length, cw = plotW / Math.max(1, n), bw = Math.max(4, Math.min(44, cw * 0.62));
  const y = (v) => PAD.t + plotH - (v / maxV) * plotH;
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plotW / 52))));
  const tip = active != null ? { i: active, x: PAD.l + cw * (active + 0.5) } : null;
  return (
    <div>
      <div ref={ref} className="relative" style={{ height }} onMouseLeave={() => setActive(null)}>
        {w > 0 && (
          <svg width={w} height={height} style={{ display: "block" }}>
            {Array.from({ length: maxV / step + 1 }, (_, k) => k * step).map((v) => (
              <g key={v}>
                <line x1={PAD.l} x2={w - PAD.r} y1={y(v)} y2={y(v)} stroke="var(--border)" />
                <text x={PAD.l - 7} y={y(v) + 4} fontSize="11" fill="var(--ink-faint)" textAnchor="end">{v}</text>
              </g>
            ))}
            {labels.map((m, i) => {
              const cx = PAD.l + cw * (i + 0.5);
              let base = 0;
              return (
                <g key={i} opacity={active == null || active === i ? 1 : 0.45} style={{ transition: "opacity 0.12s" }}>
                  {shown.map((g) => {
                    const v = g.values[i] || 0;
                    if (!v) return null;
                    const top = base + v, rect = <rect key={g.lab} x={cx - bw / 2} y={y(top)} width={bw} height={Math.max(0, y(base) - y(top) - 1.5)} rx={3} fill={g.color} />;
                    base = top;
                    return rect;
                  })}
                  {totals[i] > 0 && <text x={cx} y={y(totals[i]) - 5} fontSize="11" fontWeight="700" fill="var(--ink)" textAnchor="middle">{totals[i]}</text>}
                  {(i % labelEvery === 0 || (i === n - 1 && i % labelEvery >= Math.ceil(labelEvery * 0.7))) && <text x={cx} y={height - 7} fontSize="11" fill="var(--ink-soft)" textAnchor="middle">{m}</text>}
                  <rect x={PAD.l + cw * i} y={PAD.t} width={cw} height={plotH} fill="transparent" style={{ cursor: "pointer" }} onMouseEnter={() => setActive(i)} onClick={() => setActive(i)} />
                </g>
              );
            })}
          </svg>
        )}
        {tip && (
          <div className="absolute z-10 rounded-xl p-3 text-left pointer-events-none shadow-lg"
            style={{ top: 4, left: Math.min(Math.max(0, tip.x - 90), Math.max(0, w - 190)), width: 180, background: "var(--surface)", border: "1px solid var(--border)" }}>
            <div className="text-[12px] font-bold mb-1">{labels[tip.i]} · {totals[tip.i]} {totals[tip.i] === 1 ? "unit" : "units"}</div>
            {shown.filter((g) => g.values[tip.i] > 0).map((g) => (
              <div key={g.lab} className="flex items-center gap-1.5 text-[11.5px]" style={{ color: "var(--ink-soft)" }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: g.color, flexShrink: 0 }} />
                <span className="truncate flex-1">{g.name}</span><b style={{ color: "var(--ink)" }}>{g.values[tip.i]}</b>
              </div>
            ))}
            {totals[tip.i] === 0 && <div className="text-[11.5px]" style={{ color: "var(--ink-faint)" }}>No units held</div>}
          </div>
        )}
      </div>
      {shown.length > 0 ? (
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-3">
          {shown.map((g) => (
            <span key={g.lab} className="inline-flex items-center gap-1.5 text-[12px]">
              <span style={{ width: 9, height: 9, borderRadius: 3, background: g.color }} />{g.name}
            </span>
          ))}
        </div>
      ) : <p className="text-xs mt-2" style={{ color: "var(--ink-faint)" }}>No units held by any lab group in these months.</p>}
    </div>
  );
}

/* Dashboard card: 6 months either side of this month as stacked columns,
   opening the full report. Future months show bookings already approved. */
function SpaceUsageCard({ units, labUsageHistory, onOpenReport }) {
  const { allKeys, nowIdx, groups } = usageData(units, labUsageHistory);
  const from = Math.max(0, nowIdx - 6), to = Math.min(allKeys.length - 1, nowIdx + 6);
  const labels = labUsageHistory.labels.slice(from, to + 1);
  return (
    <div className="gc-card p-5">
      <div className="flex items-start justify-between gap-3 mb-3">
        <h3 className="gc-display font-bold text-sm min-w-0">Space usage</h3>
        <button onClick={onOpenReport} className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full flex-shrink-0" style={{ color: "var(--ink-soft)", background: "var(--surface-soft)" }}>
          <Maximize2 size={12} /> Full report
        </button>
      </div>
      <UsageColumns labels={labels} groups={groups.map((g) => ({ ...g, values: g.full.slice(from, to + 1) }))} height={220} />
    </div>
  );
}

/* Full-screen space usage report: any range of months, stacked columns, then
   every lab group ranked (click a row to see its units). Download PDF makes
   the same report as a document. */
function SpaceUsageReport({ units, labUsageHistory, onClose, goInventory, onEditPIs }) {
  const { allKeys, nowIdx, currentCounts, groups } = usageData(units, labUsageHistory);
  // Default: 6 months either side of this month.
  const [fromKey, setFromKey] = useState(() => allKeys[Math.max(0, nowIdx - 6)]);
  const [toKey, setToKey] = useState(() => allKeys[Math.min(allKeys.length - 1, nowIdx + 6)]);
  const [downloading, setDownloading] = useState(false);
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const fromIdx = Math.max(0, allKeys.indexOf(fromKey));
  const toIdxRaw = allKeys.indexOf(toKey);
  const toIdx = Math.max(fromIdx, toIdxRaw === -1 ? allKeys.length - 1 : toIdxRaw);
  const labels = labUsageHistory.labels.slice(fromIdx, toIdx + 1);
  const rangeLabel = `${labUsageHistory.fullLabels[fromIdx]} to ${labUsageHistory.fullLabels[toIdx]}`;
  const handleFrom = (key) => { setFromKey(key); if (allKeys.indexOf(key) > allKeys.indexOf(toKey)) setToKey(key); };
  const handleTo = (key) => { setToKey(key); if (allKeys.indexOf(key) < allKeys.indexOf(fromKey)) setFromKey(key); };

  const ranged = groups.map((g) => ({ ...g, values: g.full.slice(fromIdx, toIdx + 1) }));
  const inRange = nowIdx >= fromIdx && nowIdx <= toIdx;
  const { rows, totals, allUnitMonths } = summariseUsage({
    monthLabels: labels,
    series: ranged.map((g) => ({ name: g.name, color: g.color, values: g.values })),
    current: Object.fromEntries(ranged.map((g) => [g.name, currentCounts[g.lab]])),
  });
  const board = rows.map((r, i) => ({ ...r, lab: ranged[i].lab, values: ranged[i].values }))
    .filter((r) => r.unitMonths > 0 || r.now > 0)
    .sort((a, b) => b.now - a.now || b.unitMonths - a.unitMonths);
  const avgInUse = totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : 0;
  const avgPct = units.length ? Math.round((avgInUse / units.length) * 100) : 0;
  // Everyone tied for the most space is named, not just the first.
  const maxShare = Math.max(0, ...rows.map((r) => r.share));
  const biggest = rows.filter((r) => r.unitMonths > 0 && r.share === maxShare);
  const biggestNames = biggest.length <= 2 ? biggest.map((r) => r.name).join(" and ") : `${biggest.slice(0, -1).map((r) => r.name).join(", ")} and ${biggest[biggest.length - 1].name}`;
  const sparkMax = Math.max(1, ...board.flatMap((r) => r.values));

  const downloadPdf = async () => {
    setDownloading(true);
    try {
      await downloadUsagePdf({
        monthLabels: labels, rangeLabel,
        series: ranged.map((g) => ({ name: g.name, color: g.color, values: g.values })),
        current: inRange ? Object.fromEntries(ranged.map((g) => [g.name, currentCounts[g.lab]])) : null,
      });
      toast("PDF downloaded");
    } catch (err) {
      console.error(err);
      toast(`Couldn't make the PDF: ${err.message || err}`, { kind: "error" });
    } finally {
      setDownloading(false);
    }
  };

  return createPortal(
    <div className="gc-app fixed inset-0 z-[52] gc-scroll overflow-y-auto" style={{ background: "var(--bg)" }}>
      <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="gc-display text-xl font-bold">Space usage</h2>
          <div className="flex items-center gap-2 flex-wrap">
            <MonthPickerButton label="From" value={fromKey} keys={allKeys} fullLabels={labUsageHistory.fullLabels} onSelect={handleFrom} align="left" />
            <span className="text-xs font-semibold" style={{ color: "var(--ink-faint)" }}>to</span>
            <MonthPickerButton label="To" value={toKey} keys={allKeys} fullLabels={labUsageHistory.fullLabels} onSelect={handleTo} align="right" />
            <button onClick={downloadPdf} disabled={downloading} className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl disabled:opacity-50" style={{ background: "var(--btn-accent)", color: "white" }}>
              <Download size={13} /> {downloading ? "Preparing…" : "Download PDF"}
            </button>
            <button onClick={onClose} className="flex items-center gap-1.5 text-sm font-semibold px-3 py-2 rounded-full" style={{ background: "var(--surface-soft)" }}>
              <Minimize2 size={14} /> Close
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="gc-card px-5 py-4">
            <div className="text-xs" style={{ color: "var(--ink-faint)" }}>Average in use</div>
            <div className="gc-display text-2xl font-extrabold">{avgPct}%</div>
            <div className="text-xs" style={{ color: "var(--ink-soft)" }}>of the {units.length} units in use, on average each month · {rangeLabel}</div>
          </div>
          <div className="gc-card px-5 py-4">
            <div className="text-xs" style={{ color: "var(--ink-faint)" }}>{biggest.length > 1 ? "Biggest users" : "Biggest user"}</div>
            <div className={`gc-display font-extrabold ${biggest.length > 1 ? "text-lg leading-snug" : "text-2xl truncate"}`}>{allUnitMonths > 0 ? biggestNames : "-"}</div>
            <div className="text-xs" style={{ color: "var(--ink-soft)" }}>{allUnitMonths > 0 ? `${maxShare}% of all space used in these months${biggest.length > 1 ? " each" : ""}` : "No units held in these months"}</div>
          </div>
        </div>

        <div className="gc-card p-5">
          <h3 className="gc-display font-bold text-sm mb-3">Units held per month</h3>
          <div className="overflow-x-auto gc-scroll"><div style={{ minWidth: Math.max(320, labels.length * 34) }}>
            <UsageColumns labels={labels} groups={ranged} height={320} />
          </div></div>
        </div>

        <div className="gc-card p-5">
          <div className="flex items-start justify-between gap-3 mb-3">
            <h3 className="gc-display font-bold text-sm">Lab groups</h3>
            {onEditPIs && (
              <button onClick={onEditPIs} className="flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-full flex-shrink-0" style={{ background: "var(--btn-accent)", color: "white" }}>
                <Pencil size={12} /> Edit PIs
              </button>
            )}
          </div>
          {board.length === 0 ? <p className="text-sm py-3" style={{ color: "var(--ink-faint)" }}>No lab group held any units in these months.</p> : (
            <div className="overflow-x-auto gc-scroll">
              <table className="w-full text-[13px]" style={{ borderCollapse: "collapse", minWidth: 620 }}>
                <thead>
                  <tr className="text-left text-[11.5px]" style={{ color: "var(--ink-faint)" }}>
                    <th className="font-semibold pb-2 pr-2">Lab group (PI)</th>
                    <th className="font-semibold pb-2 px-2 text-right">Now</th>
                    <th className="font-semibold pb-2 px-2" style={{ width: "30%" }}>Share of space used</th>
                    <th className="font-semibold pb-2 px-2 text-right">Average</th>
                    <th className="font-semibold pb-2 px-2 text-right">Peak</th>
                    <th className="font-semibold pb-2 pl-2">Trend</th>
                  </tr>
                </thead>
                <tbody>
                  {board.map((r) => (
                    <tr key={r.lab} onClick={() => { onClose(); goInventory({ labGroup: r.lab }); }} className="gc-clickable cursor-pointer" style={{ borderTop: "1px solid var(--border)" }}>
                      <td className="py-2.5 pr-2"><span className="inline-flex items-center gap-2 font-semibold"><span style={{ width: 9, height: 9, borderRadius: 3, background: r.color, flexShrink: 0 }} />{r.name}</span></td>
                      <td className="py-2.5 px-2 text-right font-bold" style={{ fontVariantNumeric: "tabular-nums" }}>{r.now}</td>
                      <td className="py-2.5 px-2">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: "var(--border)" }}><div className="h-full rounded-full" style={{ width: `${r.share}%`, background: r.color }} /></div>
                          <span className="text-[12px] w-9 text-right" style={{ fontVariantNumeric: "tabular-nums" }}>{r.share}%</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right" style={{ fontVariantNumeric: "tabular-nums" }}>{r.average}</td>
                      <td className="py-2.5 px-2 text-right" style={{ fontVariantNumeric: "tabular-nums" }}>{r.peak}</td>
                      <td className="py-2.5 pl-2">
                        <svg width="100" height="24" style={{ display: "block" }}>
                          <polyline fill="none" stroke={r.color} strokeWidth="2" strokeLinejoin="round"
                            points={r.values.map((v, i) => `${3 + (r.values.length === 1 ? 47 : (i / (r.values.length - 1)) * 94)},${21 - ((v || 0) / sparkMax) * 18}`).join(" ")} />
                        </svg>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

/* What's about to happen: bookings ending (a unit frees up) or starting,
   requests waiting with a start date coming up, and scheduled maintenance -
   within `days` of today, soonest first. */
function buildComingUp(units, requests, days) {
  const items = [];
  const within = (d) => d != null && d >= 0 && d <= days;
  for (const u of units) {
    for (const b of u.bookings || []) {
      const ends = daysUntil(b.endDate), starts = daysUntil(b.startDate);
      if (within(ends)) items.push({ date: b.endDate, color: STATUS_STRONG.warning.color, title: u.type === "reftech" ? `${u.id}: a space frees up` : `${u.id} frees up`, sub: `${b.researcher}'s booking ends`, reqId: b.requisitionId, unitId: u.id });
      if (starts > 0 && within(starts)) items.push({ date: b.startDate, color: STATUS_STRONG.upcoming.color, title: `${b.researcher} starts on ${u.id}`, sub: b.project || "", reqId: b.requisitionId, unitId: u.id });
    }
    for (const s of u.serviceLog || []) {
      if (s.status === "scheduled" && within(daysUntil(s.date))) items.push({ date: s.date, color: "#2E8BC9", title: `${u.id} maintenance`, sub: s.category || "Scheduled", unitId: u.id });
    }
  }
  for (const r of requests) {
    if (r.status === "pending" && within(daysUntil(r.startDate))) items.push({ date: r.startDate, color: STATUS_STRONG.pending.color, title: `${r.researcher} wants to start`, sub: `${r.unitType === "reftech" ? "Reftech room" : "Growth cabinet"} · waiting for review`, reqId: r.id });
  }
  return items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
function whenLabel(date) {
  const d = daysUntil(date);
  return d === 0 ? "Today" : d === 1 ? "Tomorrow" : fmtGB(date).slice(0, 5);
}
function ComingUpRow({ item, onClick }) {
  return (
    <button onClick={onClick} className="w-full flex items-center gap-3 py-2 text-left gc-clickable rounded-lg px-1 -mx-1">
      <span style={{ width: 8, height: 8, borderRadius: "50%", background: item.color, flexShrink: 0 }} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold truncate">{item.title}</span>
        {item.sub && <span className="block text-xs truncate" style={{ color: "var(--ink-faint)" }}>{item.sub}</span>}
      </span>
      <span className="text-[12px] font-semibold flex-shrink-0" style={{ color: "var(--ink-soft)" }}>{whenLabel(item.date)}</span>
    </button>
  );
}

/* Dashboard card: the next 30 days and the latest activity; "View all" opens
   both in full screen. */
function ComingUpActivityCard({ units, requests, activity, onOpenItem, onActivityClick }) {
  const [full, setFull] = useState(false);
  const [activityShown, setActivityShown] = useState(20); // View all: 20 at first, expandable to 100
  useEffect(() => {
    if (!full) return;
    const onKey = (e) => { if (e.key === "Escape") setFull(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full]);
  const soon = buildComingUp(units, requests, 30);
  const later = full ? buildComingUp(units, requests, 90) : [];
  const empty = (text) => <p className="text-[13px] py-2" style={{ color: "var(--ink-faint)" }}>{text}</p>;
  return (
    <div className="gc-card p-5">
      <div className="flex items-center justify-between mb-1">
        <h3 className="gc-display font-bold text-sm">Coming up</h3>
        <button onClick={() => { setActivityShown(20); setFull(true); }} className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full" style={{ color: "var(--ink-soft)", background: "var(--surface-soft)" }}>
          <Maximize2 size={12} /> View all
        </button>
      </div>
      <p className="text-xs mb-1" style={{ color: "var(--ink-faint)" }}>Next 30 days</p>
      {soon.slice(0, 5).map((it, i) => <ComingUpRow key={i} item={it} onClick={() => onOpenItem(it)} />)}
      {soon.length === 0 && empty("Nothing starting, ending or due in the next 30 days.")}
      {soon.length > 5 && <button onClick={() => setFull(true)} className="text-xs font-bold mt-1 py-2 -my-1" style={{ color: "var(--accent-dark)" }}>+ {soon.length - 5} more</button>}

      <h3 className="gc-display font-bold text-sm mt-4 mb-2 pt-4" style={{ borderTop: "1px solid var(--border)" }}>Recent activity</h3>
      <div className="space-y-1">
        {activity.slice(0, 4).map((item, i) => <ActivityRow key={i} item={item} onClick={() => onActivityClick(item)} />)}
        {activity.length === 0 && empty("No activity yet.")}
      </div>

      {full && createPortal(
        <div className="gc-app fixed inset-0 z-[52] gc-scroll overflow-y-auto" style={{ background: "var(--bg)" }}>
          <div className="max-w-6xl mx-auto p-4 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="gc-display text-xl font-bold">Coming up &amp; recent activity</h2>
              <button onClick={() => setFull(false)} className="flex items-center gap-1.5 text-sm font-semibold px-3 py-2 rounded-full" style={{ background: "var(--surface-soft)" }}>
                <Minimize2 size={14} /> Close
              </button>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
              <div className="gc-card p-5">
                <h3 className="gc-display font-bold text-sm">Coming up</h3>
                <p className="text-xs mb-2" style={{ color: "var(--ink-faint)" }}>Next 90 days · {later.length} {later.length === 1 ? "item" : "items"}</p>
                {later.map((it, i) => <ComingUpRow key={i} item={it} onClick={() => onOpenItem(it)} />)}
                {later.length === 0 && empty("Nothing starting, ending or due in the next 90 days.")}
              </div>
              <div className="gc-card p-5">
                <h3 className="gc-display font-bold text-sm">Recent activity</h3>
                <p className="text-xs mb-2" style={{ color: "var(--ink-faint)" }}>Latest {Math.min(activity.length, activityShown)}</p>
                <div className="space-y-1">
                  {activity.slice(0, activityShown).map((item, i) => <ActivityRow key={i} item={item} onClick={() => { setFull(false); onActivityClick(item); }} />)}
                  {activity.length === 0 && empty("No activity yet.")}
                </div>
                {activityShown < 100 && activity.length > activityShown && (
                  <button onClick={() => setActivityShown(100)} className="w-full flex items-center justify-center gap-1.5 text-xs font-bold mt-3 pt-3" style={{ color: "var(--ink-soft)", borderTop: "1px solid var(--border)" }}>
                    Show more (up to 100) <ChevronDown size={13} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

function PendingPIsPanel({ pendingLabGroups, verifiedLabGroups, onApprove, onMerge }) {
  const [mergeTarget, setMergeTarget] = useState({});
  if (pendingLabGroups.length === 0) return null;

  return (
    <div className="gc-card p-5">
      <div className="mb-4">
        <h3 className="gc-display font-bold text-sm">Pending PIs</h3>
        <p className="text-xs mt-0.5" style={{ color: "var(--ink-faint)" }}>
          Self-registered from the Request Space form - approve or merge before they appear in the PI picker.
        </p>
      </div>
      <div className="space-y-3">
        {pendingLabGroups.map((g) => (
          <div key={g.id} className="rounded-xl p-3" style={{ background: "var(--surface-soft)" }}>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{g.piName}</div>
                <div className="text-xs truncate" style={{ color: "var(--ink-faint)" }}>
                  {g.piEmail || "No email given"}{g.createdAt ? ` · added ${fmtGB(g.createdAt.slice(0, 10))}` : ""}
                </div>
              </div>
              <button
                onClick={() => onApprove(g.id)}
                className="text-xs font-bold px-3 py-1.5 rounded-full flex-shrink-0"
                style={{ background: "var(--btn-accent)", color: "white" }}
              >
                Approve
              </button>
            </div>
            {verifiedLabGroups.length > 0 && (
              <div className="flex items-center gap-2 mt-2.5">
                <select
                  className="gc-input text-xs flex-1"
                  value={mergeTarget[g.id] || ""}
                  onChange={(e) => setMergeTarget((m) => ({ ...m, [g.id]: e.target.value }))}
                >
                  <option value="">Merge into existing PI…</option>
                  {verifiedLabGroups.map((v) => <option key={v.id} value={v.id}>{v.piName}</option>)}
                </select>
                <button
                  disabled={!mergeTarget[g.id]}
                  onClick={() => { onMerge(g.id, mergeTarget[g.id]); setMergeTarget((m) => ({ ...m, [g.id]: "" })); }}
                  className="text-xs font-bold px-3 py-1.5 rounded-full disabled:opacity-40 flex-shrink-0"
                  style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
                >
                  Merge
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function DashboardPage({ units, requests, activityLog, goInventory, goRequisitions, onSelectUnit, onPreviewRequisition, labUsageHistory, labGroups, onApproveLabGroup, onMergeLabGroup, onAddLabGroup, onUpdateLabGroup, onDeleteLabGroup, lastBackup, onFullBackup }) {
  const [backingUp, setBackingUp] = useState(false);
  const [managingPIs, setManagingPIs] = useState(false);
  const [timelineFull, setTimelineFull] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const total = units.length;
  const occupied = units.filter((u) => displayStatus(u).key === "occupied" || displayStatus(u).key === "warning" || displayStatus(u).key === "overdue").length;
  const free = units.filter((u) => displayStatus(u).key === "free").length;
  const overdue = units.filter((u) => displayStatus(u).key === "overdue");
  const utilisation = total === 0 ? 0 : Math.round((occupied / total) * 100);
  const pending = requests.filter((r) => r.status === "pending");

  const activity = useMemo(() => buildActivityFeed(activityLog), [activityLog]);

  // A requisition's entry opens it on the tab it's on now (by its current
  // status, not the event's); anything else on a unit opens the unit.
  const handleActivityClick = (item) => {
    const reqIndex = item.requisitionId ? requests.findIndex((r) => r.id === item.requisitionId) : -1;
    if (reqIndex !== -1) {
      goRequisitions(requisitionTab(requests[reqIndex].status), reqIndex);
      return;
    }
    const unit = units.find((u) => u.id === item.unitId);
    if (unit) onSelectUnit(unit);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="gc-display text-2xl font-extrabold">Dashboard</h1>
        {/* Full backup: one Excel workbook of all units, requisitions and
            maintenance (src/lib/backup.js). The date is shared by all admins. */}
        {onFullBackup && (
          <div className="flex items-center gap-3">
            <span className="text-xs" style={{ color: "var(--ink-soft)" }}>
              Last full backup: {lastBackup ? new Date(lastBackup.at).toLocaleDateString("en-GB") : "never"}
            </span>
            <button
              type="button"
              disabled={backingUp}
              onClick={async () => { setBackingUp(true); try { await onFullBackup(); } finally { setBackingUp(false); } }}
              className="flex items-center gap-1.5 text-sm font-bold px-4 py-2.5 rounded-xl disabled:opacity-60"
              style={{ background: "#fff", color: "#000", border: "1px solid var(--border)" }}
            >
              <Download size={15} /> {backingUp ? "Preparing…" : "Full backup"}
            </button>
          </div>
        )}
      </div>

      {/* Pending PIs - surfaced right at the top so it's never missed; the
          panel itself renders nothing once there's nothing pending. */}
      <PendingPIsPanel
        pendingLabGroups={labGroups.filter((g) => !g.isVerified)}
        verifiedLabGroups={labGroups.filter((g) => g.isVerified)}
        onApprove={onApproveLabGroup}
        onMerge={onMergeLabGroup}
      />

      {/* KPI readout row - same dark-chip language as the inventory cards, for a consistent system */}
      <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
        <button
          onClick={() => goInventory({})}
          className="text-left px-3 py-3 sm:px-5 sm:py-4 gc-clickable"
          style={{ background: "var(--chip-bg)", borderRadius: 14 }}
        >
          <div className="text-[10px] font-bold tracking-wider" style={{ color: "var(--chip-label)" }}>UTILISATION</div>
          <div className="gc-display font-extrabold text-2xl sm:text-3xl mt-1" style={{ color: "var(--chip-temp)" }}>{utilisation}%</div>
          <div className="text-[11px] sm:text-[12px] font-semibold mt-1 leading-tight" style={{ color: "var(--chip-label)" }}>{occupied} occupied · {free} free</div>
        </button>
        <button
          onClick={() => goInventory({ status: "overdue" })}
          disabled={overdue.length === 0}
          className="text-left px-3 py-3 sm:px-5 sm:py-4 gc-clickable disabled:cursor-default"
          style={{ background: "var(--chip-bg)", borderRadius: 14 }}
        >
          <div className="text-[10px] font-bold tracking-wider" style={{ color: "var(--chip-label)" }}>OVERDUE</div>
          <div className="gc-display font-extrabold text-2xl sm:text-3xl mt-1" style={{ color: "#F87171" }}>{overdue.length}</div>
          <div className="text-[11px] sm:text-[12px] font-semibold mt-1 leading-tight" style={{ color: "var(--chip-label)" }}>{overdue.length > 0 ? "Needs a follow-up" : "Nothing overdue"}</div>
        </button>
        <button
          onClick={() => goRequisitions("pending")}
          disabled={pending.length === 0}
          className="text-left px-3 py-3 sm:px-5 sm:py-4 gc-clickable disabled:cursor-default"
          style={{ background: "var(--chip-bg)", borderRadius: 14 }}
        >
          <div className="text-[10px] font-bold tracking-wider" style={{ color: "var(--chip-label)" }}>PENDING</div>
          <div className="gc-display font-extrabold text-2xl sm:text-3xl mt-1" style={{ color: "var(--chip-cycle)" }}>{pending.length}</div>
          <div className="text-[11px] sm:text-[12px] font-semibold mt-1 leading-tight" style={{ color: "var(--chip-label)" }}>{pending.length > 0 ? "Awaiting review" : "All caught up"}</div>
        </button>
      </div>

      {/* timeline - moved up, close to the top of the dashboard */}
      <div className="gc-card p-5">
        <div className="flex items-center justify-between mb-2">
          <h3 className="gc-display font-bold text-sm">Requisition timeline</h3>
          <button
            onClick={() => setTimelineFull(true)}
            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full"
            style={{ color: "var(--ink-soft)", background: "var(--surface-soft)" }}
          >
            <Maximize2 size={12} /> Full screen
          </button>
        </div>
        {/* Phones: scroll the timeline sideways rather than squash the bars. */}
        {/* Every unit, scrolling inside the card (month labels stay pinned at the top). */}
        <div className="overflow-auto gc-scroll -mx-5 px-5" style={{ maxHeight: 420 }}>
          <div style={{ minWidth: 620 }}>
            <TimelineView units={units} requests={requests} onNavigate={(tab, index) => onPreviewRequisition(index)} onSelectUnit={onSelectUnit} compact />
          </div>
        </div>
      </div>

      {timelineFull && createPortal(
        <div className="gc-app fixed inset-0 z-[52] p-4 sm:p-6 gc-scroll overflow-y-auto" style={{ background: "var(--bg)" }}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="gc-display text-xl font-bold">Requisition timeline</h2>
            <button onClick={() => setTimelineFull(false)} className="flex items-center gap-1.5 text-sm font-semibold px-3 py-2 rounded-full" style={{ background: "var(--surface-soft)" }}>
              <Minimize2 size={14} /> Close
            </button>
          </div>
          <div className="gc-card p-5">
            <TimelineView units={units} requests={requests} onNavigate={(tab, index) => onPreviewRequisition(index)} onSelectUnit={onSelectUnit} />
          </div>
        </div>,
        document.body
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-5 items-start">
        <SpaceUsageCard units={units} labUsageHistory={labUsageHistory} onOpenReport={() => setReportOpen(true)} />
        <ComingUpActivityCard
          units={units} requests={requests} activity={activity}
          onActivityClick={handleActivityClick}
          onOpenItem={(it) => {
            const reqIndex = it.reqId ? requests.findIndex((r) => r.id === it.reqId) : -1;
            if (reqIndex !== -1) { onPreviewRequisition(reqIndex); return; }
            const unit = units.find((u) => u.id === it.unitId);
            if (unit) onSelectUnit(unit);
          }}
        />
      </div>

      {reportOpen && (
        <SpaceUsageReport units={units} labUsageHistory={labUsageHistory} onClose={() => setReportOpen(false)} goInventory={goInventory} onEditPIs={() => setManagingPIs(true)} />
      )}

      {managingPIs && (
        <PIManagementModal
          labGroups={labGroups}
          onAdd={onAddLabGroup}
          onUpdate={onUpdateLabGroup}
          onDelete={onDeleteLabGroup}
          onClose={() => setManagingPIs(false)}
        />
      )}
    </div>
  );
}

/* Add/edit/delete PIs directly - distinct from the Pending PIs approve/
   merge flow above (self-registrations awaiting review); this is for
   ongoing maintenance of the PI list itself, e.g. removing someone who's
   left or fixing a name change without creating a whole new PI. */
function PIManagementModal({ labGroups, onAdd, onUpdate, onDelete, onClose }) {
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newLab, setNewLab] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");
  const [editLab, setEditLab] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [confirmingDeleteId, setConfirmingDeleteId] = useState(null);
  const [busy, setBusy] = useState(false);

  const surnameLab = (name) => {
    const parts = name.trim().split(/\s+/);
    return parts.length ? `${parts[parts.length - 1]} Lab` : "";
  };

  const startAdd = () => { setAdding(true); setNewName(""); setNewLab(""); setNewEmail(""); };
  const submitAdd = async () => {
    if (!newName.trim() || !newLab.trim() || busy) return;
    setBusy(true);
    try { await onAdd(newLab.trim(), newName.trim(), newEmail.trim()); setAdding(false); }
    finally { setBusy(false); }
  };

  const startEdit = (g) => { setEditingId(g.id); setEditName(g.piName); setEditLab(g.name); setEditEmail(g.piEmail || ""); };
  const submitEdit = async () => {
    if (!editName.trim() || !editLab.trim() || busy) return;
    setBusy(true);
    try { await onUpdate(editingId, { name: editLab.trim(), piName: editName.trim(), piEmail: editEmail.trim() }); setEditingId(null); }
    finally { setBusy(false); }
  };

  const confirmDelete = async () => {
    setBusy(true);
    try { await onDelete(confirmingDeleteId); setConfirmingDeleteId(null); }
    finally { setBusy(false); }
  };

  const sorted = labGroups.slice().sort((a, b) => a.piName.localeCompare(b.piName));
  const deletingGroup = confirmingDeleteId ? labGroups.find((g) => g.id === confirmingDeleteId) : null;

  return (
    <div className="flex items-center justify-center p-3 sm:p-6" style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 50, background: "rgba(22,33,29,0.4)" }} onClick={onClose}>
      <div className="gc-scroll rounded-3xl shadow-2xl" style={{ background: "var(--surface)", width: "100%", maxWidth: 560, maxHeight: "88vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-4 px-4 sm:px-6 py-4 sm:py-5" style={{ position: "sticky", top: 0, background: "var(--surface)", borderBottom: "1px solid var(--border)" }}>
          <h2 className="gc-display text-lg font-extrabold">Manage PIs</h2>
          <button onClick={onClose} className="w-9 h-9 flex items-center justify-center rounded-xl" style={{ background: "var(--surface-soft)" }} title="Close"><X size={16} /></button>
        </div>

        <div className="px-6 py-5 space-y-3">
          {!adding ? (
            <button onClick={startAdd} className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg" style={{ background: "var(--btn-accent)", color: "white" }}>
              <PlusCircle size={13} /> Add PI
            </button>
          ) : (
            <div className="rounded-xl p-3.5 space-y-2.5" style={{ border: "1px solid var(--border)", background: "var(--surface-soft)" }}>
              <Field label="PI name">
                <input
                  className="gc-input"
                  value={newName}
                  onChange={(e) => { setNewName(e.target.value); if (!newLab || newLab === surnameLab(newName)) setNewLab(surnameLab(e.target.value)); }}
                  placeholder="e.g. James Okafor"
                />
              </Field>
              <Field label="Lab name"><input className="gc-input" value={newLab} onChange={(e) => setNewLab(e.target.value)} placeholder="e.g. Okafor Lab" /></Field>
              <Field label="Email (optional)"><input className="gc-input" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="j.okafor@bristol.ac.uk" /></Field>
              <div className="flex gap-2 pt-1">
                <button disabled={!newName.trim() || !newLab.trim() || busy} onClick={submitAdd} className="text-xs font-bold px-3 py-1.5 rounded-lg disabled:opacity-40" style={{ background: "var(--btn-accent)", color: "white" }}>
                  {busy ? "Adding…" : "Add"}
                </button>
                <button disabled={busy} onClick={() => setAdding(false)} className="text-xs font-semibold px-3 py-1.5 rounded-lg" style={{ color: "var(--ink-soft)" }}>Cancel</button>
              </div>
            </div>
          )}

          <div className="space-y-2 pt-1">
            {sorted.map((g) => (
              <div key={g.id} className="rounded-xl p-3" style={{ background: "var(--surface-soft)" }}>
                {editingId === g.id ? (
                  <div className="space-y-2.5">
                    <Field label="PI name"><input className="gc-input" value={editName} onChange={(e) => setEditName(e.target.value)} /></Field>
                    <Field label="Lab name"><input className="gc-input" value={editLab} onChange={(e) => setEditLab(e.target.value)} /></Field>
                    <Field label="Email"><input className="gc-input" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} /></Field>
                    <div className="flex gap-2">
                      <button disabled={!editName.trim() || !editLab.trim() || busy} onClick={submitEdit} className="text-xs font-bold px-3 py-1.5 rounded-lg disabled:opacity-40" style={{ background: "var(--btn-accent)", color: "white" }}>
                        {busy ? "Saving…" : "Save"}
                      </button>
                      <button disabled={busy} onClick={() => setEditingId(null)} className="text-xs font-semibold px-3 py-1.5 rounded-lg" style={{ color: "var(--ink-soft)" }}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate flex items-center gap-1.5">
                        {g.piName}
                        {!g.isVerified && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full" style={{ background: "var(--warning-soft)", color: "var(--warning)" }}>Pending</span>}
                      </div>
                      <div className="text-xs truncate" style={{ color: "var(--ink-faint)" }}>{g.name}{g.piEmail ? ` · ${g.piEmail}` : ""}</div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button onClick={() => startEdit(g)} className="w-8 h-8 flex items-center justify-center rounded-lg" style={{ background: "var(--surface)", border: "1px solid var(--border)" }} title="Edit"><Pencil size={13} /></button>
                      <button onClick={() => setConfirmingDeleteId(g.id)} className="w-8 h-8 flex items-center justify-center rounded-lg" style={{ background: "var(--overdue-soft)", color: "var(--overdue)" }} title="Delete"><Trash2 size={13} /></button>
                    </div>
                  </div>
                )}
              </div>
            ))}
            {sorted.length === 0 && <p className="text-sm py-2 text-center" style={{ color: "var(--ink-faint)" }}>No PIs yet.</p>}
          </div>
        </div>
      </div>

      {deletingGroup && (
        <ConfirmDialog
          title={`Delete ${deletingGroup.piName}?`}
          message={`This removes ${deletingGroup.piName} (${deletingGroup.name}) from the PI list. Their existing requisitions and bookings keep their history but lose the PI reference. This can't be undone.`}
          onCancel={() => setConfirmingDeleteId(null)}
          onConfirm={confirmDelete}
        />
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Timeline (used on dashboard, compact or full)                          */
/* ---------------------------------------------------------------------- */
/* Colour/soft values here are the exact same ones bookingStatus()/
   timelineRowStatus() hand back per row, so a filter pill always matches
   the bars it filters - see those functions below. */
const TIMELINE_STATUS_OPTIONS = [
  { key: "occupied", label: "Current", color: "var(--occupied)", soft: "var(--occupied-soft)" },
  { key: "warning", label: "Ending soon", color: "var(--warning)", soft: "var(--warning-soft)" },
  { key: "overdue", label: "Overdue", color: "var(--overdue)", soft: "var(--overdue-soft)" },
  { key: "upcoming", label: "Upcoming", color: "#009E73", soft: "var(--accent-soft)" },
  { key: "completed", label: "Completed", color: "#3F4A45", soft: "var(--service-soft)" },
];

/* Same colour language as bookingStatus(), plus a distinct grey for
   completed requisitions (which bookingStatus never sees - completed
   bookings are excluded from unit.bookings upstream, see api.js). */
function timelineRowStatus(req) {
  if (req.status === "completed") return { key: "completed", label: "Completed", color: "#3F4A45", soft: "var(--service-soft)" };
  return bookingStatus({ startDate: req.startDate, endDate: req.endDate });
}

/* Greedily assigns each item (sorted by start) to the lowest-numbered lane
   whose previous occupant has already ended - so a unit's requisitions all
   live in one timeline row, and only genuinely overlapping ones stack into
   extra lanes within that same row. */
function assignLanes(items) {
  const laneEnds = [];
  return items.map((it) => {
    let lane = laneEnds.findIndex((end) => it.start >= end);
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(it.end); }
    else laneEnds[lane] = it.end;
    return { ...it, lane };
  });
}

/* Month-key/full-label range TimelineView's date pickers choose from -
   generated independently of any single data source (unlike
   labUsageHistory's keys) since the timeline spans arbitrary past/future
   scheduling, not just months with recorded usage. */
/* Month maths in UTC, like TODAY and booking dates (see src/lib/dates.js). */
function monthKeyOf(d) { return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; }
function monthKeyToDate(key) {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1));
}
function addMonths(d, n) { return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)); }
const MONTH_LABEL = { month: "short", year: "numeric", timeZone: "UTC" };
function buildMonthRange(yearsBack, yearsForward) {
  const keys = [], fullLabels = [];
  let d = addMonths(TODAY, -12 * yearsBack);
  const end = addMonths(TODAY, 12 * yearsForward);
  while (d <= end) {
    keys.push(monthKeyOf(d));
    fullLabels.push(d.toLocaleDateString("en-GB", MONTH_LABEL));
    d = addMonths(d, 1);
  }
  return { keys, fullLabels };
}
const TIMELINE_MONTH_RANGE = buildMonthRange(5, 2100 - TODAY.getUTCFullYear());

const TIMELINE_LANE_H = 28, TIMELINE_LANE_GAP = 4;

function TimelineView({ units, requests = [], onNavigate, onSelectUnit, compact = false }) {
  const [floorFilter, setFloorFilter] = useState("all");
  const [urgencyFilters, setUrgencyFilters] = useState(new Set()); // empty = show all
  const [disciplineFilter, setDisciplineFilter] = useState("all");
  const [hoveredRow, setHoveredRow] = useState(null);
  // Unit-name column: wide enough for the longest name plus its research-area
  // icons, and draggable wider/narrower (double-click resets; remembered per
  // browser). Measured at the largest label size.
  const autoLabelW = useMemo(() => {
    let measure = (t) => t.length * 8;
    try {
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.font = "700 12.5px Inter, sans-serif";
      measure = (t) => ctx.measureText(t).width;
    } catch { /* no canvas - rough estimate */ }
    const iconW = (u) => Object.keys(DISCIPLINE_META).filter((k) => (u.disciplines || []).includes(k)).length * 30;
    const widest = Math.max(measure("Pending") + 18, ...units.map((u) => measure(u.id) + iconW(u)));
    return Math.ceil(Math.min(260, Math.max(56, widest + 8)));
  }, [units]);
  const [customLabelW, setCustomLabelW] = useState(() => {
    try { const v = Number(localStorage.getItem("gs-timeline-label-w")); return v > 0 ? v : null; } catch { return null; }
  });
  // On phones the name column is capped at about a third of the screen, so
  // the bars keep most of the width; long names are shortened with "…" (the
  // full name is the tooltip, and on the unit when tapped).
  const [viewportW, setViewportW] = useState(() => (typeof window === "undefined" ? 1400 : window.innerWidth));
  useEffect(() => {
    const onResize = () => setViewportW(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const chosenLabelW = customLabelW || autoLabelW;
  const labelW = viewportW < 640 ? Math.min(chosenLabelW, Math.max(72, Math.round(viewportW * 0.3))) : chosenLabelW;
  const startLabelResize = (e) => {
    e.preventDefault();
    const x0 = e.clientX, w0 = labelW;
    let latest = w0;
    const move = (ev) => { latest = Math.round(Math.min(360, Math.max(48, w0 + ev.clientX - x0))); setCustomLabelW(latest); };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      try { localStorage.setItem("gs-timeline-label-w", String(latest)); } catch { /* not remembered */ }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  // Where the timeline is wider than the screen (phones), open it scrolled
  // so today sits in the middle rather than at the far right.
  const chartRef = useRef(null);
  useEffect(() => {
    let n = chartRef.current && chartRef.current.parentElement;
    while (n && !(n.scrollWidth > n.clientWidth + 2 && ["auto", "scroll"].includes(getComputedStyle(n).overflowX))) n = n.parentElement;
    if (!n || !chartRef.current) return;
    const inner = chartRef.current.offsetWidth, track = inner - (labelW + 8);
    n.scrollLeft = Math.max(0, labelW + 8 + track * (pct(TODAY) / 100) - n.clientWidth / 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on first show
  }, []);
  const resetLabelW = () => { setCustomLabelW(null); try { localStorage.removeItem("gs-timeline-label-w"); } catch { /* ignore */ } };
  // Default window: 6 months either side of this month - same on the
  // dashboard preview and the full-screen view.
  const [fromKey, setFromKey] = useState(() => monthKeyOf(addMonths(TODAY, -6)));
  const [toKey, setToKey] = useState(() => monthKeyOf(addMonths(TODAY, 6)));
  const toggleUrgency = (key) => setUrgencyFilters((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const handleFrom = (key) => { setFromKey(key); if (TIMELINE_MONTH_RANGE.keys.indexOf(key) > TIMELINE_MONTH_RANGE.keys.indexOf(toKey)) setToKey(key); };
  const handleTo = (key) => { setToKey(key); if (TIMELINE_MONTH_RANGE.keys.indexOf(key) < TIMELINE_MONTH_RANGE.keys.indexOf(fromKey)) setFromKey(key); };

  const rangeStart = monthKeyToDate(fromKey);
  const rangeEnd = new Date(addMonths(monthKeyToDate(toKey), 1) - 86400000); // last day of the "to" month
  const totalMs = rangeEnd - rangeStart;
  const pct = (date) => Math.max(0, Math.min(100, ((date - rangeStart) / totalMs) * 100));

  // Month-boundary ticks instead of the old fixed 5 - more detail on a
  // short window, thinned as the span grows so labels never crowd.
  const spanMonths = Math.max(1, Math.round(totalMs / (30.44 * 86400000)));
  const tickEvery = spanMonths > 24 ? 4 : spanMonths > 12 ? 2 : 1;
  const axisMarks = [];
  {
    let cur = rangeStart, i = 0;
    while (cur <= rangeEnd) {
      if (i % tickEvery === 0) {
        axisMarks.push({ label: cur.toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }), pct: pct(cur) });
      }
      cur = addMonths(cur, 1);
      i++;
    }
  }

  // Built from requests, not units.bookings - a completed requisition's
  // booking is deliberately excluded from unit.bookings upstream (it no
  // longer counts as active occupancy), but it should still show here,
  // greyed out, as part of the unit's history.
  const occupied = requests.flatMap((r, reqIndex) => {
    if (r.status !== "approved" && r.status !== "completed") return [];
    const u = units.find((unit) => unit.id === r.assignedUnitId);
    if (!u) return [];
    if (floorFilter !== "all" && u.floor !== floorFilter) return [];
    if (disciplineFilter !== "all" && r.discipline !== disciplineFilter) return [];
    const s = timelineRowStatus(r);
    if (urgencyFilters.size > 0 && !urgencyFilters.has(s.key)) return [];
    const start = new Date(r.startDate);
    const end = new Date(r.endDate);
    if (end < rangeStart || start > rangeEnd) return []; // entirely outside the selected window
    const o = { researcher: r.researcher, labGroup: r.labGroup, project: r.projectTitle, discipline: r.discipline, startDate: r.startDate, endDate: r.endDate };
    return [{ u, o, s, reqIndex, start: start < rangeStart ? rangeStart : start, end }];
  });

  // Pending requisitions aren't assigned to a unit yet - that's the whole
  // point of this lane: lining a pending request's date window up against
  // the unit rows below shows at a glance which ones are free to assign it
  // to. Independent of floor/discipline/urgency filters (those describe
  // existing bookings, not a not-yet-assigned request) - only clipped to
  // the visible date window like everything else here.
  const pending = requests.flatMap((r, reqIndex) => {
    if (r.status !== "pending") return [];
    const start = new Date(r.startDate);
    const end = new Date(r.endDate);
    if (end < rangeStart || start > rangeEnd) return [];
    return [{ reqIndex, researcher: r.researcher, labGroup: r.labGroup, project: r.projectTitle, unitType: r.unitType, startDate: r.startDate, endDate: r.endDate, start: start < rangeStart ? rangeStart : start, end }];
  });
  const pendingLanes = assignLanes(pending.slice().sort((a, b) => a.start - b.start));

  const occupiedByUnit = new Map();
  occupied.forEach((it) => {
    if (!occupiedByUnit.has(it.u.id)) occupiedByUnit.set(it.u.id, []);
    occupiedByUnit.get(it.u.id).push(it);
  });

  // One row per unit (not per requisition) - requisitions sharing a unit
  // share its row, laid out in lanes so genuinely overlapping ones stack
  // instead of covering each other, while non-overlapping ones fall back
  // to lane 0 and free stretches of the row read as visibly empty. The
  // view lists every unit on the floor - including ones with nothing
  // booked - so a free unit is as visible as a busy one, and a pending
  // request can be lined up against the free rows. The dashboard copy does
  // the same, scrolling inside its card.
  const groups = FLOORS
    .filter((f) => floorFilter === "all" || floorFilter === f)
    .map((f) => {
      const floorUnits = units.filter((u) => u.floor === f);
      const unitRows = floorUnits
        .slice()
        .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
        .map((u) => ({ u, items: assignLanes((occupiedByUnit.get(u.id) || []).slice().sort((a, b) => a.start - b.start)) }));
      return { floor: f, unitRows };
    })
    .filter((g) => g.unitRows.length);

  // Renders one unit's row - its requisitions all land on this single row,
  // in lanes only where their dates genuinely overlap, so a gap in the row
  // reads as free time and a lane stack reads as a clash. The unit label
  // opens that unit's detail modal (over the timeline, not navigating away).
  const renderUnitRow = ({ u, items }) => {
    // The unit's research area label (both for a shared reftech room).
    const rowDisciplines = Object.keys(DISCIPLINE_META).filter((k) => (u.disciplines || []).includes(k));
    const laneCount = Math.max(0, ...items.map((it) => it.lane)) + 1;
    const rowH = laneCount * TIMELINE_LANE_H + (laneCount - 1) * TIMELINE_LANE_GAP;
    return (
      <div key={u.id} className="flex items-start gap-2 text-xs">
        <button
          type="button"
          onClick={() => onSelectUnit && onSelectUnit(u)}
          className="flex-shrink-0 flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-[12.5px] font-bold text-left gc-clickable overflow-hidden sticky left-0 z-[11]"
          style={{ width: labelW, height: TIMELINE_LANE_H, color: "var(--ink-soft)", background: "var(--surface)" }}
          title={u.id}
        >
          {rowDisciplines.map((k) => <DisciplineIconPill key={k} discipline={k} />)}
          <span className="truncate">{u.id}</span>
        </button>
        <div className="relative flex-1 rounded-lg" style={{ height: rowH, background: "var(--surface-soft)" }}>
          {items.map(({ o, s, reqIndex, start, end, lane }) => {
            const left = pct(start);
            const width = Math.max(1.2, pct(end) - left);
            const top = lane * (TIMELINE_LANE_H + TIMELINE_LANE_GAP);
            const req = requests[reqIndex];
            const rowKey = `${u.id}:${reqIndex}`;
            const isHovered = hoveredRow === rowKey;
            return (
              <div key={rowKey}>
                <button
                  type="button"
                  onMouseEnter={() => setHoveredRow(rowKey)}
                  onMouseLeave={() => setHoveredRow((cur) => (cur === rowKey ? null : cur))}
                  onFocus={() => setHoveredRow(rowKey)}
                  onBlur={() => setHoveredRow((cur) => (cur === rowKey ? null : cur))}
                  onClick={() => onNavigate && onNavigate(requisitionTab(req.status), reqIndex)}
                  className="absolute rounded-lg flex items-center px-2.5"
                  style={{
                    left: `${left}%`, width: `${width}%`, top, height: TIMELINE_LANE_H,
                    // Outlined in the status colour with a light tint of it inside.
                    background: `color-mix(in srgb, ${s.color} 12%, var(--surface))`, border: `2px solid ${s.color}`, cursor: "pointer",
                  }}
                >
                  <span className="text-[11.5px] font-bold truncate" style={{ color: s.color }}>{o.researcher}</span>
                </button>
                {/* hover detail card - visibility driven by React state (not a CSS-only hover selector) */}
                {isHovered && (
                  <div
                    className="absolute z-20 rounded-xl p-3.5 text-left"
                    style={{ left: `${left}%`, top: top + TIMELINE_LANE_H + 6, minWidth: 240, background: "var(--surface)", border: "1px solid var(--border)", boxShadow: "0 10px 30px -12px rgba(22,33,29,0.25)" }}
                  >
                    <div className="text-[13px] font-extrabold mb-0.5">{o.researcher}</div>
                    <div className="text-[12px] font-semibold mb-1.5" style={{ color: "var(--ink-soft)" }}>{piDisplay(o.labGroup)}</div>
                    <div className="text-[12px] mb-1" style={{ color: "var(--ink-soft)" }}>{o.project}</div>
                    <div className="text-[12px] font-semibold mb-1.5 flex items-center gap-1" style={{ color: "var(--ink-soft)" }}>
                      <MapPin size={11} />{u.id} · {FLOOR_LABEL[u.floor]}, {u.room}
                    </div>
                    <div className="text-[12px] font-bold" style={{ color: s.color }}>
                      {fmtGB(o.startDate)} → {fmtGB(o.endDate)}{s.key === "overdue" ? ` · +${Math.abs(daysUntil(o.endDate))}d overdue` : ""}
                    </div>
                    <div className="text-[11px] font-bold mt-1.5" style={{ color: "var(--accent-dark)" }}>Click bar to view requisition →</div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div>
      {!compact && (
        <p className="text-[13px] mb-4" style={{ color: "var(--ink-soft)" }}>
          Each bar spans one requisition, from its start date to its end date. The dashed line marks today - bars
          ending before it (red) are overdue returns.
        </p>
      )}

      {/* Filters are full-screen only - the dashboard preview is a fixed
          highlights list, not something worth narrowing down. Split into
          two calmer rows instead of one crowded line: scope (floor, area,
          date range) on top, status - the only row that's inherently
          colourful, since its colours double as the bar-colour legend -
          on its own line below, muted to neutral until a status is
          actually toggled on so it doesn't compete with everything else. */}
      {!compact && (
        <div className="mb-5 space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <select value={floorFilter} onChange={(e) => setFloorFilter(e.target.value)} className="gc-input w-auto font-semibold" style={{ maxWidth: 150 }}>
              <option value="all">All Floors</option>
              {FLOORS.map((f) => <option key={f} value={f}>{FLOOR_LABEL[f]}</option>)}
            </select>
            <DisciplineFilterPills value={disciplineFilter} onChange={setDisciplineFilter} />
            <div className="flex items-center gap-2 ml-auto">
              <MonthPickerButton label="From" value={fromKey} keys={TIMELINE_MONTH_RANGE.keys} fullLabels={TIMELINE_MONTH_RANGE.fullLabels} onSelect={handleFrom} align="left" />
              <span className="text-xs font-semibold" style={{ color: "var(--ink-faint)" }}>to</span>
              <MonthPickerButton label="To" value={toKey} keys={TIMELINE_MONTH_RANGE.keys} fullLabels={TIMELINE_MONTH_RANGE.fullLabels} onSelect={handleTo} align="right" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-3" style={{ borderTop: "1px solid var(--border)" }}>
            {TIMELINE_STATUS_OPTIONS.map((o) => {
              const active = urgencyFilters.has(o.key);
              return (
                <button
                  key={o.key}
                  onClick={() => toggleUrgency(o.key)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border"
                  style={{
                    // Active state matches the bars themselves (soft fill +
                    // coloured border/text), not an inverted solid fill -
                    // so the pill you toggled on looks like what it's
                    // filtering for on the timeline below.
                    background: active ? o.soft : "var(--surface)",
                    color: active ? o.color : "var(--ink-soft)",
                    borderColor: active ? o.color : "var(--border)",
                  }}
                >
                  <span style={{ width: 9, height: 9, borderRadius: "50%", background: o.color, flexShrink: 0 }} />
                  {o.label}
                </button>
              );
            })}
            {urgencyFilters.size > 0 && (
              <button onClick={() => setUrgencyFilters(new Set())} className="text-xs font-bold underline px-1" style={{ color: "var(--ink-faint)" }}>Clear</button>
            )}
          </div>
        </div>
      )}

      {/* Full screen on phones: scroll the chart sideways rather than squash the bars. */}
      <div className={compact ? undefined : "overflow-x-auto gc-scroll"}><div ref={chartRef} className="relative" style={compact ? undefined : { minWidth: 720 }}>
      {/* Drag the edge of the unit-name column to resize it. */}
      <div
        onPointerDown={startLabelResize} onDoubleClick={resetLabelW}
        className="absolute top-0 bottom-0 z-[12] group" role="separator" aria-orientation="vertical" aria-label="Resize unit names"
        title="Drag to widen the unit names · double-click to reset"
        style={{ left: labelW, width: 10, cursor: "col-resize", touchAction: "none" }}
      >
        <span className="block h-full mx-auto opacity-0 group-hover:opacity-100 transition-opacity" style={{ width: 2, background: "var(--border)" }} />
      </div>
      <div className="flex h-6 pb-1 mb-1 sticky top-0 z-[13]" style={{ background: "var(--surface)" }}>
        {/* pinned blank corner, so month labels don't slide under the unit names when scrolled */}
        <span className="flex-shrink-0 sticky left-0 z-[11]" style={{ width: labelW + 8, background: "var(--surface)" }} />
        <div className="relative flex-1">
          {axisMarks.map((m, i) => (
            <span key={i} className={`absolute text-[11px] font-semibold whitespace-nowrap ${m.pct < 3 ? "" : "-translate-x-1/2"}`} style={{ left: `${m.pct}%`, color: "var(--ink-faint)" }}>{m.label}</span>
          ))}
        </div>
      </div>

      <div className="relative">
        <div className="absolute top-0 bottom-0 border-l border-dashed pointer-events-none z-10" style={{ left: `calc(${labelW + 8}px + (100% - ${labelW + 8}px) * ${pct(TODAY) / 100})`, borderColor: "var(--ink-faint)" }} />

        {/* Pending requests, lined up against their requested dates -
            lets an admin see at a glance which units below are free during
            that window, before they've been assigned to one. */}
        {pendingLanes.length > 0 && (
          <div className="flex items-start gap-2 text-xs mb-4 pb-4" style={{ borderBottom: "1px dashed var(--border)" }}>
            <span className="flex-shrink-0 flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-[12.5px] font-bold sticky left-0 z-[11]" style={{ width: labelW, height: TIMELINE_LANE_H, color: PENDING_DASH, background: "var(--surface)" }}>
              <Clock size={11} className="flex-shrink-0" /> <span className="truncate">Pending</span>
            </span>
            <div
              className="relative flex-1 rounded-lg"
              style={{
                height: Math.max(0, ...pendingLanes.map((p) => p.lane)) * (TIMELINE_LANE_H + TIMELINE_LANE_GAP) + TIMELINE_LANE_H,
                // Plain (not opacity-faded) background - `opacity` on this
                // wrapper would create its own stacking context and trap
                // the hover card's z-index inside it, rendering the card
                // behind the unit rows below instead of above them.
                background: "var(--surface-soft)",
              }}
            >
              {pendingLanes.map((p) => {
                const left = pct(p.start);
                const width = Math.max(1.2, pct(p.end) - left);
                const top = p.lane * (TIMELINE_LANE_H + TIMELINE_LANE_GAP);
                const rowKey = `pending-${p.reqIndex}`;
                const isHovered = hoveredRow === rowKey;
                return (
                  <div key={rowKey}>
                    <button
                      type="button"
                      onMouseEnter={() => setHoveredRow(rowKey)}
                      onMouseLeave={() => setHoveredRow((cur) => (cur === rowKey ? null : cur))}
                      onFocus={() => setHoveredRow(rowKey)}
                      onBlur={() => setHoveredRow((cur) => (cur === rowKey ? null : cur))}
                      onClick={() => onNavigate && onNavigate("pending", p.reqIndex)}
                      className="absolute rounded-lg flex items-center px-2.5"
                      style={{
                        left: `${left}%`, width: `${width}%`, top, height: TIMELINE_LANE_H,
                        background: "var(--surface)", border: `1.5px dashed ${PENDING_DASH}`, cursor: "pointer",
                      }}
                    >
                      <span className="text-[11.5px] font-bold truncate" style={{ color: "var(--ink)" }}>{p.researcher}</span>
                    </button>
                    {isHovered && (
                      <div
                        className="absolute z-20 rounded-xl p-3.5 text-left"
                        style={{ left: `${left}%`, top: top + TIMELINE_LANE_H + 6, minWidth: 240, background: "var(--surface)", border: "1px solid var(--border)", boxShadow: "0 10px 30px -12px rgba(22,33,29,0.25)" }}
                      >
                        <div className="text-[13px] font-extrabold mb-0.5">{p.researcher}</div>
                        <div className="text-[12px] font-semibold mb-1.5" style={{ color: "var(--ink-soft)" }}>{piDisplay(p.labGroup)}</div>
                        <div className="text-[12px] mb-1" style={{ color: "var(--ink-soft)" }}>{p.project}</div>
                        <div className="text-[12px] font-semibold mb-1.5" style={{ color: "var(--ink-soft)" }}>
                          {p.unitType === "reftech" ? "Reftech Room" : "Growth Cabinet"} requested
                        </div>
                        <div className="text-[12px] font-bold" style={{ color: "var(--ink-soft)" }}>{fmtGB(p.startDate)} → {fmtGB(p.endDate)}</div>
                        <div className="text-[11px] font-bold mt-1.5" style={{ color: "var(--accent-dark)" }}>Click to review this requisition →</div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Where the units would go: say why there's nothing, rather than nothing at all. */}
        {groups.length === 0 && (
          <p className="text-sm py-6 text-center" style={{ color: "var(--ink-faint)" }}>{compact ? "No cabinets or Reftech rooms yet." : "No cabinets or Reftech rooms match these filters."}</p>
        )}
        {compact && groups.length > 0 && occupied.length === 0 && (
          <div className="flex gap-2 mb-4">
            <span className="flex-shrink-0" style={{ width: labelW }} />
            <div className="relative z-[11] flex-1 text-[12.5px] text-center rounded-lg py-2.5" style={{ color: "var(--ink-faint)", border: "1px dashed var(--border)", background: "var(--surface)" }}>No bookings yet. Approved requisitions appear here.</div>
          </div>
        )}

        <div className="space-y-5">
          {groups.map((g) => {
            // Cabinets sharing a physical room cluster together under a
            // room subheading, so it's obvious at a glance which room is
            // free vs. booked out - only in the full (non-compact) view,
            // where there's room for the extra hierarchy.
            const byRoom = new Map();
            g.unitRows.forEach((row) => {
              if (!byRoom.has(row.u.room)) byRoom.set(row.u.room, []);
              byRoom.get(row.u.room).push(row);
            });
            const roomGroups = Array.from(byRoom.entries())
              .map(([room, rows]) => ({ room, rows }))
              .sort((a, b) => a.room.localeCompare(b.room, undefined, { numeric: true }));
            return (
              <div key={g.floor}>
                <div className="flex items-center gap-2 mb-2 sticky left-0 w-max z-[11]">
                  <span style={{ width: 3, height: 13, borderRadius: 2, background: "var(--accent-dark)" }} />
                  <span className="text-[13px] font-extrabold gc-display">{FLOOR_LABEL[g.floor] || g.floor}</span>
                  <span className="text-[11.5px] font-semibold" style={{ color: "var(--ink-faint)" }}>{g.unitRows.filter((r) => r.items.length).length} of {g.unitRows.length} booked</span>
                </div>
                {compact ? (
                  <div className="space-y-1.5">{g.unitRows.map(renderUnitRow)}</div>
                ) : (
                  <div className="space-y-3">
                    {roomGroups.map((rg) => (
                      <div key={rg.room}>
                        <div className="text-[11px] font-bold uppercase tracking-wide mb-1.5 ml-1 sticky left-0 w-max" style={{ color: "var(--ink-faint)" }}>{rg.room}</div>
                        <div className="space-y-1.5">{rg.rows.map(renderUnitRow)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      </div></div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Inventory / map                                                        */
/* ---------------------------------------------------------------------- */
/* A unit tile's lights-on hours: a 24-hour bar, lit from dawn to dusk
   (wrapping past midnight when dusk is earlier than dawn), with the two
   times marked under it. */
function DayBar({ dawn, dusk, cycle }) {
  const on = dayFraction(dawn), off = dayFraction(dusk);
  // Equal times means lights on round the clock (24:0).
  const lit = on === off ? [[0, 1]] : on < off ? [[on, off]] : [[0, off], [on, 1]];
  // Keep the time labels inside the bar's ends.
  const at = (f) => `${Math.min(Math.max(f * 100, 11), 89)}%`;
  return (
    <div className="mb-1.5" style={{ background: "var(--chip-bg)", borderRadius: 10, padding: "8px 10px 7px" }}>
      <div className="flex items-center justify-between">
        <span style={{ color: "var(--chip-label)", fontSize: 9, fontWeight: 700, letterSpacing: "0.07em" }}>LIGHTS</span>
        {cycle && <span className="text-white" style={{ fontSize: 11, fontWeight: 800 }}>{cycle}</span>}
      </div>
      <div className="relative" style={{ height: 10, borderRadius: 5, background: "#2A3A34", margin: "6px 0 4px" }}>
        {lit.map(([a, b]) => (
          <div key={a} className="absolute top-0 bottom-0" style={{ left: `${a * 100}%`, width: `${(b - a) * 100}%`, borderRadius: 5, background: "#FFFFFF" }} />
        ))}
      </div>
      <div className="relative text-white" style={{ height: 14, fontSize: 10.5, fontWeight: 800 }}>
        <span className="absolute whitespace-nowrap" style={{ left: at(on), transform: "translateX(-50%)" }}>{dawn}</span>
        <span className="absolute whitespace-nowrap" style={{ left: at(off), transform: "translateX(-50%)" }}>{dusk}</span>
      </div>
    </div>
  );
}
function UnitCard({ unit, onClick }) {
  const isReftech = unit.type === "reftech";
  const upcoming = upcomingBookings(unit);
  // Cabinets are meant to only hold one booking at a time - more than one
  // active means an admin edit created an overlap. Surfaced here too (not
  // just on the unit detail page) so it's visible without opening it.
  // Hidden once the overlap has been explicitly approved as intentional.
  const currentForClash = currentBookingsList(unit);
  // The research area(s) the unit is labelled for on its add/edit form.
  const disciplines = Object.keys(DISCIPLINE_META).filter((k) => (unit.disciplines || []).includes(k));
  const hasClash = !isReftech && currentForClash.length > 1 && !isClashAcknowledged(unit, currentForClash);
  const us = unit.settings || {};
  // With both dawn and dusk set, the light cycle moves onto the day bar
  // below; otherwise it stays a box of its own.
  const hasDayBar = !!(us.dawnTime && us.duskTime);
  const unitText = (t) => <span style={{ fontSize: 10, color: "var(--chip-label)" }}>{t}</span>;
  const settingReadouts = [
    isSet(us.dayTemp) && isSet(us.nightTemp) && { lbl: "DAY / NIGHT", val: <>{us.dayTemp}° {unitText("/")} {us.nightTemp}°</> },
    isSet(us.dayTemp) && !isSet(us.nightTemp) && { lbl: "TEMP", val: `${us.dayTemp}°C` },
    !isSet(us.dayTemp) && isSet(us.nightTemp) && { lbl: "NIGHT", val: `${us.nightTemp}°C` },
    isSet(us.humidity) && { lbl: "RH", val: `${us.humidity}%` },
    !hasDayBar && us.lightCycle && { lbl: "CYCLE", val: us.lightCycle, small: true },
    isSet(us.lightIntensity) && { lbl: "LIGHT", val: <>{us.lightIntensity} {unitText("µmol")}</> },
    !hasDayBar && us.dawnTime && { lbl: "DAWN", val: us.dawnTime },
    !hasDayBar && us.duskTime && { lbl: "DUSK", val: us.duskTime },
  ].filter(Boolean);
  // Up to three across a cabinet tile; four go 2 x 2 there (one row on a
  // double-width reftech tile) rather than three and a straggler.
  const n = settingReadouts.length;
  const readoutColumns = n <= 3 ? n : n === 4 ? (isReftech ? 4 : 2) : 3;
  // Current requisitions (most urgent first), then upcoming ones by start.
  const allRows = [...currentForClash.slice().sort((a, b) => new Date(a.endDate) - new Date(b.endDate)), ...upcoming];
  const tileRows = allRows.slice(0, 3);
  const hiddenCount = allRows.length - tileRows.length;


  return (
    <button
      onClick={onClick}
      className={`group text-left rounded-2xl overflow-hidden border transition-all hover:-translate-y-0.5 hover:shadow-lg flex flex-col p-4 ${isReftech ? "sm:col-span-2" : ""}`}
      style={{ borderColor: "var(--border)", background: "var(--surface)" }}
    >
      <div className="flex items-start justify-between mb-2 gap-2">
        <div className="gc-display text-lg font-extrabold leading-tight min-w-0 break-words">{unit.id}</div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {hasClash && (
            <span className="inline-flex items-center gap-1 rounded-full font-bold px-2 py-0.5 text-[10px]" style={{ background: "var(--overdue-soft)", color: "var(--overdue)" }} title="Overlapping requisitions on this cabinet">
              <AlertTriangle size={10} /> Clash
            </span>
          )}
          <StatusTag unit={unit} />
        </div>
      </div>
      <div className="text-[12px] mb-2.5" style={{ color: "var(--ink-soft)" }}>
        {unit.manufacturer} {unit.model}
      </div>

      {/* room - the most-checked field, given its own prominent chip */}
      <div className="mb-3"><RoomChip unit={unit} /></div>

      {/* The unit's current settings (set on the add/edit unit form) - only
          the ones filled in, and nothing at all when none are. */}
      {settingReadouts.length > 0 && (
        <div className="grid gap-1.5 mb-1.5" style={{ gridTemplateColumns: `repeat(${readoutColumns}, minmax(0, 1fr))` }}>
          {settingReadouts.map((r) => (
            <div key={r.lbl} className="gc-readout"><div className="lbl">{r.lbl}</div><div className="val text-white" style={{ fontSize: r.small ? 12 : 14, whiteSpace: r.small ? "normal" : "nowrap" }}>{r.val}</div></div>
          ))}
        </div>
      )}
      {hasDayBar && <DayBar dawn={us.dawnTime} dusk={us.duskTime} cycle={us.lightCycle} />}
      {(settingReadouts.length > 0 || hasDayBar) && <div className="mb-1.5" />}

      {/* tags - the unit's research area(s), CO2, dimming */}
      <div className="flex flex-wrap gap-1.5 mb-3">
        {disciplines.map((k) => <DisciplineIconPill key={k} discipline={k} />)}
        {unit.co2Control && <span className="gc-tag" style={{ background: CATEGORY_GREY.bg, color: CATEGORY_GREY.ink, borderColor: CATEGORY_GREY.border }}>CO₂</span>}
        {unit.dimmingControl && <span className="gc-tag" style={{ background: CATEGORY_GREY.bg, color: CATEGORY_GREY.ink, borderColor: CATEGORY_GREY.border }}>Dimming</span>}
      </div>

      {/* Requisitions on this unit as status-stripe rows (name, species, PI,
          dates): what's in it now, then the next one booked. Capped at
          three rows so tiles stay a similar size. */}
      <div className="mt-auto space-y-1.5" style={{ minHeight: 88 }}>
        {tileRows.map((b) => <TileBookingRow key={b.id} booking={b} />)}
        {hiddenCount > 0 && (
          <div className="text-[11px] font-bold px-1" style={{ color: "var(--ink-soft)" }}>+{hiddenCount} more requisition{hiddenCount !== 1 ? "s" : ""}</div>
        )}
        {tileRows.length === 0 && unit.status === "service" && (
          <TileStripe color={STATUS_STRONG.service.color}>
            <div className="text-[12.5px] font-bold py-2" style={{ color: "var(--ink)" }}>
              Out of service{unit.serviceLog[0] ? ` · serviced ${fmtGB(unit.serviceLog[0].date)} by ${unit.serviceLog[0].engineer}` : ""}
            </div>
          </TileStripe>
        )}
      </div>
    </button>
  );
}

const FILTER_CHIPS = [
  { key: "all", label: "All Statuses" }, { key: "free", label: "Free" }, { key: "occupied", label: "Occupied" },
  { key: "warning", label: "Ending soon" }, { key: "overdue", label: "Overdue" }, { key: "service", label: "Out of Service" },
];

/* Inventory "Photos" view: a unit as its photo, for finding a cabinet by
   how it looks when you've forgotten its name. Keeps the ID, manufacturer and
   model, room and status; a unit without a photo gets an "Add photo" button
   (on phones the picker offers the camera). */
function UnitPhotoCard({ unit, onClick, onUpdatePhoto }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const isReftech = unit.type === "reftech";
  const current = currentBookingsList(unit);
  const hasClash = !isReftech && current.length > 1 && !isClashAcknowledged(unit, current);
  const handleFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setBusy(true);
    try { await onUpdatePhoto(unit.id, file); } finally { setBusy(false); e.target.value = ""; }
  };
  return (
    <div
      role="button" tabIndex={0} onClick={onClick}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } }}
      className="group text-left rounded-2xl overflow-hidden border transition-all hover:-translate-y-0.5 hover:shadow-lg flex flex-col cursor-pointer min-w-0"
      style={{ borderColor: "var(--border)", background: "var(--surface)" }}
    >
      <div className="relative" style={{ aspectRatio: "4 / 3", background: "var(--surface-soft)" }}>
        {unit.photoDataUrl ? (
          <img src={unit.photoThumbUrl || unit.photoDataUrl} alt={`${unit.id} photo`} loading="lazy" decoding="async" className="absolute inset-0 w-full h-full object-contain" />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center px-2 pt-7"
            style={{ background: "repeating-linear-gradient(135deg, var(--surface-soft) 0 10px, var(--surface) 10px 20px)", color: "var(--ink-faint)" }}>
            <Camera size={18} />
            <span className="text-[11.5px] font-semibold">No photo yet</span>
            {onUpdatePhoto && (
              <>
                <button
                  type="button" disabled={busy}
                  onClick={(e) => { e.stopPropagation(); inputRef.current && inputRef.current.click(); }}
                  className="flex items-center gap-1.5 text-xs font-bold px-2.5 py-1.5 rounded-lg disabled:opacity-50"
                  style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--accent-dark)" }}
                >
                  <Camera size={13} /> {busy ? "Uploading…" : "Add photo"}
                </button>
                <input ref={inputRef} type="file" accept="image/*" onChange={handleFile} onClick={(e) => e.stopPropagation()} className="hidden" />
              </>
            )}
          </div>
        )}
        <div className="absolute top-2 right-2 flex items-center gap-1.5" style={{ filter: unit.photoDataUrl ? "drop-shadow(0 1px 3px rgba(0,0,0,0.35))" : undefined }}>
          {hasClash && (
            <span className="inline-flex items-center gap-1 rounded-full font-bold px-2 py-0.5 text-[10px]" style={{ background: "var(--overdue-soft)", color: "var(--overdue)" }} title="Overlapping requisitions on this cabinet">
              <AlertTriangle size={10} /> Clash
            </span>
          )}
          <StatusTag unit={unit} />
        </div>
      </div>
      <div className="p-3 sm:p-4 flex flex-col gap-1.5 min-w-0">
        <div className="gc-display text-base sm:text-lg font-extrabold leading-none truncate">{unit.id}</div>
        <div className="text-[12px] truncate" style={{ color: "var(--ink-soft)" }}>{unit.manufacturer} {unit.model}</div>
        <div className="mt-0.5"><RoomChip unit={unit} /></div>
      </div>
    </div>
  );
}

function InventoryPage({ units, onSelect, onAddNew, initialFilter, onFilterChange, onUpdatePhoto }) {
  // Details (the normal cards) or Photos; remembered per browser.
  const [view, setView] = useState(() => { try { return localStorage.getItem("gs-inventory-view") === "photos" ? "photos" : "details"; } catch { return "details"; } });
  const chooseView = (v) => { setView(v); try { localStorage.setItem("gs-inventory-view", v); } catch { /* storage blocked - just don't remember */ } };
  const [query, setQuery] = useState(initialFilter?.query || "");
  const [statusFilter, setStatusFilter] = useState(initialFilter?.status || "all");
  const [typeFilter, setTypeFilter] = useState(initialFilter?.type || "all");
  const [disciplineFilter, setDisciplineFilter] = useState(initialFilter?.discipline || "all");
  const [labGroupFilter, setLabGroupFilter] = useState(initialFilter?.labGroup || "all");
  const [floorFilter, setFloorFilter] = useState(initialFilter?.floor || "all");

  // Report every filter change back up, so when this page remounts (e.g.
  // leaving via the sidebar and coming back) it restores what the admin
  // last picked, not whatever filter a dashboard tile first opened it with.
  useEffect(() => {
    if (onFilterChange) onFilterChange({ query, status: statusFilter, type: typeFilter, discipline: disciplineFilter, labGroup: labGroupFilter, floor: floorFilter });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onFilterChange is a state setter
  }, [query, statusFilter, typeFilter, disciplineFilter, labGroupFilter, floorFilter]);

  const cabinetCount = units.filter((u) => u.type === "cabinet").length;
  const reftechCount = units.filter((u) => u.type === "reftech").length;

  const filtered = units.filter((u) => {
    const s = displayStatus(u);
    // Checks every currently-active booking, not just unitOccupant()'s
    // first one - otherwise a unit with more than one active booking (a
    // reftech room's normal simultaneous occupants, or a cabinet clash)
    // could wrongly disappear from a lab-group/discipline/search match
    // that a booking other than the first one actually satisfies.
    const currentAll = currentBookingsList(u);
    // Punctuation/case-insensitive - "GC01" or "gc 01" should still find
    // "GC-01" - strip everything but letters/digits from both sides
    // before comparing, rather than requiring an exact-punctuation match.
    const q = normalizeSearch(query);
    const matchesQuery = q === "" || normalizeSearch(u.id).includes(q) || normalizeSearch(u.room).includes(q) ||
      currentAll.some((occ) =>
        normalizeSearch(occ.labGroup).includes(q) ||
        normalizeSearch(occ.researcher).includes(q) ||
        normalizeSearch(PI_BY_LAB[occ.labGroup] || "").includes(q)
      );
    return matchesQuery
      && (statusFilter === "all" || s.key === statusFilter)
      && (typeFilter === "all" || u.type === typeFilter)
      && (disciplineFilter === "all" || (u.disciplines || []).includes(disciplineFilter))
      && (labGroupFilter === "all" || currentAll.some((occ) => occ.labGroup === labGroupFilter))
      && (floorFilter === "all" || u.floor === floorFilter);
  });
  const groups = FLOORS
    .map((f) => ({
      label: FLOOR_LABEL[f], floor: f,
      items: filtered.filter((u) => u.floor === f).sort((a, b) => a.room.localeCompare(b.room, undefined, { numeric: true })),
    }))
    .filter((g) => g.items.length);

  return (
    <div>
      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <div>
          <h1 className="gc-display text-2xl font-extrabold">Inventory</h1>
        </div>
        <div className="flex items-center gap-2.5 flex-shrink-0">
          <button onClick={onAddNew} className="flex items-center gap-1.5 text-sm font-bold px-4 py-2.5 rounded-xl" style={{ background: "var(--btn-accent)", color: "white" }}>
            <Refrigerator size={15} /> Add unit
          </button>
        </div>
      </div>

      {/* segmented type tabs with live counts */}
      <div className="inline-flex items-center p-1 rounded-2xl mb-5" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
        {[
          { key: "all", label: "All Units", short: "All", count: units.length },
          { key: "cabinet", label: "Growth Cabinets", short: "Cabinets", count: cabinetCount },
          { key: "reftech", label: "Reftech Rooms", short: "Reftech", count: reftechCount },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTypeFilter(t.key)}
            className="flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl text-sm font-bold whitespace-nowrap"
            style={{ background: typeFilter === t.key ? "var(--sidebar-bg)" : "transparent", color: typeFilter === t.key ? "#fff" : "var(--ink-soft)" }}
          >
            {t.short ? <><span className="sm:hidden">{t.short}</span><span className="hidden sm:inline">{t.label}</span></> : t.label}
            <span
              className="text-[11px] font-extrabold px-2 py-0.5 rounded-full"
              style={{ background: typeFilter === t.key ? "rgba(255,255,255,0.15)" : "var(--surface-soft)", color: typeFilter === t.key ? "#fff" : "var(--ink-faint)" }}
            >
              {t.count}
            </span>
          </button>
        ))}
      </div>

      {labGroupFilter !== "all" && (
        <div className="flex items-center gap-2 mb-4 text-sm px-4 py-2.5 rounded-xl" style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--ink-soft)" }}>
          <span style={{ width: 9, height: 9, borderRadius: 3, flexShrink: 0, background: OKABE_ITO[Math.max(0, LAB_GROUPS.indexOf(labGroupFilter)) % OKABE_ITO.length] }} />
          Showing units held by <strong style={{ color: "var(--ink)" }}>{piDisplay(labGroupFilter)}</strong>
          <button onClick={() => setLabGroupFilter("all")} className="ml-auto flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-full" style={{ background: "var(--sidebar-bg)", color: "#fff" }}><X size={12} /> Clear</button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5 mb-4">
        <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl flex-1 min-w-[240px]" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
          <Search size={15} style={{ color: "var(--ink-faint)" }} />
          <input placeholder="Search by ID, room, researcher, or PI…" value={query} onChange={(e) => setQuery(e.target.value)} className="text-sm outline-none flex-1 bg-transparent" />
        </div>
        <DisciplineFilterPills value={disciplineFilter} onChange={setDisciplineFilter} />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="gc-input w-auto font-semibold" style={{ maxWidth: 150 }}>
          {FILTER_CHIPS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
        <div className="inline-flex items-center p-0.5 rounded-xl" role="group" aria-label="View" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
          {[{ key: "details", label: "Details", Icon: LayoutList }, { key: "photos", label: "Photos", Icon: ImageIcon }].map(({ key, label, Icon }) => (
            <button
              key={key} onClick={() => chooseView(key)} aria-pressed={view === key}
              className="flex items-center gap-1.5 px-3 py-2 rounded-[10px] text-xs font-bold"
              style={{ background: view === key ? "var(--sidebar-bg)" : "transparent", color: view === key ? "#fff" : "var(--ink-soft)" }}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
        <span className="text-xs gc-mono font-semibold ml-auto" style={{ color: "var(--ink-faint)" }}>{filtered.length} of {units.length}</span>
      </div>

      {/* floor filter as individual buttons - quicker for admins than a dropdown */}
      <div className="flex flex-wrap items-center gap-1.5 mb-6">
        <button
          onClick={() => setFloorFilter("all")}
          className="px-3.5 py-1.5 rounded-full text-xs font-bold"
          style={{ background: floorFilter === "all" ? "var(--sidebar-bg)" : "var(--surface)", color: floorFilter === "all" ? "#fff" : "var(--ink-soft)", border: floorFilter === "all" ? "none" : "1px solid var(--border)" }}
        >
          All Floors
        </button>
        {FLOORS.map((f) => (
          <button
            key={f}
            onClick={() => setFloorFilter(f)}
            className="px-3.5 py-1.5 rounded-full text-xs font-bold"
            style={{ background: floorFilter === f ? "var(--sidebar-bg)" : "var(--surface)", color: floorFilter === f ? "#fff" : "var(--ink-soft)", border: floorFilter === f ? "none" : "1px solid var(--border)" }}
          >
            {FLOOR_LABEL[f]}
          </button>
        ))}
      </div>

      <div className="space-y-8">
        {groups.map((g, gi) => (
          <section key={gi}>
            <div className="flex items-center gap-2.5 mb-3.5">
              <span style={{ width: 4, height: 16, borderRadius: 2, background: "var(--accent-dark)" }} />
              <h3 className="gc-display text-[15px] font-extrabold">{g.label}</h3>
              <span className="text-[12.5px] font-semibold" style={{ color: "var(--ink-faint)" }}>{g.items.length} unit{g.items.length !== 1 ? "s" : ""}</span>
            </div>
            {view === "photos" ? (
              <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3.5">
                {g.items.map((u) => <UnitPhotoCard key={u.id} unit={u} onClick={() => onSelect(u)} onUpdatePhoto={onUpdatePhoto} />)}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                {g.items.map((u) => <UnitCard key={u.id} unit={u} onClick={() => onSelect(u)} />)}
              </div>
            )}
          </section>
        ))}
        {filtered.length === 0 && <p className="text-sm text-center py-10" style={{ color: "var(--ink-faint)" }}>No units match your filters.</p>}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Unit detail drawer / full page + editable service log                  */
/* ---------------------------------------------------------------------- */
/* Plain grey-caps label, no underline - used for every section header in the unit modal */
function SectionLabel({ children }) {
  return <h3 className="gc-display text-[13px] font-bold" style={{ color: "var(--ink)" }}>{children}</h3>;
}
/* Grey box heading used for the spec boxes (Asset Info / Environment & Controls / requisition sections) */
function BoxLabel({ children }) {
  return <h3 className="gc-display text-[13px] font-bold mb-2.5" style={{ color: "var(--ink)" }}>{children}</h3>;
}
/* Definition-list style field row - label left, value right, a hairline divider between rows.
   Arranged two-up by the caller (FieldGrid) so it stays compact without feeling like a spreadsheet. */
// `was` marks the row as changed by an amendment awaiting review: label and
// value in red, with the previous value underneath.
function FieldPair({ label, value, was }) {
  const changed = was !== undefined;
  return (
    <div className="grid items-baseline gap-3 py-2.5 min-w-0" style={{ gridTemplateColumns: "auto 1fr", borderTop: "1px solid rgba(22,33,29,0.07)" }}>
      <span className="text-[12.5px]" style={{ color: changed ? "var(--overdue)" : "var(--ink-faint)", fontWeight: changed ? 600 : 400 }}>{label}</span>
      <span className="text-[13px] font-medium text-right min-w-0" style={{ color: changed ? "var(--overdue)" : "var(--ink)", overflowWrap: "break-word", wordBreak: "break-word" }}>
        {value}
        {changed && <span className="block text-[11.5px] font-normal mt-0.5" style={{ color: "var(--ink-faint)" }}>was {was}</span>}
      </span>
    </div>
  );
}
/* Wraps a set of FieldPairs in the two-column layout, with the box heading's bottom border
   serving as the divider above the first row of each column. */
function FieldGrid({ children }) {
  return <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">{children}</div>;
}
/* Light grey rounded box wrapper for the spec sections */
function InfoBox({ children, className = "" }) {
  return <div className={`rounded-2xl px-5 py-4 ${className}`} style={{ background: "var(--surface-soft)" }}>{children}</div>;
}
function AssetInfoCard({ unit }) {
  const isReftech = unit.type === "reftech";
  return (
    <InfoBox>
      <BoxLabel>Info</BoxLabel>
      <FieldGrid>
        <FieldPair label="Status" value={<StatusTag unit={unit} big />} />
        <FieldPair label="Type" value={isReftech ? "Reftech Room" : "Growth Cabinet"} />
        <FieldPair label="Research area" value={UNIT_AREA_OPTIONS.find((o) => o.value === unitAreaValue(unit.disciplines)).label} />
        <FieldPair label="Location" value={<RoomChip unit={unit} size="sm" />} />
        <FieldPair label="Manufacturer" value={unit.manufacturer} />
        <FieldPair label="Model" value={unit.model} />
        <FieldPair label="TSCAN ID" value={unit.tscanId} />
        <FieldPair label="Asset No." value={unit.assetNumber} />
        <FieldPair label="Serial No." value={unit.serialNumber} />
        <FieldPair label="Installed" value={fmtGB(unit.installDate)} />
      </FieldGrid>
    </InfoBox>
  );
}
// The unit's current settings (set temps, RH, light) show on its tile, so
// they aren't repeated here.
function EnvironmentControlsCard({ unit }) {
  const isReftech = unit.type === "reftech";
  return (
    <InfoBox>
      <BoxLabel>Environment &amp; Controls</BoxLabel>
      <FieldGrid>
        {!isReftech && <FieldPair label="Shelves" value={unit.shelves} />}
        <FieldPair label="Temp range" value={`${unit.tempRange[0]}–${unit.tempRange[1]}°C`} />
        <FieldPair label="Humidity range" value={`${unit.humidityRange[0]}–${unit.humidityRange[1]}%`} />
        <FieldPair label="Lighting type" value={unit.lightingType} />
        <FieldPair label="Ballasts" value={unit.ballasts} />
        <FieldPair label="Dimming control" value={unit.dimmingControl ? "Yes" : "No"} />
        <FieldPair label="CO₂ control" value={unit.co2Control ? "Yes" : "No"} />
      </FieldGrid>
    </InfoBox>
  );
}

function ServiceLogEditor({ unit, onUpdate, categories, onAddCategory, onRemoveCategory }) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [newCat, setNewCat] = useState("");
  const [date, setDate] = useState(localISODate());
  const [category, setCategory] = useState(categories[0] || "");
  const [confirmingRemove, setConfirmingRemove] = useState(null); // entry awaiting delete confirmation
  const [status, setStatus] = useState("completed");
  const [engineer, setEngineer] = useState("");
  const [cost, setCost] = useState("");
  const [notes, setNotes] = useState("");

  const resetForm = () => {
    setAdding(false); setEditingId(null); setEngineer(""); setNotes(""); setCost(""); setManageOpen(false);
    setDate(localISODate()); setCategory(categories[0] || ""); setStatus("completed");
  };

  // The category list can load (or lose the chosen entry) after the form opened.
  const buildEntry = (id) => ({
    id, date, category: categories.includes(category) ? category : categories[0] || "", status, engineer, notes,
    cost: cost === "" ? null : Number(cost),
  });

  const addEntry = () => {
    if (!notes.trim() || (status === "completed" && !engineer.trim())) return;
    const next = [buildEntry(`svc-${Date.now()}`), ...unit.serviceLog].sort((a, b) => (a.date < b.date ? 1 : -1));
    onUpdate(next);
    resetForm();
  };
  const startEdit = (entry) => {
    setEditingId(entry.id); setAdding(false);
    setDate(entry.date); setCategory(entry.category || categories[0]); setStatus(entry.status || "completed");
    setEngineer(entry.engineer || ""); setCost(entry.cost != null ? String(entry.cost) : ""); setNotes(entry.notes || "");
  };
  const logAsDone = (entry) => {
    startEdit(entry);
    setStatus("completed");
    setDate(localISODate());
  };
  const saveEdit = () => {
    if (!notes.trim() || (status === "completed" && !engineer.trim())) return;
    const next = unit.serviceLog
      .map((e) => (e.id === editingId ? buildEntry(editingId) : e))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    onUpdate(next);
    resetForm();
  };
  const removeEntry = (id) => onUpdate(unit.serviceLog.filter((e) => e.id !== id));
  // Same check as the add form's Save button: notes, plus a contractor once done.
  const canSave = !!notes.trim() && (status !== "completed" || !!engineer.trim());

  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <SectionLabel>Maintenance History</SectionLabel>
        {!adding && !editingId && (
          <button onClick={() => { setAdding(true); setEditingId(null); }} className="flex items-center gap-1 text-xs font-bold py-2.5 -my-2.5" style={{ color: "var(--accent-dark)" }}>
            <PlusCircle size={13} /> Log / schedule maintenance
          </button>
        )}
      </div>

      {(adding || editingId) && (
        <div className="rounded-xl border p-3.5 mb-3 space-y-2.5" style={{ borderColor: "var(--border)", background: "var(--surface-soft)" }}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Field label="Category">
              <div className="flex items-center gap-2">
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="gc-input">
                  {categories.map((c) => <option key={c}>{c}</option>)}
                </select>
                <button type="button" onClick={() => setManageOpen((v) => !v)} className="text-[11px] font-bold flex-shrink-0" style={{ color: "var(--accent-dark)" }}>Manage</button>
              </div>
            </Field>
            <Field label="Status">
              <select value={status} onChange={(e) => setStatus(e.target.value)} className="gc-input">
                <option value="completed">Completed</option>
                <option value="scheduled">Scheduled</option>
              </select>
            </Field>
          </div>

          {manageOpen && (
            <div className="rounded-lg p-2.5" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {categories.map((c) => {
                  const col = CATEGORY_GREY;
                  return (
                    <span key={c} className="gc-tag" style={{ background: col.bg, color: col.ink, borderColor: col.border }}>
                      {c}
                      <button type="button" onClick={() => onRemoveCategory(c)} className="rounded-full hover:bg-black/10"><X size={10} /></button>
                    </span>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <input value={newCat} onChange={(e) => setNewCat(e.target.value)} className="gc-input" placeholder="New category name" />
                <button
                  type="button"
                  onClick={() => { if (newCat.trim()) { onAddCategory(newCat.trim()); setNewCat(""); } }}
                  className="text-xs font-bold px-3 rounded-lg flex-shrink-0"
                  style={{ background: "var(--btn-accent)", color: "white" }}
                >
                  Add
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <DateField label={status === "scheduled" ? "Date due" : "Date completed"} value={date} onChange={(e) => setDate(e.target.value)} />
            <Field label={status === "scheduled" ? "Contractor (optional)" : "Contractor"}><input value={engineer} onChange={(e) => setEngineer(e.target.value)} className="gc-input" placeholder="e.g. R. Adeyemi" /></Field>
          </div>
          <Field label="Notes"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="gc-input" placeholder="What was done, or what's planned…" /></Field>
          <Field label="Cost (optional)"><input type="number" min={0} value={cost} onChange={(e) => setCost(e.target.value)} className="gc-input" placeholder="£" /></Field>
          <div className="flex gap-2 pt-1">
            <button disabled={!canSave} title={canSave ? undefined : "Add notes, and a contractor for completed work"} onClick={editingId ? saveEdit : addEntry} className="flex items-center gap-1.5 text-sm font-bold px-3 py-2 rounded-lg disabled:opacity-40" style={{ background: "var(--btn-accent)", color: "white" }}>
              <Save size={13} /> {editingId ? "Save changes" : "Save entry"}
            </button>
            <button onClick={resetForm} className="text-sm font-semibold px-3 py-2 rounded-lg" style={{ color: "var(--ink-soft)" }}>Cancel</button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto gc-scroll"><table className="w-full text-[13px]" style={{ borderCollapse: "collapse", minWidth: 520 }}>
        <thead>
          <tr>
            {["Date", "Contractor", "Category", "Notes", "Cost", ""].map((h, i) => (
              <th
                key={h + i}
                className={`text-[11px] font-semibold pb-2 ${i === 4 ? "text-right" : "text-left"}`}
                style={{ color: "var(--ink-faint)", borderBottom: "1px solid var(--border)" }}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {unit.serviceLog.map((entry) => {
            const cat = CATEGORY_GREY;
            const isScheduled = entry.status === "scheduled";
            return (
              <tr key={entry.id} className="group" style={{ borderTop: "1px solid rgba(22,33,29,0.07)" }}>
                <td className="py-2.5 pr-3 align-top" style={{ color: "var(--ink-faint)", whiteSpace: "nowrap" }}>{fmtGB(entry.date)}</td>
                <td className="py-2.5 pr-3 align-top font-medium" style={{ whiteSpace: "nowrap" }}>
                  {isScheduled ? (
                    <span className="flex flex-col">
                      <span>Scheduled</span>
                      <button onClick={() => logAsDone(entry)} className="text-[11.5px] font-bold text-left" style={{ color: "var(--accent-dark)" }}>Log as done</button>
                    </span>
                  ) : (entry.engineer || "-")}
                </td>
                <td className="py-2.5 pr-3 align-top">
                  <span className="gc-tag" style={{ background: cat.bg, color: cat.ink, borderColor: cat.border }}>{entry.category || "Maintenance"}</span>
                </td>
                <td className="py-2.5 pr-3 align-top" style={{ color: "var(--ink-soft)" }}>{entry.notes}</td>
                <td className="py-2.5 pr-3 align-top text-right font-medium" style={{ whiteSpace: "nowrap" }}>{entry.cost != null ? `£${entry.cost.toLocaleString("en-GB")}` : "-"}</td>
                <td className="py-2.5 align-top">
                  <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 justify-end">
                    <button onClick={() => startEdit(entry)} className="p-1" style={{ color: "var(--ink-faint)" }} title="Edit entry"><Pencil size={13} /></button>
                    <button onClick={() => setConfirmingRemove(entry)} className="p-1" style={{ color: "var(--ink-faint)" }} title="Delete entry"><Trash2 size={13} /></button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
      {unit.serviceLog.length === 0 && <p className="text-sm py-2" style={{ color: "var(--ink-faint)" }}>No service history yet.</p>}
      {confirmingRemove && (
        <ConfirmDialog
          title="Delete this maintenance entry?"
          message={`${fmtGB(confirmingRemove.date)} · ${confirmingRemove.category || "Maintenance"}${confirmingRemove.notes ? ` - ${confirmingRemove.notes}` : ""}. This can't be undone.`}
          onCancel={() => setConfirmingRemove(null)}
          onConfirm={() => { removeEntry(confirmingRemove.id); setConfirmingRemove(null); }}
        />
      )}
    </section>
  );
}

function DocumentsSection({ unit, onAdd, onRemove }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState(DOCUMENT_TYPES[0]);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef(null);
  const [confirmingRemove, setConfirmingRemove] = useState(null); // document awaiting delete confirmation

  const handleFile = (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    setFile(f);
    if (!name.trim()) setName(f.name.replace(/\.pdf$/i, ""));
  };

  const addDoc = async () => {
    if (!name.trim() || !file) return;
    setBusy(true);
    try {
      await onAdd(file, name.trim(), type);
      setName(""); setType(DOCUMENT_TYPES[0]); setFile(null); setAdding(false);
    } finally {
      setBusy(false);
    }
  };
  const openDoc = (d) => { if (d.url) window.open(d.url, "_blank", "noopener,noreferrer"); };

  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <SectionLabel>Documents</SectionLabel>
        <button onClick={() => setAdding((v) => !v)} className="flex items-center gap-1 text-xs font-bold py-2.5 -my-2.5" style={{ color: "var(--accent-dark)" }}>
          <PlusCircle size={13} /> Add document
        </button>
      </div>
      {adding && (
        <div className="rounded-xl border p-3.5 mb-3 space-y-2.5" style={{ borderColor: "var(--border)", background: "var(--surface-soft)" }}>
          <Field label="PDF file">
            <button type="button" onClick={() => fileInputRef.current && fileInputRef.current.click()} className="gc-input text-left" style={{ color: file ? "var(--ink)" : "var(--ink-faint)" }}>
              {file ? file.name : "Choose a PDF…"}
            </button>
            <input ref={fileInputRef} type="file" accept="application/pdf" onChange={handleFile} className="hidden" />
          </Field>
          <Field label="Document name"><input value={name} onChange={(e) => setName(e.target.value)} className="gc-input" placeholder="e.g. Calibration Certificate 2027" /></Field>
          <Field label="Type"><select value={type} onChange={(e) => setType(e.target.value)} className="gc-input">{DOCUMENT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <div className="flex gap-2 pt-1">
            <button disabled={!file || !name.trim() || busy} onClick={addDoc} className="flex items-center gap-1.5 text-sm font-bold px-3 py-2 rounded-lg disabled:opacity-40" style={{ background: "var(--btn-accent)", color: "white" }}><Save size={13} /> {busy ? "Uploading…" : "Save"}</button>
            <button disabled={busy} onClick={() => { setAdding(false); setFile(null); }} className="text-sm font-semibold px-3 py-2 rounded-lg disabled:opacity-40" style={{ color: "var(--ink-soft)" }}>Cancel</button>
          </div>
        </div>
      )}
      <div>
        {unit.documents.map((d) => (
          <div key={d.id} className="flex items-center gap-3 py-2.5 group" style={{ borderTop: "1px solid rgba(22,33,29,0.07)" }}>
            <FileText size={15} className="flex-shrink-0" style={{ color: "var(--ink-faint)" }} />
            <button onClick={() => openDoc(d)} disabled={!d.url} className="flex-1 min-w-0 text-left" style={{ cursor: d.url ? "pointer" : "default" }}>
              <div className="text-[13px] font-medium truncate" style={{ color: d.url ? "var(--accent-dark)" : "var(--ink)" }}>{d.name}</div>
              <div className="text-[11.5px]" style={{ color: "var(--ink-faint)" }}>{d.type} · {d.addedBy} · {fmtGB(d.date)}{!d.url ? " · no file attached" : ""}</div>
            </button>
            <button onClick={() => setConfirmingRemove(d)} className="opacity-0 group-hover:opacity-100 p-1 flex-shrink-0" style={{ color: "var(--ink-faint)" }} title="Remove"><Trash2 size={13} /></button>
          </div>
        ))}
        {unit.documents.length === 0 && <p className="text-sm py-2" style={{ color: "var(--ink-faint)" }}>No documents attached yet.</p>}
      </div>
      {confirmingRemove && (
        <ConfirmDialog
          title={`Delete "${confirmingRemove.name}"?`}
          message="This removes the document and its file from this unit. This can't be undone."
          onCancel={() => setConfirmingRemove(null)}
          onConfirm={() => { onRemove(confirmingRemove.id); setConfirmingRemove(null); }}
        />
      )}
    </section>
  );
}

/* Photo is shown at its own aspect ratio (never cropped), capped small -
   cabinet photos are tall and portrait, so a fixed-height cover crop cut
   off most of the cabinet. Clicking it opens the full-size image;
   replacing goes through the header button. */
function PhotoCard({ unit, onUpdate, onRemove }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const remove = async () => {
    setConfirmingRemove(false);
    setBusy(true);
    try { await onRemove(); } finally { setBusy(false); }
  };
  const [viewing, setViewing] = useState(false);
  useEffect(() => {
    if (!viewing) return;
    const onKey = (e) => { if (e.key === "Escape") setViewing(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewing]);
  const openPicker = () => inputRef.current && inputRef.current.click();
  const handleFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setBusy(true);
    try {
      await onUpdate(file);
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  };
  return (
    <>
      <div className="flex items-center justify-between mb-3">
        <SectionLabel>Photo</SectionLabel>
        <div className="flex items-center gap-4">
          {unit.photoDataUrl && onRemove && !busy && (
            <button onClick={() => setConfirmingRemove(true)} className="text-xs font-bold py-2.5 -my-2.5" style={{ color: "var(--overdue)" }}>Remove</button>
          )}
          <button disabled={busy} onClick={openPicker} className="text-xs font-bold py-2.5 -my-2.5 disabled:opacity-40" style={{ color: "var(--accent-dark)" }}>{busy ? "Saving…" : unit.photoDataUrl ? "Replace" : "Add photo"}</button>
        </div>
        <input ref={inputRef} type="file" accept="image/*" onChange={handleFile} className="hidden" />
      </div>
      {unit.photoDataUrl ? (
        <button
          onClick={() => setViewing(true)}
          className="group relative inline-block align-top rounded-xl overflow-hidden"
          style={{ background: "var(--surface-soft)", border: "1px solid var(--border)", maxWidth: "min(100%, 320px)" }}
          title="View full size"
        >
          <img src={unit.photoDataUrl} alt={unit.id} className="block w-auto h-auto" style={{ maxHeight: 220, maxWidth: "100%" }} />
          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity" style={{ background: "rgba(22,33,29,0.45)" }}>
            <span className="flex items-center gap-1.5 text-white text-xs font-bold"><Maximize2 size={12} /> View full size</span>
          </div>
        </button>
      ) : (
        <button
          onClick={openPicker}
          className="w-full rounded-xl flex flex-col items-center justify-center gap-2"
          style={{ background: "var(--surface-soft)", height: 120, color: "var(--ink-faint)" }}
        >
          {unit.type === "reftech" ? <DoorOpen size={24} /> : <Leaf size={24} />}
          <span className="text-xs font-semibold">Click to add a photo</span>
        </button>
      )}
      {confirmingRemove && (
        <ConfirmDialog
          title="Remove this photo?" confirmLabel="Remove"
          message={`The photo of ${unit.id} will be deleted. You can add a new one at any time.`}
          onCancel={() => setConfirmingRemove(false)}
          onConfirm={remove}
        />
      )}
      {viewing && unit.photoDataUrl && createPortal(
        <div
          onClick={() => setViewing(false)}
          className="fixed inset-0 z-[100] flex items-center justify-center p-6"
          style={{ background: "rgba(10,16,14,0.82)" }}
        >
          <img
            src={unit.photoDataUrl} alt={unit.id}
            onClick={(e) => e.stopPropagation()}
            className="rounded-xl shadow-2xl"
            style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
          />
          <button onClick={() => setViewing(false)} className="absolute top-4 right-4 w-9 h-9 rounded-full flex items-center justify-center" style={{ background: "rgba(255,255,255,0.15)", color: "white" }} title="Close">
            <X size={18} />
          </button>
        </div>,
        document.body
      )}
    </>
  );
}

/* Tile A: neutral row with a coloured status stripe. */
function TileStripe({ color, children }) {
  return (
    <div className="flex rounded-xl overflow-hidden" style={{ background: "var(--surface-soft)" }}>
      <div className="flex-shrink-0" style={{ width: 6, background: color }} />
      <div className="flex-1 min-w-0 px-3 py-2">{children}</div>
    </div>
  );
}
function TileBookingRow({ booking }) {
  const st = bookingStrongStatus(booking);
  const species = booking.species && booking.species.length ? booking.species.join(", ") : "";
  return (
    <TileStripe color={st.color}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-extrabold truncate min-w-0" style={{ color: "var(--ink)" }} title={booking.researcher}>{booking.researcher}</span>
        <span className="text-[10.5px] font-bold rounded px-1.5 py-0.5 flex-shrink-0 whitespace-nowrap" style={{ background: st.color, color: st.ink }}>{st.label}</span>
      </div>
      {species && <div className="text-[11.5px] italic truncate" style={{ color: "var(--ink)" }}>{species}</div>}
      <div className="text-[11px] truncate" style={{ color: "var(--ink-soft)" }}>{piDisplay(booking.labGroup)}</div>
      <div className="flex items-center justify-between gap-x-2 flex-wrap mt-0.5">
        <span className="text-[11.5px] font-bold whitespace-nowrap" style={{ color: "var(--ink)" }}>{fmtGB(booking.startDate)} → {fmtGB(booking.endDate)}</span>
        {booking.requisitionCode && <span className="gc-mono text-[10px] font-bold px-1 py-px rounded flex-shrink-0" style={{ background: "var(--surface)", color: "var(--ink-faint)" }}>{booking.requisitionCode}</span>}
      </div>
    </TileStripe>
  );
}

/* A bar that fills as a booking runs, with its start and end dates and how
   long is left (or until it starts / how overdue it is). `note` replaces
   that middle text - e.g. "Completed" once a requisition is done. Day counts
   go through daysUntil (calendar days), so it's right around midnight too. */
function BookingProgress({ startDate, endDate, color, note }) {
  const toStart = daysUntil(startDate);
  const left = daysUntil(endDate);
  const total = Math.max(1, left - toStart);
  const pct = Math.max(0, Math.min(100, (-toStart / total) * 100));
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const text = note || (toStart > 0 ? `starts in ${plural(toStart, "day")}`
    : left < 0 ? `${plural(-left, "day")} overdue`
    : left === 0 ? "ends today" : `${plural(left, "day")} left`);
  return (
    <div>
      <div className="h-2 rounded-full overflow-hidden" style={{ background: "var(--border)" }}>
        <div className="h-full rounded-full" style={{ width: `${note === "Completed" ? 100 : pct}%`, background: color }} />
      </div>
      <div className="flex justify-between items-center text-[11.5px] font-bold mt-1.5">
        <span style={{ color: "var(--ink)" }}>{fmtGB(startDate)}</span>
        <span style={{ color }}>{text}</span>
        <span style={{ color: "var(--ink)" }}>{fmtGB(endDate)}</span>
      </div>
    </div>
  );
}

/* Tile C: a requisition in the unit view - who, species and PI, with a
   bar that fills as the booking runs. Conditions (temp, humidity, light)
   are on the unit tile, so they're left off here. */
function BookingCard({ booking, onOpenRequisition }) {
  const clickable = !!onOpenRequisition;
  const Wrapper = clickable ? "button" : "div";
  const st = bookingStrongStatus(booking);
  const species = booking.species && booking.species.length ? booking.species.join(", ") : "";
  return (
    <Wrapper
      onClick={onOpenRequisition}
      className={`w-full text-left rounded-2xl p-4 block ${clickable ? "gc-clickable" : ""}`}
      style={{ background: "var(--surface-soft)" }}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="font-extrabold text-[15px] truncate" style={{ color: "var(--ink)" }}>{booking.researcher}</div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <span className="text-[11px] font-bold rounded px-2 py-0.5" style={{ background: st.color, color: st.ink }}>{st.label}</span>
          {clickable && <ChevronRight size={16} style={{ color: "var(--ink-faint)" }} />}
        </div>
      </div>
      <div className="text-[12.5px] mt-0.5 truncate" style={{ color: "var(--ink-soft)" }}>
        {species && <span className="italic" style={{ color: "var(--ink)" }}>{species}</span>}
        {species ? " · " : ""}{piDisplay(booking.labGroup)}
      </div>
      <div className="mt-3"><BookingProgress startDate={booking.startDate} endDate={booking.endDate} color={st.color} /></div>
    </Wrapper>
  );
}

function UnitDetailContent({
  unit, onUpdateServiceLog, onAddDocument, onRemoveDocument, onUpdatePhoto, onUpdateNotes, onAcknowledgeClash, onAssignRequisition, requests = [], onOpenRequisition, goRequisitions,
  categories, onAddCategory, onRemoveCategory,
}) {
  const isReftech = unit.type === "reftech";
  const current = currentBookingsList(unit);
  const upcoming = upcomingBookings(unit);
  const pastBookings = isReftech ? unit.bookings.filter((b) => new Date(b.endDate) < TODAY) : [];
  // Any unit can take another requisition - a cabinet already booked for
  // its dates is shared (the option says who with).
  const pendingCandidates = unit.status === "service" ? [] : requests
    .map((r, i) => ({ r, i, sharers: cabinetSharers(unit, r.startDate, r.endDate, r.id) }))
    .filter(({ r }) => r.status === "pending" && r.unitType === unit.type);
  const [assigning, setAssigning] = useState(false);
  const [chosenReqIndex, setChosenReqIndex] = useState("");
  const chosenSharers = pendingCandidates.find((c) => String(c.i) === chosenReqIndex)?.sharers || [];
  // Cabinets are meant to only ever hold one current booking - more than
  // one means an admin's edit created an overlap that nothing blocked.
  // Acknowledging is per exact booking-id set: if the overlap later
  // changes (a date moves, a third one joins), that's a different
  // situation and the warning should come back rather than staying
  // dismissed forever.
  const currentIds = current.map((b) => b.id);
  const isClash = !isReftech && current.length > 1 && !isClashAcknowledged(unit, current);
  const [upcomingExpanded, setUpcomingExpanded] = useState(false);
  const shownUpcoming = upcomingExpanded ? upcoming : upcoming.slice(0, 2);
  const linkFor = (booking) => {
    if (!onOpenRequisition) return undefined;
    const idx = findRequisitionIndex(requests, booking);
    if (idx === null) return undefined;
    return () => onOpenRequisition(requisitionTab(requests[idx].status), idx);
  };

  const requisitionSection = (
    <section id="booking-section">
      <SectionLabel>Current Requisition{current.length > 1 ? "s" : ""}</SectionLabel>
      <div className="space-y-3 mt-3">
        {isClash && (
          <div className="rounded-xl p-3 flex items-start gap-2" style={{ background: "var(--overdue-soft)", border: "1px solid var(--overdue)" }}>
            <AlertTriangle size={15} style={{ color: "var(--overdue)", flexShrink: 0, marginTop: 1 }} />
            <div className="text-xs flex-1">
              <div className="font-semibold" style={{ color: "var(--overdue)" }}>
                {current.length} requisitions are overlapping on this cabinet right now - cabinets are meant to hold one at a time. Review and adjust the dates below, or approve the clash if this is genuinely intentional.
              </div>
              <button
                onClick={() => onAcknowledgeClash(unit.id, currentIds)}
                className="mt-2 text-xs font-bold px-3 py-1.5 rounded-lg"
                style={{ background: "var(--surface)", border: "1px solid var(--overdue)", color: "var(--overdue)" }}
              >
                Approve clash
              </button>
            </div>
          </div>
        )}
        {current.length > 0 && (
          <div className="space-y-2">
            {current.map((b) => <BookingCard key={b.id} booking={b} onOpenRequisition={linkFor(b)} />)}
          </div>
        )}
        {current.length === 0 && upcoming.length > 0 && (
          <p className="text-sm" style={{ color: "var(--ink-soft)" }}>Currently free.</p>
        )}
        {current.length === 0 && upcoming.length === 0 && (
          <p className="text-sm" style={{ color: "var(--ink-soft)" }}>
            {unit.status === "service" ? "Marked out of service - no active requisition." : isReftech ? "No current or upcoming requisitions for this room." : "Currently free."}
          </p>
        )}
        {upcoming.length > 0 && (
          <div>
            <div className="text-[11px] mt-2 mb-1.5 font-bold uppercase tracking-wide" style={{ color: "var(--ink-faint)" }}>Upcoming ({upcoming.length})</div>
            <div className="space-y-2">{shownUpcoming.map((b) => <BookingCard key={b.id} booking={b} onOpenRequisition={linkFor(b)} />)}</div>
            {upcoming.length > 2 && (
              <button onClick={() => setUpcomingExpanded((v) => !v)} className="mt-2 text-xs font-bold" style={{ color: "var(--accent-dark)" }}>
                {upcomingExpanded ? "Show fewer" : `Show ${upcoming.length - 2} more`}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="mt-4">
        {!assigning ? (
          <button
            onClick={() => setAssigning(true)}
            className="w-full flex items-center justify-center py-2.5 rounded-xl text-sm font-semibold"
            style={{ background: "var(--btn-accent)", color: "white" }}
          >
            Assign requisition
          </button>
        ) : (
          <div className="rounded-xl p-3 space-y-2.5" style={{ background: "var(--surface-soft)" }}>
            <div className="text-xs font-semibold" style={{ color: "var(--ink-soft)" }}>Assign a pending requisition to this unit</div>
            {pendingCandidates.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--overdue)" }}>
                {unit.status === "service" ? "This unit is marked out of service." : "No pending requisitions are for this type of unit."}
              </p>
            ) : (
              <select value={chosenReqIndex} onChange={(e) => setChosenReqIndex(e.target.value)} className="gc-input">
                <option value="">Select a pending requisition…</option>
                {pendingCandidates.map(({ r, i, sharers }) => (
                  <option key={i} value={i}>
                    {r.researcher} - {r.projectTitle} ({fmtGB(r.startDate)} → {fmtGB(r.endDate)}){sharers.length ? ` - shared with ${sharersText(sharers)}` : ""}
                  </option>
                ))}
              </select>
            )}
            {chosenSharers.length > 0 && (
              <p className="text-[11.5px] rounded-lg px-2.5 py-2" style={{ background: "var(--warning-soft)", color: "var(--ink)" }}>
                {unit.id} is already booked for those dates by {chosenSharers.map((b) => `${b.researcher} (${fmtGB(b.startDate)} → ${fmtGB(b.endDate)})`).join(" and ")}. Assigning means sharing the cabinet.
              </p>
            )}
            <div className="flex gap-2 pt-1">
              <button
                disabled={chosenReqIndex === ""}
                onClick={() => { onAssignRequisition(Number(chosenReqIndex), unit.id); setAssigning(false); setChosenReqIndex(""); }}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-40"
                style={{ background: "var(--btn-accent)" }}
              >
                <CheckCircle2 size={14} /> {chosenSharers.length ? "Assign & share" : "Assign"}
              </button>
              <button onClick={() => { setAssigning(false); setChosenReqIndex(""); }} className="text-sm font-semibold px-4 rounded-lg" style={{ color: "var(--ink-soft)" }}>Cancel</button>
            </div>
          </div>
        )}
      </div>

      {pastBookings.length > 0 && (
        <div className="mt-4">
          <SectionLabel>Past Requisitions ({pastBookings.length})</SectionLabel>
          <button
            onClick={() => goRequisitions && goRequisitions("completed", null, unit.id)}
            className="mt-3 w-full text-left text-[13px] rounded-xl px-4 py-3 gc-clickable"
            style={{ background: "var(--surface-soft)", color: "var(--ink-soft)" }}
          >
            Past requisitions are stored on the <strong style={{ color: "var(--ink)" }}>Requisitions</strong> page for reference.
          </button>
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-6">
      {requisitionSection}
      <AssetInfoCard unit={unit} />
      <EnvironmentControlsCard unit={unit} />
      <NotesEditor label="Notes" value={unit.notes} onSave={(text) => onUpdateNotes(unit.id, text)} placeholder="General notes about this unit…" />
      <ServiceLogEditor
        unit={unit} onUpdate={(log) => onUpdateServiceLog(unit.id, log)}
        categories={categories} onAddCategory={onAddCategory} onRemoveCategory={onRemoveCategory}
      />
      <DocumentsSection
        unit={unit}
        onAdd={(file, name, type) => onAddDocument(unit.id, file, name, type)}
        onRemove={(docId) => onRemoveDocument(unit.id, docId)}
      />
      <PhotoCard unit={unit} onUpdate={(file) => onUpdatePhoto(unit.id, file)} onRemove={() => onUpdatePhoto(unit.id, null)} />
    </div>
  );
}

/* Small pop-up messages, bottom-right, in place of browser alerts:
   toast("Saved") for a success, toast(msg, { kind: "error" }) for a
   problem, and an optional { action: { label, onClick } } such as Undo.
   Any component can call toast(); <Toaster /> (rendered once at the app
   root) shows them. Errors stay up longer than successes. */
const toastListeners = new Set();
let toastSeq = 0;
function toast(text, { kind = "success", action = null } = {}) {
  const t = { id: ++toastSeq, text, kind, action, duration: kind === "error" ? 8000 : action ? 6000 : 3500 };
  toastListeners.forEach((listener) => listener(t));
}
const TOAST_STYLE = {
  success: { icon: CheckCircle2, color: "var(--accent)" },
  error: { icon: AlertTriangle, color: "var(--overdue)" },
};
function Toaster() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    const timers = new Set();
    const dismiss = (id) => setItems((xs) => xs.filter((x) => x.id !== id));
    const add = (t) => {
      setItems((xs) => [...xs.slice(-3), t]);
      const timer = setTimeout(() => { timers.delete(timer); dismiss(t.id); }, t.duration);
      timers.add(timer);
    };
    toastListeners.add(add);
    return () => { toastListeners.delete(add); timers.forEach(clearTimeout); };
  }, []);
  if (!items.length) return null;
  return createPortal(
    <div className="flex flex-col items-end gap-2" style={{ position: "fixed", right: 16, bottom: 16, left: 16, zIndex: 100, pointerEvents: "none", fontFamily: "'Inter', sans-serif" }} aria-live="polite">
      {items.map((t) => {
        const { icon: Icon, color } = TOAST_STYLE[t.kind] || TOAST_STYLE.success;
        return (
          <div
            key={t.id} role={t.kind === "error" ? "alert" : "status"}
            className="flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 shadow-lg text-sm"
            style={{ pointerEvents: "auto", maxWidth: 420, background: "var(--surface)", border: "1px solid var(--border)", borderLeft: `4px solid ${color}`, color: "var(--ink)" }}
          >
            <Icon size={16} style={{ color, flexShrink: 0, marginTop: 1 }} />
            <span className="flex-1 font-medium">{t.text}</span>
            {t.action && (
              <button
                onClick={() => { setItems((xs) => xs.filter((x) => x.id !== t.id)); t.action.onClick(); }}
                className="text-xs font-bold px-2 py-0.5 rounded-md flex-shrink-0" style={{ color: "var(--accent-dark)", background: "var(--accent-soft)" }}
              >
                {t.action.label}
              </button>
            )}
            <button onClick={() => setItems((xs) => xs.filter((x) => x.id !== t.id))} aria-label="Dismiss" className="flex-shrink-0" style={{ color: "var(--ink-faint)" }}>
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>,
    document.body,
  );
}

/* Generic confirm-before-destructive-action popup - matches the app's
   existing overlay/card styling rather than a bare window.confirm(). */
function ConfirmDialog({ title, message, confirmLabel = "Delete", onConfirm, onCancel }) {
  return (
    <div
      className="flex items-center justify-center p-6"
      style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 60, background: "rgba(22,33,29,0.45)" }}
      onClick={(e) => { e.stopPropagation(); onCancel(); }}
    >
      <div
        className="rounded-2xl shadow-2xl p-6"
        style={{ background: "var(--surface)", width: "100%", maxWidth: 380 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 mb-3">
          <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: "var(--overdue-soft)", color: "var(--overdue)" }}>
            <AlertTriangle size={16} />
          </span>
          <h2 className="gc-display text-base font-extrabold">{title}</h2>
        </div>
        <p className="text-sm mb-5" style={{ color: "var(--ink-soft)" }}>{message}</p>
        <div className="flex items-center justify-end gap-2">
          <button onClick={onCancel} className="text-sm font-semibold px-4 py-2 rounded-xl" style={{ background: "var(--surface-soft)" }}>Cancel</button>
          <button onClick={onConfirm} className="text-sm font-bold px-4 py-2 rounded-xl text-white" style={{ background: "var(--overdue)" }}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

function UnitModal({ unit, onClose, onEdit, onDelete, onUpdateServiceLog, onAddDocument, onRemoveDocument, onUpdatePhoto, onUpdateNotes, onAcknowledgeClash, onAssignRequisition, requests, onOpenRequisition, goRequisitions, categories, onAddCategory, onRemoveCategory, onStepUnit }) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // Swipe (touch) or the arrow keys move to the next / previous unit.
  const panelRef = useRef(null);
  useSwipe(panelRef, (dir) => onStepUnit && onStepUnit(dir === "left" ? 1 : -1));
  useEffect(() => {
    if (!onStepUnit) return;
    const onKey = (e) => {
      if (e.target.closest && e.target.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "ArrowRight") onStepUnit(1);
      if (e.key === "ArrowLeft") onStepUnit(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onStepUnit]);
  if (!unit) return null;

  const hasActiveBooking = !!unitOccupant(unit);
  const handleDeleteClick = () => {
    if (hasActiveBooking) {
      toast("This unit has an active booking - complete or move that requisition before deleting it.", { kind: "error" });
      return;
    }
    setConfirmingDelete(true);
  };

  return (
    <div
      className="flex items-center justify-center p-0 sm:p-6"
      // zIndex 55 - above the dashboard's fullscreen timeline overlay
      // (z-50), so opening a unit from inside it pops the modal in front,
      // timeline still visible behind; below 60 so a ConfirmDialog spawned
      // from here (e.g. delete) still layers on top of this modal.
      style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 55, background: "rgba(22,33,29,0.4)" }}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        className="gc-scroll rounded-none sm:rounded-3xl shadow-2xl h-full sm:h-auto sm:max-h-[82vh] overflow-y-auto"
        style={{
          background: "var(--surface)",
          width: "100%", maxWidth: 820,
          boxSizing: "border-box",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-4 sm:px-7 py-4 sm:py-5" style={{ position: "sticky", top: 0, zIndex: 10, background: "var(--surface)", borderBottom: "1px solid var(--border)" }}>
          <div className="min-w-0">
            <h1 className="gc-display text-2xl font-extrabold leading-none">{unit.id}</h1>
            <p className="text-[13.5px] mt-1.5 truncate" style={{ color: "var(--ink-soft)" }}>{unit.manufacturer} {unit.model}</p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button onClick={() => onEdit(unit)} className="w-9 h-9 flex items-center justify-center rounded-xl" style={{ background: "var(--surface-soft)" }} title="Edit"><Pencil size={15} /></button>
            <button onClick={handleDeleteClick} className="w-9 h-9 flex items-center justify-center rounded-xl" style={{ background: "var(--overdue-soft)", color: "var(--overdue)" }} title="Delete"><Trash2 size={15} /></button>
            <button onClick={onClose} className="w-9 h-9 flex items-center justify-center rounded-xl" style={{ background: "var(--surface-soft)" }} title="Close"><X size={16} /></button>
          </div>
        </div>

        <div className="px-4 sm:px-7 py-5 sm:py-6">
          <UnitDetailContent
            unit={unit} onUpdateServiceLog={onUpdateServiceLog}
            onAddDocument={onAddDocument} onRemoveDocument={onRemoveDocument} onUpdatePhoto={onUpdatePhoto} onUpdateNotes={onUpdateNotes} onAcknowledgeClash={onAcknowledgeClash} onAssignRequisition={onAssignRequisition}
            requests={requests} onOpenRequisition={onOpenRequisition} goRequisitions={goRequisitions}
            categories={categories} onAddCategory={onAddCategory} onRemoveCategory={onRemoveCategory}
          />
        </div>
      </div>

      {confirmingDelete && (
        <ConfirmDialog
          title={`Delete ${unit.id}?`}
          message={`This permanently removes ${unit.id} and its maintenance history, documents, and photo. Requisitions that used it keep their record but lose the unit reference. This can't be undone.`}
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={() => { setConfirmingDelete(false); onDelete(unit.id); }}
        />
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Add / edit unit modal                                                  */
/* ---------------------------------------------------------------------- */
/* Divider heading inside the add/edit form's "Current settings" box. */
function SettingsHeading({ children }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--ink-soft)" }}>{children}</span>
      <div className="flex-1 h-px" style={{ background: "var(--border)" }} />
    </div>
  );
}
function AddEditUnitModal({ unit, onClose, onSave, rooms, onAddRoom, onRenameRoom, onDeleteRoom, onAddFloor, onRenameFloor, onDeleteFloor, manufacturers, onAddManufacturer, onRenameManufacturer, onDeleteManufacturer, lightCycles, onAddLightCycle, onRenameLightCycle, onDeleteLightCycle }) {
  const isEdit = !!unit;
  const [form, setForm] = useState(
    unit
      ? {
          ...unit, tempMin: unit.tempRange[0], tempMax: unit.tempRange[1], humMin: unit.humidityRange[0], humMax: unit.humidityRange[1],
          // Blank columns arrive as null; text inputs need "".
          model: unit.model || "", serialNumber: unit.serialNumber || "", assetNumber: unit.assetNumber || "",
          tscanId: unit.tscanId || "", installDate: unit.installDate || "", shelves: unit.shelves ?? "",
        }
      : {
          id: "", type: "cabinet", disciplines: [], floor: "L1", room: (rooms.find((r) => r.floor === "L1" && r.type === "cabinet") || {}).name || "",
          manufacturer: (manufacturers[0] || {}).name || "", model: "", serialNumber: "", assetNumber: "", tscanId: "",
          shelves: 4, lightingType: LIGHTING_TYPES[0], ballasts: "",
          co2Control: false, dimmingControl: false,
          installDate: "", tempMin: 4, tempMax: 30, humMin: 30, humMax: 85, status: "free",
          settings: { dayTemp: "", nightTemp: "", humidity: "", lightCycle: "", lightIntensity: "", dawnTime: "", duskTime: "" },
        }
  );
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setBool = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.checked }));
  const setSetting = (k) => (v) => setForm((f) => ({ ...f, settings: { ...(f.settings || {}), [k]: v } }));
  const settingInput = (k) => ({ type: "number", value: form.settings?.[k] ?? "", onChange: (e) => setSetting(k)(e.target.value), className: "gc-input", placeholder: "Not set" });
  const firstRoomFor = (floor, type) => (rooms.find((r) => r.floor === floor && r.type === type) || {}).name || "";
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // Blocks the save with a message rather than letting the database (or a
  // silently swapped-in default) decide. Empty number inputs read as "".
  const validate = () => {
    if (!form.id.trim()) return "Enter a cabinet / room ID.";
    if (!form.room) return "Choose a room (or add one under Manage).";
    if (!form.manufacturer) return "Choose a manufacturer (or add one under Manage).";
    const nums = [form.tempMin, form.tempMax, form.humMin, form.humMax];
    if (nums.some((v) => v === "" || Number.isNaN(Number(v)))) return "Fill in both ends of the temperature and humidity ranges.";
    if (Number(form.tempMin) > Number(form.tempMax)) return "The temperature range's minimum is above its maximum.";
    if (Number(form.humMin) > Number(form.humMax)) return "The humidity range's minimum is above its maximum.";
    if (form.type === "cabinet" && (form.shelves === "" || Number(form.shelves) < 1)) return "Enter how many shelves the cabinet has.";
    return "";
  };

  return (
    // zIndex 58 - editing a unit is only ever triggered from inside
    // UnitModal (z-55), so this always renders on top of it, not behind.
    <div className="fixed inset-0 flex items-center justify-center p-4" style={{ zIndex: 58, background: "rgba(32,43,44,0.35)" }} onClick={onClose}>
      <div className="gc-scroll rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto" style={{ background: "var(--surface)" }} onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b flex items-center justify-between" style={{ borderColor: "var(--border)" }}>
          <h2 className="gc-display text-lg font-extrabold">{isEdit ? `Edit ${unit.id}` : "Add new unit"}</h2>
          {/* Editing always opens from UnitModal (see z-index note above), so
              closing this always lands back on it - say so explicitly rather
              than relying on people knowing a click outside does the same. */}
          {isEdit ? (
            <button onClick={onClose} className="flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-lg hover:bg-black/5" style={{ color: "var(--ink-soft)" }}>
              <ChevronLeft size={14} /> Back to {unit.id}
            </button>
          ) : (
            <button onClick={onClose} className="p-1.5 rounded-md hover:bg-black/5"><X size={18} /></button>
          )}
        </div>
        <form
          className="p-5 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const problem = validate();
            setError(problem);
            if (problem || saving) return;
            setSaving(true);
            try {
              await onSave({
                ...form,
                id: form.id.trim(),
                shelves: form.type === "reftech" ? null : Number(form.shelves),
                tempRange: [Number(form.tempMin), Number(form.tempMax)],
                humidityRange: [Number(form.humMin), Number(form.humMax)],
              }, { isNew: !isEdit, originalId: isEdit ? unit.id : null });
            } finally {
              setSaving(false);
            }
          }}
        >
          {/* Editable on edit too: renaming carries every booking, requisition,
              maintenance entry and document over (api.saveUnit -> rename_unit). */}
          <Field label="Cabinet / Room ID">
            <input value={form.id} onChange={set("id")} className="gc-input" placeholder={isEdit ? undefined : "e.g. GC-081"} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Type">
              <select
                value={form.type}
                onChange={(e) => setForm((f) => ({ ...f, type: e.target.value, room: firstRoomFor(f.floor, e.target.value) }))}
                className="gc-input"
              >
                <option value="cabinet">Growth cabinet</option>
                <option value="reftech">Reftech Room</option>
              </select>
            </Field>
            <Field label="Research area">
              <select
                value={unitAreaValue(form.disciplines)}
                onChange={(e) => setForm((f) => ({ ...f, disciplines: UNIT_AREA_OPTIONS.find((o) => o.value === e.target.value).disciplines }))}
                className="gc-input"
              >
                {UNIT_AREA_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </Field>
            <div className="sm:col-span-2">
              <FloorSelectField
                value={form.floor}
                onChange={(code) => setForm((f) => ({ ...f, floor: code, room: firstRoomFor(code, f.type) }))}
                onAdd={onAddFloor} onRename={onRenameFloor} onDelete={onDeleteFloor}
              />
            </div>
            {/* Rooms belong to one floor and unit type, so the list is scoped
                to both; the add row names the floor. */}
            <div className="sm:col-span-2">
              <ManagedSelectField
                label="Room" noun="room" addTo={FLOOR_LABEL[form.floor]}
                value={form.room} options={rooms.filter((r) => r.floor === form.floor && r.type === form.type)}
                onChange={(v) => setForm((f) => ({ ...f, room: v }))}
                onAdd={(name) => onAddRoom(form.floor, form.type, name)}
                onRename={(row, name) => onRenameRoom(row, name)}
                onDelete={onDeleteRoom}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <ManagedSelectField
              label="Manufacturer" noun="manufacturer"
              value={form.manufacturer} options={manufacturers}
              onChange={(v) => setForm((f) => ({ ...f, manufacturer: v }))}
              onAdd={onAddManufacturer} onRename={onRenameManufacturer} onDelete={onDeleteManufacturer}
            />
            <Field label="Model"><input value={form.model} onChange={set("model")} className="gc-input" placeholder="e.g. E-15" /></Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Serial number"><input value={form.serialNumber} onChange={set("serialNumber")} className="gc-input" placeholder="SN-…" /></Field>
            <Field label="Asset number"><input value={form.assetNumber} onChange={set("assetNumber")} className="gc-input" placeholder="AST-…" /></Field>
            <Field label="TSCAN ID"><input value={form.tscanId} onChange={set("tscanId")} className="gc-input" placeholder="TSC-…" /></Field>
          </div>
          {form.type === "cabinet" && (
            <Field label="Shelves"><input type="number" min={1} value={form.shelves} onChange={set("shelves")} className="gc-input" /></Field>
          )}
          <DateField label="Install date" value={form.installDate} onChange={set("installDate")} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Temp range (°C)">
              <div className="flex items-center gap-2">
                <input type="number" min={0} max={60} value={form.tempMin} onChange={set("tempMin")} className="gc-input" />
                <span style={{ color: "var(--ink-faint)" }}>–</span>
                <input type="number" min={0} max={60} value={form.tempMax} onChange={set("tempMax")} className="gc-input" />
              </div>
            </Field>
            <Field label="Humidity range (%)">
              <div className="flex items-center gap-2">
                <input type="number" min={0} max={100} value={form.humMin} onChange={set("humMin")} className="gc-input" />
                <span style={{ color: "var(--ink-faint)" }}>–</span>
                <input type="number" min={0} max={100} value={form.humMax} onChange={set("humMax")} className="gc-input" />
              </div>
            </Field>
          </div>


          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Lighting type">
              <select value={form.lightingType} onChange={set("lightingType")} className="gc-input">
                {LIGHTING_TYPES.map((l) => <option key={l}>{l}</option>)}
              </select>
            </Field>
            <Field label="Ballasts">
              <input value={form.ballasts || ""} onChange={set("ballasts")} className="gc-input" placeholder="e.g. Electronic" />
            </Field>
          </div>
          <div className="flex items-center gap-5">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!form.co2Control} onChange={setBool("co2Control")} /> CO₂ control</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!form.dimmingControl} onChange={setBool("dimmingControl")} /> Dimming control</label>
          </div>

          {isEdit && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.status === "service"} onChange={(e) => setForm((f) => ({ ...f, status: e.target.checked ? "service" : "free" }))} />
              Mark as out of service
            </label>
          )}
          {/* What the unit is set to right now - shown on its inventory tile
              (only the ones filled in). */}
          <div className="rounded-xl p-3.5 space-y-3" style={{ background: "var(--surface-soft)", border: "1px solid var(--border)" }}>
            <SettingsHeading>Current settings · Climate</SettingsHeading>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <Field label="Day temp (°C)"><input {...settingInput("dayTemp")} /></Field>
              <Field label="Night temp (°C)"><input {...settingInput("nightTemp")} /></Field>
              <Field label="RH (%)"><input {...settingInput("humidity")} /></Field>
            </div>
            <SettingsHeading>Lighting</SettingsHeading>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <ManagedSelectField
                  label="Light cycle" noun="light cycle" emptyLabel="Not set"
                  value={form.settings?.lightCycle || ""} options={lightCycles}
                  onChange={setSetting("lightCycle")}
                  onAdd={onAddLightCycle} onRename={onRenameLightCycle} onDelete={onDeleteLightCycle}
                />
              </div>
              <Field label="Light (µmol)"><input {...settingInput("lightIntensity")} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Dawn (lights on)"><input type="time" value={form.settings?.dawnTime || ""} onChange={(e) => setSetting("dawnTime")(e.target.value)} className="gc-input" /></Field>
              <Field label="Dusk (lights off)"><input type="time" value={form.settings?.duskTime || ""} onChange={(e) => setSetting("duskTime")(e.target.value)} className="gc-input" /></Field>
            </div>
          </div>
          {error && <p className="text-sm font-semibold" style={{ color: "var(--overdue)" }}>{error}</p>}
          <button type="submit" disabled={saving} className="w-full py-2.5 rounded-xl font-medium text-white disabled:opacity-60" style={{ background: "var(--gradient)" }}>
            {saving ? "Saving…" : isEdit ? "Save changes" : "Add unit"}
          </button>
        </form>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Requisitions                                                           */
/* ---------------------------------------------------------------------- */
/* Every field a researcher can submit on the Request Space form - shown in full to admins,
   reused by both the Requisitions page cards and the timeline's requisition preview panel. */
/* Free-text section of RequisitionDetailFields; `was` as for FieldPair. */
function TextField({ label, value, was }) {
  const changed = was !== undefined;
  return (
    <div>
      <SectionLabel><span style={changed ? { color: "var(--overdue)" } : undefined}>{label}</span></SectionLabel>
      <p className="text-sm mt-2" style={{ color: changed ? "var(--overdue)" : "var(--ink-soft)" }}>{value || "-"}</p>
      {changed && <p className="text-[11.5px] mt-1" style={{ color: "var(--ink-faint)" }}>was {was || "-"}</p>}
    </div>
  );
}
/* An email address that opens a new message to it in Outlook on the web
   (the University's Microsoft 365), in a new tab, with a subject filled in. */
function OutlookEmailLink({ email, subject = "" }) {
  const href = `https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(email)}${subject ? `&subject=${encodeURIComponent(subject)}` : ""}`;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline decoration-1 underline-offset-2" style={{ color: "var(--accent-dark)" }} title={`Email ${email} in Outlook`}>
      {email}
    </a>
  );
}

function RequisitionDetailFields({ req }) {
  const isPlant = req.discipline === "plant";
  // While an amendment awaits review, fields it changed show in red with
  // their previously reviewed value. `amend(cols, fmt)` gives FieldPair its
  // `was` prop when any of those DB columns changed, formatting the
  // previous version (req.amendedPrevious) the same way as the current one.
  const prev = isPendingAmendment(req) ? req.amendedPrevious : null;
  const isChanged = (...cols) => !!prev && cols.some((c) => req.amendedFields.includes(c));
  const amend = (cols, fmt) => (isChanged(...cols) ? { was: fmt(prev) } : {});
  const field = (label, cols, fmt) => <FieldPair label={label} value={fmt(req)} {...amend(cols, fmt)} />;

  const fmtSpecies = (x) => (x.species && x.species.length ? x.species.join(", ") : "-");
  const fmtHumidity = (x) => (isSet(x.setHumidity) ? `${x.setHumidity}% RH` : "Not specified");
  const fmtFloor = (x) => (x.preferredFloor === "any" ? "No preference" : FLOOR_LABEL[x.preferredFloor]);
  const timelineNote = req.status === "completed" ? "Completed" : req.status === "declined" ? "Declined" : null;
  return (
    <div className="space-y-4">
      <InfoBox>
        <BookingProgress startDate={req.startDate} endDate={req.endDate} color={requisitionStrongStatus(req).color} note={timelineNote} />
      </InfoBox>
      <InfoBox>
        <BoxLabel>Requester</BoxLabel>
        <FieldGrid>
          {field("Name", ["researcher_name"], (x) => x.researcher)}
          {field("Role", ["role"], (x) => x.role || "-")}
          {field("Email", ["email"], (x) => (x.email ? <OutlookEmailLink email={x.email} subject={`GrowSpace requisition ${req.code ? `${req.code}: ` : ""}${req.projectTitle || ""}`} /> : "-"))}
          {field("Emergency number", ["emergency_number"], (x) => x.emergencyNumber || "-")}
          {field("PI/Supervisor", ["pi_name", "lab_group_id"], (x) => x.pi || "-")}
          {isChanged("project_title") && field("Project title", ["project_title"], (x) => x.projectTitle)}
        </FieldGrid>
      </InfoBox>

      <InfoBox>
        <BoxLabel>Space &amp; Environment</BoxLabel>
        <FieldGrid>
          <FieldPair label="Space type" value={req.unitType === "reftech" ? "Reftech Room" : "Growth cabinet"} />
          <FieldPair label="Research area" value={DISCIPLINE_META[req.discipline].label} />
          {field("Species", ["species"], fmtSpecies)}
          {isPlant && field("Containment level", ["containment_level"], (x) => x.containmentLevel || "-")}
          {field("Day / night temp", ["set_temp", "night_temp"], (x) => fmtTemps(x.setTemp, x.nightTemp))}
          {field("Humidity", ["set_humidity"], fmtHumidity)}
          {field("Light cycle", ["light_cycle"], (x) => x.lightCycle || "Not specified")}
          {field("Photoperiod (dawn / dusk)", ["dawn_time", "dusk_time"], (x) => fmtDawnDusk(x.dawnTime, x.duskTime))}
          {isPlant ? (
            field("Pest outbreak consent", ["pest_consent"], (x) => (x.pestConsent ? "Consented" : "Not given"))
          ) : (
            <>
              {field("Invertebrate Welfare Policy", ["invertebrate_welfare_ack"], (x) => (x.invertebrateWelfareAck ? <CheckCircle2 size={16} className="inline-block" style={{ color: "var(--accent)", verticalAlign: "middle", marginTop: -2 }} aria-label="Confirmed" /> : "Not confirmed"))}
              {field("Dimming required", ["dimming_required"], (x) => (x.dimmingRequired ? "Yes" : "No"))}
            </>
          )}
          {field("Safety compliance", ["safety_compliance"], (x) => (x.safetyCompliance ? "Confirmed" : "Not confirmed"))}
        </FieldGrid>
      </InfoBox>

      <InfoBox>
        <BoxLabel>Schedule</BoxLabel>
        <FieldGrid>
          {field("Dates requested", ["start_date", "end_date"], (x) => `${fmtGB(x.startDate)} → ${fmtGB(x.endDate)}`)}
          {field("Preferred floor", ["preferred_floor"], fmtFloor)}
          {/* An amendment resets submittedDate to when it was amended - the
              original submission date lives on the previous version. */}
          <FieldPair label="Submitted" value={fmtGB((prev || req).submittedDate) || "-"} />
          {prev && <FieldPair label="Amended" value={fmtGB(req.amendedAt.slice(0, 10))} />}
          {req.decidedDate && <FieldPair label="Decided" value={fmtGB(req.decidedDate)} />}
          {req.assignedUnitId && <FieldPair label="Assigned unit" value={req.assignedUnitId} />}
        </FieldGrid>
      </InfoBox>

      <div className="space-y-4">
        <TextField label="Space required" value={req.spaceDescription} {...amend(["space_description"], (x) => x.spaceDescription)} />
        <TextField label="Purpose of project" value={req.projectDesc} {...amend(["project_desc"], (x) => x.projectDesc)} />
        {(req.notes || isChanged("notes")) && (
          <TextField label="Additional notes" value={req.notes} {...amend(["notes"], (x) => x.notes)} />
        )}
        {isChanged("hazard_notes") ? (
          <TextField label="Hazard notes" value={req.hazardNotes} was={prev.hazardNotes} />
        ) : req.hazardNotes && (
          <div className="flex items-start gap-2 rounded-lg p-3" style={{ background: "var(--warning-soft)" }}>
            <ShieldAlert size={14} className="mt-0.5 flex-shrink-0" style={{ color: "var(--warning)" }} />
            <p className="text-xs" style={{ color: "var(--ink)" }}>{req.hazardNotes}</p>
          </div>
        )}
      </div>
    </div>
  );
}

/* Full edit form for a requisition - mirrors the same section grouping as RequisitionDetailFields,
   but with editable inputs. Used from both the Requisitions page and the timeline preview panel. */
function RequisitionEditForm({ req, units, onSave, onCancel }) {
  const [form, setForm] = useState({ ...req });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setBool = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.checked }));
  const setNum = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value === "" ? "" : Number(e.target.value) }));
  const isPlant = form.discipline === "plant";

  // Warns (doesn't block) if the edited dates would overlap another active
  // booking already on this requisition's assigned unit - e.g. a reftech
  // room genuinely can hold overlapping bookings by design, so this is
  // informational, letting the admin judge whether it's actually a problem.
  const dateError = !form.startDate || !form.endDate ? "Both dates are required."
    : form.endDate < form.startDate ? "The end date is before the start date." : "";
  const assignedUnit = req.assignedUnitId ? units.find((u) => u.id === req.assignedUnitId) : null;
  const clashes = assignedUnit && form.startDate && form.endDate
    ? (assignedUnit.bookings || []).filter((b) => b.requisitionId !== req.id && rangesOverlap(form.startDate, form.endDate, b.startDate, b.endDate))
    : [];

  return (
    <div className="space-y-5">
      <Field label="Project title"><input value={form.projectTitle} onChange={set("projectTitle")} className="gc-input font-semibold" /></Field>

      <InfoBox>
        <BoxLabel>Requester</BoxLabel>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Field label="Name"><input value={form.researcher} onChange={set("researcher")} className="gc-input" /></Field>
          <Field label="Role"><select value={form.role || ""} onChange={set("role")} className="gc-input"><option value="">-</option>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></Field>
          <Field label="Email"><input value={form.email} onChange={set("email")} className="gc-input" /></Field>
          <Field label="Emergency number"><input value={form.emergencyNumber || ""} onChange={set("emergencyNumber")} className="gc-input" /></Field>
          <Field label="PI/Supervisor">
            <select
              value={form.labGroup}
              // form starts as a spread of the original requisition, so it still carries the OLD
              // labGroupId. api.js prefers a non-null labGroupId over resolving the name - must null
              // it out here or the update silently keeps writing the pre-edit lab group's id.
              onChange={(e) => { const lab = e.target.value; setForm((f) => ({ ...f, labGroup: lab, labGroupId: null, pi: PI_BY_LAB[lab] || "" })); }}
              className="gc-input"
            >
              {!LAB_GROUPS.includes(form.labGroup) && <option value={form.labGroup || ""}>{form.pi || "-"}</option>}
              {LAB_GROUPS.map((l) => <option key={l} value={l}>{PI_BY_LAB[l] || l}</option>)}
            </select>
          </Field>
        </div>
      </InfoBox>

      <InfoBox>
        <BoxLabel>Space &amp; Environment</BoxLabel>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Field label="Space type">
            <select value={form.unitType} onChange={set("unitType")} className="gc-input">
              <option value="cabinet">Growth cabinet</option>
              <option value="reftech">Reftech Room</option>
            </select>
          </Field>
          <Field label="Research area">
            <select value={form.discipline} onChange={set("discipline")} className="gc-input">
              <option value="plant">Plant Sciences</option>
              <option value="insect">Insect Sciences</option>
            </select>
          </Field>
          <Field label="Species (comma-separated)">
            <input
              value={(form.species || []).join(", ")}
              onChange={(e) => setForm((f) => ({ ...f, species: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) }))}
              className="gc-input"
            />
          </Field>
          {isPlant && <Field label="Containment level"><select value={form.containmentLevel || ""} onChange={set("containmentLevel")} className="gc-input"><option value="">-</option>{CONTAINMENT_LEVELS.map((c) => <option key={c}>{c}</option>)}</select></Field>}
          <div className="grid grid-cols-2 gap-3.5">
            <Field label="Day temp (°C)"><input type="number" min={0} max={60} value={form.setTemp ?? ""} onChange={setNum("setTemp")} className="gc-input" placeholder="Not specified" /></Field>
            <Field label="Night temp (°C)"><input type="number" min={0} max={60} value={form.nightTemp ?? ""} onChange={setNum("nightTemp")} className="gc-input" placeholder="Not specified" /></Field>
          </div>
          <Field label="Set humidity (%)"><input type="number" min={0} max={100} value={form.setHumidity ?? ""} onChange={setNum("setHumidity")} className="gc-input" placeholder="Not specified" /></Field>
          <Field label="Light cycle">
            <select value={form.lightCycle || ""} onChange={set("lightCycle")} className="gc-input">
              <option value="">Not specified</option>
              {/* Includes the current value even if it's a custom one entered via the request form's picker, so this never silently shows the wrong option. */}
              {(form.lightCycle && !LIGHT_CYCLE_NAMES.includes(form.lightCycle) ? [...LIGHT_CYCLE_NAMES, form.lightCycle] : LIGHT_CYCLE_NAMES).map((l) => <option key={l}>{l}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3.5">
            <Field label="Dawn (lights on)"><input type="time" value={form.dawnTime || ""} onChange={set("dawnTime")} className="gc-input" /></Field>
            <Field label="Dusk (lights off)"><input type="time" value={form.duskTime || ""} onChange={set("duskTime")} className="gc-input" /></Field>
          </div>
          {isPlant ? (
            <CheckField label="Pest outbreak consent" checked={!!form.pestConsent} onChange={setBool("pestConsent")} />
          ) : (
            <>
              <CheckField label="Read and understood the Invertebrate Welfare Policy" checked={!!form.invertebrateWelfareAck} onChange={setBool("invertebrateWelfareAck")} />
              <CheckField label="Dimming required" checked={!!form.dimmingRequired} onChange={setBool("dimmingRequired")} />
            </>
          )}
          <CheckField label="Safety compliance" checked={!!form.safetyCompliance} onChange={setBool("safetyCompliance")} />
        </div>
      </InfoBox>

      <InfoBox>
        <BoxLabel>Schedule</BoxLabel>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <DateField label="Start date" value={form.startDate} onChange={set("startDate")} />
          <DateField label="End date" value={form.endDate} onChange={set("endDate")} />
          <Field label="Preferred floor">
            <select value={form.preferredFloor} onChange={set("preferredFloor")} className="gc-input">
              <option value="any">No preference</option>
              {FLOORS.map((f) => <option key={f} value={f}>{FLOOR_LABEL[f]}</option>)}
            </select>
          </Field>
        </div>
        {clashes.length > 0 && (
          <div className="mt-3.5 rounded-xl p-3 flex items-start gap-2" style={{ background: "var(--warning-soft)", border: "1px solid var(--warning)" }}>
            <AlertTriangle size={15} style={{ color: "var(--warning)", flexShrink: 0, marginTop: 1 }} />
            <div className="text-xs" style={{ color: "var(--accent-ink)" }}>
              <strong>These dates clash with {clashes.length} other booking{clashes.length !== 1 ? "s" : ""} on {assignedUnit.id}:</strong>{" "}
              {clashes.map((c) => `${c.researcher} (${fmtGB(c.startDate)} → ${fmtGB(c.endDate)})`).join(", ")}
            </div>
          </div>
        )}
      </InfoBox>

      <InfoBox>
        <BoxLabel>Details</BoxLabel>
        <div className="space-y-3.5">
          <Field label="Space required"><textarea value={form.spaceDescription || ""} onChange={set("spaceDescription")} rows={2} className="gc-input" /></Field>
          <Field label="Purpose of project"><textarea value={form.projectDesc || ""} onChange={set("projectDesc")} rows={3} className="gc-input" /></Field>
          <Field label="Additional notes"><textarea value={form.notes || ""} onChange={set("notes")} rows={2} className="gc-input" /></Field>
        </div>
      </InfoBox>

      {dateError && <p className="text-sm font-semibold" style={{ color: "var(--overdue)" }}>{dateError}</p>}
      <div className="flex gap-2 pt-1">
        <button disabled={!!dateError} onClick={() => onSave(form)} className="flex items-center gap-1.5 text-sm font-bold px-4 py-2.5 rounded-xl disabled:opacity-40" style={{ background: "var(--btn-accent)", color: "white" }}>
          <Save size={14} /> Save changes
        </button>
        <button onClick={onCancel} className="text-sm font-semibold px-4 py-2.5 rounded-xl" style={{ color: "var(--ink-soft)" }}>Cancel</button>
      </div>
    </div>
  );
}

function RequisitionCard({ req, index, units, onDecide, onEdit, onComplete, onRevert, onUpdateAdminNotes, onReassign, onDelete, startExpanded = false, onToggle }) {
  const [expanded, setExpanded] = useState(startExpanded);
  const [editing, setEditing] = useState(false);
  // An amended, already-approved requisition keeps its unit unless changed.
  const amendsApproval = req.status === "pending" && req.amendedPrevious?.status === "approved";
  const [chosenUnit, setChosenUnit] = useState(amendsApproval ? req.assignedUnitId || "" : "");
  const [reassigning, setReassigning] = useState(false);
  const [reassignUnit, setReassignUnit] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // Units of the right type, judged across the *requested* date window -
  // not just whether they happen to be free right now. A unit's
  // research-area label doesn't restrict this.
  const choices = assignableUnits(units, req);
  const moveChoices = assignableUnits(units, req, req.assignedUnitId);
  const strongStatus = requisitionStrongStatus(req);
  const labIdx = LAB_GROUPS.indexOf(req.labGroup);
  const avatarColor = labIdx !== -1 ? OKABE_ITO[labIdx % OKABE_ITO.length] : "var(--ink-faint)";
  const avatarText = labIdx !== -1 ? OKABE_ITO_TEXT[labIdx % OKABE_ITO_TEXT.length] : "#fff";
  const initials = req.researcher.split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase();
  const overdueForCompletion = req.status === "approved" && new Date(req.endDate) < TODAY;
  const canDelete = canDeleteRequisition(req);

  const saveEdit = (updated) => { onEdit(index, updated); setEditing(false); };

  return (
    <div
      className="rounded-2xl overflow-hidden"
      style={req.status === "pending" ? { border: `2.5px solid ${PENDING_OUTLINE}`, background: PENDING_TINT } : { border: "1px solid var(--border)", background: "var(--surface)" }}
    >
      <button onClick={() => { const next = !expanded; setExpanded(next); if (onToggle) onToggle(req.id, next); }} className="w-full flex items-center gap-3.5 p-4 text-left">
        <span className="w-10 h-10 rounded-full flex items-center justify-center text-[13px] font-extrabold flex-shrink-0" style={{ background: avatarColor, color: avatarText }}>
          {initials}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <div className="text-sm font-bold truncate">{req.researcher}</div>
            {req.code && <span className="gc-mono text-[10.5px] font-bold px-1.5 py-0.5 rounded flex-shrink-0" style={{ background: "var(--surface-soft)", color: "var(--ink-faint)" }}>{req.code}</span>}
            <ReviewKindTag req={req} />
          </div>
          <div className="text-xs mt-0.5 truncate" style={{ color: "var(--ink-faint)" }}>{req.projectTitle} · {piDisplay(req.labGroup)}</div>
          {/* Phones: status and dates drop to their own line so the name has room. */}
          <div className="sm:hidden flex items-center gap-2 mt-1.5 flex-wrap">
            <span className="text-[11px] font-bold rounded-full px-2 py-0.5" style={{ background: strongStatus.color, color: strongStatus.ink }}>{strongStatus.label}</span>
            <span className="text-[11px] font-semibold" style={{ color: "var(--ink-faint)" }}>{fmtGB(req.startDate)} → {fmtGB(req.endDate)}</span>
          </div>
        </div>
        <div className="hidden sm:block text-xs font-semibold text-right flex-shrink-0" style={{ color: "var(--ink-faint)" }}>
          {fmtGB(req.startDate)} → {fmtGB(req.endDate)}
        </div>
        <span className="hidden sm:inline-block text-xs font-bold rounded-full px-2.5 py-1 flex-shrink-0" style={{ background: strongStatus.color, color: strongStatus.ink }}>
          {strongStatus.label}
        </span>
        <ChevronDown size={16} style={{ color: "var(--ink-faint)", transform: expanded ? "rotate(180deg)" : "none", transition: "transform 0.15s", flexShrink: 0 }} />
      </button>

      {expanded && (
        <div className="px-4 pb-4 space-y-4 border-t pt-4" style={{ borderColor: "var(--border)" }}>
          {editing ? (
            <RequisitionEditForm req={req} units={units} onSave={saveEdit} onCancel={() => setEditing(false)} />
          ) : (
            <>
              <div className="flex justify-end gap-4 -mb-1">
                <button onClick={() => setEditing(true)} className="flex items-center gap-1.5 text-xs font-bold" style={{ color: "var(--accent-dark)" }}>
                  <Pencil size={12} /> Edit details
                </button>
                {canDelete && (
                  <button onClick={() => setConfirmingDelete(true)} className="flex items-center gap-1.5 text-xs font-bold" style={{ color: "var(--overdue)" }}>
                    <Trash2 size={12} /> Delete
                  </button>
                )}
              </div>
              <RequisitionDetailFields req={req} />

              <NotesEditor
                label="Admin notes"
                value={req.adminNotes}
                onSave={(text) => onUpdateAdminNotes(index, text)}
                placeholder="e.g. student may need to extend project by 2 weeks"
              />

              {req.status === "pending" && (
                <div className="rounded-xl p-3 space-y-2.5" style={{ background: "var(--surface-soft)" }}>
                  <div className="text-xs font-semibold" style={{ color: "var(--ink-soft)" }}>Assign a unit to approve</div>
                  <p className="text-[11px] -mt-1.5" style={{ color: "var(--ink-faint)" }}>
                    Units free for the whole requested window ({fmtGB(req.startDate)} → {fmtGB(req.endDate)}) come first, even if they're occupied by something else today; cabinets already booked for those dates follow, to share.
                  </p>
                  <select value={chosenUnit} onChange={(e) => setChosenUnit(e.target.value)} className="gc-input">
                    <option value="">Select a unit…</option>
                    <UnitOptions
                      choices={choices}
                      freeSuffix={(u) => u.id === req.assignedUnitId && amendsApproval ? " (current unit)" : displayStatus(u).key !== "free" ? " (free by requested start date)" : ""}
                    />
                  </select>
                  {choices.free.length + choices.shared.length === 0 && <p className="text-xs" style={{ color: "var(--overdue)" }}>No units of this type are in service.</p>}
                  <NextAvailableNotice units={units} req={req} choices={choices} />
                  <ShareNotice choices={choices} unitId={chosenUnit} />
                  <AmendedApprovalNote req={req} />
                  <div className="flex gap-2 pt-1">
                    <button disabled={!chosenUnit} onClick={() => onDecide(index, "approved", chosenUnit)} className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-40" style={{ background: "var(--btn-accent)" }}>
                      <CheckCircle2 size={14} /> {choices.shared.some((s) => s.unit.id === chosenUnit) ? "Approve & share" : "Approve & assign"}
                    </button>
                    <button onClick={() => onDecide(index, "declined")} className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-semibold border" style={{ borderColor: "var(--overdue)", color: "var(--overdue)" }}>
                      <XCircle size={14} /> {amendsApproval ? "Decline amendment" : "Decline"}
                    </button>
                  </div>
                </div>
              )}

              {req.status === "approved" && (
                <div className="rounded-xl p-3 space-y-2.5" style={{ background: "var(--surface-soft)" }}>
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="text-xs font-semibold" style={{ color: "var(--ink-soft)" }}>
                      {overdueForCompletion ? "Past its end date - still shown as active until you confirm it's finished." : "Current, assigned to " + (req.assignedUnitId || "a unit") + "."}
                    </div>
                    <div className="flex gap-2 flex-shrink-0">
                      <button onClick={() => setReassigning((v) => !v)} className="flex items-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-lg" style={{ border: "1px solid var(--border)", color: "var(--ink-soft)" }}>
                        <MapPin size={13} /> Change unit
                      </button>
                      <button onClick={() => onComplete(index)} className="flex items-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-lg" style={{ background: "var(--btn-accent)", color: "white" }}>
                        <CheckCircle2 size={13} /> Mark as completed
                      </button>
                    </div>
                  </div>
                  {reassigning && (
                    <div className="space-y-2 pt-1" style={{ borderTop: "1px solid var(--border)" }}>
                      <select value={reassignUnit} onChange={(e) => setReassignUnit(e.target.value)} className="gc-input mt-2">
                        <option value="">Select a different unit…</option>
                        <UnitOptions choices={moveChoices} />
                      </select>
                      {moveChoices.free.length + moveChoices.shared.length === 0 && (
                        <p className="text-xs" style={{ color: "var(--overdue)" }}>No other units of this type are in service.</p>
                      )}
                      <ShareNotice choices={moveChoices} unitId={reassignUnit} />
                      <button
                        disabled={!reassignUnit}
                        onClick={() => { onReassign(index, reassignUnit); setReassigning(false); setReassignUnit(""); }}
                        className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-40"
                        style={{ background: "var(--btn-accent)" }}
                      >
                        <MapPin size={14} /> Move to selected unit
                      </button>
                    </div>
                  )}
                </div>
              )}

              {req.status === "completed" && (
                <div className="rounded-xl p-3 flex items-center justify-between gap-3 flex-wrap" style={{ background: "var(--surface-soft)" }}>
                  <div className="text-xs font-semibold" style={{ color: "var(--ink-soft)" }}>
                    Completed{req.completedDate ? ` ${fmtGB(req.completedDate)}` : ""}. Accidentally marked done?
                  </div>
                  <button onClick={() => onRevert(index)} className="flex items-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-lg" style={{ border: "1px solid var(--border)", color: "var(--ink-soft)" }}>
                    <History size={13} /> Revert to active
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
      {confirmingDelete && (
        <ConfirmDialog
          title="Delete this requisition?"
          message={`This permanently deletes ${req.researcher}'s "${req.projectTitle}" requisition${req.status === "approved" ? " and its booking" : ""}. This cannot be undone.`}
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={() => { setConfirmingDelete(false); onDelete(index); }}
        />
      )}
    </div>
  );
}

/* Popup shown when clicking a bar on the requisition timeline or a booking
   on a unit's detail modal - lets the admin see, decide, reassign, or
   delete the requisition without leaving whichever view opened it (it
   overlays on top; that view stays visible behind it), with an option to
   jump to the full Requisitions page. */
function RequisitionPreviewPanel({ req, index, units, onDecide, onEdit, onComplete, onRevert, onReassign, onDelete, onClose, onOpenFull, backToUnitId }) {
  // An amended, already-approved requisition keeps its unit unless changed.
  const amendsApproval = req?.status === "pending" && req.amendedPrevious?.status === "approved";
  const [chosenUnit, setChosenUnit] = useState(amendsApproval ? req.assignedUnitId || "" : "");
  const [editing, setEditing] = useState(false);
  const [reassigning, setReassigning] = useState(false);
  const [reassignUnit, setReassignUnit] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  if (!req) return null;
  const strongStatus = requisitionStrongStatus(req);
  const canDelete = canDeleteRequisition(req);
  const choices = assignableUnits(units, req);
  const moveChoices = assignableUnits(units, req, req.assignedUnitId);
  const saveEdit = (updated) => { onEdit(index, updated); setEditing(false); };

  return (
    <div
      className="flex items-center justify-center p-0 sm:p-6"
      style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 60, background: "rgba(22,33,29,0.4)" }}
      onClick={onClose}
    >
      <div
        className="gc-scroll rounded-none sm:rounded-3xl shadow-2xl h-full sm:h-auto sm:max-h-[82vh] overflow-y-auto"
        style={{ background: "var(--surface)", width: "100%", maxWidth: 820, boxSizing: "border-box" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-4 sm:px-7 py-4 sm:py-5" style={{ position: "sticky", top: 0, zIndex: 10, background: "var(--surface)", borderBottom: "1px solid var(--border)" }}>
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--ink-faint)" }}>Requisition</div>
              {req.code && <span className="gc-mono text-[10.5px] font-bold px-1.5 py-0.5 rounded" style={{ background: "var(--surface-soft)", color: "var(--ink-faint)" }}>{req.code}</span>}
              <ReviewKindTag req={req} />
            </div>
            <h1 className="gc-display text-2xl font-extrabold leading-none truncate">{req.researcher}</h1>
            <p className="text-[13px] mt-1 truncate" style={{ color: "var(--ink-soft)" }}>{req.projectTitle}</p>
            <span className="inline-block mt-2 text-xs font-bold rounded-full px-2.5 py-1" style={{ background: strongStatus.color, color: strongStatus.ink }}>
              {strongStatus.label}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {!editing && (
              <>
                <button onClick={() => setEditing(true)} className="w-9 h-9 flex items-center justify-center rounded-xl" style={{ background: "var(--surface-soft)" }} title="Edit"><Pencil size={15} /></button>
                {canDelete && <button onClick={() => setConfirmingDelete(true)} className="w-9 h-9 flex items-center justify-center rounded-xl" style={{ background: "var(--overdue-soft)", color: "var(--overdue)" }} title="Delete"><Trash2 size={15} /></button>}
              </>
            )}
            {/* This panel opened over a unit's detail modal (still open
                behind it) - say so explicitly rather than relying on people
                knowing a click outside does the same as this button. */}
            {backToUnitId ? (
              <button onClick={onClose} className="flex items-center gap-1 text-xs font-bold px-2.5 py-2 rounded-xl" style={{ background: "var(--surface-soft)", color: "var(--ink-soft)" }}>
                <ChevronLeft size={14} /> Back to {backToUnitId}
              </button>
            ) : (
              <button onClick={onClose} className="w-9 h-9 flex items-center justify-center rounded-xl" style={{ background: "var(--surface-soft)" }} title="Close"><X size={16} /></button>
            )}
          </div>
        </div>

        <div className="px-4 sm:px-7 py-5 sm:py-6 space-y-4">
          {editing ? (
            <RequisitionEditForm req={req} units={units} onSave={saveEdit} onCancel={() => setEditing(false)} />
          ) : (
            <>
              <RequisitionDetailFields req={req} />

              {req.status === "pending" && (
                <div className="rounded-xl p-3 space-y-2.5" style={{ background: "var(--surface-soft)" }}>
                  <div className="text-xs font-semibold" style={{ color: "var(--ink-soft)" }}>Assign a unit to approve</div>
                  <select value={chosenUnit} onChange={(e) => setChosenUnit(e.target.value)} className="gc-input">
                    <option value="">Select a unit…</option>
                    <UnitOptions choices={choices} />
                  </select>
                  <NextAvailableNotice units={units} req={req} choices={choices} />
                  <ShareNotice choices={choices} unitId={chosenUnit} />
                  <AmendedApprovalNote req={req} />
                  <div className="flex gap-2 pt-1">
                    <button disabled={!chosenUnit} onClick={() => { onDecide(index, "approved", chosenUnit); onClose(); }} className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-40" style={{ background: "var(--btn-accent)" }}>
                      <CheckCircle2 size={14} /> {choices.shared.some((s) => s.unit.id === chosenUnit) ? "Approve & share" : "Approve & assign"}
                    </button>
                    <button onClick={() => { onDecide(index, "declined"); onClose(); }} className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-semibold border" style={{ borderColor: "var(--overdue)", color: "var(--overdue)" }}>
                      <XCircle size={14} /> {amendsApproval ? "Decline amendment" : "Decline"}
                    </button>
                  </div>
                </div>
              )}

              {req.status === "approved" && (
                <div className="rounded-xl p-3 space-y-2.5" style={{ background: "var(--surface-soft)" }}>
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="text-xs font-semibold" style={{ color: "var(--ink-soft)" }}>Current, assigned to {req.assignedUnitId || "a unit"}.</div>
                    <div className="flex gap-2 flex-shrink-0">
                      <button onClick={() => setReassigning((v) => !v)} className="flex items-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-lg" style={{ border: "1px solid var(--border)", color: "var(--ink-soft)" }}>
                        <MapPin size={13} /> Change unit
                      </button>
                      <button onClick={() => { onComplete(index); onClose(); }} className="flex items-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-lg" style={{ background: "var(--btn-accent)", color: "white" }}>
                        <CheckCircle2 size={13} /> Mark as completed
                      </button>
                    </div>
                  </div>
                  {reassigning && (
                    <div className="space-y-2 pt-1" style={{ borderTop: "1px solid var(--border)" }}>
                      <select value={reassignUnit} onChange={(e) => setReassignUnit(e.target.value)} className="gc-input mt-2">
                        <option value="">Select a different unit…</option>
                        <UnitOptions choices={moveChoices} />
                      </select>
                      {moveChoices.free.length + moveChoices.shared.length === 0 && (
                        <p className="text-xs" style={{ color: "var(--overdue)" }}>No other units of this type are in service.</p>
                      )}
                      <ShareNotice choices={moveChoices} unitId={reassignUnit} />
                      <button
                        disabled={!reassignUnit}
                        onClick={() => { onReassign(index, reassignUnit); setReassigning(false); setReassignUnit(""); }}
                        className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-40"
                        style={{ background: "var(--btn-accent)" }}
                      >
                        <MapPin size={14} /> Move to selected unit
                      </button>
                    </div>
                  )}
                </div>
              )}

              {req.status === "completed" && (
                <div className="rounded-xl p-3 flex items-center justify-between gap-3 flex-wrap" style={{ background: "var(--surface-soft)" }}>
                  <div className="text-xs font-semibold" style={{ color: "var(--ink-soft)" }}>Completed. Accidentally marked done?</div>
                  <button onClick={() => { onRevert(index); onClose(); }} className="flex items-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-lg" style={{ border: "1px solid var(--border)", color: "var(--ink-soft)" }}>
                    <History size={13} /> Revert to active
                  </button>
                </div>
              )}

              <button onClick={onOpenFull} className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-bold" style={{ background: "var(--surface-soft)", color: "var(--accent-dark)" }}>
                Open in Requisitions page <ChevronRight size={14} />
              </button>
            </>
          )}
        </div>
      </div>
      {confirmingDelete && (
        <ConfirmDialog
          title="Delete this requisition?"
          message={`This permanently deletes ${req.researcher}'s "${req.projectTitle}" requisition${req.status === "approved" ? " and its booking" : ""}. This cannot be undone.`}
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={() => { setConfirmingDelete(false); onDelete(index); onClose(); }}
        />
      )}
    </div>
  );
}

function RequisitionsPage({ requests, units, onDecide, onEdit, onComplete, onRevert, onUpdateAdminNotes, onReassign, onDelete, initialTab = "pending", initialExpandIndex = null, returnUnitId = null, onBackToUnit, onViewChange }) {
  const [tab, setTab] = useState(initialTab);
  // The tab and the last-opened card go into the address, so a reload
  // reopens them (see GrowthCabinetApp's address sync).
  const [expandedId, setExpandedId] = useState(() => requests[initialExpandIndex]?.id || null);
  const onToggleCard = (id, open) => setExpandedId((cur) => (open ? id : cur === id ? null : cur));
  useEffect(() => {
    if (onViewChange) onViewChange({ tab, expandedId });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onViewChange is a state setter
  }, [tab, expandedId]);
  const [historyFilter, setHistoryFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all"); // "all" | "cabinet" | "reftech"
  const [query, setQuery] = useState("");

  const byType = ({ r }) => typeFilter === "all" || r.unitType === typeFilter;
  const matchesSearch = (r) => {
    const q = normalizeSearch(query);
    return q === "" ||
      normalizeSearch(r.code).includes(q) ||
      normalizeSearch(r.researcher).includes(q) ||
      normalizeSearch(r.pi).includes(q) ||
      normalizeSearch(r.projectTitle).includes(q);
  };
  const bySearch = ({ r }) => matchesSearch(r);
  const withIdx = requests.map((r, i) => ({ r, i }));

  // Active = still needs attention or is still ongoing. A requisition only leaves Active once an
  // admin manually marks it completed - passing its end date does not move it on its own.
  const awaitingReview = withIdx.filter(({ r }) => r.status === "pending").filter(byType).filter(bySearch)
    .sort((a, b) => new Date(a.r.submittedDate || 0) - new Date(b.r.submittedDate || 0)); // longest-waiting first
  const ongoing = withIdx.filter(({ r }) => r.status === "approved").filter(byType).filter(bySearch)
    .sort((a, b) => new Date(b.r.decidedDate || 0) - new Date(a.r.decidedDate || 0)); // most recently approved first
  const activeCount = awaitingReview.length + ongoing.length;

  const historic = withIdx.filter(({ r }) => r.status === "completed" || r.status === "declined").filter(byType).filter(bySearch);
  const filteredHistoric = historic
    .filter(({ r }) => historyFilter === "all" || r.status === historyFilter)
    .sort((a, b) => new Date(b.r.decidedDate || 0) - new Date(a.r.decidedDate || 0)); // most recently approved/declined first

  // Counts on the type-filter toggle reflect whichever tab is open - active
  // counts on the Active tab, completed/declined counts on the Completed
  // tab - and respect the search box too, rather than a blended total that
  // doesn't match what's shown.
  const relevantForCounts = (tab === "pending"
    ? requests.filter((r) => r.status === "pending" || r.status === "approved")
    : requests.filter((r) => r.status === "completed" || r.status === "declined")
  ).filter(matchesSearch);
  const allCount = relevantForCounts.length;
  const cabinetCount = relevantForCounts.filter((r) => r.unitType === "cabinet").length;
  const reftechCount = relevantForCounts.filter((r) => r.unitType === "reftech").length;

  return (
    <div>
      {returnUnitId && (
        <button
          onClick={onBackToUnit}
          className="flex items-center gap-1.5 text-sm font-semibold mb-4 px-3 py-1.5 rounded-full border"
          style={{ borderColor: "var(--border)", background: "var(--surface)", color: "var(--accent-ink)" }}
        >
          <ChevronLeft size={14} /> Back to {returnUnitId} in inventory
        </button>
      )}
      <div className="mb-4 flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="gc-display text-2xl font-extrabold">Requisitions</h1>
        </div>
        <div className="flex items-center gap-2.5 flex-shrink-0">
          <div className="flex items-center rounded-xl border p-1" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
            <button onClick={() => { setTab("pending"); setExpandedId(null); }} className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: tab === "pending" ? "var(--sidebar-bg)" : "transparent", color: tab === "pending" ? "#fff" : "var(--ink-soft)" }}>
              <Clock size={14} /> Active {activeCount > 0 && <span className="text-[10px] font-bold">({activeCount})</span>}
            </button>
            <button onClick={() => { setTab("completed"); setExpandedId(null); }} className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: tab === "completed" ? "var(--sidebar-bg)" : "transparent", color: tab === "completed" ? "#fff" : "var(--ink-soft)" }}>
              <History size={14} /> Completed
            </button>
          </div>
        </div>
      </div>

      {/* space-type filter - applies to both Active and Completed */}
      <div className="inline-flex items-center p-1 rounded-2xl mb-5" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
        {[
          { key: "all", label: "All", count: allCount },
          { key: "cabinet", label: "Growth Cabinets", short: "Cabinets", count: cabinetCount },
          { key: "reftech", label: "Reftech Rooms", short: "Reftech", count: reftechCount },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTypeFilter(t.key)}
            className="flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl text-sm font-bold whitespace-nowrap"
            style={{ background: typeFilter === t.key ? "var(--sidebar-bg)" : "transparent", color: typeFilter === t.key ? "#fff" : "var(--ink-soft)" }}
          >
            {t.short ? <><span className="sm:hidden">{t.short}</span><span className="hidden sm:inline">{t.label}</span></> : t.label}
            <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full" style={{ background: typeFilter === t.key ? "rgba(255,255,255,0.15)" : "var(--surface-soft)", color: typeFilter === t.key ? "#fff" : "var(--ink-faint)" }}>
              {t.count}
            </span>
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl mb-5" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
        <Search size={15} style={{ color: "var(--ink-faint)" }} />
        <input placeholder="Search by code, researcher, or PI…" value={query} onChange={(e) => setQuery(e.target.value)} className="text-sm outline-none flex-1 bg-transparent" />
      </div>

      {tab === "pending" && (
        <div className="space-y-6">
          <section>
            <SectionLabel>Pending review ({awaitingReview.length})</SectionLabel>
            {awaitingReview.length === 0 && <p className="text-sm mt-3" style={{ color: "var(--ink-faint)" }}>Nothing waiting on a decision right now.</p>}
            {[
              { key: "new", title: "New requisitions", items: awaitingReview.filter(({ r }) => !isPendingAmendment(r)) },
              { key: "amended", title: "Amended requisitions", items: awaitingReview.filter(({ r }) => isPendingAmendment(r)) },
            ].filter((g) => g.items.length > 0).map((g) => (
              <div key={g.key} className="mt-3">
                <div className="text-xs font-bold mb-2" style={{ color: g.key === "amended" ? "var(--overdue)" : "var(--ink-soft)" }}>{g.title} ({g.items.length})</div>
                <div className="space-y-3">
                  {g.items.map(({ r, i }) => (
                    <RequisitionCard key={r.id} req={r} index={i} units={units} onDecide={onDecide} onEdit={onEdit} onComplete={onComplete} onRevert={onRevert} onUpdateAdminNotes={onUpdateAdminNotes} onReassign={onReassign} onDelete={onDelete} startExpanded={i === initialExpandIndex} onToggle={onToggleCard} />
                  ))}
                </div>
              </div>
            ))}
          </section>

          <section>
            <SectionLabel>Current ({ongoing.length})</SectionLabel>
            <div className="space-y-3 mt-3">
              {ongoing.map(({ r, i }) => (
                <RequisitionCard key={r.id} req={r} index={i} units={units} onDecide={onDecide} onEdit={onEdit} onComplete={onComplete} onRevert={onRevert} onUpdateAdminNotes={onUpdateAdminNotes} onReassign={onReassign} onDelete={onDelete} startExpanded={i === initialExpandIndex} onToggle={onToggleCard} />
              ))}
              {ongoing.length === 0 && <p className="text-sm" style={{ color: "var(--ink-faint)" }}>No approved requisitions currently in progress.</p>}
            </div>
          </section>

          {activeCount === 0 && (
            <div className="text-center py-12" style={{ color: "var(--ink-soft)" }}>
              <CheckCircle2 size={26} className="mx-auto mb-2" style={{ color: "var(--free)" }} />
              <p className="text-sm">Nothing active - every requisition has been reviewed and wrapped up.</p>
            </div>
          )}
        </div>
      )}

      {tab === "completed" && (
        <div>
          <div className="flex items-center gap-2 mb-4 flex-wrap">
            {[{ key: "all", label: "All historic" }, { key: "completed", label: "Completed" }, { key: "declined", label: "Declined" }].map((c) => (
              <button key={c.key} onClick={() => setHistoryFilter(c.key)} className="px-3 py-1.5 rounded-full text-xs font-medium border" style={{ borderColor: historyFilter === c.key ? "var(--accent)" : "var(--border)", background: historyFilter === c.key ? "var(--accent)" : "var(--surface)", color: historyFilter === c.key ? "white" : "var(--ink-soft)" }}>
                {c.label}
              </button>
            ))}
            <span className="text-xs font-semibold ml-auto" style={{ color: "var(--ink-faint)" }}>{filteredHistoric.length} of {historic.length} · sorted by when closed out</span>
          </div>
          <div className="space-y-3">
            {filteredHistoric.map(({ r, i }) => (
              <RequisitionCard key={r.id} req={r} index={i} units={units} onDecide={onDecide} onEdit={onEdit} onComplete={onComplete} onRevert={onRevert} onUpdateAdminNotes={onUpdateAdminNotes} onReassign={onReassign} onDelete={onDelete} startExpanded={i === initialExpandIndex} onToggle={onToggleCard} />
            ))}
            {filteredHistoric.length === 0 && (
              <div className="text-center py-16" style={{ color: "var(--ink-faint)" }}>
                <History size={28} className="mx-auto mb-2" />
                <p className="text-sm">No historic requisitions here yet.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Request space - guided wizard                                          */
/* ---------------------------------------------------------------------- */
function WizardChoice({ icon: Icon, title, subtitle, onClick }) {
  return (
    <button onClick={onClick} className="gc-clickable w-full flex items-center gap-4 p-5 rounded-2xl border text-left" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
      <div className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: "var(--accent-soft)", color: "var(--accent-ink)" }}>
        <Icon size={22} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-base font-semibold">{title}</div>
        {subtitle && <div className="text-sm mt-0.5" style={{ color: "var(--ink-soft)" }}>{subtitle}</div>}
      </div>
      <ChevronRight size={18} style={{ color: "var(--ink-faint)" }} className="flex-shrink-0" />
    </button>
  );
}

function WizardShell({ step, totalSteps, onBack, title, subtitle, children }) {
  return (
    <div className="max-w-lg mx-auto">
      <div className="flex items-center gap-3 mb-6">
        {step > 0 && (
          <button onClick={onBack} className="p-2 rounded-full border flex-shrink-0" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
            <ChevronLeft size={16} />
          </button>
        )}
        <div className="flex items-center gap-1.5">
          {Array.from({ length: totalSteps }).map((_, i) => (
            <span key={i} className="rounded-full" style={{ width: i === step ? 20 : 6, height: 6, background: i <= step ? "var(--accent)" : "var(--border)", transition: "width 0.15s" }} />
          ))}
        </div>
      </div>
      <h2 className="gc-display text-2xl font-extrabold mb-1">{title}</h2>
      {subtitle && <p className="text-sm mb-6" style={{ color: "var(--ink-soft)" }}>{subtitle}</p>}
      <div className="space-y-3">{children}</div>
    </div>
  );
}

const WIZARD_STEPS_NEW = ["mode", "spaceType", "discipline", "form"];
const WIZARD_STEPS_AMEND = ["mode", "spaceType", "discipline", "pickExisting", "form"];

/* Small components used only by the discipline-specific request forms */
/* `color` (a hex) recolours the track, thumb, icon and value badge -
   omit it for the default accent green. */
function SliderField({ label, value, onChange, min, max, unit, icon: Icon, color }) {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--ink-soft)" }}>
          {Icon && <Icon size={13} style={{ color: color || "var(--accent-dark)" }} />}
          {label}
        </span>
        <span className="text-sm font-extrabold gc-mono px-2 py-0.5 rounded-lg" style={color ? { background: `${color}1A`, color } : { background: "var(--accent-soft)", color: "var(--accent-ink)" }}>{value}{unit}</span>
      </div>
      <input
        type="range" min={min} max={max} value={value} onChange={onChange}
        className="w-full gc-slider" style={{ "--gc-slider-fill": `${pct}%`, ...(color ? { "--gc-slider-color": color } : {}) }}
      />
    </div>
  );
}
/* SliderField for a value that may be left blank (reftech conditions).
   A slider always has *some* value, so blank is its own state here: shows
   "Not specified" plus an Add button, and a Clear link once it's set. */
function OptionalSliderField({ label, value, onChange, onClear, defaultValue, min, max, unit, icon: Icon, color }) {
  if (!isSet(value)) {
    return (
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--ink-soft)" }}>
            {Icon && <Icon size={13} style={{ color: color || "var(--accent-dark)" }} />}
            {label}
          </span>
          <span className="text-xs font-semibold" style={{ color: "var(--ink-faint)" }}>Not specified</span>
        </div>
        <button type="button" onClick={() => onChange({ target: { value: defaultValue } })} className="w-full text-xs font-bold py-2 rounded-lg border" style={{ borderColor: "var(--border)", color: "var(--accent-ink)", background: "var(--surface)" }}>
          + Add {label.replace(/ \(optional\)$/, "").toLowerCase()}
        </button>
      </div>
    );
  }
  return (
    <div>
      <SliderField label={label} value={value} onChange={onChange} min={min} max={max} unit={unit} icon={Icon} color={color} />
      <button type="button" onClick={onClear} className="text-xs font-semibold underline mt-1" style={{ color: "var(--ink-faint)" }}>Clear</button>
    </div>
  );
}

/* Single-value version of the species picker's "add custom" pattern - a
   plain select plus a toggleable custom-entry input, for fields with a
   fixed option list that still occasionally needs a one-off value (e.g. a
   light cycle no preset covers). Always includes the current value as an
   option even if it's a previously-entered custom one, so the select
   never silently shows the wrong thing. */
function SelectWithCustom({ value, onChange, options, label, allowEmpty = false }) {
  const [customOpen, setCustomOpen] = useState(false);
  const [customValue, setCustomValue] = useState("");
  const allOptions = value && !options.includes(value) ? [...options, value] : options;
  return (
    <div>
      <div className="flex gap-2">
        <select value={value} onChange={(e) => onChange(e.target.value)} className="gc-input flex-1">
          {allowEmpty && <option value="">Not specified</option>}
          {allOptions.map((o) => <option key={o}>{o}</option>)}
        </select>
        <button type="button" onClick={() => setCustomOpen((v) => !v)} className="w-11 h-11 rounded-xl border flex items-center justify-center flex-shrink-0" style={{ borderColor: "var(--border)", background: "var(--surface)" }} title={`Add a custom ${label}`}>
          <PlusCircle size={16} style={{ color: "var(--accent-ink)" }} />
        </button>
      </div>
      {customOpen && (
        <div className="flex gap-2 mt-2">
          <input className="gc-input flex-1" placeholder={`Custom ${label}`} value={customValue} onChange={(e) => setCustomValue(e.target.value)} />
          <button
            type="button"
            onClick={() => { if (customValue.trim()) { onChange(customValue.trim()); setCustomValue(""); setCustomOpen(false); } }}
            className="px-3 rounded-xl text-sm font-semibold text-white flex-shrink-0"
            style={{ background: "var(--gradient)" }}
          >
            Add
          </button>
        </div>
      )}
    </div>
  );
}

/* Inline "Manage" list for an admin-managed option list (rooms,
   manufacturers, light cycles, species): each entry can be renamed or
   deleted in place, with an add row at the bottom. `options` are table rows
   ({ id, name }). onAdd/onRename/onDelete may be async and resolve to true
   on success (on failure they've already shown the error, so the row stays
   open to try again); onAdded/onRenamed let the owner react, e.g. select the
   new name. */
function ManageListPanel({ options, onAdd, onRename, onDelete, onAdded, onRenamed, noun, plural = `${noun}s`, addTo }) {
  const [editingId, setEditingId] = useState(null);   // row being renamed, or "new" for the add row
  const [draft, setDraft] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const where = addTo ? ` on ${addTo}` : "";

  const cancel = () => { setEditingId(null); setDeletingId(null); setDraft(""); setError(""); };
  const startEdit = (o) => { cancel(); setEditingId(o.id); setDraft(o.name); };
  const startAdd = () => { cancel(); setEditingId("new"); };
  const startDelete = (o) => { cancel(); setDeletingId(o.id); };

  const save = async () => {
    const name = draft.trim();
    const current = options.find((o) => o.id === editingId);
    if (!name) { setError("Enter a name."); return; }
    if (current && name === current.name) { cancel(); return; }
    if (options.some((o) => o.id !== editingId && o.name.toLowerCase() === name.toLowerCase())) {
      setError(`"${name}" is already on the list.`); return;
    }
    setBusy(true);
    try {
      if (editingId === "new") {
        if (!(await onAdd(name))) return;
        onAdded && onAdded(name);
      } else {
        if (!(await onRename(current, name))) return;
        onRenamed && onRenamed(current.name, name);
      }
      cancel();
    } finally {
      setBusy(false);
    }
  };
  const confirmDelete = async (o) => {
    setBusy(true);
    try { if (await onDelete(o.id)) cancel(); } finally { setBusy(false); }
  };
  const onKey = (e) => {
    if (e.key === "Enter") { e.preventDefault(); save(); }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancel(); }
  };

  const iconBtn = "w-7 h-7 flex items-center justify-center rounded-lg flex-shrink-0 disabled:opacity-40";
  const editRow = (
    <div className="px-2 py-1.5">
      <div className="flex items-center gap-1.5">
        <input
          autoFocus value={draft} onChange={(e) => { setDraft(e.target.value); setError(""); }} onKeyDown={onKey}
          className="gc-input flex-1 min-w-0" style={{ height: 34, padding: "0 10px", fontSize: 13 }}
          placeholder={editingId === "new" ? `New ${noun} name` : ""}
        />
        <button type="button" disabled={busy} onClick={save} className={iconBtn} style={{ background: "var(--btn-accent)", color: "white" }} title="Save"><Check size={14} /></button>
        <button type="button" disabled={busy} onClick={cancel} className={iconBtn} style={{ color: "var(--ink-soft)" }} title="Cancel"><X size={14} /></button>
      </div>
      {error && <div className="text-[11.5px] mt-1" style={{ color: "var(--overdue)" }}>{error}</div>}
    </div>
  );

  return (
    <div className="mt-2 rounded-xl overflow-hidden" style={{ border: "1px solid var(--border)", background: "var(--surface)" }}>
      {options.length === 0 && editingId !== "new" && (
        <div className="px-3 py-2.5 text-[13px]" style={{ color: "var(--ink-faint)" }}>No {plural}{where} yet.</div>
      )}
      {options.map((o, i) => (
        <div key={o.id} style={i > 0 ? { borderTop: "1px solid var(--border)" } : undefined}>
          {editingId === o.id ? editRow : deletingId === o.id ? (
            <div className="flex items-center gap-2 px-3 py-2 text-[13px]" style={{ background: "var(--overdue-soft)" }}>
              <span className="flex-1 min-w-0" style={{ color: "var(--overdue)" }}>
                Delete <strong>{o.name}</strong>?
              </span>
              <button type="button" disabled={busy} onClick={() => confirmDelete(o)} className="text-xs font-bold px-2.5 py-1 rounded-lg text-white disabled:opacity-40" style={{ background: "var(--overdue)" }}>Delete</button>
              <button type="button" disabled={busy} onClick={cancel} className="text-xs font-semibold px-1.5" style={{ color: "var(--ink-soft)" }}>Cancel</button>
            </div>
          ) : (
            <div className="group flex items-center gap-1 pl-3 pr-1.5 py-1 text-[13px]">
              <span className="flex-1 min-w-0 truncate" style={{ color: "var(--ink)" }}>{o.name}</span>
              <button type="button" onClick={() => startEdit(o)} className={iconBtn} style={{ color: "var(--ink-soft)" }} title={`Rename ${o.name}`}><Pencil size={13} /></button>
              <button type="button" onClick={() => startDelete(o)} className={iconBtn} style={{ color: "var(--overdue)" }} title={`Delete ${o.name}`}><Trash2 size={13} /></button>
            </div>
          )}
        </div>
      ))}
      <div style={options.length > 0 || editingId === "new" ? { borderTop: "1px solid var(--border)" } : undefined}>
        {editingId === "new" ? editRow : (
          <button type="button" onClick={startAdd} className="w-full flex items-center gap-1.5 px-3 py-2 text-[13px] font-bold text-left" style={{ color: "var(--accent-dark)" }}>
            <PlusCircle size={14} /> Add {noun}{addTo ? ` to ${addTo}` : ""}
          </button>
        )}
      </div>
    </div>
  );
}

/* Field label row with the "Manage" / "Done" toggle on the right (omitted
   when onToggle isn't given). A plain div, not <Field> - Field is a
   <label>, which would forward clicks on the panel below to the control. */
function ManageLabelRow({ label, open, onToggle }) {
  return (
    <div className="flex items-center justify-between mb-1">
      <span className="text-xs font-medium" style={{ color: "var(--ink-soft)" }}>{label}</span>
      {onToggle && (
        <button type="button" onClick={onToggle} className="flex items-center gap-1 text-xs font-bold" style={{ color: "var(--accent-dark)" }}>
          {open ? "Done" : "Manage"}
          <ChevronDown size={12} style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
        </button>
      )}
    </div>
  );
}

/* Admin-managed dropdown for the add/edit unit form (rooms, manufacturers,
   light cycles): a plain select plus the Manage panel. `value` is the
   unit's own free-text field, so it can hold a name that's no longer on
   the list; `emptyLabel` adds a blank choice for an optional field. */
/* Floor picker with a Manage list (add / rename / remove), like rooms and
   manufacturers. Values are floor codes; the list shows and edits names. */
function FloorSelectField({ value, onChange, onAdd, onRename, onDelete }) {
  const [open, setOpen] = useState(false);
  const options = FLOOR_ROWS.map((f) => ({ id: f.code, name: f.label }));
  return (
    <div>
      <ManageLabelRow label="Floor" open={open} onToggle={onAdd ? () => setOpen((v) => !v) : undefined} />
      <select value={value} onChange={(e) => onChange(e.target.value)} className="gc-input w-full">
        {!FLOORS.includes(value) && value && <option value={value}>{value}</option>}
        {FLOOR_ROWS.map((f) => <option key={f.code} value={f.code}>{f.label}</option>)}
      </select>
      {open && (
        <ManageListPanel
          options={options} noun="floor"
          onAdd={onAdd} onRename={onRename} onDelete={onDelete}
          onAdded={(label) => { const f = FLOOR_ROWS.find((r) => r.label === label); if (f) onChange(f.code); }}
        />
      )}
    </div>
  );
}

function ManagedSelectField({ label, addTo, value, options, onChange, onAdd, onRename, onDelete, noun, emptyLabel }) {
  const [open, setOpen] = useState(false);
  const names = options.map((o) => o.name);
  const allNames = value && !names.includes(value) ? [...names, value] : names;
  const where = addTo ? ` on ${addTo}` : "";
  return (
    <div>
      <ManageLabelRow label={label} open={open} onToggle={() => setOpen((v) => !v)} />
      <select value={value || ""} onChange={(e) => onChange(e.target.value)} className="gc-input w-full">
        {emptyLabel ? <option value="">{emptyLabel}</option> : allNames.length === 0 && <option value="">No {noun}s{where} yet</option>}
        {allNames.map((n) => <option key={n}>{n}</option>)}
      </select>
      {open && (
        <ManageListPanel
          options={options} noun={noun} addTo={addTo}
          onAdd={onAdd} onRename={onRename} onDelete={onDelete}
          onAdded={onChange} onRenamed={(oldName, newName) => { if (value === oldName) onChange(newName); }}
        />
      )}
    </div>
  );
}

/* Checkbox dropdown - open once, tick several species, close - instead of
   the old "pick one from a select, it gets added and the select resets,
   repeat" flow, which only supported multiple species one re-open at a
   time. */
function SpeciesPicker({ label, species, onChange, options, isAdmin = false, onAddOption, onRenameOption, onDeleteOption }) {
  const [open, setOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [customValue, setCustomValue] = useState("");
  const [manageOpen, setManageOpen] = useState(false);
  const triggerRef = useRef(null);
  const [panelRect, setPanelRect] = useState(null);
  const toggleSpecies = (val) => onChange(species.includes(val) ? species.filter((s) => s !== val) : [...species, val]);
  const removeSpecies = (val) => onChange(species.filter((s) => s !== val));
  const addCustom = (val) => { if (!val || species.includes(val)) return; onChange([...species, val]); };

  // The popup is portalled straight to <body> (see below) rather than
  // rendered in place - it used to sit inside Field's own <label>, and a
  // plain click landing on anything in there that ISN'T itself a labelable
  // element (a checkbox row `<div>`, the manage-list toggle, the backdrop)
  // made the browser re-forward a synthetic click to the label's implicit
  // associated control (this picker's own toggle button), instantly
  // flipping `open` back - closing the dropdown after every single
  // selection. Portalling it out from under the <label> removes that
  // relationship entirely instead of chasing it with stopPropagation.
  // Repositions on scroll/resize so it tracks the toggle button.
  useLayoutEffect(() => {
    if (!open) return;
    const updateRect = () => {
      if (!triggerRef.current) return;
      const r = triggerRef.current.getBoundingClientRect();
      setPanelRect({ top: r.bottom + 8, left: r.left, width: r.width });
    };
    updateRect();
    window.addEventListener("scroll", updateRect, true);
    window.addEventListener("resize", updateRect);
    return () => {
      window.removeEventListener("scroll", updateRect, true);
      window.removeEventListener("resize", updateRect);
    };
  }, [open]);

  return (
    <div className="space-y-2">
      {label && <ManageLabelRow label={label} open={manageOpen} onToggle={isAdmin ? () => setManageOpen((v) => !v) : undefined} />}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <button
            ref={triggerRef}
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="gc-input w-full flex items-center justify-between text-left"
            style={{ color: species.length ? "var(--ink)" : "var(--ink-faint)" }}
          >
            {species.length ? `${species.length} species selected` : "Select species…"}
            <ChevronDown size={14} style={{ color: "var(--ink-faint)", flexShrink: 0, transform: open ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
          </button>
          {open && panelRect && createPortal(
            <>
              <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
              <div
                className="gc-scroll fixed z-50 rounded-2xl p-2"
                style={{ top: panelRect.top, left: panelRect.left, width: panelRect.width, maxHeight: 280, overflowY: "auto", background: "var(--surface)", border: "1px solid var(--border)", boxShadow: "0 18px 44px -18px rgba(22,33,29,0.35)" }}
              >
                {options.map((o) => (
                  <div key={o.id} onClick={() => toggleSpecies(o.name)} className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm cursor-pointer" style={{ background: species.includes(o.name) ? "var(--accent-soft)" : "transparent" }}>
                    <input type="checkbox" checked={species.includes(o.name)} readOnly style={{ accentColor: "var(--accent)", pointerEvents: "none" }} />
                    {o.name}
                  </div>
                ))}
              </div>
            </>,
            document.body
          )}
        </div>
        <button type="button" onClick={() => setCustomOpen((v) => !v)} className="w-11 h-11 rounded-xl border flex items-center justify-center flex-shrink-0" style={{ borderColor: "var(--border)", background: "var(--surface)" }} title="Add a custom species">
          <PlusCircle size={16} style={{ color: "var(--accent-ink)" }} />
        </button>
      </div>
      {customOpen && (
        <div className="flex gap-2">
          <input className="gc-input flex-1" placeholder="Custom species name" value={customValue} onChange={(e) => setCustomValue(e.target.value)} />
          <button type="button" onClick={() => { addCustom(customValue.trim()); setCustomValue(""); setCustomOpen(false); }} className="px-3 rounded-xl text-sm font-semibold text-white flex-shrink-0" style={{ background: "var(--gradient)" }}>Add</button>
        </div>
      )}
      {species.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {species.map((s) => (
            <span key={s} className="inline-flex items-center gap-1.5 rounded-full text-xs font-medium pl-2.5 pr-1.5 py-1" style={{ background: "var(--accent-soft)", color: "var(--accent-ink)" }}>
              {s}
              <button type="button" onClick={() => removeSpecies(s)} className="rounded-full p-0.5 hover:bg-black/10"><X size={11} /></button>
            </span>
          ))}
        </div>
      )}
      {/* Admin-only: the same Manage panel as rooms and manufacturers. A
          rename also updates requisitions already listing the old name. */}
      {isAdmin && manageOpen && (
        <ManageListPanel
          options={options} noun="species" plural="species"
          onAdd={onAddOption} onRename={onRenameOption} onDelete={onDeleteOption}
          onRenamed={(oldName, newName) => { if (species.includes(oldName)) onChange(species.map((x) => (x === oldName ? newName : x))); }}
        />
      )}
    </div>
  );
}
/* Form section heading styled to match the reference requisition forms */
function FormSectionTitle({ children }) {
  return (
    <h3 className="gc-display text-xs font-bold uppercase tracking-wider pb-2 border-b" style={{ color: "var(--ink-faint)", borderColor: "var(--border)" }}>
      {children}
    </h3>
  );
}

// Sentinel value for the PI picker's "My PI isn't listed" option - never a
// real lab_groups id, so it can't collide with one.
const PI_NOT_LISTED = "__pi_not_listed__";

function RequestSpacePage({ onSubmit, onAmend, requests, allowAmend = true, isAdmin = false }) {
  const [mode, setMode] = useState(null); // 'new' | 'amend'
  const [spaceType, setSpaceType] = useState(null); // 'cabinet' | 'reftech'
  const [discipline, setDiscipline] = useState(null); // 'plant' | 'insect'
  const [amendIndex, setAmendIndex] = useState(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Verified PIs for the picker - fetched directly via the anon-safe
  // list_lab_groups() RPC (this form works without a session, so it can't
  // rely on the admin-side LAB_GROUPS/PI_BY_LAB lookup, which is never
  // populated for an anonymous visitor).
  const [piGroups, setPiGroups] = useState([]);
  const [piGroupsLoading, setPiGroupsLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    api.listLabGroups()
      .then((rows) => { if (!cancelled) setPiGroups(rows); })
      .catch((err) => console.error(err))
      .finally(() => { if (!cancelled) setPiGroupsLoading(false); });
    return () => { cancelled = true; };
  }, []);

  // Species options - DB-backed (species_options table, publicly readable)
  // rather than the old hardcoded PLANT_SPECIES/INSECT_SPECIES consts, so
  // admins can manage the list from right inside this picker (see
  // SpeciesPicker's "Manage species list" panel, isAdmin-gated).
  const [speciesOptions, setSpeciesOptions] = useState([]);
  const reloadSpeciesOptions = () => api.listSpeciesOptions().then(setSpeciesOptions).catch((err) => console.error(err));
  useEffect(() => { reloadSpeciesOptions(); }, []);
  const [lightCycleNames, setLightCycleNames] = useState(LIGHT_CYCLES);
  useEffect(() => {
    api.listLightCycleOptions().then((rows) => { if (rows.length) setLightCycleNames(rows.map((r) => r.name)); }).catch((err) => console.error(err));
  }, []);
  // Resolve to true on success, as ManageListPanel expects.
  const speciesAction = (fn, failMsg) => async (...args) => {
    try { await fn(...args); await reloadSpeciesOptions(); return true; }
    catch (err) { toast(err.message || failMsg, { kind: "error" }); return false; }
  };
  const handleAddSpeciesOption = speciesAction((name) => api.addSpeciesOption(discipline, name), "Couldn't add that species.");
  const handleRenameSpeciesOption = speciesAction((row, name) => api.renameSpeciesOption(row.id, name), "Couldn't rename that species.");
  const handleDeleteSpeciesOption = speciesAction((id) => api.removeSpeciesOption(id), "Couldn't remove that species.");

  const steps = mode === "amend" ? WIZARD_STEPS_AMEND : WIZARD_STEPS_NEW;
  const stepName = steps[stepIndex];

  const emptyForm = {
    researcher: "", email: "", phone: "", department: "",
    labGroupId: "", notListedPiName: "", notListedPiEmail: "",
    role: ROLES[0], emergencyNumber: "",
    species: [], containmentLevel: CONTAINMENT_LEVELS[0], spaceDescription: "",
    projectTitle: "", projectDesc: "",
    setTemp: 22, nightTemp: 22, setHumidity: 60, lightCycle: "", dawnTime: "", duskTime: "", co2: "",
    pestConsent: false, invertebrateWelfareAck: false, dimmingRequired: false, safetyCompliance: false,
    preferredFloor: "any", startDate: "", endDate: "",
    hazardNotes: "", notes: "",
  };
  const [form, setForm] = useState(emptyForm);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setNum = (k) => (e) => setForm((f) => ({ ...f, [k]: Number(e.target.value) }));
  const setBool = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.checked }));

  // Reftech rooms aren't individually climate-controlled, so their
  // conditions start unset instead of pre-filled. Otherwise untouched
  // defaults got submitted and showed up as if the researcher had asked for them.
  const defaultConditions = (disc) => spaceType === "reftech"
    ? { setTemp: null, nightTemp: null, setHumidity: null, lightCycle: "" }
    : { setTemp: disc === "insect" ? 25 : 22, nightTemp: disc === "insect" ? 25 : 22, setHumidity: disc === "insect" ? 65 : 60, lightCycle: lightCycleNames[0] || "" };

  const goBack = () => setStepIndex((i) => Math.max(0, i - 1));
  const goNext = () => setStepIndex((i) => Math.min(steps.length - 1, i + 1));

  const amendCandidates = requests
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r.status !== "declined" && r.status !== "completed" && r.unitType === spaceType && r.discipline === discipline);

  if (submitted) {
    return (
      <div className="max-w-lg mx-auto py-20 text-center">
        <CheckCircle2 size={40} style={{ color: "var(--free)" }} className="mx-auto mb-4" />
        <h2 className="gc-display text-2xl font-extrabold mb-2">{mode === "amend" ? "Amendment submitted" : "Request submitted"}</h2>
        <p className="text-sm mb-6" style={{ color: "var(--ink-soft)" }}>
          {mode === "amend"
            ? "The facilities team will review your changes and confirm shortly."
            : "It's now in the requisitions queue for the facilities team to review and assign a unit. You'll get a confirmation once it's approved."}
        </p>
        <button
          onClick={() => { setMode(null); setSpaceType(null); setDiscipline(null); setAmendIndex(null); setStepIndex(0); setForm(emptyForm); setSubmitted(false); }}
          className="px-5 py-2.5 rounded-xl font-semibold text-white" style={{ background: "var(--gradient)" }}
        >
          Start another request
        </button>
      </div>
    );
  }

  if (stepName === "mode") {
    return (
      <WizardShell step={0} totalSteps={steps.length} title="What would you like to do?" subtitle="Let's get you to the right form.">
        <WizardChoice icon={PlusCircle} title="Submit a new requisition" subtitle="Request space in a growth cabinet or Reftech Room" onClick={() => { setMode("new"); goNext(); }} />
        {allowAmend && (
          <WizardChoice icon={Pencil} title="Amend an existing requisition" subtitle="Change the dates or details on a request you've already submitted" onClick={() => { setMode("amend"); goNext(); }} />
        )}
      </WizardShell>
    );
  }

  if (stepName === "spaceType") {
    return (
      <WizardShell step={1} totalSteps={steps.length} onBack={goBack} title="Where would you like to request space?" subtitle="Choose the kind of environment your work needs.">
        <WizardChoice icon={Leaf} title="Growth Cabinet" onClick={() => { setSpaceType("cabinet"); goNext(); }} />
        <WizardChoice icon={DoorOpen} title="Reftech Room" onClick={() => { setSpaceType("reftech"); goNext(); }} />
      </WizardShell>
    );
  }

  if (stepName === "discipline") {
    return (
      <WizardShell step={2} totalSteps={steps.length} onBack={goBack} title="Which research area is this for?" subtitle="This helps us route your request to the right reviewer, and shows you the right form.">
        <WizardChoice
          icon={Leaf} title="Plant Sciences"
          onClick={() => { setDiscipline("plant"); setForm((f) => ({ ...f, ...defaultConditions("plant") })); goNext(); }}
        />
        <WizardChoice
          icon={Cockroach} title="Insects"
          onClick={() => { setDiscipline("insect"); setForm((f) => ({ ...f, ...defaultConditions("insect") })); goNext(); }}
        />
      </WizardShell>
    );
  }

  if (stepName === "pickExisting") {
    return (
      <WizardShell step={3} totalSteps={steps.length} onBack={goBack} title="Which requisition would you like to amend?" subtitle="Choose from your requests that match the Growth Cabinet / Reftech Room and research area chosen above.">
        {amendCandidates.length === 0 ? (
          <p className="text-sm py-6 text-center" style={{ color: "var(--ink-faint)" }}>No matching requisitions found. Go back and check your selections, or submit a new requisition instead.</p>
        ) : (
          <>
            <Field label="Your requisition">
              <select
                className="gc-input"
                defaultValue=""
                onChange={(e) => {
                  const i = e.target.value === "" ? null : Number(e.target.value);
                  setAmendIndex(i);
                }}
              >
                <option value="" disabled>Select a requisition…</option>
                {amendCandidates.map(({ r, i }) => (
                  <option key={i} value={i}>
                    {r.projectTitle} - {r.researcher} · {r.status === "approved" ? "Approved" : "Pending review"}
                  </option>
                ))}
              </select>
            </Field>
            <button
              disabled={amendIndex === null}
              onClick={() => {
                const r = requests[amendIndex];
                // Reconcile the requisition's stored labGroup/pi (plain
                // strings) back into the picker's id-based shape. If the
                // PI is still a verified option, pre-select it; otherwise
                // (role was PI themselves, or the PI is still pending)
                // fall back to "not listed" pre-filled with their name -
                // harmless either way since a matching find_or_create_lab_group
                // call on resubmit just resolves back to the same row.
                const matchingGroup = piGroups.find((g) => g.piName === r.pi);
                setForm({
                  researcher: r.researcher, email: r.email, phone: r.phone || "", department: r.department || "",
                  labGroupId: matchingGroup ? matchingGroup.id : (r.pi ? PI_NOT_LISTED : ""),
                  notListedPiName: matchingGroup ? "" : (r.pi || ""),
                  notListedPiEmail: "",
                  role: r.role || ROLES[0], emergencyNumber: r.emergencyNumber || "",
                  species: r.species || [], containmentLevel: r.containmentLevel || CONTAINMENT_LEVELS[0],
                  spaceDescription: r.spaceDescription || "",
                  projectTitle: r.projectTitle, projectDesc: r.projectDesc || "",
                  ...defaultConditions(discipline),
                  ...(isSet(r.setTemp) ? { setTemp: r.setTemp } : {}),
                  // Requisitions from before day/night temps only have the one
                  // temperature - a cabinet's night slider starts from that.
                  ...(isSet(r.nightTemp) ? { nightTemp: r.nightTemp } : isSet(r.setTemp) && spaceType !== "reftech" ? { nightTemp: r.setTemp } : {}),
                  ...(isSet(r.setHumidity) ? { setHumidity: r.setHumidity } : {}),
                  ...(r.lightCycle ? { lightCycle: r.lightCycle } : {}),
                  dawnTime: r.dawnTime || "", duskTime: r.duskTime || "", co2: r.co2 || "",
                  pestConsent: r.pestConsent || false, invertebrateWelfareAck: r.invertebrateWelfareAck || false,
                  dimmingRequired: r.dimmingRequired || false,
                  safetyCompliance: r.safetyCompliance || false,
                  preferredFloor: r.preferredFloor || "any", startDate: r.startDate, endDate: r.endDate,
                  hazardNotes: r.hazardNotes || "", notes: r.notes || "",
                });
                goNext();
              }}
              className="w-full flex items-center justify-center gap-1.5 py-3 rounded-xl font-semibold text-white disabled:opacity-40"
              style={{ background: "var(--gradient)" }}
            >
              Continue <ChevronRight size={16} />
            </button>
          </>
        )}
      </WizardShell>
    );
  }

  // stepName === "form"
  const isPlant = discipline === "plant";
  const isReftech = spaceType === "reftech";
  const submitColor = "var(--btn-accent)";

  return (
    <div className="max-w-2xl mx-auto">
      <button onClick={goBack} className="flex items-center gap-1.5 text-sm font-medium mb-4" style={{ color: "var(--ink-soft)" }}>
        <ChevronLeft size={16} /> Back
      </button>

      <div className="mb-2">
        <h2 className="gc-display text-2xl font-extrabold">{isPlant ? "Plant Sciences Requisition" : "Insects Requisition"}</h2>
        <p className="text-sm mt-1" style={{ color: "var(--ink-faint)" }}>
          {mode === "amend" ? "Amend requisition" : "New requisition"} · {spaceType === "reftech" ? "Reftech Room" : "Growth Cabinet"}
        </p>
      </div>
      <div className="flex items-center gap-1.5 mb-6">
        {Array.from({ length: steps.length }).map((_, i) => (
          <span key={i} className="rounded-full" style={{ width: i === stepIndex ? 20 : 6, height: 6, background: i <= stepIndex ? "var(--accent)" : "var(--border)", transition: "width 0.15s" }} />
        ))}
      </div>

      <form
        className="gc-card p-6 space-y-7"
        onSubmit={async (e) => {
          e.preventDefault();
          if (submitting) return;
          // DateField is a custom picker (not a real <input>), so a native
          // "required" attribute can't stop submission the way it does for
          // the other fields above - check explicitly instead.
          if (!form.startDate || !form.endDate) {
            toast("Please select a start and end date.", { kind: "error" });
            return;
          }
          if (form.endDate < form.startDate) {
            toast("The end date is before the start date.", { kind: "error" });
            return;
          }
          if (!form.species.length) {
            toast("Please select at least one species (or add your own with +).", { kind: "error" });
            return;
          }
          setSubmitting(true);
          try {
            const isPiThemself = form.role === "PI / Academic Staff";
            let labGroupId, pi;
            if (isPiThemself) {
              labGroupId = await api.findOrCreateLabGroup(form.researcher.trim(), form.email.trim());
              pi = form.researcher.trim();
            } else if (form.labGroupId === PI_NOT_LISTED) {
              labGroupId = await api.findOrCreateLabGroup(form.notListedPiName.trim(), form.notListedPiEmail.trim() || null);
              pi = form.notListedPiName.trim();
            } else {
              labGroupId = form.labGroupId;
              pi = (piGroups.find((g) => g.id === form.labGroupId) || {}).piName || "";
            }
            const payload = { ...form, labGroupId, pi, unitType: spaceType, discipline };
            if (mode === "amend" && amendIndex !== null) await onAmend(amendIndex, payload);
            else await onSubmit(payload);
            setSubmitted(true);
          } catch (err) {
            console.error(err);
            toast(err.message || "Something went wrong submitting this - please try again.", { kind: "error" });
          } finally {
            setSubmitting(false);
          }
        }}
      >
        <section className="space-y-4">
          <FormSectionTitle>Researcher Details</FormSectionTitle>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Full Name *"><input required value={form.researcher} onChange={set("researcher")} className="gc-input" placeholder="Alejandro Reyes" /></Field>
            <Field label="Role">
              <select value={form.role} onChange={set("role")} className="gc-input">{ROLES.map((r) => <option key={r}>{r}</option>)}</select>
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Email *"><input required type="email" value={form.email} onChange={set("email")} className="gc-input" placeholder="a.reyes@university.ac.uk" /></Field>
            <Field label="Emergency Number"><input value={form.emergencyNumber} onChange={set("emergencyNumber")} className="gc-input" placeholder="Mobile number" /></Field>
          </div>

          {form.role !== "PI / Academic Staff" && (
            <>
              <Field label="PI *">
                <select required value={form.labGroupId} onChange={set("labGroupId")} className="gc-input" disabled={piGroupsLoading}>
                  <option value="" disabled>{piGroupsLoading ? "Loading…" : "Select your PI…"}</option>
                  {piGroups.map((g) => <option key={g.id} value={g.id}>{g.piName}</option>)}
                  <option value={PI_NOT_LISTED}>My PI isn't listed</option>
                </select>
              </Field>
              {form.labGroupId === PI_NOT_LISTED && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="PI's Full Name *"><input required value={form.notListedPiName} onChange={set("notListedPiName")} className="gc-input" placeholder="e.g. Jordan Ellis" /></Field>
                  <Field label="PI's Email"><input type="email" value={form.notListedPiEmail} onChange={set("notListedPiEmail")} className="gc-input" placeholder="Optional - helps us match them later" /></Field>
                </div>
              )}
            </>
          )}
        </section>

        <section className="space-y-4">
          <FormSectionTitle>Experiment Details</FormSectionTitle>
          <Field label="Project title *"><input required value={form.projectTitle} onChange={set("projectTitle")} className="gc-input" placeholder="Arabidopsis salt-stress trial" /></Field>
          <SpeciesPicker
            label="Species *"
            species={form.species} onChange={(sp) => setForm((f) => ({ ...f, species: sp }))}
            options={speciesOptions.filter((o) => o.discipline === (isPlant ? "plant" : "insect"))}
            isAdmin={isAdmin} onAddOption={handleAddSpeciesOption} onRenameOption={handleRenameSpeciesOption} onDeleteOption={handleDeleteSpeciesOption}
          />

          {isPlant && (
            <Field label="Containment Level">
              <select value={form.containmentLevel} onChange={set("containmentLevel")} className="gc-input">{CONTAINMENT_LEVELS.map((c) => <option key={c}>{c}</option>)}</select>
            </Field>
          )}

          <Field label="Describe Space Required">
            <textarea
              value={form.spaceDescription} onChange={set("spaceDescription")} className="gc-input" rows={2}
              placeholder={isPlant ? "e.g. 2 shelves in a growth cabinet" : "e.g. Full cabinet, insect-safe containment needed"}
            />
          </Field>
          <Field label="Purpose of Project">
            <textarea value={form.projectDesc} onChange={set("projectDesc")} className="gc-input" rows={3} />
          </Field>

          <div className="rounded-xl p-4" style={{ background: "var(--surface-soft)" }}>
            <div className="flex items-center gap-2 mb-2">
              <ShieldAlert size={15} style={{ color: "var(--accent-dark)" }} />
              <span className="text-sm font-bold">Safety Compliance</span>
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5" checked={form.safetyCompliance} onChange={setBool("safetyCompliance")} style={{ accentColor: "var(--accent)" }} />
              <span style={{ color: "var(--ink-soft)" }}>
                All relevant safety information is in place (risk assessments, SOPs{isPlant ? "" : ", containment protocols"}, etc.)
              </span>
            </label>
          </div>
        </section>

        <section className="space-y-4">
          <FormSectionTitle>{isPlant ? "Growth Conditions" : "Conditions"}</FormSectionTitle>
          {isReftech && (
            <p className="text-xs -mt-2" style={{ color: "var(--ink-faint)" }}>
              Reftech rooms aren't individually climate-controlled, so all the conditions below are optional. Leave anything you don't need blank.
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {isReftech ? (
              <>
                <OptionalSliderField label="Day temperature (optional)" value={form.setTemp} onChange={setNum("setTemp")} onClear={() => setForm((f) => ({ ...f, setTemp: null }))} defaultValue={isPlant ? 22 : 25} min={0} max={60} unit="°C" icon={Sun} />
                <OptionalSliderField label="Night temperature (optional)" value={form.nightTemp} onChange={setNum("nightTemp")} onClear={() => setForm((f) => ({ ...f, nightTemp: null }))} defaultValue={isPlant ? 22 : 25} min={0} max={60} unit="°C" icon={Moon} />
                <OptionalSliderField label="Humidity (optional)" value={form.setHumidity} onChange={setNum("setHumidity")} onClear={() => setForm((f) => ({ ...f, setHumidity: null }))} defaultValue={isPlant ? 60 : 65} min={0} max={100} unit="%" icon={Droplets} color={HUMIDITY_BLUE} />
              </>
            ) : (
              <>
                <SliderField label="Day temperature" value={form.setTemp} onChange={setNum("setTemp")} min={0} max={60} unit="°C" icon={Sun} />
                <SliderField label="Night temperature" value={form.nightTemp} onChange={setNum("nightTemp")} min={0} max={60} unit="°C" icon={Moon} />
                <SliderField label="Humidity" value={form.setHumidity} onChange={setNum("setHumidity")} min={0} max={100} unit="%" icon={Droplets} color={HUMIDITY_BLUE} />
              </>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={`Dawn - lights on${isReftech ? " (optional)" : ""}`}>
              <input type="time" value={form.dawnTime} onChange={set("dawnTime")} className="gc-input" />
            </Field>
            <Field label={`Dusk - lights off${isReftech ? " (optional)" : ""}`}>
              <input type="time" value={form.duskTime} onChange={set("duskTime")} className="gc-input" />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:items-end">
            <Field label={`Light Cycle${isReftech ? " (optional)" : ""}`}>
              <SelectWithCustom value={form.lightCycle} onChange={(v) => setForm((f) => ({ ...f, lightCycle: v }))} options={lightCycleNames} label="light cycle" allowEmpty={isReftech} />
            </Field>
            {isPlant ? (
              <div className="rounded-xl p-3" style={{ background: "var(--surface-soft)" }}>
                <div className="text-xs font-bold mb-1.5" style={{ color: "var(--warning)" }}>Pest Outbreak Protocol</div>
                <label className="flex items-start gap-2 text-xs">
                  <input type="checkbox" className="mt-0.5" checked={form.pestConsent} onChange={setBool("pestConsent")} style={{ accentColor: "var(--warning)" }} />
                  <span style={{ color: "var(--ink-soft)" }}>If required due to a pest outbreak, I consent to pesticides being sprayed</span>
                </label>
              </div>
            ) : (
              <div className="rounded-xl p-3" style={{ background: "var(--surface-soft)" }}>
                <div className="text-xs font-bold mb-1.5" style={{ color: "var(--warning)" }}>Invertebrate Welfare Policy</div>
                <label className="flex items-start gap-2 text-xs">
                  <input type="checkbox" className="mt-0.5" checked={form.invertebrateWelfareAck} onChange={setBool("invertebrateWelfareAck")} style={{ accentColor: "var(--warning)" }} />
                  <span style={{ color: "var(--ink-soft)" }}>I have read and understood the Invertebrate Welfare Policy</span>
                </label>
              </div>
            )}
          </div>
          {!isPlant && (
            <div className="rounded-xl p-3 flex items-center" style={{ background: "var(--surface-soft)", border: "1px solid var(--border)" }}>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.dimmingRequired} onChange={setBool("dimmingRequired")} style={{ accentColor: "var(--accent)" }} /> Dimming required
              </label>
            </div>
          )}
        </section>

        <section className="space-y-4">
          <FormSectionTitle>Scheduling</FormSectionTitle>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <DateField label="Start Date *" value={form.startDate} onChange={set("startDate")} />
            <DateField label="End Date *" value={form.endDate} onChange={set("endDate")} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Preferred Floor">
              <select value={form.preferredFloor} onChange={set("preferredFloor")} className="gc-input">
                <option value="any">Any</option>
                {FLOORS.map((f) => <option key={f} value={f}>{FLOOR_LABEL[f]}</option>)}
              </select>
            </Field>
            <Field label="Additional Notes"><textarea value={form.notes} onChange={set("notes")} className="gc-input" rows={2} placeholder="Special requirements…" /></Field>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl p-3.5 text-sm" style={{ background: "var(--occupied-soft)", color: "var(--ink)" }}>
            <ClipboardList size={16} className="mt-0.5 flex-shrink-0" style={{ color: "var(--occupied)" }} />
            For more specific programming requirements, please email a facilities technician.
          </div>
        </section>

        <button
          type="submit" disabled={submitting}
          className="w-full py-3 rounded-xl font-semibold text-white flex items-center justify-center gap-2 disabled:opacity-60"
          style={{ background: submitColor }}
        >
          {submitting ? "Submitting…" : (mode === "amend" ? "Resubmit Request" : "Submit Request")}
          {!submitting && <ArrowUpRight size={16} />}
        </button>
      </form>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Settings - your account, and (owners) users                            */
/* ---------------------------------------------------------------------- */
/* Two kinds of account can use the app: owners, who can also add, change
   and remove users here, and users (role 'admin' in the database), who can
   do everything else. Accounts are created with a password the owner
   chooses and passes on; the person can change it here once signed in. */
const ROLE_LABEL = { owner: "Owner", admin: "User" };
const MIN_PASSWORD = 10;

/* A random, readable temporary password (no look-alike characters). */
function generatePassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint32Array(14));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

function RoleBadge({ role }) {
  const owner = role === "owner";
  return (
    <span className="text-[11px] font-bold rounded-full px-2 py-0.5 flex-shrink-0" style={owner ? { background: "var(--sidebar-bg)", color: "#fff" } : { background: "var(--surface-soft)", color: "var(--ink-soft)", border: "1px solid var(--border)" }}>
      {ROLE_LABEL[role] || role}
    </span>
  );
}

function PasswordField({ label, value, onChange, onGenerate }) {
  return (
    <Field label={label}>
      <div className="flex gap-2">
        <input type="text" value={value} onChange={(e) => onChange(e.target.value)} className="gc-input gc-mono flex-1" autoComplete="new-password" placeholder={`At least ${MIN_PASSWORD} characters`} />
        {onGenerate && (
          <button type="button" onClick={onGenerate} className="text-xs font-bold px-3 rounded-xl flex-shrink-0" style={{ border: "1px solid var(--border)", color: "var(--accent-dark)", background: "var(--surface)" }}>
            Generate
          </button>
        )}
      </div>
    </Field>
  );
}

function AccountSection({ profile, email, onSaveName }) {
  const [name, setName] = useState(profile?.full_name || "");
  const [savingName, setSavingName] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [passwordMsg, setPasswordMsg] = useState(null); // { ok, text }
  const [savingPassword, setSavingPassword] = useState(false);

  const nameDirty = name.trim() !== (profile?.full_name || "");
  const saveName = async () => {
    setSavingName(true);
    try { await onSaveName(name.trim()); } finally { setSavingName(false); }
  };
  const savePassword = async (e) => {
    e.preventDefault();
    if (password.length < MIN_PASSWORD) return setPasswordMsg({ ok: false, text: `Use at least ${MIN_PASSWORD} characters.` });
    if (password !== confirm) return setPasswordMsg({ ok: false, text: "The two passwords don't match." });
    setSavingPassword(true);
    try {
      await api.changeOwnPassword(password);
      setPassword(""); setConfirm("");
      setPasswordMsg({ ok: true, text: "Password changed." });
    } catch (err) {
      setPasswordMsg({ ok: false, text: err.message || "Couldn't change your password." });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="gc-card p-5 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="gc-display font-bold text-sm">Your account</h3>
        <RoleBadge role={profile?.role} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Name">
          <div className="flex gap-2">
            <input value={name} onChange={(e) => setName(e.target.value)} className="gc-input flex-1" />
            {nameDirty && name.trim() && (
              <button type="button" disabled={savingName} onClick={saveName} className="text-xs font-bold px-3 rounded-xl text-white flex-shrink-0 disabled:opacity-60" style={{ background: "var(--btn-accent)" }}>
                {savingName ? "Saving…" : "Save"}
              </button>
            )}
          </div>
        </Field>
        <Field label="Email">
          <input value={email} disabled className="gc-input" style={{ color: "var(--ink-soft)", background: "var(--surface-soft)" }} />
        </Field>
      </div>
      <form onSubmit={savePassword} className="pt-4 space-y-3" style={{ borderTop: "1px solid var(--border)" }}>
        <div className="text-xs font-bold" style={{ color: "var(--ink-soft)" }}>Change your password</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="New password"><PasswordInput value={password} onChange={(e) => { setPassword(e.target.value); setPasswordMsg(null); }} className="gc-input" autoComplete="new-password" placeholder={`At least ${MIN_PASSWORD} characters`} /></Field>
          <Field label="Confirm new password"><PasswordInput value={confirm} onChange={(e) => { setConfirm(e.target.value); setPasswordMsg(null); }} className="gc-input" autoComplete="new-password" /></Field>
        </div>
        {passwordMsg && <p className="text-sm font-semibold" style={{ color: passwordMsg.ok ? "var(--free)" : "var(--overdue)" }}>{passwordMsg.text}</p>}
        <button type="submit" disabled={!password || savingPassword} className="text-sm font-bold px-4 py-2 rounded-xl text-white disabled:opacity-40" style={{ background: "var(--btn-accent)" }}>
          {savingPassword ? "Changing…" : "Change password"}
        </button>
      </form>
    </div>
  );
}

/* Which notification emails the signed-in owner/user gets - one switch per
   admin email the notify-requisition Edge Function sends, plus which
   research area's requisitions they cover. Each change saves straight away. */
const EMAIL_PREF_OPTIONS = [
  { key: "newRequisition", label: "New requisitions", hint: "When a researcher submits a request" },
  { key: "amendedRequisition", label: "Amended requisitions", hint: "When a researcher changes a request, with the changes marked" },
  { key: "endDateReminder", label: "Ending soon", hint: "About two weeks before an approved requisition's end date" },
];
function EmailPrefsSection({ userId }) {
  const [prefs, setPrefs] = useState(null);
  const [status, setStatus] = useState(null); // { ok, text }
  useEffect(() => {
    let live = true;
    api.fetchOwnNotificationPrefs(userId)
      .then((p) => { if (live) setPrefs(p); })
      .catch((err) => { if (live) setStatus({ ok: false, text: err.message || "Couldn't load your email preferences." }); });
    return () => { live = false; };
  }, [userId]);

  const update = async (change) => {
    const previous = prefs;
    const next = { ...prefs, ...change };
    setPrefs(next);
    setStatus(null);
    try {
      await api.saveOwnNotificationPrefs(userId, next);
      setStatus({ ok: true, text: "Saved." });
    } catch (err) {
      setPrefs(previous);
      setStatus({ ok: false, text: err.message || "Couldn't save that - please try again." });
    }
  };

  return (
    <div className="gc-card p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="gc-display font-bold text-sm">Email notifications</h3>
        {status && <span className="text-xs font-semibold" style={{ color: status.ok ? "var(--free)" : "var(--overdue)" }}>{status.text}</span>}
      </div>
      {!prefs ? (
        !status && <p className="text-sm" style={{ color: "var(--ink-soft)" }}>Loading…</p>
      ) : (
        <>
          <div className="space-y-2">
            {EMAIL_PREF_OPTIONS.map((o) => (
              <label key={o.key} className="flex items-start gap-3 rounded-xl px-3 py-2.5 cursor-pointer" style={{ border: "1px solid var(--border)" }}>
                <input type="checkbox" checked={!!prefs[o.key]} onChange={(e) => update({ [o.key]: e.target.checked })} className="mt-0.5" style={{ accentColor: "var(--accent)" }} />
                <span>
                  <span className="text-sm font-semibold block">{o.label}</span>
                  <span className="text-xs" style={{ color: "var(--ink-soft)" }}>{o.hint}</span>
                </span>
              </label>
            ))}
          </div>
          <Field label="Research area">
            <select value={prefs.disciplineScope} onChange={(e) => update({ disciplineScope: e.target.value })} className="gc-input" style={{ width: "auto" }}>
              <option value="all">Plant and Insect Sciences</option>
              <option value="plant">Plant Sciences only</option>
              <option value="insect">Insect Sciences only</option>
            </select>
          </Field>
          <p className="text-xs" style={{ color: "var(--ink-soft)" }}>
            Researchers are emailed automatically when their request is approved, and again if its dates or unit change.
          </p>
        </>
      )}
    </div>
  );
}

function AddUserForm({ onCreate, onCancel }) {
  const [form, setForm] = useState({ fullName: "", email: "", role: "admin", password: generatePassword() });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => { setForm((f) => ({ ...f, [k]: v })); setError(""); };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.fullName.trim() || !form.email.trim()) return setError("Enter their name and email.");
    if (form.password.length < MIN_PASSWORD) return setError(`The password needs at least ${MIN_PASSWORD} characters.`);
    setBusy(true);
    try {
      await onCreate({ ...form, fullName: form.fullName.trim(), email: form.email.trim() });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="rounded-xl p-4 space-y-3" style={{ border: "1px solid var(--border)", background: "var(--surface-soft)" }}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Name"><input value={form.fullName} onChange={(e) => set("fullName")(e.target.value)} className="gc-input" /></Field>
        <Field label="Email"><input type="email" value={form.email} onChange={(e) => set("email")(e.target.value)} className="gc-input" /></Field>
        <Field label="Role">
          <select value={form.role} onChange={(e) => set("role")(e.target.value)} className="gc-input">
            <option value="admin">User</option>
            <option value="owner">Owner</option>
          </select>
        </Field>
        <PasswordField label="Temporary password" value={form.password} onChange={set("password")} onGenerate={() => set("password")(generatePassword())} />
      </div>
      {error && <p className="text-sm font-semibold" style={{ color: "var(--overdue)" }}>{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="flex items-center gap-1.5 text-sm font-bold px-4 py-2 rounded-xl text-white disabled:opacity-60" style={{ background: "var(--btn-accent)" }}>
          <UserPlus size={14} /> {busy ? "Adding…" : "Add user"}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className="text-sm font-semibold px-3 py-2 rounded-xl" style={{ color: "var(--ink-soft)" }}>Cancel</button>
      </div>
    </form>
  );
}

function UsersSection({ currentUserId, isOwner }) {
  const [users, setUsers] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState(null); // { email, password, reset } to pass on
  const [resetting, setResetting] = useState(null); // { user, password }
  const [removing, setRemoving] = useState(null);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    api.listUsers().then(setUsers).catch((err) => setLoadError(err.message));
  }, []);

  // Runs one change, replacing the list with the server's updated copy.
  const run = async (userId, fn) => {
    setBusyId(userId);
    try {
      setUsers(await fn());
      return true;
    } catch (err) {
      toast(err.message, { kind: "error" });
      return false;
    } finally {
      setBusyId(null);
    }
  };
  const create = async (form) => {
    setUsers(await api.createUser(form)); // AddUserForm shows any error itself
    setAdding(false);
    setCreated({ email: form.email, password: form.password });
  };
  const ownerCount = (users || []).filter((u) => u.role === "owner").length;

  return (
    <div className="gc-card p-5 space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <h3 className="gc-display font-bold text-sm">Users</h3>
        {isOwner && !adding && (
          <button onClick={() => { setAdding(true); setCreated(null); }} className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg text-white" style={{ background: "var(--btn-accent)" }}>
            <UserPlus size={13} /> Add user
          </button>
        )}
      </div>

      {adding && <AddUserForm onCreate={create} onCancel={() => setAdding(false)} />}
      {created && (
        <div className="rounded-xl p-3.5 text-sm" style={{ background: "var(--accent-soft)", color: "var(--accent-ink)" }}>
          <div className="font-bold mb-1">{created.reset ? "Password reset" : "Account created"} - pass these sign-in details on:</div>
          <div className="gc-mono text-[13px]">{created.email}<br />{created.password}</div>
          <button onClick={() => setCreated(null)} className="text-xs font-bold underline mt-2">Done</button>
        </div>
      )}

      {loadError && <p className="text-sm" style={{ color: "var(--overdue)" }}>Couldn't load users: {loadError}</p>}
      {!users && !loadError && <p className="text-sm" style={{ color: "var(--ink-faint)" }}>Loading…</p>}
      {users && (
        <div>
          {users.map((u) => {
            const isMe = u.id === currentUserId;
            const busy = busyId === u.id;
            const lastOwner = u.role === "owner" && ownerCount <= 1;
            return (
              <div key={u.id} className="py-3 space-y-2" style={{ borderTop: "1px solid rgba(22,33,29,0.07)" }}>
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="min-w-0 flex-1 basis-full sm:basis-0">
                    <div className="text-sm font-semibold truncate flex items-center gap-2">
                      {u.fullName || u.email}{isMe && <span className="text-xs font-normal" style={{ color: "var(--ink-faint)" }}>(you)</span>}
                    </div>
                    <div className="text-xs truncate" style={{ color: "var(--ink-faint)" }}>
                      {u.email}
                      {/* the function only sends this to owners */}
                      {isOwner && ` · ${u.lastActiveAt ? `last active ${fmtGB(localISODate(new Date(u.lastActiveAt)))}` : "never signed in"}`}
                    </div>
                  </div>
                  {isOwner && !isMe ? (
                    <select
                      value={u.role} disabled={busy || lastOwner}
                      title={lastOwner ? "There must always be at least one owner" : undefined}
                      onChange={(e) => run(u.id, () => api.setUserRole(u.id, e.target.value))}
                      className="gc-input text-xs font-semibold flex-shrink-0" style={{ width: "auto", padding: "6px 30px 6px 10px" }}
                    >
                      <option value="admin">User</option>
                      <option value="owner">Owner</option>
                    </select>
                  ) : (
                    <RoleBadge role={u.role} />
                  )}
                  {isOwner && !isMe && (
                    <div className="flex items-center gap-1.5">
                      <button disabled={busy} onClick={() => setResetting({ user: u, password: generatePassword() })} className="text-xs font-bold px-2.5 py-1.5 rounded-lg disabled:opacity-40" style={{ border: "1px solid var(--border)", color: "var(--ink-soft)" }}>
                        Reset password
                      </button>
                      <button disabled={busy || lastOwner} onClick={() => setRemoving(u)} title={lastOwner ? "There must always be at least one owner" : "Remove"} className="w-8 h-8 flex items-center justify-center rounded-lg disabled:opacity-40" style={{ background: "var(--overdue-soft)", color: "var(--overdue)" }}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}
                </div>
                {resetting?.user.id === u.id && (
                  <div className="rounded-xl p-3 space-y-2.5" style={{ background: "var(--surface-soft)" }}>
                    <PasswordField label={`New password for ${u.fullName || u.email}`} value={resetting.password} onChange={(password) => setResetting((r) => ({ ...r, password }))} onGenerate={() => setResetting((r) => ({ ...r, password: generatePassword() }))} />
                    <div className="flex gap-2">
                      <button
                        disabled={busy || resetting.password.length < MIN_PASSWORD}
                        onClick={async () => { const { password } = resetting; if (await run(u.id, () => api.resetUserPassword(u.id, password))) { setResetting(null); setCreated({ email: u.email, password, reset: true }); } }}
                        className="text-xs font-bold px-3 py-1.5 rounded-lg text-white disabled:opacity-40" style={{ background: "var(--btn-accent)" }}
                      >
                        Set password
                      </button>
                      <button onClick={() => setResetting(null)} className="text-xs font-semibold px-2" style={{ color: "var(--ink-soft)" }}>Cancel</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.fullName || removing.email}?`}
          message="They'll no longer be able to sign in. Requisitions they approved and maintenance they logged stay, without their name. This can't be undone."
          confirmLabel="Remove"
          onCancel={() => setRemoving(null)}
          onConfirm={() => { const u = removing; setRemoving(null); run(u.id, () => api.removeUser(u.id)); }}
        />
      )}
    </div>
  );
}

function SettingsPage({ profile, session, isOwner, onSaveName }) {
  return (
    <div className="space-y-5 max-w-3xl">
      <h1 className="gc-display text-2xl font-extrabold">Settings</h1>
      <AccountSection key={profile?.full_name} profile={profile} email={session?.user?.email || ""} onSaveName={onSaveName} />
      {session?.user?.id && <EmailPrefsSection userId={session.user.id} />}
      <UsersSection currentUserId={session?.user?.id} isOwner={isOwner} />
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* App shell                                                              */
/* ---------------------------------------------------------------------- */
function LoadingScreen({ message = "Loading…", isError = false }) {
  return (
    <div className="gc-app min-h-screen flex items-center justify-center">
      <style>{TOKENS}</style>
      <p className="text-sm" style={{ color: isError ? "var(--overdue)" : "var(--ink-faint)" }}>{message}</p>
    </div>
  );
}

/* Minimal email/password sign-in - the temporary stand-in for Entra ID SSO
   until that's wired up for this org. Not styled beyond matching the
   existing gc-* utility classes. */
/* A password box with an eye button to show or hide what's been typed.
   Takes the same props as <input>; `type` is managed here. */
function PasswordInput({ className = "gc-input", ...props }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={shown ? "text" : "password"} className={className} style={{ ...props.style, paddingRight: 42 }} />
      <button
        type="button" onClick={() => setShown((v) => !v)}
        className="absolute inset-y-0 right-0 w-10 flex items-center justify-center"
        style={{ color: "var(--ink-faint)" }}
        aria-label={shown ? "Hide password" : "Show password"} title={shown ? "Hide password" : "Show password"}
      >
        {shown ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

function AdminLoginForm({ onDone }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false); // "Forgot password?" mode
  const [resetSent, setResetSent] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    if (forgot) {
      try {
        await api.sendPasswordReset(email.trim());
        setResetSent(true);
      } catch (err) {
        setError(err.message || "Couldn't send the reset email - please try again.");
      }
      setBusy(false);
      return;
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setError(error.message);
    else onDone();
  };
  const switchMode = (toForgot) => { setForgot(toForgot); setResetSent(false); setError(""); };

  return (
    <form onSubmit={submit} className="gc-card p-4 space-y-2.5" style={{ maxWidth: 320, marginLeft: "auto" }}>
      <div className="text-xs font-bold" style={{ color: "var(--ink-soft)" }}>{forgot ? "Reset your password" : "Sign in"}</div>
      {forgot && resetSent ? (
        <p className="text-xs" style={{ color: "var(--ink)" }}>
          If <span className="font-semibold">{email.trim()}</span> has an account, an email with a reset link is on its way. Open it on this device to choose a new password.
        </p>
      ) : (
        <>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="gc-input" />
          {!forgot && <PasswordInput required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" className="gc-input" />}
          {error && <div className="text-xs" style={{ color: "var(--overdue)" }}>{error}</div>}
          <button type="submit" disabled={busy} className="text-xs font-bold px-3 py-2 rounded-lg" style={{ background: "var(--btn-accent)", color: "white" }}>
            {forgot ? (busy ? "Sending…" : "Email me a reset link") : (busy ? "Signing in…" : "Sign in")}
          </button>
        </>
      )}
      <button type="button" onClick={() => switchMode(!forgot)} className="block text-[11px] font-semibold underline" style={{ color: "var(--ink-faint)" }}>
        {forgot ? "Back to sign in" : "Forgot password?"}
      </button>
    </form>
  );
}

/* Opened from a "Reset your password" email: Supabase has signed the user
   in for this one purpose, and they choose a new password before carrying
   on into the app. */
function SetNewPasswordScreen({ email, onDone }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    setError("");
    try {
      await api.changeOwnPassword(password);
      toast("Password changed - you're signed in");
      onDone();
    } catch (err) {
      setError(err.message || "Couldn't change your password - please try again.");
      setBusy(false);
    }
  };
  return (
    <div className="gc-app min-h-screen flex items-center justify-center p-4">
      <style>{TOKENS}</style>
      <Toaster />
      <form onSubmit={submit} className="gc-card p-6 space-y-3 w-full" style={{ maxWidth: 380 }}>
        <h1 className="gc-display text-lg font-extrabold">Choose a new password</h1>
        {email && <p className="text-xs" style={{ color: "var(--ink-soft)" }}>For {email}</p>}
        <Field label="New password"><PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} className="gc-input" autoComplete="new-password" placeholder={`At least ${MIN_PASSWORD} characters`} autoFocus /></Field>
        <Field label="Confirm new password"><PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} className="gc-input" autoComplete="new-password" /></Field>
        {error && <p className="text-xs font-semibold" style={{ color: "var(--overdue)" }}>{error}</p>}
        <button type="submit" disabled={busy || !password} className="w-full text-sm font-bold px-4 py-2.5 rounded-xl text-white disabled:opacity-40" style={{ background: "var(--btn-accent)" }}>
          {busy ? "Saving…" : "Save new password"}
        </button>
      </form>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Map page                                                               */
/* ---------------------------------------------------------------------- */
/* Floor plans (src/lib/floorPlans.js) with every unit drawn in its room.
   A floor in the floors list shows here once it's linked to a plan
   (floors.map_plan), and a unit appears in the plan room its room in the
   rooms list is linked to (rooms.map_area). Dragging a unit to another room
   (or "Move" then tapping a room, e.g. on a phone or on another floor) moves
   it: the unit's floor and room change, so its unit page, tile and the
   timeline all follow. The root's handleMapAction does the writing. */
const MAP_FILL = {
  slab: "#FAFCFB", wall: "#C9D3CE", lab: "#FFFFFF", cer: "#E1F7F0", cerLine: "#8CC7A6", store: "#F3F1EC",
  core: "#EEF2F0", other: "#F1F4F2", office: "#F6F8F7", corridor: "#F1F5F3", drop: "#CDEFE0", dropLine: "#009E73",
};
const unitStrong = (u) => STATUS_STRONG[STRONG_KEY[displayStatus(u).key]] || STATUS_STRONG.current;
const unitTypeLabel = (u) => (u.type === "reftech" ? "Reftech room" : "Growth cabinet");

/* The rooms-list row a unit is in (same floor and name; same type first). */
function roomRowOf(unit, rooms) {
  const same = rooms.filter((r) => r.floor === unit.floor && r.name === unit.room);
  return same.find((r) => r.type === unit.type) || same[0] || null;
}

function MapPage({ units, rooms, mapNames = {}, onSelectUnit, onAction }) {
  const planFloors = FLOOR_ROWS.filter((f) => PLANS[f.mapPlan]);
  const [floorPick, setFloorPick] = useState(() => { try { return localStorage.getItem("gs-map-floor"); } catch { return null; } });
  const floor = planFloors.some((f) => f.code === floorPick) ? floorPick : planFloors[0]?.code;
  const [sel, setSel] = useState(null); // { kind: "unit", id } | { kind: "area", code }
  const [moving, setMoving] = useState(null); // unit id, in tap-a-room mode
  const [choice, setChoice] = useState(null); // { question, options: [{ label, detail, action }] }
  const [drag, setDrag] = useState(null); // { id, x, y, over }
  const [busy, setBusy] = useState(false);
  const [hoverArea, setHoverArea] = useState(null); // room under the pointer in tap-a-room mode
  const [hover, setHover] = useState(null); // { id, x, y } - unit under the mouse, for its name
  const [view, setView] = useState(null); // zoomed-in part of the plan, null = all of it
  const [renaming, setRenaming] = useState(null); // text while renaming the selected room
  const svgRef = useRef(null);
  const suppressClick = useRef(false); // swallows the click that ends a drag or pan
  const gesture = useRef({ pts: new Map(), start: null, panned: false });
  const viewRef = useRef(null); // the view as last drawn, for gestures
  const chooseFloor = (code) => {
    setFloorPick(code); setChoice(null); setView(null); setRenaming(null);
    setSel((s) => (s?.kind === "area" ? null : s));
    try { localStorage.setItem("gs-map-floor", code); } catch { /* storage blocked */ }
  };

  const planKey = planFloors.find((f) => f.code === floor)?.mapPlan;
  const plan = planKey ? PLANS[planKey] : null;
  const planOfFloor = (code) => planFloors.find((f) => f.code === code)?.mapPlan;
  // A room's name on the map: renamed (possibly to "" - no word name) or the plan's.
  const nameIn = (pk, r) => mapNames[`${pk}:${r.code}`] ?? r.name;
  const renamed = (pk, r) => mapNames[`${pk}:${r.code}`] != null;
  const titleIn = (pk, r) => areaTitle(r, mapNames[`${pk}:${r.code}`]);
  const roomsHere = rooms.filter((r) => r.floor === floor);
  // The plan room a unit is in (on its own floor's plan), or null.
  const areaOf = (u) => {
    const p = PLANS[planOfFloor(u.floor)];
    const a = roomRowOf(u, rooms)?.mapArea;
    return p && a && p.byCode[a] ? a : null;
  };
  const unitsHere = units.filter((u) => u.floor === floor).sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
  const byArea = {};
  const unplaced = {};
  for (const u of unitsHere) {
    const a = areaOf(u);
    if (a) (byArea[a] = byArea[a] || []).push(u);
    else (unplaced[u.room || "No room"] = unplaced[u.room || "No room"] || []).push(u);
  }
  const unitById = (id) => units.find((u) => u.id === id);
  const selUnit = sel?.kind === "unit" ? unitById(sel.id) : null;
  const selArea = sel?.kind === "area" && plan?.byCode[sel.code] ? plan.byCode[sel.code] : null;
  const movingUnit = moving ? unitById(moving) : null;

  // Where each unit on this floor is drawn: its saved spot if that's still
  // inside its room, otherwise a grid inside the room.
  const spots = {}; // id -> { x, y, size }
  const badges = []; // rooms too full to draw: { code, n }
  const compactRooms = new Set();
  if (plan) {
    for (const [code, list] of Object.entries(byArea)) {
      const r = plan.byCode[code];
      const free = [];
      for (const u of list) {
        if (spotInRoom(r, u.mapX, u.mapY)) spots[u.id] = { x: u.mapX, y: u.mapY, size: UNIT_SIZE };
        else free.push(u);
      }
      if (!free.length) continue;
      const g = unitGrid(r, free.length);
      if (!g) { badges.push({ code, n: list.length }); list.forEach((u) => delete spots[u.id]); continue; }
      if (g.compact) compactRooms.add(code);
      free.forEach((u, i) => { spots[u.id] = { ...g.centres[i], size: g.size }; });
    }
  }

  const run = async (action) => {
    setChoice(null);
    setMoving(null);
    setBusy(true);
    const ok = await onAction(action);
    setBusy(false);
    if (ok && action.unitId) setSel({ kind: "unit", id: action.unitId });
    return ok;
  };

  /* Works out what dropping `unit` at plan point `pt` in plan room `areaCode`
     (this floor) means, then does it or asks. */
  const dropOn = (unit, areaCode, pt) => {
    const area = plan.byCode[areaCode];
    if (!isDroppable(area)) return;
    const spot = pt ? clampToRoom(area, pt.x, pt.y) : { x: null, y: null };
    const from = { floor: unit.floor, room: unit.room, x: unit.mapX, y: unit.mapY };
    if (unit.floor === floor && areaOf(unit) === areaCode) {
      setMoving(null);
      if (pt) run({ kind: "spot", unitId: unit.id, floor, room: unit.room, ...spot, from });
      return;
    }
    const title = titleIn(planKey, area);
    const candidates = roomsHere.filter((r) => r.mapArea === areaCode && r.type === unit.type);
    const moveTo = (room) => ({ kind: "move", unitId: unit.id, from, floor, room: room.name, ...spot });
    const newRoomName = defaultRoomName(planKey, { ...area, name: nameIn(planKey, area) });
    const sameName = roomsHere.find((r) => r.type === unit.type && r.name.toLowerCase() === newRoomName.toLowerCase());
    const newRoomMove = sameName
      ? (sameName.mapArea && plan.byCode[sameName.mapArea] ? null : { ...moveTo(sameName), linkRoom: { id: sameName.id, area: areaCode, was: sameName.mapArea } })
      : { ...moveTo({ name: newRoomName }), createRoom: { floor, type: unit.type, name: newRoomName, mapArea: areaCode } };
    const current = roomRowOf(unit, rooms);
    const currentUnlinked = current && unit.floor === floor && !(current.mapArea && plan.byCode[current.mapArea]);
    if (currentUnlinked) {
      const n = units.filter((u) => roomRowOf(u, rooms)?.id === current.id).length;
      const options = [{
        label: `${current.name} is ${title}`,
        detail: n > 1 ? `Puts ${current.name} on the map here, with all ${n} of its units` : `Puts ${current.name} on the map here`,
        action: { kind: "link", unitId: unit.id, roomId: current.id, roomName: current.name, area: areaCode, areaTitle: title, was: current.mapArea || null, floor, room: unit.room, ...spot, from },
      }];
      for (const r of candidates) options.push({ label: `Move ${unit.id} to ${r.name}`, detail: `It's moved from ${current.name}`, action: moveTo(r) });
      if (!candidates.length && newRoomMove) options.push({ label: `Move ${unit.id} to ${title}`, detail: `It's moved from ${current.name}${newRoomMove.createRoom ? ` (adds "${newRoomName}" to the rooms list)` : ""}`, action: newRoomMove });
      setChoice({ question: `${current.name} isn't on the map yet. Is it ${title}, or has ${unit.id} moved there?`, options });
      return;
    }
    if (candidates.length === 1) { run(moveTo(candidates[0])); return; }
    if (candidates.length > 1) {
      setChoice({ question: `Which room in ${title}?`, options: candidates.map((r) => ({ label: r.name, detail: `${units.filter((u) => u.floor === floor && u.room === r.name).length} units there now`, action: moveTo(r) })) });
      return;
    }
    if (newRoomMove) run(newRoomMove);
    else toast(`"${newRoomName}" is already on the map somewhere else - rename it in the rooms list first.`, { kind: "error" });
  };

  // Plan point (and droppable room) under a screen point, or null off the map.
  const pointAt = (cx, cy) => {
    const svg = svgRef.current;
    if (!svg || !plan) return null;
    const box = svg.getBoundingClientRect();
    if (cx < box.left || cx > box.right || cy < box.top || cy > box.bottom) return null;
    const pt = svg.createSVGPoint();
    pt.x = cx; pt.y = cy;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    return { x: p.x, y: p.y, code: roomAt(planKey, p.x, p.y)?.code || null };
  };
  const afterGesture = () => {
    suppressClick.current = true;
    setTimeout(() => { suppressClick.current = false; }, 0);
  };

  // Drag a unit: pointer events on anything with data-drag (map squares and
  // list rows), mouse, pen and touch. On touch, list rows only drag from
  // their grip so the list still scrolls.
  const onPointerDown = (ev) => {
    const src = ev.target.closest("[data-drag]");
    if (!src || ev.button > 0 || busy) return;
    if (ev.pointerType === "touch" && src.dataset.dragGrip === "1" && !ev.target.closest("[data-grip]")) return;
    const id = src.dataset.drag;
    const x0 = ev.clientX, y0 = ev.clientY;
    let started = false;
    const move = (e) => {
      if (!started) {
        if (Math.hypot(e.clientX - x0, e.clientY - y0) < 6) return;
        started = true;
        setHover(null);
      }
      e.preventDefault();
      setDrag({ id, x: e.clientX, y: e.clientY, over: pointAt(e.clientX, e.clientY)?.code || null });
    };
    const up = (e) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (!started) return; // a click - the element's own onClick handles it
      setDrag(null);
      afterGesture();
      const p = e.type === "pointerup" ? pointAt(e.clientX, e.clientY) : null;
      const u = unitById(id);
      if (p?.code && u) dropOn(u, p.code, p);
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  // Zoom and pan. Buttons, Ctrl/⌘ + scroll (and trackpad pinch), two-finger
  // pinch on touch screens; drag the background to pan once zoomed in.
  const full = plan ? { x: plan.vb[0], y: plan.vb[1], w: plan.vb[2], h: plan.vb[3] } : null;
  const cur = view || full;
  viewRef.current = cur;
  const zoom = plan ? plan.vb[2] / cur.w : 1;
  const zoomBy = (factor) => setView((v) => { const c = v || full; return zoomView(plan.vb, v, factor, c.x + c.w / 2, c.y + c.h / 2); });
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !plan) return;
    const onWheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const p = pointAt(e.clientX, e.clientY);
      if (!p) return;
      setView((v) => zoomView(plan.vb, v, Math.exp(-e.deltaY * 0.003), p.x, p.y));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pointAt only reads refs and the plan
  }, [planKey]);
  const onSvgPointerDown = (ev) => {
    if (ev.target.closest("[data-drag]") || ev.button > 0) return;
    const g = gesture.current;
    const first = g.pts.size === 0;
    g.pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    g.start = { view: viewRef.current, pts: new Map(g.pts), rect: svgRef.current.getBoundingClientRect() };
    if (first) g.panned = false;
    if (!first) return;
    const move = (e) => {
      if (!g.pts.has(e.pointerId)) return;
      g.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const { view: sv, pts: sp, rect } = g.start;
      const toPlanX = (cx, v) => v.x + ((cx - rect.left) / rect.width) * v.w;
      const toPlanY = (cy, v) => v.y + ((cy - rect.top) / rect.height) * v.h;
      if (g.pts.size >= 2 && sp.size >= 2) {
        const [a0, b0] = [...sp.values()], [a1, b1] = [...g.pts.values()];
        const d0 = Math.hypot(a0.x - b0.x, a0.y - b0.y) || 1, d1 = Math.hypot(a1.x - b1.x, a1.y - b1.y);
        const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 }, m1 = { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 };
        const k = Math.min(MAX_ZOOM, Math.max(1, (plan.vb[2] / sv.w) * (d1 / d0)));
        const w = plan.vb[2] / k, h = plan.vb[3] / k;
        const px = toPlanX(m0.x, sv), py = toPlanY(m0.y, sv);
        g.panned = true;
        setView(clampView(plan.vb, { x: px - ((m1.x - rect.left) / rect.width) * w, y: py - ((m1.y - rect.top) / rect.height) * h, w, h }));
        e.preventDefault();
        return;
      }
      if (sv.w >= plan.vb[2] - 0.01) return; // not zoomed in: nothing to pan
      const s0 = [...sp.values()][0];
      const dx = e.clientX - s0.x, dy = e.clientY - s0.y;
      if (!g.panned && Math.hypot(dx, dy) < 5) return;
      g.panned = true;
      e.preventDefault();
      setView(clampView(plan.vb, { ...sv, x: sv.x - (dx / rect.width) * sv.w, y: sv.y - (dy / rect.height) * sv.h }));
    };
    const up = (e) => {
      g.pts.delete(e.pointerId);
      if (g.pts.size) { g.start = { ...g.start, view: viewRef.current, pts: new Map(g.pts) }; return; }
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (g.panned) afterGesture();
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const clickUnit = (id, ev) => {
    if (suppressClick.current) return;
    if (moving) {
      const u = unitById(id), a = u && areaOf(u);
      if (a && u.floor === floor) dropOn(movingUnit, a, ev ? pointAt(ev.clientX, ev.clientY) : null);
      return;
    }
    setChoice(null); setRenaming(null);
    setSel({ kind: "unit", id });
  };
  const clickArea = (code, ev) => {
    if (suppressClick.current) return;
    if (moving && movingUnit) { dropOn(movingUnit, code, ev ? pointAt(ev.clientX, ev.clientY) : null); return; }
    setChoice(null); setRenaming(null);
    setSel({ kind: "area", code });
  };

  // Small screens open each floor zoomed in on where its units are.
  const unitsBox = (() => {
    if (!plan) return null;
    const placed = Object.keys(byArea).map((c) => plan.byCode[c]);
    if (!placed.length) return null;
    const xs = placed.flatMap((r) => [r.x, r.x + r.w]), ys = placed.flatMap((r) => [r.y, r.y + r.h]);
    return { x: Math.min(...xs) - 20, y: Math.min(...ys) - 20, w: Math.max(...xs) - Math.min(...xs) + 40, h: Math.max(...ys) - Math.min(...ys) + 40 };
  })();
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !unitsBox || svg.getBoundingClientRect().width >= 640) return;
    setView(viewAround(plan.vb, unitsBox, 2.5));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the floor changes
  }, [floor]);

  if (!planFloors.length) {
    return (
      <div>
        <h1 className="gc-display text-2xl font-extrabold mb-5">Map</h1>
        <div className="gc-card p-6 text-sm" style={{ color: "var(--ink-soft)" }}>No floors are linked to a floor plan yet.</div>
      </div>
    );
  }

  const highlight = drag?.over || null;
  const selAreaCode = selArea?.code || (selUnit && selUnit.floor === floor ? areaOf(selUnit) : null);
  const dragUnit = drag ? unitById(drag.id) : null;
  const hoverUnit = hover && !drag ? unitById(hover.id) : null;
  // Room labels and the units' IDs stay a readable size on screen as you zoom.
  const textScale = Math.max(0.25, Math.pow(zoom, -0.75));

  const roomLabel = (r) => {
    const out = [];
    const fs = 9.5 * textScale;
    const faint = { fontSize: fs, fontWeight: 500, fill: "var(--ink-faint)", pointerEvents: "none" };
    const name0 = nameIn(planKey, r);
    if (r.k === "office" || (r.k === "core" && r.w < 60)) {
      if (r.w >= 34 && r.h >= 30) out.push(<text key="l" x={r.x + r.w / 2} y={r.y + r.h / 2 + 3 * textScale} textAnchor="middle" style={faint}>{r.k === "office" && !renamed(planKey, r) ? r.code : name0 || r.code}</text>);
      return out;
    }
    const maxChars = Math.max(3, Math.floor((r.w - 8) / (5.4 * textScale)));
    const name = name0.length > maxChars ? name0.slice(0, maxChars - 1) + "…" : name0;
    if (r.k === "core" || r.k === "other" || r.k === "corridor") {
      out.push(<text key="l" x={r.x + r.w / 2} y={r.k === "corridor" ? r.y + 15 : r.y + r.h / 2 + 3 * textScale} textAnchor="middle" style={faint}>{r.w >= 34 || r.h >= 50 || r.k === "corridor" ? name || r.code : ""}</text>);
      return out;
    }
    const strong = { fontSize: fs, fontWeight: 700, fill: "var(--ink)", pointerEvents: "none" };
    if (r.h >= 50 && r.w >= 44) {
      if (r.code !== "Chem") out.push(<text key="c" x={r.x + 5 * textScale} y={r.y + 12 * textScale} style={strong}>{r.code}</text>);
      if (!compactRooms.has(r.code)) out.push(<text key="n" x={r.x + 5 * textScale} y={r.y + 22 * textScale} style={{ ...strong, fontWeight: 600, fill: "var(--ink-soft)" }}>{name}</text>);
    } else if (r.w >= 28) {
      out.push(<text key="c" x={r.x + r.w / 2} y={r.y + r.h / 2 + 3 * textScale} textAnchor="middle" style={strong}>{r.code}</text>);
    }
    return out;
  };

  const marks = [];
  for (const b of badges) {
    const r = plan.byCode[b.code];
    const label = `${b.n} units`;
    const bw = Math.min(r.w - 6, label.length * 5.8 + 12);
    const bx = r.x + (r.w - bw) / 2, by = r.y + (r.h - CHIP_H) / 2;
    marks.push(
      <g key={`n-${b.code}`} onClick={(e) => clickArea(b.code, e)} style={{ cursor: "pointer" }} data-area-badge={b.code}>
        <rect x={bx} y={by} width={bw} height={CHIP_H + 2} rx={6} fill="var(--sidebar-active)" />
        <text x={bx + bw / 2} y={by + 13} textAnchor="middle" style={{ fontSize: 10, fontWeight: 700, fill: "#fff", pointerEvents: "none" }}>{bw >= label.length * 5.8 ? label : b.n}</text>
      </g>
    );
  }
  const showIds = zoom >= 4; // names inside the squares once they're big enough
  for (const u of unitsHere) {
    const p = spots[u.id];
    if (!p) continue;
    const s = unitStrong(u), z = p.size;
    const isSel = selUnit?.id === u.id, isDragging = drag?.id === u.id;
    marks.push(
      <g
        key={u.id} data-drag={u.id} data-unit={u.id} onClick={(e) => clickUnit(u.id, e)}
        onPointerMove={(e) => { if (e.pointerType === "mouse") setHover({ id: u.id, x: e.clientX, y: e.clientY }); }}
        onPointerLeave={() => setHover(null)}
        style={{ cursor: busy ? "progress" : "grab", touchAction: "none", opacity: isDragging ? 0.3 : 1 }}
      >
        {/* A bigger invisible target so small squares are easy to grab. */}
        <rect x={p.x - z / 2 - 2} y={p.y - z / 2 - 2} width={z + 4} height={z + 4} fill="transparent" />
        {isSel && <rect x={p.x - z / 2 - 3} y={p.y - z / 2 - 3} width={z + 6} height={z + 6} rx={3} fill="none" stroke="var(--ink)" strokeWidth={1.5} />}
        <rect x={p.x - z / 2} y={p.y - z / 2} width={z} height={z} rx={2} fill={s.color} stroke="rgba(0,0,0,0.35)" strokeWidth={0.8} />
        {showIds && <text x={p.x} y={p.y + z * 0.09} textAnchor="middle" dominantBaseline="middle" style={{ fontSize: Math.min(z * 0.32, (z * 1.6) / Math.max(4, u.id.length)), fontWeight: 700, fill: s.ink, pointerEvents: "none" }}>{u.id}</text>}
      </g>
    );
  }

  const areaRooms = (code) => roomsHere.filter((r) => r.mapArea === code);
  const groups = [
    ...Object.keys(byArea).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((code) => ({ key: code, area: code, title: titleIn(planKey, plan.byCode[code]), units: byArea[code] })),
    ...Object.keys(unplaced).sort().map((name) => ({ key: `x-${name}`, area: null, title: name, units: unplaced[name] })),
  ];

  const unitRow = (u) => {
    const s = unitStrong(u);
    return (
      <button
        key={u.id} type="button" data-drag={u.id} data-drag-grip="1" onClick={(e) => clickUnit(u.id, moving ? null : e)}
        className="w-full flex items-center gap-2 text-left rounded-lg px-1.5 py-1.5"
        style={{ background: selUnit?.id === u.id ? "var(--surface-soft)" : "transparent", cursor: "grab", opacity: drag?.id === u.id ? 0.4 : 1 }}
      >
        <span data-grip className="flex-shrink-0 p-0.5 -m-0.5" style={{ color: "var(--ink-faint)", touchAction: "none" }}><GripVertical size={14} /></span>
        <span className="inline-block rounded-sm flex-shrink-0" style={{ width: 10, height: 10, background: s.color, border: "1px solid rgba(0,0,0,0.3)" }} />
        <span className="text-[13px] font-bold truncate min-w-0 flex-1">{u.id}</span>
        <span className="text-[11px] font-bold rounded-full px-2 py-0.5 whitespace-nowrap flex-shrink-0" style={{ background: s.color, color: s.ink }}>{displayStatus(u).label}</span>
      </button>
    );
  };

  const saveRename = async () => {
    const name = (renaming || "").trim();
    const was = mapNames[`${planKey}:${selArea.code}`] ?? null;
    const next = name === selArea.name ? null : name; // blank is allowed: just the code
    if (next === was) { setRenaming(null); return; }
    const ok = await run({ kind: "rename", plan: planKey, code: selArea.code, name: next, was, title: areaTitle(selArea, next) });
    if (ok) setRenaming(null);
  };

  const zoomBtn = "w-8 h-8 flex items-center justify-center rounded-lg text-[16px] font-bold disabled:opacity-40";
  const selUnitPlan = selUnit ? planOfFloor(selUnit.floor) : null;

  return (
    <div onPointerDown={onPointerDown}>
      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <h1 className="gc-display text-2xl font-extrabold">Map</h1>
        <div className="flex items-center gap-1 p-1 rounded-xl flex-wrap" style={{ background: "var(--surface-soft)", border: "1px solid var(--border)" }} role="group" aria-label="Floor">
          {planFloors.map((f) => {
            const on = f.code === floor;
            return (
              <button
                key={f.code} type="button" onClick={() => chooseFloor(f.code)} aria-pressed={on}
                className="text-[13px] font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5"
                style={{ background: on ? "var(--sidebar-bg)" : "transparent", color: on ? "#fff" : "var(--ink-soft)" }}
              >
                {f.label}<span className="text-[11px]" style={{ opacity: 0.7 }}>{units.filter((u) => u.floor === f.code).length}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] items-start">
        <div className="gc-card p-3 min-w-0">
          {movingUnit && (
            <div className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 mb-2 text-[13px]" style={{ background: "var(--sidebar-bg)", color: "#fff" }}>
              <span>Tap the spot to move <b>{movingUnit.id}</b> to{planFloors.length > 1 ? " - change floor first if it's going upstairs or down" : ""}.</span>
              <button type="button" onClick={() => setMoving(null)} className="font-bold flex-shrink-0" style={{ color: "var(--chip-temp)" }}>Cancel</button>
            </div>
          )}
          <div data-no-swipe className="relative rounded-xl overflow-hidden" style={{ background: MAP_FILL.slab }}>
            <svg
              ref={svgRef} viewBox={`${cur.x} ${cur.y} ${cur.w} ${cur.h}`} className="block w-full h-auto select-none"
              role="img" aria-label={`${FLOOR_LABEL[floor]} floor map`} onPointerDown={onSvgPointerDown}
              style={{ fontFamily: "Inter, sans-serif", touchAction: view ? "none" : "pan-y", cursor: view && !moving ? "grab" : undefined, aspectRatio: `${plan.vb[2]} / ${plan.vb[3]}` }}
            >
              {plan.slabs.map((pts, i) => <polygon key={i} points={pts.map((q) => q.join(",")).join(" ")} fill={MAP_FILL.slab} stroke={MAP_FILL.wall} strokeWidth={3} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
              {plan.rooms.map((r) => {
                const drop = isDroppable(r);
                const hot = drop && (highlight === r.code || (moving && hoverArea === r.code));
                const picked = selAreaCode === r.code;
                const fill = hot ? MAP_FILL.drop : r.k === "cer" ? MAP_FILL.cer : MAP_FILL[r.k] || MAP_FILL.lab;
                const stroke = hot || picked ? MAP_FILL.dropLine : r.k === "cer" ? MAP_FILL.cerLine : MAP_FILL.wall;
                return (
                  <g key={r.code}>
                    <rect
                      x={r.x} y={r.y} width={r.w} height={r.h} rx={3} data-room={r.code}
                      fill={fill} stroke={stroke} strokeWidth={hot || picked ? 2.5 : r.k === "cer" ? 1.6 : 1.2} vectorEffect="non-scaling-stroke"
                      strokeDasharray={r.k === "corridor" && !hot && !picked ? "4 3" : undefined}
                      onClick={drop ? (e) => clickArea(r.code, e) : undefined}
                      onPointerEnter={moving && drop ? () => setHoverArea(r.code) : undefined}
                      onPointerLeave={moving && drop ? () => setHoverArea(null) : undefined}
                      style={{ cursor: drop ? "pointer" : "default" }}
                    />
                    {roomLabel(r)}
                  </g>
                );
              })}
              {plan.streets.map(([t, x, y, rot]) => (
                <text key={t} x={x} y={y} textAnchor="middle" transform={rot ? `rotate(-${rot} ${x} ${y})` : undefined} style={{ fontSize: 11 * textScale, fontWeight: 600, fill: "var(--ink-faint)", letterSpacing: "0.04em" }}>{t}</text>
              ))}
              {marks}
            </svg>
            <div className="absolute top-2 right-2 flex flex-col gap-1 rounded-xl p-1 shadow-sm" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
              <button type="button" onClick={() => zoomBy(1.6)} disabled={zoom >= MAX_ZOOM - 0.01} className={zoomBtn} aria-label="Zoom in" title="Zoom in">+</button>
              <button type="button" onClick={() => zoomBy(1 / 1.6)} disabled={!view} className={zoomBtn} aria-label="Zoom out" title="Zoom out">−</button>
              <button type="button" onClick={() => setView(null)} disabled={!view} className={zoomBtn} aria-label="Show the whole floor" title="Show the whole floor"><Maximize2 size={14} /></button>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-3 px-1 text-[12px]" style={{ color: "var(--ink-soft)" }}>
            {["current", "warning", "overdue", "upcoming", "free", "service"].map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5"><i className="inline-block rounded-sm" style={{ width: 10, height: 10, background: STATUS_STRONG[k].color, border: "1px solid rgba(0,0,0,0.3)" }} />{k === "current" ? "Occupied" : STATUS_STRONG[k].label}</span>
            ))}
            <span className="inline-flex items-center gap-1.5"><i className="inline-block rounded" style={{ width: 10, height: 10, background: MAP_FILL.cer, border: `1px solid ${MAP_FILL.cerLine}` }} />CER room</span>
            <span className="ml-auto hidden sm:inline" style={{ color: "var(--ink-faint)" }}>Drag a unit to move it · Ctrl/⌘ + scroll to zoom</span>
          </div>
        </div>

        <div className="flex flex-col gap-4 min-w-0">
          {choice && (
            <div className="gc-card p-4" style={{ borderColor: "var(--accent)" }}>
              <p className="text-[13.5px] font-bold mb-3">{choice.question}</p>
              <div className="flex flex-col gap-2">
                {choice.options.map((o) => (
                  <button key={o.label} type="button" disabled={busy} onClick={() => run(o.action)} className="text-left rounded-xl px-3 py-2 disabled:opacity-50" style={{ background: "var(--surface-soft)", border: "1px solid var(--border)" }}>
                    <span className="block text-[13px] font-bold">{o.label}</span>
                    {o.detail && <span className="block text-[12px]" style={{ color: "var(--ink-soft)" }}>{o.detail}</span>}
                  </button>
                ))}
                <button type="button" onClick={() => setChoice(null)} className="text-[12.5px] font-semibold self-start px-1 py-1" style={{ color: "var(--ink-soft)" }}>Cancel</button>
              </div>
            </div>
          )}

          {selUnit ? (
            <div className="gc-card p-4">
              <div className="flex items-start justify-between gap-2 mb-1">
                <div className="min-w-0">
                  <div className="gc-display text-lg font-extrabold leading-tight break-words">{selUnit.id}</div>
                  <div className="text-[12.5px] truncate" style={{ color: "var(--ink-soft)" }}>{[selUnit.manufacturer, selUnit.model].filter(Boolean).join(" ") || unitTypeLabel(selUnit)}</div>
                </div>
                <StatusTag unit={selUnit} />
              </div>
              <dl className="text-[13px] mt-3">
                {[["Type", unitTypeLabel(selUnit)], ["Floor", FLOOR_LABEL[selUnit.floor] || selUnit.floor], ["Room", selUnit.room || "-"],
                  ["On the map", areaOf(selUnit) ? titleIn(selUnitPlan, PLANS[selUnitPlan].byCode[areaOf(selUnit)]) : selUnitPlan ? "Not on the map yet" : "No map for this floor"]].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3 py-1.5" style={{ borderTop: "1px solid var(--border)" }}>
                    <dt style={{ color: "var(--ink-faint)" }}>{k}</dt><dd className="font-semibold text-right min-w-0 break-words">{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="flex gap-2 mt-3">
                <button type="button" onClick={() => onSelectUnit(selUnit)} className="flex-1 text-[13px] font-bold px-3 py-2 rounded-xl text-white" style={{ background: "var(--btn-accent)" }}>Open unit</button>
                <button type="button" disabled={busy} onClick={() => { setChoice(null); setMoving(moving === selUnit.id ? null : selUnit.id); }} className="flex-1 text-[13px] font-bold px-3 py-2 rounded-xl flex items-center justify-center gap-1.5 disabled:opacity-50" style={{ background: moving === selUnit.id ? "var(--sidebar-bg)" : "var(--surface-soft)", color: moving === selUnit.id ? "#fff" : "var(--ink)", border: "1px solid var(--border)" }}>
                  <Move size={14} /> Move
                </button>
              </div>
            </div>
          ) : selArea ? (
            <div className="gc-card p-4">
              {renaming != null ? (
                <form onSubmit={(e) => { e.preventDefault(); saveRename(); }} className="mb-2">
                  <label className="block text-[12px] font-semibold mb-1" style={{ color: "var(--ink-soft)" }}>Name on the map{/^\d/.test(selArea.code) ? ` (${selArea.code} stays)` : ""}</label>
                  <input autoFocus value={renaming} onChange={(e) => setRenaming(e.target.value)} placeholder={/^\d/.test(selArea.code) ? `Blank: just "${selArea.code}"` : "Blank: just the code"} className="gc-input" maxLength={60} />
                  <div className="flex items-center gap-2 mt-2">
                    <button type="submit" disabled={busy} className="text-[13px] font-bold px-3 py-1.5 rounded-lg text-white disabled:opacity-50" style={{ background: "var(--btn-accent)" }}>Save</button>
                    <button type="button" onClick={() => setRenaming(null)} className="text-[13px] font-semibold px-2 py-1.5" style={{ color: "var(--ink-soft)" }}>Cancel</button>
                    {renamed(planKey, selArea) && (
                      <button type="button" disabled={busy} onClick={async () => { if (await run({ kind: "rename", plan: planKey, code: selArea.code, name: null, was: nameIn(planKey, selArea), title: areaTitle(selArea) })) setRenaming(null); }} className="ml-auto text-[12px] font-semibold disabled:opacity-50" style={{ color: "var(--ink-soft)" }} title={`Back to "${selArea.name}" from the floor plan`}>Use plan name</button>
                    )}
                  </div>
                </form>
              ) : (
                <div className="flex items-start justify-between gap-2">
                  <div className="gc-display text-lg font-extrabold leading-tight min-w-0 break-words">{titleIn(planKey, selArea)}</div>
                  <button type="button" onClick={() => setRenaming(nameIn(planKey, selArea))} className="flex-shrink-0 p-1.5 -m-1 rounded-lg" style={{ color: "var(--ink-soft)" }} aria-label="Rename this room on the map" title="Rename on the map"><Pencil size={14} /></button>
                </div>
              )}
              <div className="text-[12.5px] mb-2" style={{ color: "var(--ink-soft)" }}>
                {FLOOR_LABEL[floor]} · {(byArea[selArea.code] || []).length} unit{(byArea[selArea.code] || []).length === 1 ? "" : "s"}
                {renamed(planKey, selArea) && renaming == null ? ` · plan name "${selArea.name}"` : ""}
              </div>
              {areaRooms(selArea.code).length > 0 ? (
                <div className="flex flex-col gap-1 mb-2">
                  {areaRooms(selArea.code).map((r) => (
                    <div key={r.id} className="flex items-center justify-between gap-2 text-[12.5px] rounded-lg px-2 py-1.5" style={{ background: "var(--surface-soft)" }}>
                      <span className="min-w-0 truncate"><b>{r.name}</b> <span style={{ color: "var(--ink-faint)" }}>{r.type === "reftech" ? "Reftech" : "Cabinets"}</span></span>
                      <button type="button" disabled={busy} onClick={() => run({ kind: "unlink", roomId: r.id, roomName: r.name, was: r.mapArea })} className="text-[12px] font-semibold flex-shrink-0 disabled:opacity-50" style={{ color: "var(--ink-soft)" }}>Take off map</button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[12.5px] mb-2" style={{ color: "var(--ink-faint)" }}>No room in your rooms list is here yet. Drag a unit here to put it in this room.</p>
              )}
              <div className="flex flex-col">{(byArea[selArea.code] || []).map(unitRow)}</div>
            </div>
          ) : (
            <div className="gc-card p-4 text-[13px]" style={{ color: "var(--ink-soft)" }}>
              Click a unit to see its details, or a room to see what's in it and rename it. Drag a unit to where it stands - in another room or the same one.
            </div>
          )}

          <div className="gc-card p-4">
            <h3 className="gc-display text-sm font-extrabold mb-2">On this floor</h3>
            {groups.length === 0 && <p className="text-[12.5px]" style={{ color: "var(--ink-faint)" }}>No units on {FLOOR_LABEL[floor]}.</p>}
            <div className="flex flex-col gap-3 max-h-[420px] overflow-y-auto gc-scroll -mx-1 px-1">
              {groups.map((g) => (
                <div key={g.key}>
                  <button type="button" onClick={g.area ? () => clickArea(g.area) : undefined} className="w-full text-left text-[11.5px] font-bold uppercase tracking-wide mb-0.5 flex items-center gap-1.5" style={{ color: g.area ? "var(--ink-soft)" : "var(--warning)", cursor: g.area ? "pointer" : "default" }}>
                    <MapPin size={11} className="flex-shrink-0" />
                    <span className="truncate">{g.area ? `${g.title} · ${areaRooms(g.area).map((r) => r.name).join(", ")}` : `${g.title} · not on the map yet`}</span>
                  </button>
                  {g.units.map(unitRow)}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {hoverUnit && (
        <div className="fixed z-50 pointer-events-none text-[12px] font-semibold px-2 py-1 rounded-md shadow-md whitespace-nowrap" style={{ left: hover.x, top: hover.y, transform: "translate(-50%, calc(-100% - 12px))", background: "var(--sidebar-bg)", color: "#fff" }}>
          <b>{hoverUnit.id}</b> · {displayStatus(hoverUnit).label}
        </div>
      )}
      {drag && dragUnit && (
        <>
          <div className="fixed z-50 pointer-events-none rounded-sm shadow-lg" style={{ left: drag.x, top: drag.y, width: 14, height: 14, transform: "translate(-50%, -50%)", background: unitStrong(dragUnit).color, border: "1.5px solid rgba(0,0,0,0.45)" }} />
          <div className="fixed z-50 pointer-events-none text-[11.5px] font-semibold px-2 py-0.5 rounded-md whitespace-nowrap" style={{ left: drag.x, top: drag.y, transform: "translate(-50%, 14px)", background: "var(--sidebar-bg)", color: "#fff" }}>
            {dragUnit.id} · {drag.over ? (areaOf(dragUnit) === drag.over && dragUnit.floor === floor ? "move within the room" : `move to ${titleIn(planKey, plan.byCode[drag.over])}`) : "drop on a room on the map"}
          </div>
        </>
      )}
    </div>
  );
}

/* The admin app's address: #page, then optional parts -
   /t/completed (Requisitions tab), /r/<id> (expanded requisition card),
   /u/<unit id> (open unit), /p/<id> (requisition pop-up). Hashes with "="
   belong to Supabase auth links (e.g. password reset) and mean "no view". */
const APP_PAGES = ["dashboard", "inventory", "map", "requisitions", "settings", "request"];
function parseAppHash() {
  const raw = window.location.hash.slice(1);
  const out = { page: "dashboard", tab: null, expandId: null, unitId: null, previewId: null };
  if (!raw || raw.includes("=")) return out;
  const parts = raw.split("/");
  if (APP_PAGES.includes(parts[0])) out.page = parts[0];
  const keys = { t: "tab", r: "expandId", u: "unitId", p: "previewId" };
  for (let i = 1; i + 1 < parts.length; i += 2) {
    if (keys[parts[i]]) { try { out[keys[parts[i]]] = decodeURIComponent(parts[i + 1]); } catch { /* malformed - ignore */ } }
  }
  if (out.tab !== "completed") out.tab = null;
  return out;
}
function buildAppHash({ page, tab, expandId, unitId, previewId }) {
  let h = page === "dashboard" ? "" : page;
  if (tab === "completed") h += "/t/completed";
  if (expandId) h += `/r/${encodeURIComponent(expandId)}`;
  if (unitId) h += `/u/${encodeURIComponent(unitId)}`;
  if (previewId) h += `/p/${encodeURIComponent(previewId)}`;
  if (h && page === "dashboard") h = "dashboard" + h;
  return h ? `#${h}` : "";
}

export default function GrowthCabinetApp() {
  const { session, profile, profileError, authLoading, reloadProfile, recovering, finishRecovery } = useSession();
  // Owners and users ('admin') both get the whole app; only owners manage users.
  const isOwner = profile?.role === "owner";
  const isAdmin = isOwner || profile?.role === "admin";
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  // Floors are public: load them for the request form too (admins also get
  // them with every reload).
  const [, setFloorsVersion] = useState(0);
  useEffect(() => {
    api.listFloors().then((rows) => { applyFloors(rows); setFloorsVersion((v) => v + 1); }).catch((err) => console.error(err));
  }, []);

  // appData is null until an admin session's data has loaded. Everything
  // the old mock generators produced now comes from src/lib/api.js instead.
  const [appData, setAppData] = useState(null);
  const [loadError, setLoadError] = useState(null);

  // "Last active" on the Settings user list (owners only): note each visit,
  // at most every 10 minutes, on opening the app or coming back to the tab.
  const userId = session?.user?.id;
  useEffect(() => {
    if (!userId || !isAdmin) return;
    let lastTouch = 0;
    const touch = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastTouch < 10 * 60 * 1000) return;
      lastTouch = Date.now();
      api.touchLastSeen().catch((err) => console.error(err));
    };
    touch();
    document.addEventListener("visibilitychange", touch);
    return () => document.removeEventListener("visibilitychange", touch);
  }, [userId, isAdmin]);
  const [lastBackup, setLastBackup] = useState(null);
  const refreshLastBackup = () => api.fetchLastBackup().then(setLastBackup).catch((err) => console.error(err));
  // Two reloads can overlap (e.g. quick successive saves); only the most
  // recently started one may apply its result, so a slow older response
  // can't overwrite fresher data.
  const reloadSeq = useRef(0);
  const thumbsChecked = useRef(false);
  const reload = async () => {
    const seq = ++reloadSeq.current;
    refreshLastBackup();
    try {
      const data = await api.fetchAdminData();
      if (seq !== reloadSeq.current) return;
      applyLabGroups(data.labGroups); // must run before setAppData - see LAB_GROUPS/PI_BY_LAB comment
      applyFloors(data.floors);
      // Photos added before tile copies existed get one, once, in the
      // background; the next load then uses the small copies.
      if (!thumbsChecked.current) {
        thumbsChecked.current = true;
        api.ensurePhotoThumbs(data.units).then((made) => { if (made) reload(); }).catch((err) => console.error(err));
      }
      if (data.lightCycles.length) LIGHT_CYCLE_NAMES = data.lightCycles.map((c) => c.name);
      setAppData(data);
      setLoadError(null);
    } catch (err) {
      if (seq !== reloadSeq.current) return;
      console.error(err);
      setLoadError(err.message || String(err));
    }
  };

  useEffect(() => {
    if (isAdmin) reload();
    else setAppData(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  // Statuses (current / ending soon / overdue) depend on today's date. When
  // the date rolls over - a tab left open overnight, or a laptop woken from
  // sleep - refresh, rather than keep showing yesterday's picture.
  useEffect(() => {
    if (!isAdmin) return undefined;
    const check = () => { if (refreshToday()) reload(); };
    const timer = setInterval(check, 60 * 1000);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", check); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  // Where you are lives in the address, so a reload brings it back and the
  // browser's back button steps back through it - see parseAppHash().
  const [page, setPage] = useState(() => parseAppHash().page);
  // Holds only the id, not a snapshot of the unit object - so the drawer
  // always reflects the freshly-reloaded unit after any mutation (add/
  // remove a document, update service log, etc.) instead of showing stale
  // data until it's closed and reopened.
  const [selectedUnitId, setSelectedUnitId] = useState(() => parseAppHash().unitId);
  const [editingUnit, setEditingUnit] = useState(undefined); // undefined = closed, null = add-new, object = edit
  const [inventoryFilter, setInventoryFilter] = useState(null);
  const [inventoryKey, setInventoryKey] = useState(0);
  const [requisitionsTab, setRequisitionsTab] = useState(() => parseAppHash().tab || "pending");
  const [requisitionsExpandIndex, setRequisitionsExpandIndex] = useState(null);
  const [requisitionsKey, setRequisitionsKey] = useState(0);
  const [returnUnitId, setReturnUnitId] = useState(null); // set when navigating to a requisition from a unit's drawer
  const [previewReqIndex, setPreviewReqIndex] = useState(null); // requisition shown in the timeline's preview side panel
  const [reqView, setReqView] = useState({ tab: "pending", expandedId: null }); // Requisitions page tab + open card, reported by the page
  const [navReady, setNavReady] = useState(false); // address restored into state once data has loaded
  const [mobileNavOpen, setMobileNavOpen] = useState(false); // below `lg`, the sidebar is an off-canvas drawer toggled from the mobile top bar

  // Lock background scroll while the mobile drawer is open, same as any
  // modal - otherwise the page behind it scrolls along with touch drags.
  useEffect(() => {
    if (!mobileNavOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [mobileNavOpen]);

  const units = appData ? appData.units : [];
  const requests = appData ? appData.requests : [];
  const selected = units.find((u) => u.id === selectedUnitId) || null;

  // Apply an address to state. Requisitions are referred to by id there, so
  // this waits until the data (and so their indexes) has loaded.
  const applyHash = (h) => {
    setPage(h.page);
    setSelectedUnitId(h.unitId && units.some((u) => u.id === h.unitId) ? h.unitId : null);
    const indexOf = (id) => { const i = requests.findIndex((r) => r.id === id); return i === -1 ? null : i; };
    setPreviewReqIndex(h.previewId ? indexOf(h.previewId) : null);
    if (h.page === "requisitions") {
      setRequisitionsTab(h.tab || "pending");
      setRequisitionsExpandIndex(h.expandId ? indexOf(h.expandId) : null);
      setRequisitionsKey((k) => k + 1);
    }
  };
  useEffect(() => {
    if (!appData || navReady) return;
    applyHash(parseAppHash());
    setNavReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, when data first arrives
  }, [appData]);
  // State -> address. A new page, unit or pop-up adds a history entry (so
  // Back closes it); a tab or card change just updates the address.
  const previewId = previewReqIndex != null ? requests[previewReqIndex]?.id || null : null;
  useEffect(() => {
    if (!navReady || window.location.hash.includes("=")) return;
    const onReqs = page === "requisitions";
    const want = buildAppHash({ page, tab: onReqs ? reqView.tab : null, expandId: onReqs ? reqView.expandedId : null, unitId: selectedUnitId, previewId });
    const cur = window.location.hash;
    if (cur === want) return;
    const strip = (h) => h.replace(/\/(t|r)\/[^/]*/g, "");
    const url = want || window.location.pathname + window.location.search;
    if (strip(cur) === strip(want)) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
  }, [navReady, page, reqView, selectedUnitId, previewId]);
  useEffect(() => {
    if (!navReady) return;
    const onNav = () => { if (!window.location.hash.includes("=")) applyHash(parseAppHash()); };
    window.addEventListener("popstate", onNav);
    return () => window.removeEventListener("popstate", onNav);
  });
  const setSelected = (unit) => setSelectedUnitId(unit ? unit.id : null);
  // Next / previous unit (swipe or arrow keys in the unit window), in
  // Inventory order: by floor, then unit ID. Wraps round at the ends.
  const stepUnit = (d) => {
    const order = units.slice().sort((a, b) => (FLOORS.indexOf(a.floor) - FLOORS.indexOf(b.floor)) || a.id.localeCompare(b.id, undefined, { numeric: true }));
    const i = order.findIndex((u) => u.id === selectedUnitId);
    if (i === -1 || order.length < 2) return;
    setSelectedUnitId(order[(i + d + order.length) % order.length].id);
  };
  // Swipe left/right on the page (phones and tablets) moves between the
  // main pages, in sidebar order.
  const mainRef = useRef(null);
  useSwipe(mainRef, (dir) => {
    const order = ["dashboard", "inventory", "map", "requisitions"];
    const i = order.indexOf(page), j = i + (dir === "left" ? 1 : -1);
    if (i === -1 || j < 0 || j >= order.length) return;
    setPage(order[j]);
    window.scrollTo({ top: 0 });
  });
  // Tapping GrowSpace (logo or name) goes back to the dashboard.
  const goDashboard = () => {
    setSelectedUnitId(null);
    setPreviewReqIndex(null);
    setMobileNavOpen(false);
    setPage("dashboard");
  };
  const categories = appData ? appData.categories : [];
  const categoryIdByName = appData ? appData.categoryIdByName : {};
  const labUsageHistory = appData ? appData.labUsageHistory : { labels: [], fullLabels: [], keys: [], series: {} };
  const labGroups = appData ? appData.labGroups : [];
  const activityLog = appData ? appData.activityLog : [];
  const rooms = appData ? appData.rooms : [];
  const manufacturers = appData ? appData.manufacturers : [];
  const lightCycles = appData ? appData.lightCycles : [];

  // Wraps a mutation so a failed Supabase call (RLS denial, constraint
  // violation, network error) surfaces to the admin instead of failing
  // silently - the old mock handlers never had a failure path to handle.
  // Resolves to the handler's own return value, or undefined if it threw -
  // handlers that return true let callers tell success from failure.
  const withErrorAlert = (fn) => async (...args) => {
    try {
      return await fn(...args);
    } catch (err) {
      console.error(err);
      toast(err.message || "Something went wrong saving that - please try again.", { kind: "error" });
    }
  };

  const handleSaveUnit = withErrorAlert(async (data, options) => {
    await api.saveUnit(data, options);
    setEditingUnit(undefined);
    setSelected(null);
    await reload();
    toast(options?.isNew ? `${data.id} added` : `${data.id} saved`);
  });

  const handleDeleteUnit = withErrorAlert(async (unitId) => {
    await api.deleteUnit(unitId);
    setSelected(null);
    await reload();
    toast(`${unitId} deleted`);
  });

  const handleAddRoom = withErrorAlert(async (floor, type, name) => {
    await api.addRoom(floor, type, name);
    await reload();
    return true;
  });
  const handleDeleteRoom = withErrorAlert(async (id) => {
    await api.removeRoom(id);
    await reload();
    return true;
  });
  const handleRenameRoom = withErrorAlert(async (row, name) => {
    await api.renameRoom(row.id, row.floor, row.type, row.name, name);
    await reload();
    return true;
  });
  // Map page: move a unit (creating or linking its new room if needed), or
  // link / unlink a room to a room on the floor plan. Each with Undo.
  const handleMapAction = withErrorAlert(async (a) => {
    if (a.kind === "move") {
      let createdId = null;
      if (a.createRoom) createdId = await api.addRoom(a.createRoom.floor, a.createRoom.type, a.createRoom.name, a.createRoom.mapArea);
      if (a.linkRoom) await api.setRoomMapArea(a.linkRoom.id, a.linkRoom.area);
      await api.moveUnit(a.unitId, a.floor, a.room, a.x, a.y);
      await reload();
      toast(`${a.unitId} moved to ${FLOOR_LABEL[a.floor] || a.floor}, ${a.room}`, {
        action: { label: "Undo", onClick: withErrorAlert(async () => {
          await api.moveUnit(a.unitId, a.from.floor, a.from.room, a.from.x, a.from.y);
          if (createdId) await api.removeRoom(createdId);
          if (a.linkRoom) await api.setRoomMapArea(a.linkRoom.id, a.linkRoom.was || null);
          await reload();
        }) },
      });
      return true;
    }
    // A new spot in the same room: no message, Undo isn't needed - drag it back.
    if (a.kind === "spot") {
      await api.moveUnit(a.unitId, a.floor, a.room, a.x, a.y);
      await reload();
      return true;
    }
    if (a.kind === "rename") {
      await api.setMapRoomName(a.plan, a.code, a.name);
      await reload();
      toast(a.name == null ? `Back to ${a.title} on the map` : `Renamed to ${a.title} on the map`, {
        action: { label: "Undo", onClick: withErrorAlert(async () => { await api.setMapRoomName(a.plan, a.code, a.was); await reload(); }) },
      });
      return true;
    }
    if (a.kind === "link" || a.kind === "unlink") {
      const to = a.kind === "link" ? a.area : null;
      await api.setRoomMapArea(a.roomId, to);
      // The unit that was dropped goes where it was dropped.
      if (a.kind === "link" && a.x != null) await api.moveUnit(a.unitId, a.floor, a.room, a.x, a.y);
      await reload();
      toast(a.kind === "link" ? `${a.roomName} is now on the map (${a.areaTitle})` : `${a.roomName} taken off the map`, {
        action: { label: "Undo", onClick: withErrorAlert(async () => {
          await api.setRoomMapArea(a.roomId, a.was || null);
          if (a.kind === "link" && a.x != null) await api.moveUnit(a.unitId, a.from.floor, a.from.room, a.from.x, a.from.y);
          await reload();
        }) },
      });
      return true;
    }
  });
  const handleRenameManufacturer = withErrorAlert(async (row, name) => {
    await api.renameManufacturer(row.id, row.name, name);
    await reload();
    return true;
  });
  // Full backup: build + download the workbook, then record it so every
  // admin sees the same "Last full backup" date.
  const handleFullBackup = withErrorAlert(async () => {
    await downloadFullBackup({ exportedBy: profile?.full_name || session?.user?.email || "" });
    await api.recordBackup(session.user.id);
    await refreshLastBackup();
    toast("Full backup downloaded");
    return true;
  });
  const handleAddLightCycle = withErrorAlert(async (name) => {
    await api.addLightCycleOption(name);
    await reload();
    return true;
  });
  const handleRenameLightCycle = withErrorAlert(async (row, name) => {
    await api.renameLightCycleOption(row.id, name);
    await reload();
    return true;
  });
  const handleDeleteLightCycle = withErrorAlert(async (id) => {
    await api.removeLightCycleOption(id);
    await reload();
    return true;
  });
  // Floors: a new floor gets a short fixed code made from its name.
  const handleAddFloor = withErrorAlert(async (label) => {
    const base = label.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || "FLOOR";
    let code = base, n = 2;
    while (FLOORS.includes(code)) code = `${base}${n++}`;
    await api.addFloor(code, label, Math.max(-1, ...FLOOR_ROWS.map((f) => f.sortOrder)) + 1);
    await reload();
    return true;
  });
  const handleRenameFloor = withErrorAlert(async (row, label) => {
    await api.renameFloor(row.id, label);
    await reload();
    return true;
  });
  const handleDeleteFloor = withErrorAlert(async (code) => {
    await api.removeFloor(code);
    await reload();
    return true;
  });
  const handleAddManufacturer = withErrorAlert(async (name) => {
    await api.addManufacturer(name);
    await reload();
    return true;
  });
  const handleDeleteManufacturer = withErrorAlert(async (id) => {
    await api.removeManufacturer(id);
    await reload();
    return true;
  });

  const handleUpdateServiceLog = withErrorAlert(async (unitId, log) => {
    const oldLog = (units.find((u) => u.id === unitId) || {}).serviceLog || [];
    await api.saveServiceLog(unitId, log, oldLog, categoryIdByName, session?.user?.id);
    await reload();
  });

  const handleAddDocument = withErrorAlert(async (unitId, file, name, type) => {
    await api.addUnitDocument(unitId, file, name, type, session?.user?.id);
    await reload();
  });
  const handleRemoveDocument = withErrorAlert(async (unitId, docId) => {
    await api.removeUnitDocument(docId);
    await reload();
  });
  // A file replaces the unit's photo; null removes it.
  const handleUpdatePhoto = withErrorAlert(async (unitId, file) => {
    if (file) await api.uploadUnitPhoto(unitId, file);
    else { await api.removeUnitPhoto(unitId); toast("Photo removed"); }
    await reload();
  });

  const handleUpdateUnitNotes = withErrorAlert(async (unitId, notes) => {
    await api.updateUnitNotes(unitId, notes);
    await reload();
  });

  const handleAcknowledgeClash = withErrorAlert(async (unitId, bookingIds) => {
    await api.acknowledgeClash(unitId, bookingIds);
    await reload();
  });

  const handleAddCategory = withErrorAlert(async (name) => {
    await api.addMaintenanceCategory(name, categories.length);
    await reload();
  });
  const handleRemoveCategory = withErrorAlert(async (name) => {
    await api.removeMaintenanceCategory(name);
    await reload();
  });

  const handleApproveLabGroup = withErrorAlert(async (id) => {
    await api.approveLabGroup(id);
    await reload();
  });
  const handleMergeLabGroup = withErrorAlert(async (fromId, intoId) => {
    await api.mergeLabGroup(fromId, intoId);
    await reload();
  });
  const handleAddLabGroup = withErrorAlert(async (name, piName, piEmail) => {
    await api.addLabGroup(name, piName, piEmail);
    await reload();
  });
  const handleUpdateLabGroup = withErrorAlert(async (id, fields) => {
    await api.updateLabGroup(id, fields);
    await reload();
  });
  const handleDeleteLabGroup = withErrorAlert(async (id) => {
    await api.deleteLabGroup(id);
    await reload();
  });

  const handleEditRequisition = withErrorAlert(async (index, updates) => {
    // `updates` is already the full edited requisition (RequisitionEditForm's
    // local form state starts as a spread of the original), not a partial patch.
    await api.editRequisition(requests[index].id, updates);
    await reload();
    toast("Requisition updated");
  });

  /* Assigning a requisition to a cabinet already booked for its dates is
     a deliberate share, so the bookings involved are marked as approved
     overlaps - the "Clash" warnings are for overlaps nobody chose. */
  const sharersFor = (req, unitId) => {
    const unit = units.find((u) => u.id === unitId);
    return unit ? cabinetSharers(unit, req.startDate, req.endDate, req.id) : [];
  };
  const handleDecideRequisition = withErrorAlert(async (index, decision, unitId) => {
    const req = requests[index];
    const sharers = decision === "approved" ? sharersFor(req, unitId) : [];
    await api.decideRequisition(req, decision, unitId, session?.user?.id);
    if (sharers.length) await api.markCabinetShared(unitId, req.id, sharers.map((b) => b.id));
    await reload();
    toast(decision === "approved"
      ? `${req.researcher}'s requisition approved${sharers.length ? ` - sharing ${unitId}` : ` on ${unitId}`}`
      : `${req.researcher}'s requisition declined`);
  });

  /* Admin manually confirms an ongoing (approved) requisition has finished. This closes the
     requisition out to "completed" - the booking row is kept as history, not deleted, and simply
     stops counting as active occupancy because fetchAdminData only pulls bookings whose requisition
     is still 'approved'. */
  const handleCompleteRequisition = withErrorAlert(async (index) => {
    const req = requests[index];
    await api.completeRequisition(req.id, session?.user?.id);
    await reload();
    toast(`${req.researcher}'s requisition marked as completed`, {
      action: { label: "Undo", onClick: withErrorAlert(async () => { await api.revertRequisitionToActive(req.id); await reload(); toast("Back to active"); }) },
    });
  });

  const handleRevertRequisition = withErrorAlert(async (index) => {
    await api.revertRequisitionToActive(requests[index].id);
    await reload();
    toast("Requisition back to active");
  });

  const handleUpdateAdminNotes = withErrorAlert(async (index, text) => {
    await api.updateAdminNotes(requests[index].id, text);
    await reload();
  });

  const handleReassignRequisition = withErrorAlert(async (index, newUnitId) => {
    const req = requests[index];
    const sharers = sharersFor(req, newUnitId);
    await api.reassignRequisitionUnit(req.id, newUnitId);
    if (sharers.length) await api.markCabinetShared(newUnitId, req.id, sharers.map((b) => b.id));
    await reload();
    toast(`Moved to ${newUnitId}`);
  });

  const handleDeleteRequisition = withErrorAlert(async (index) => {
    await api.deleteRequisition(requests[index].id);
    await reload();
    toast("Requisition deleted");
  });

  // Not wrapped in withErrorAlert: the request form handles the error
  // itself, so a failed submission isn't shown as sent.
  const handleAmendRequisition = async (index, payload) => {
    await api.amendRequisition(requests[index].id, payload);
    await reload();
  };

  const handleSubmitRequisition = async (payload) => {
    await api.submitRequisition(payload, session ? session.user.id : null);
    if (isAdmin) await reload();
  };

  const goInventory = (filter) => {
    setInventoryFilter(filter || {});
    setInventoryKey((k) => k + 1);
    setPage("inventory");
  };
  // Navigate to the requisitions page (used by "Open in Requisitions page"
  // from the preview panel, and the unit drawer's "View all completed" link).
  // If called from within a unit's drawer, remembers which unit we came from
  // so the requisitions page can offer a way back.
  const goRequisitions = (tab = "pending", expandIndex = null, fromUnitId = null) => {
    setRequisitionsTab(tab);
    setRequisitionsExpandIndex(expandIndex);
    setRequisitionsKey((k) => k + 1);
    setReturnUnitId(fromUnitId);
    setSelected(null);
    setPage("requisitions");
  };

  const backToInventoryUnit = () => {
    const unit = units.find((u) => u.id === returnUnitId);
    setReturnUnitId(null);
    goInventory({});
    if (unit) setSelected(unit);
  };

  const pendingCount = requests.filter((r) => r.status === "pending").length;

  if (authLoading) return <LoadingScreen />;
  // Arrived from a password-reset email: new password first.
  if (session && recovering) return <SetNewPasswordScreen email={session.user?.email} onDone={finishRecovery} />;
  // Signed in, but the profile (and so the admin role) couldn't be read -
  // say so, rather than quietly showing an admin the public form.
  if (session && profileError) {
    return <LoadingScreen message={`Couldn't load your account: ${profileError}. Check your connection and refresh the page.`} isError />;
  }

  // Non-admin - including signed out - only ever sees the request form.
  // This matches the real end-state design for researchers once Entra ID
  // SSO is live (see supabase/schema.sql's design notes and CLAUDE.md): the
  // request-submission INSERT works anonymously today via a temporary RLS
  // policy, everything else requires being an admin.
  if (!isAdmin) {
    return (
      <div className="gc-app min-h-screen">
        <style>{TOKENS}</style>
        <Toaster />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap" rel="stylesheet" />
        <div className="max-w-2xl mx-auto p-4 sm:p-6 lg:p-8">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <AppLogo size={32} />
              <span className="gc-display font-extrabold text-[14px]">GrowSpace</span>
            </div>
            {session ? (
              <button onClick={() => { api.clearSignedUrlCache(); supabase.auth.signOut(); }} className="text-xs font-semibold underline" style={{ color: "var(--ink-faint)" }}>Sign out</button>
            ) : showAdminLogin ? (
              <button onClick={() => setShowAdminLogin(false)} className="text-xs font-semibold underline" style={{ color: "var(--ink-faint)" }}>Cancel</button>
            ) : (
              <button onClick={() => setShowAdminLogin(true)} className="text-xs font-semibold underline" style={{ color: "var(--ink-faint)" }}>Sign in</button>
            )}
          </div>
          {!session && showAdminLogin && (
            <div className="mb-4 mx-auto sm:mr-0 w-full" style={{ maxWidth: 320 }}>
              <AdminLoginForm onDone={() => setShowAdminLogin(false)} />
            </div>
          )}
          <RequestSpacePage requests={requests} onSubmit={handleSubmitRequisition} onAmend={handleAmendRequisition} allowAmend={!!session} />
        </div>
      </div>
    );
  }

  if (!appData) {
    return loadError ? <LoadingScreen message={`Couldn't load data: ${loadError}`} isError /> : <LoadingScreen />;
  }

  return (
    <div className="gc-app min-h-screen flex">
      <style>{TOKENS}</style>
      <Toaster />
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap" rel="stylesheet" />

      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setMobileNavOpen(false)} aria-hidden="true" />
      )}
      <Sidebar page={page} setPage={setPage} pendingCount={pendingCount} mobileOpen={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />

      <div className="flex-1 min-w-0 flex flex-col">
        <header
          className="lg:hidden sticky top-0 z-30 flex items-center gap-3 px-4 py-3 flex-shrink-0"
          style={{ background: "var(--sidebar-bg)" }}
        >
          <button onClick={() => setMobileNavOpen(true)} className="p-2.5 -ml-2.5 -my-2 flex-shrink-0" style={{ color: "white" }} aria-label="Open menu">
            <Menu size={22} />
          </button>
          <button type="button" onClick={goDashboard} className="flex items-center gap-3 min-w-0" title="Go to the dashboard">
            <AppLogo size={28} ring />
            <span className="gc-display font-extrabold text-[13px] text-white truncate">GrowSpace</span>
          </button>
          {pendingCount > 0 && (
            <span className="ml-auto text-[10px] rounded-full px-1.5 py-0.5 font-bold flex-shrink-0" style={{ background: "#B23A34", color: "white" }}>
              {pendingCount}
            </span>
          )}
          <button onClick={refreshApp} className={`p-2.5 -mr-2.5 -my-2 flex-shrink-0 ${pendingCount > 0 ? "" : "ml-auto"}`} style={{ color: "var(--sidebar-text-dim)" }} aria-label="Refresh" title="Refresh">
            <RotateCw size={17} />
          </button>
        </header>

        <main ref={mainRef} className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-[1400px]">
          {page === "dashboard" && (
            <DashboardPage
              units={units} requests={requests} activityLog={activityLog} goInventory={goInventory} goRequisitions={goRequisitions}
              onSelectUnit={setSelected} onPreviewRequisition={setPreviewReqIndex} labUsageHistory={labUsageHistory}
              labGroups={labGroups} onApproveLabGroup={handleApproveLabGroup} onMergeLabGroup={handleMergeLabGroup}
              onAddLabGroup={handleAddLabGroup} onUpdateLabGroup={handleUpdateLabGroup} onDeleteLabGroup={handleDeleteLabGroup}
              lastBackup={lastBackup} onFullBackup={handleFullBackup}
            />
          )}
          {page === "inventory" && (
            <InventoryPage key={inventoryKey} units={units} onSelect={setSelected} onAddNew={() => setEditingUnit(null)} initialFilter={inventoryFilter} onFilterChange={setInventoryFilter} onUpdatePhoto={handleUpdatePhoto} />
          )}
          {page === "map" && (
            <MapPage units={units} rooms={rooms} mapNames={appData?.mapRoomNames} onSelectUnit={setSelected} onAction={handleMapAction} />
          )}
          {page === "requisitions" && (
            <RequisitionsPage
              key={requisitionsKey}
              onViewChange={setReqView}
              requests={requests}
              units={units}
              onDecide={handleDecideRequisition}
              onComplete={handleCompleteRequisition}
              onRevert={handleRevertRequisition}
              onUpdateAdminNotes={handleUpdateAdminNotes}
              onReassign={handleReassignRequisition}
              onDelete={handleDeleteRequisition}
              onEdit={handleEditRequisition}
              initialTab={requisitionsTab}
              initialExpandIndex={requisitionsExpandIndex}
              returnUnitId={returnUnitId}
              onBackToUnit={backToInventoryUnit}
            />
          )}
          {page === "settings" && (
            <SettingsPage
              profile={profile} session={session} isOwner={isOwner}
              onSaveName={withErrorAlert(async (name) => { await api.updateOwnName(session.user.id, name); reloadProfile(); })}
            />
          )}
          {page === "request" && (
            <RequestSpacePage requests={requests} onSubmit={handleSubmitRequisition} onAmend={handleAmendRequisition} isAdmin={isAdmin} />
          )}
        </main>
      </div>

      {selected && (
        <UnitModal
          unit={selected}
          onStepUnit={stepUnit}
          onClose={() => setSelected(null)}
          onEdit={(u) => { setEditingUnit(u); }}
          onDelete={handleDeleteUnit}
          onUpdateServiceLog={handleUpdateServiceLog}
          onAddDocument={handleAddDocument}
          onRemoveDocument={handleRemoveDocument}
          onUpdatePhoto={handleUpdatePhoto}
          onUpdateNotes={handleUpdateUnitNotes}
          onAcknowledgeClash={handleAcknowledgeClash}
          onAssignRequisition={(reqIndex, unitId) => handleDecideRequisition(reqIndex, "approved", unitId)}
          requests={requests}
          onOpenRequisition={(tab, index) => setPreviewReqIndex(index)}
          goRequisitions={goRequisitions}
          categories={categories}
          onAddCategory={handleAddCategory}
          onRemoveCategory={handleRemoveCategory}
        />
      )}
      {editingUnit !== undefined && (
        <AddEditUnitModal unit={editingUnit} onClose={() => setEditingUnit(undefined)} onSave={handleSaveUnit} rooms={rooms} onAddRoom={handleAddRoom} onRenameRoom={handleRenameRoom} onDeleteRoom={handleDeleteRoom} onAddFloor={handleAddFloor} onRenameFloor={handleRenameFloor} onDeleteFloor={handleDeleteFloor} manufacturers={manufacturers} onAddManufacturer={handleAddManufacturer} onRenameManufacturer={handleRenameManufacturer} onDeleteManufacturer={handleDeleteManufacturer} lightCycles={lightCycles} onAddLightCycle={handleAddLightCycle} onRenameLightCycle={handleRenameLightCycle} onDeleteLightCycle={handleDeleteLightCycle} />
      )}
      {previewReqIndex !== null && (
        <RequisitionPreviewPanel
          req={requests[previewReqIndex]}
          index={previewReqIndex}
          units={units}
          onDecide={handleDecideRequisition}
          onComplete={handleCompleteRequisition}
          onRevert={handleRevertRequisition}
          onEdit={handleEditRequisition}
          onReassign={handleReassignRequisition}
          onDelete={handleDeleteRequisition}
          backToUnitId={selected ? selected.id : null}
          onClose={() => setPreviewReqIndex(null)}
          onOpenFull={() => {
            const req = requests[previewReqIndex];
            const idx = previewReqIndex;
            setPreviewReqIndex(null);
            goRequisitions(requisitionTab(req.status), idx);
          }}
        />
      )}
    </div>
  );
}
