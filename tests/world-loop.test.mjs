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
