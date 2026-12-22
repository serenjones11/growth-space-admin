/* The Map page's floor plans: LG, Level 1, Level 2a and Level 3, redrawn
   (simplified) from the building's 2015 plans. Coordinates are plan units,
   used directly as the SVG viewBox.

   Each room: { code, name, x, y, w, h, k } where k is its kind -
     lab / cer / store / office / other / corridor: a place a unit can be
       (drawn as a room you can drop a unit on), cer drawn green;
     core: stairs, lifts, lobbies and WCs - background only.
   A floor in the floors table is linked to one of these by floors.map_plan,
   and a room in the managed rooms list to a room `code` here by
   rooms.map_area (see supabase/schema.sql section 33). */
const R = (code, name, x, y, w, h, k) => ({ code, name, x, y, w, h, k });
const CORE = (mid) => [
  R("B1S", "Stairs", 185, 440, 55, 55, "core"), R("B1L", "Lift", 280, 428, 42, 40, "core"),
  R("SL", "South lobby", 330, 415, 85, 85, "core"), R("NL2", "North lobby", 740, 415, 85, 85, "core"),
  R("A1L", "Lift", 832, 428, 42, 40, "core"), R("A1S", "Stairs", 885, 440, 55, 55, "core"), ...mid,
];
const SLABS_STD = (north, south) => [north, [[185, 400], [945, 400], [945, 500], [185, 500]], [[372, 500], [408, 500], [408, 580], [372, 580]], [[712, 500], [748, 500], [748, 580], [712, 580]], ...south];
const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const row = (y, h, x0, cells) => { let x = x0; return cells.map(([code, name, w, k]) => { const r = R(code, name, x, y, w, h, k || "office"); x += w; return r; }); };

