import { describe, expect, it } from "vitest";
import { PLANS, PLAN_KEYS, chipLayout, chipWidth, defaultRoomName, isDroppable, roomAt } from "./floorPlans";

describe("floor plans", () => {
  it("has the four plans the floors.map_plan check allows", () => {
    expect(PLAN_KEYS).toEqual(["LG", "L1", "L2A", "L3"]);
    for (const k of PLAN_KEYS) expect(PLANS[k].rooms.length).toBeGreaterThan(10);
  });

  it("gives every room a unique code on its plan", () => {
    for (const k of PLAN_KEYS) {
      const codes = PLANS[k].rooms.map((r) => r.code);
      expect(new Set(codes).size).toBe(codes.length);
    }
  });

  it("has every room the migration links today's rooms to, as a droppable room", () => {
    const linked = { LG: ["01", "03", "07", "50", "46a", "47a", "44"], L1: ["132"], L2A: ["C227", "227", "237"], L3: ["323", "332", "325", "321a"] };
    for (const [k, codes] of Object.entries(linked)) {
      for (const c of codes) expect(isDroppable(PLANS[k].byCode[c]), `${k} ${c}`).toBe(true);
    }
  });

  it("finds the droppable room under a point, never a lift or stair", () => {
    const r = PLANS.L2A.byCode["237"];
    expect(roomAt("L2A", r.x + 5, r.y + 5).code).toBe("237");
    const lift = PLANS.L1.rooms.find((x) => x.k === "core");
    expect(roomAt("L1", lift.x + lift.w / 2, lift.y + lift.h / 2)).toBeNull();
  });
});

describe("chipLayout", () => {
  it("lays chips out inside the room", () => {
    const room = PLANS.L2A.byCode["237"];
    const w = chipWidth(["GC-01", "GC-02", "GC-03"]);
    const { fits, positions } = chipLayout(room, 6, w);
    expect(fits).toBe(true);
    for (const p of positions) {
      expect(p.x).toBeGreaterThanOrEqual(room.x);
      expect(p.x + w).toBeLessThanOrEqual(room.x + room.w);
      expect(p.y).toBeGreaterThanOrEqual(room.y);
      expect(p.y + 17).toBeLessThanOrEqual(room.y + room.h);
    }
  });

  it("says when the units don't fit", () => {
    expect(chipLayout(PLANS.LG.byCode["47a"], 24, chipWidth(["GC-041"])).fits).toBe(false);
  });

  it("sizes chips for the longest ID", () => {
    expect(chipWidth(["GC-1"])).toBeLessThan(chipWidth(["TEST-GC-01"]));
  });
});

describe("defaultRoomName", () => {
  it("names new rooms like the existing ones", () => {
    expect(defaultRoomName("LG", PLANS.LG.byCode["44"])).toBe("Room LG.44");
    expect(defaultRoomName("L1", PLANS.L1.byCode["132"])).toBe("Room 132");
    expect(defaultRoomName("L2A", PLANS.L2A.byCode["C227"])).toBe("Corridor by 227");
  });
});
