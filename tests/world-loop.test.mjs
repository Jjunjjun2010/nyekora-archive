import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

globalThis.window = globalThis;
require(path.join(root, "village", "village-world.js"));
const WORLD = globalThis.NyekoraVillageWorld;
const Loop = require(path.join(root, "village", "world-loop.js"));

test("P3-2 Tier 1: resources are deterministic from world minute and never negative", () => {
  const first = Loop.deriveResources(6 * 60, WORLD.schedules);
  const second = Loop.deriveResources(6 * 60, WORLD.schedules);
  assert.deepEqual(first, second);
  assert.deepEqual(first, Loop.INITIAL_STOCK);

  // Mid-day production is greater than at 06:00.
  const noon = Loop.deriveResources(12 * 60, WORLD.schedules);
  assert.ok(noon.grain > first.grain);
  assert.ok(noon.fish > first.fish);

  // A full day later continues to accumulate deterministically.
  const nextDay = Loop.deriveResources(1440 + 12 * 60, WORLD.schedules);
  assert.ok(nextDay.grain >= noon.grain);
  assert.ok(nextDay.fish >= noon.fish);
  Loop.RESOURCE_IDS.forEach((id) => assert.ok(nextDay[id] >= 0));
  assert.equal(typeof Loop.formatResources(nextDay), "string");
});

test("P3-2 Tier 1: custom rules apply once per schedule occurrence and clamp at 0", () => {
  const schedules = { a: [{ id: "work", start: 9 * 60, end: 12 * 60 }] };
  const rules = { work: { grain: 2, wood: -10 } };
  const before = Loop.deriveResources(8 * 60, schedules, rules);
  assert.equal(before.grain, Loop.INITIAL_STOCK.grain);
  assert.equal(before.wood, Loop.INITIAL_STOCK.wood);

  const after = Loop.deriveResources(10 * 60, schedules, rules);
  assert.equal(after.grain, Loop.INITIAL_STOCK.grain + 2);
  assert.equal(after.wood, 0);

  const nextDay = Loop.deriveResources(1440 + 10 * 60, schedules, rules);
  assert.equal(nextDay.grain, Loop.INITIAL_STOCK.grain + 4);
});

test("P3-2 Tier 2: every schedule destination in WORLD resolves with entrance/bounds offsets", () => {
  Object.keys(WORLD.schedules).forEach((npcId) => {
    WORLD.schedules[npcId].forEach((entry) => {
      const res = Loop.validateDestination(entry.destination, WORLD);
      assert.equal(res.ok, true, `${npcId}/${entry.destination} must be known`);
      assert.ok(Number.isFinite(res.x) && Number.isFinite(res.y));
      assert.ok(res.x >= 20 && res.x <= WORLD.stage.width - 58);
      assert.ok(res.y >= 20 && res.y <= WORLD.stage.height - 82);
    });
  });

  // Houses use their explicit door coordinate.
  const home = Loop.validateDestination("house-northridge", WORLD);
  assert.equal(home.x, WORLD.houses.find((h) => h.id === "house-northridge").door.x);
  assert.equal(home.y, WORLD.houses.find((h) => h.id === "house-northridge").door.y);

  // Unknown destinations are rejected (caller skips rather than guessing).
  const bad = Loop.validateDestination("nowhere", WORLD);
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, "unknown-destination");
});

test("P3-2 Tier 2: entrance offset pushes points out of building footprints", () => {
  const world = {
    stage: { width: 1000, height: 800 },
    buildings: [{ id: "b1", x: 400, y: 300, w: 100, h: 100 }],
    houses: [],
    places: { b1: { id: "b1", label: " Building ", x: 450, y: 350 } }
  };
  const res = Loop.validateDestination("b1", world);
  assert.equal(res.ok, true);
  assert.equal(res.entranceOffset, true);
  assert.ok(res.y > 400 || res.x < 388 || res.x > 512 || res.y < 284);
});

function segmentsClear(route) {
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1];
    const b = route[i];
    const steps = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      if (!Loop.isWalkablePoint(p, WORLD)) return false;
    }
  }
  return true;
}

test("P3-2 Tier 3: every place pair routes without falling back and stays walkable", () => {
  const ids = Object.keys(WORLD.places);
  for (const fromId of ids) {
    for (const toId of ids) {
      if (fromId === toId) continue;
      const from = Loop.validateDestination(fromId, WORLD);
      const to = Loop.validateDestination(toId, WORLD);
      const route = Loop.routePath(from, to, WORLD);
      const last = route[route.length - 1];
      assert.ok(last, `${fromId}->${toId} route exists`);
      assert.ok(Math.abs(last.x - to.x) < 0.001 && Math.abs(last.y - to.y) < 0.001,
        `${fromId}->${toId} ends at goal`);
      if (Math.hypot(from.x - to.x, from.y - to.y) > 1) {
        assert.ok(route.length > 1, `${fromId}->${toId} is not a direct fallback`);
      }
      assert.equal(segmentsClear(route), true, `${fromId}->${toId} avoids blocked cells`);
    }
  }
});

test("P3-2 Tier 3: routing is deterministic and start==goal is a single point", () => {
  const from = Loop.validateDestination("house-northridge", WORLD);
  const to = Loop.validateDestination("field-north", WORLD);
  assert.deepEqual(Loop.routePath(from, to, WORLD), Loop.routePath(from, to, WORLD));
  assert.deepEqual(Loop.routePath(from, from, WORLD), [{ x: from.x, y: from.y }]);
});

test("P3-2 Tier 3: shared destinations get distinct walkable arrival slots", () => {
  const npcIds = WORLD.npcs.map((n) => n.id);
  for (const destId of Object.keys(WORLD.places)) {
    const assignments = npcIds.map((npcId) => ({ npcId, destinationId: destId }));
    const first = Loop.assignArrivalSlots(assignments, WORLD);
    const second = Loop.assignArrivalSlots(assignments, WORLD);
    assert.deepEqual(first, second, `${destId} slots are deterministic`);

    const points = Object.values(first);
    for (const p of points) {
      assert.equal(p.ok, true, `${p.npcId}@${destId} resolves`);
      assert.equal(Loop.isWalkablePoint(p, WORLD), true, `${p.npcId}@${destId} is walkable`);
    }
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        assert.ok(Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y) >= Loop.SLOT_MIN_GAP - 0.001,
          `${points[i].npcId}/${points[j].npcId}@${destId} do not overlap`);
      }
    }
  }
});