export const PLANS = {
  LG: {
    label: "LG",
    slabs: [[[95, 55], [540, 92], [960, 165], [960, 790], [160, 790], [150, 665], [88, 640]]],
    rooms: [
      R("57", "Library", 100, 105, 215, 215, "other"), R("57a", "Library office", 205, 322, 60, 50, "other"),
      R("55", "MSc Reading Room", 318, 110, 132, 212, "other"), R("54", "Photosynth Exp Lab", 452, 190, 58, 135, "lab"),
      R("52", "Bee Lab", 512, 180, 78, 145, "lab"), R("48", "Acoustic control", 592, 175, 95, 155, "lab"),
      R("44", "CER", 690, 170, 120, 170, "cer"), R("45b", "XTM", 850, 180, 105, 55, "lab"), R("45a", "ESEM", 850, 240, 105, 70, "lab"),
      R("43", "Server Room", 850, 315, 105, 55, "store"), R("42", "Comms Room", 850, 375, 105, 55, "store"),
      R("53", "Photosynth Exp Suite", 430, 350, 100, 85, "lab"), R("50", "RobotArm Lab", 532, 350, 62, 85, "lab"),
      R("47a", "Insect lab", 618, 350, 85, 62, "lab"), R("46a", "Insect lab", 705, 350, 105, 62, "lab"),
      R("SLB", "South lobby", 240, 440, 140, 80, "core"), R("39", "Interaction study", 385, 440, 372, 75, "lab"),
      R("NLB", "Lift lobby", 760, 440, 90, 80, "core"), R("A1S", "Stairs", 852, 440, 60, 80, "core"),
      R("11", "Delivery lobby", 240, 525, 165, 55, "core"), R("14", "Prep lobby", 410, 525, 345, 62, "core"),
      R("15a", "Anechoic", 455, 527, 50, 40, "lab"), R("16", "Tech", 505, 527, 42, 40, "lab"),
      R("15", "Tech", 600, 527, 42, 40, "lab"), R("15b", "Acoustic", 642, 527, 50, 40, "lab"), R("13", "Behaviour", 692, 527, 60, 40, "lab"),
      R("01", "CER", 760, 525, 185, 130, "cer"), R("07", "Lab wash", 230, 595, 150, 65, "lab"), R("WC", "WCs", 410, 595, 55, 70, "core"),
      R("20", "Store", 470, 595, 28, 65, "store"), R("19", "A&E Spec", 498, 595, 45, 65, "lab"), R("18", "Tech", 543, 595, 45, 65, "lab"),
      R("17", "Tech", 588, 595, 47, 65, "lab"), R("NLC", "North lobby", 638, 600, 52, 62, "core"), R("12", "Workshop", 695, 595, 62, 62, "lab"),
      R("30", "Waste", 162, 665, 45, 115, "store"), R("27", "Cycle store", 230, 665, 75, 25, "store"), R("06", "Showers", 305, 690, 75, 85, "core"),
      R("03", "Stores & Facilities Lab", 400, 690, 125, 85, "lab"), R("03a", "Store", 630, 690, 50, 28, "store"), R("03b", "Chemicals", 630, 720, 50, 45, "store"),
      R("02", "Plant Room", 680, 690, 162, 85, "store"), R("01b", "CER", 845, 690, 95, 40, "cer"),
    ],
    streets: [["Tyndall Avenue", 985, 470, 90], ["St. Michael's Hill", 520, 815, 0]],
  },
  L1: {
    label: "Level 1",
    slabs: SLABS_STD([[75, 65], [330, 72], [600, 110], [990, 150], [995, 300], [990, 405], [580, 410], [270, 400], [245, 365], [85, 338]], [box(180, 580, 765, 195)]),
    rooms: [
      R("Chem", "Chemistry", 88, 75, 125, 185, "lab"), R("138", "Tomography", 213, 80, 107, 180, "lab"), R("135", "Vert Ph", 320, 88, 110, 172, "lab"),
      R("131", "Micro", 430, 100, 150, 200, "lab"), R("129", "Ant Lab", 580, 118, 140, 182, "lab"), R("127", "Neurobiology", 720, 140, 268, 150, "lab"),
      R("140", "N₂ & Argon", 88, 262, 52, 72, "store"), R("140a", "Microscopy", 140, 262, 55, 80, "lab"), R("139", "Wet Lab", 195, 262, 45, 100, "lab"),
      R("137", "Acid Digestion", 240, 262, 55, 110, "lab"), R("136", "Micro-Bio", 295, 262, 50, 115, "lab"), R("SLN", "Lobby", 345, 262, 45, 120, "core"),
      R("134", "Lab-wash", 390, 262, 75, 135, "lab"), R("133", "Human Genetics", 465, 300, 115, 105, "lab"), R("132", "CER", 580, 300, 55, 105, "cer"),
      R("130", "Ded-Ancil", 635, 300, 45, 60, "lab"), R("128", "Sh-Ancil", 680, 300, 55, 60, "lab"), R("128a", "Sh-Ancil", 680, 360, 55, 45, "lab"),
      R("NLN", "North lobby", 735, 300, 50, 105, "core"), R("125", "Vision labs", 785, 290, 203, 115, "lab"),
      ...CORE([R("144", "Pod", 485, 425, 100, 70, "other"), R("143", "Break-out", 585, 425, 70, 70, "other")]),
      ...row(595, 70, 185, [["119", "Office", 45], ["117", "Office", 55], ["120", "Comms", 50, "store"], ["WC", "WCs", 85, "core"], ["111", "Tea room", 50, "other"], ["110", "Break-out", 55, "other"], ["108", "Lobby", 100, "core"]]),
      ...row(595, 70, 785, [["105", "Teaching", 50], ["103", "Office", 50], ["101", "Office", 55]]),
      ...row(690, 80, 185, [["118", "Office", 45], ["116", "Office", 50], ["114", "Office", 55], ["113", "Research office", 140], ["109", "Research office", 160], ["107", "Research office", 145], ["106", "Office", 50], ["104", "Office", 50], ["102", "Office", 60]]),
    ],
    streets: [["Tyndall Avenue", 1020, 470, 90], ["St. Michael's Hill", 560, 805, 0]],
  },
  L2A: {
    label: "Level 2a",
    slabs: SLABS_STD([[100, 72], [330, 85], [620, 140], [1045, 150], [1045, 300], [1010, 415], [430, 420], [300, 395], [128, 385]], [box(180, 580, 765, 195)]),
    rooms: [
      R("244m", "MSC Room", 108, 90, 47, 90, "other"), R("244a", "Molecular Biology", 155, 95, 105, 175, "lab"), R("241", "Molecular Biology", 260, 110, 175, 165, "lab"),
      R("240", "Unallocated", 435, 150, 85, 140, "lab"), R("238", "Evolutionary Genetics", 520, 160, 95, 150, "lab"), R("235", "Inv Ecol", 615, 170, 165, 130, "lab"),
      R("235a", "Inv Ecol", 780, 172, 45, 53, "lab"), R("233", "Microscopy", 780, 225, 45, 75, "lab"), R("232", "Dirty Lab", 825, 170, 55, 130, "lab"),
      R("231", "Fly Lab", 880, 170, 50, 130, "lab"), R("230", "Pathology", 930, 170, 55, 130, "lab"), R("229", "Ded-Ancil", 985, 170, 55, 130, "lab"),
      R("246", "Microbiology & Blood", 130, 275, 95, 105, "lab"), R("245", "Dirty Lab", 225, 280, 50, 92, "lab"), R("243", "Ancil FR/FZ", 275, 280, 50, 98, "lab"),
      R("242", "Ancil Radiation", 325, 280, 80, 100, "lab"), R("239", "Ancil Lab-wash", 430, 300, 75, 112, "lab"), R("237", "Ancil CERs", 530, 310, 135, 105, "cer"),
      R("236", "Microscopy", 670, 320, 60, 50, "lab"), R("236a", "Sh-Ancil DR", 670, 370, 60, 42, "lab"), R("234", "Sh-Ancil FR/FZ", 730, 320, 55, 50, "lab"),
      R("234a", "Sh-Ancil CR", 730, 370, 55, 42, "lab"), R("NLN", "North lobby", 785, 320, 45, 92, "core"), R("228", "Ded-Ancil Bal", 830, 315, 85, 50, "lab"),
      R("226", "Ded-Ancil PE", 830, 365, 85, 35, "lab"), R("227", "Ded-Ancil Ins", 915, 315, 92, 55, "lab"), R("225", "MSC Room", 915, 370, 92, 30, "other"),
      R("C227", "Corridor by 227", 830, 401, 177, 24, "corridor"),
      ...CORE([R("2A49", "Break-out", 530, 425, 65, 70, "other"), R("2A48", "Pod", 620, 425, 90, 70, "other")]),
      ...row(595, 70, 185, [["2A19", "Office", 55], ["2A17", "Office", 50], ["2A20", "Comms", 50, "store"], ["WC", "WCs", 85, "core"], ["2A11", "Tea room", 60, "other"], ["2A10", "Break-out", 75, "other"], ["2A08", "Lobby", 80, "core"]]),
      ...row(595, 70, 840, [["2A05", "Office", 35], ["2A03", "Office", 35], ["2A01", "Office", 35]]),
      ...row(690, 80, 185, [["2A18", "Office", 50], ["2A16", "Office", 50], ["2A14", "Facilities", 55], ["2A13", "Research office", 140], ["2A09", "Research office", 155], ["2A07", "Research office", 150], ["2A06", "Office", 55], ["2A04", "Office", 50], ["2A02", "Office", 50]]),
    ],
    streets: [["Tyndall Avenue", 1065, 480, 90], ["St. Michael's Hill", 560, 805, 0]],
  },
  L3: {
    label: "Level 3",
    slabs: SLABS_STD([[110, 45], [330, 55], [620, 110], [1000, 150], [1005, 300], [995, 395], [450, 400], [300, 352], [125, 345]], [box(230, 575, 148, 180), box(378, 580, 567, 195)]),
    rooms: [
      R("333", "Genomics", 118, 60, 212, 175, "lab"), R("324", "Plant Molecular Developmental Biology", 330, 70, 450, 200, "lab"),
      R("322", "Sh-Ancil", 780, 150, 70, 130, "lab"), R("321", "Plant Pathology", 850, 150, 150, 130, "lab"),
      R("333c", "Genomics Ded-Ancil", 130, 240, 150, 100, "lab"), R("332", "Sh-Ancil FR/FZ", 280, 270, 60, 75, "lab"), R("331", "Sh-Ancil RI", 340, 275, 50, 70, "lab"),
      R("SLN", "South lobby", 390, 290, 55, 85, "core"), R("330", "Sh-Ancil Lab-wash", 445, 285, 55, 95, "lab"), R("329", "Microscopy 2", 500, 285, 60, 45, "lab"),
      R("327", "Microscopy 1", 500, 330, 60, 50, "lab"), R("328", "Microscopy 4", 560, 285, 62, 55, "lab"), R("326", "Microscopy 3", 560, 340, 62, 50, "lab"),
      R("325", "PMD Ded-Ancil CERs", 625, 285, 110, 105, "cer"), R("323", "Sh-Ancil FR/FZ", 735, 285, 50, 60, "lab"), R("323a", "PMD CR", 735, 345, 50, 45, "lab"),
      R("NLN", "North lobby", 785, 290, 50, 100, "core"), R("321c", "Incubators", 835, 285, 55, 100, "lab"), R("321b", "Sh-Ancil FR/FZ", 890, 285, 55, 100, "lab"),
      R("321a", "CERs", 945, 285, 55, 100, "cer"),
      ...CORE([R("336", "Break-out", 530, 425, 65, 70, "other"), R("335", "Pod", 620, 425, 90, 70, "other")]),
      R("T", "Terrace", 238, 583, 132, 164, "other"),
      ...row(595, 70, 385, [["WC", "WCs", 90, "core"], ["312", "Tea room", 95, "other"], ["311", "Break-out", 70, "other"]]),
      ...row(595, 70, 820, [["305", "Office", 40], ["303", "Office", 40], ["301", "Office", 40]]),
      ...row(690, 80, 385, [["316", "Office", 45], ["315", "Office", 45], ["314", "Office", 55], ["310", "Research office", 150], ["308", "Research office", 95], ["307", "Office", 55], ["306", "Office", 45], ["304", "Office", 45], ["302", "Office", 25]]),
    ],
    streets: [["Tyndall Avenue", 1030, 470, 90], ["St. Michael's Hill", 590, 805, 0]],
  },
};
export const PLAN_KEYS = ["LG", "L1", "L2A", "L3"];
export const PLAN_LABEL = { LG: "LG", L1: "Level 1", L2A: "Level 2a", L3: "Level 3" };
const NOT_DROPPABLE = new Set(["core"]);
export const isDroppable = (room) => !!room && !NOT_DROPPABLE.has(room.k);

for (const f of Object.values(PLANS)) {
  const xs = [], ys = [];
  f.slabs.flat().forEach(([x, y]) => { xs.push(x); ys.push(y); });
  f.rooms.forEach((r) => { xs.push(r.x, r.x + r.w); ys.push(r.y, r.y + r.h); });
  f.streets.forEach(([, x, y]) => { xs.push(x + 14); ys.push(y + 10); });
  f.vb = [Math.min(...xs) - 12, Math.min(...ys) - 12, Math.max(...xs) - Math.min(...xs) + 24, Math.max(...ys) - Math.min(...ys) + 24];
  f.byCode = Object.fromEntries(f.rooms.map((r) => [r.code, r]));
}

/* The droppable room at plan point (x, y), if any. */
export function roomAt(planKey, x, y) {
  return PLANS[planKey].rooms.find((r) => isDroppable(r) && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) || null;
}

/* Unit chips inside a room: a grid below the room's label. Chips are as wide
   as the longest unit ID needs. `fits` is false when they don't all fit
   (the map then shows one "N units" badge instead), and `compact` that they
   needed the room name's line too (the map then shows just the code). */
export const CHIP_H = 17;
const GAP = 3;
export function chipWidth(ids) {
  return Math.max(30, Math.ceil(Math.max(0, ...ids.map((id) => String(id).length)) * 5.6 + 8));
}
export function chipLayout(room, n, w, h = CHIP_H) {
  const cols = Math.max(0, Math.floor((room.w - 8 + GAP) / (w + GAP)));
  const tops = room.h >= 50 ? [26, 15] : [4];
  for (const top of tops) {
    const rows = Math.max(0, Math.floor((room.h - top - 3 + GAP) / (h + GAP)));
    if (n <= cols * rows) {
      const positions = Array.from({ length: n }, (_, i) => ({ x: room.x + 4 + (i % cols) * (w + GAP), y: room.y + top + Math.floor(i / cols) * (h + GAP) }));
      return { fits: true, compact: top !== tops[0], positions };
    }
  }
  return { fits: false, compact: false, positions: [] };
}

/* A name for a new managed room created by dropping a unit on a map room
   that no room in the list is linked to yet ("Room LG.44", "Room 132",
   "Corridor by 227"). */
export function defaultRoomName(planKey, room) {
  if (!/^\d/.test(room.code)) return room.name;
  return `Room ${planKey === "LG" ? "LG." : ""}${room.code}`;
}

/* "237 Ancil CERs", "Corridor by 227" - with `name` in place of the plan's
   own name when the room's been renamed on the map. An empty name (renamed
   to nothing) leaves just the code: "237". */
export function areaTitle(room, name) {
  const n = (name ?? room.name).trim();
  if (!n) return room.code;
  return /^\d/.test(room.code) ? `${room.code} ${n}` : n;
}

/* Units are drawn as squares UNIT_SIZE plan units across, centred on their
   spot (units.map_x / map_y). */
export const UNIT_SIZE = 10;
const EDGE = 2;

/* A spot for a unit's centre, kept inside `room`. */
export function clampToRoom(room, x, y, size = UNIT_SIZE) {
  const m = size / 2 + EDGE;
  const cx = room.w <= 2 * m ? room.x + room.w / 2 : Math.min(room.x + room.w - m, Math.max(room.x + m, x));
  const cy = room.h <= 2 * m ? room.y + room.h / 2 : Math.min(room.y + room.h - m, Math.max(room.y + m, y));
  return { x: Math.round(cx * 10) / 10, y: Math.round(cy * 10) / 10 };
}
/* Whether a saved spot still lies inside `room` (it may not after the unit's
   room was changed somewhere else). */
export function spotInRoom(room, x, y) {
  return x != null && y != null && x >= room.x && x <= room.x + room.w && y >= room.y && y <= room.y + room.h;
}
/* Centres for `n` units without a saved spot: a grid under the room's
   label, smaller squares if needed. Null when even those don't fit. */
export function unitGrid(room, n) {
  for (const size of [UNIT_SIZE, 7, 5]) {
    const { fits, compact, positions } = chipLayout(room, n, size, size);
    if (fits) return { size, compact, centres: positions.map((p) => ({ x: p.x + size / 2, y: p.y + size / 2 })) };
  }
  return null;
}

/* Zoom: a view is { x, y, w, h } in plan units, or null for the whole plan.
   zoomView scales by `factor` keeping plan point (px, py) where it is. */
export const MAX_ZOOM = 8;
export function clampView(vb, v) {
  if (!v || v.w >= vb[2] - 0.01) return null;
  return { w: v.w, h: v.h, x: Math.min(vb[0] + vb[2] - v.w, Math.max(vb[0], v.x)), y: Math.min(vb[1] + vb[3] - v.h, Math.max(vb[1], v.y)) };
}
export function zoomView(vb, view, factor, px, py) {
  const v = view || { x: vb[0], y: vb[1], w: vb[2], h: vb[3] };
  const k = Math.min(MAX_ZOOM, Math.max(1, (vb[2] / v.w) * factor));
  const w = vb[2] / k, h = vb[3] / k;
  return clampView(vb, { x: px - (px - v.x) * (w / v.w), y: py - (py - v.y) * (h / v.h), w, h });
}
/* A view fitting a box (plan units), at most `maxZoom`, same shape as the plan. */
export function viewAround(vb, box, maxZoom = 3) {
  const k = Math.min(maxZoom, vb[2] / box.w, vb[3] / box.h);
  if (k <= 1.05) return null;
  const w = vb[2] / k, h = vb[3] / k;
  return clampView(vb, { x: box.x + box.w / 2 - w / 2, y: box.y + box.h / 2 - h / 2, w, h });
}
