/* village/world-loop.js
 * P3-2 (Tier 1~2): deterministic resource loop + destination/entrance validation.
 *
 * - Pure functions over data read from village-world.js. No Canon or NPC data mutation.
 * - No timers, no network, no randomness: same inputs always produce the same outputs,
 *   so every window/refresh sees the same world state (paired with the P3-1 world clock).
 * - Works in browser (window.NyekoraVillageLoop) and Node tests (module.exports).
 *
 * Values are system placeholders for the Phase 3 loop, not Canon lore or official economy.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.NyekoraVillageLoop = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DAY_MINUTES = 1440;
  var RESOURCES = [
    { id: "grain", label: "곡식", icon: "🌾" },
    { id: "fish", label: "물고기", icon: "🐟" },
    { id: "wood", label: "목재", icon: "🪵" },
    { id: "ore", label: "광석", icon: "🪨" }
  ];
  var RESOURCE_IDS = RESOURCES.map(function (r) { return r.id; });
  var INITIAL_STOCK = { grain: 3, fish: 2, wood: 4, ore: 1 };
  var RESOURCE_CAP = 999;
  var MAX_SIM_DAYS = 3650;

  /* Deterministic per-schedule production/consumption rules (system placeholders).
     Keyed by schedule id in village-world.js; unknown schedules yield nothing. */
  var SCHEDULE_YIELDS = {
    kalor_morning_leave:     { grain: 1 },
    kalor_day_farming:       { grain: 2 },
    kalor_evening_home:      { wood: 1 },
    yarima_morning_net:      { wood: 1 },
    yarima_day_fishing:      { fish: 2 },
    yarima_afternoon_fixing: { fish: 1 },
    niluna_morning_open:     { grain: 1, wood: -1 },
    niluna_day_selling:      { grain: -1, fish: -1 },
    niluna_afternoon_plaza:  { grain: -1 },
    ruwata_early_morning_warmup: { wood: 1 },
    ruwata_day_deep_work:    { wood: -1, ore: 1 },
    ruwata_afternoon_social: { fish: -1 },
    ruwata_evening_cleanup:  { wood: 1, ore: -1 }
  };

  // Entrance padding around building footprints + stage margin for NPC stand points.
  var PAD_X = 12;
  var PAD_Y = 16;
  var STAGE_MARGIN_X = 20;
  var STAGE_MARGIN_Y = 20;
  var NPC_BOX_W = 58;
  var NPC_BOX_H = 82;

  function num(v, fallback) {
    v = Number(v);
    return Number.isFinite(v) ? v : fallback;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function inRect(x, y, r) {
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  function dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  /* ---------- Tier 1: deterministic resource loop ---------- */

  function deriveResources(absoluteMinute, schedules, rules) {
    var total = Math.max(0, Math.floor(num(absoluteMinute, 0)));
    var table = rules || SCHEDULE_YIELDS;
    var list = schedules || {};
    var npcIds = Object.keys(list).sort();
    var stock = {};
    RESOURCE_IDS.forEach(function (id) { stock[id] = INITIAL_STOCK[id]; });

    var totalDays = Math.floor(total / DAY_MINUTES);
    var currentMinute = total % DAY_MINUTES;
    var lastDay = Math.min(totalDays, MAX_SIM_DAYS);

    for (var day = 0; day <= lastDay; day += 1) {
      for (var n = 0; n < npcIds.length; n += 1) {
        var entries = list[npcIds[n]] || [];
        for (var i = 0; i < entries.length; i += 1) {
          var entry = entries[i];
          if (!entry || !entry.id) continue;
          if (day === totalDays && num(entry.start, 0) > currentMinute) continue;
          var delta = table[entry.id];
          if (!delta) continue;
          for (var r = 0; r < RESOURCE_IDS.length; r += 1) {
            var rid = RESOURCE_IDS[r];
            var d = num(delta[rid], 0);
            if (!d) continue;
            stock[rid] = clamp(stock[rid] + d, 0, RESOURCE_CAP);
          }
        }
      }
    }
    return stock;
  }

  function formatResources(stock) {
    return RESOURCES.map(function (r) {
      return r.icon + " " + r.label + " " + Math.max(0, Math.floor(num(stock && stock[r.id], 0)));
    }).join(" · ");
  }

  /* ---------- Tier 2: destination validation + entrance offsets ---------- */

  function getStage(world) {
    return {
      width: num(world && world.stage && world.stage.width, 1280),
      height: num(world && world.stage && world.stage.height, 800)
    };
  }

  function getStructureRects(world) {
    var rects = [];
    ["buildings", "houses"].forEach(function (key) {
      ((world && world[key]) || []).forEach(function (b) {
        if (typeof b.x !== "number" || typeof b.y !== "number" ||
            typeof b.w !== "number" || typeof b.h !== "number") return;
        rects.push({ id: b.id, x: b.x - PAD_X, y: b.y - PAD_Y, w: b.w + PAD_X * 2, h: b.h + PAD_Y * 2 });
      });
    });
    return rects;
  }

  // Push a point out of building/house footprints to the nearest entrance side.
  function nudgeOutOfStructures(x, y, world) {
    var rects = getStructureRects(world);
    for (var i = 0; i < rects.length; i += 1) {
      var r = rects[i];
      if (!inRect(x, y, r)) continue;
      var candidates = [
        { x: x, y: r.y + r.h + 8 },                 // front (south) doorway
        { x: x, y: r.y - 8 },                       // back
        { x: r.x - 8, y: y },                       // left
        { x: r.x + r.w + 8, y: y }                  // right
      ];
      var best = candidates[0];
      for (var c = 1; c < candidates.length; c += 1) {
        if (dist({ x: x, y: y }, candidates[c]) < dist({ x: x, y: y }, best)) best = candidates[c];
      }
      x = best.x;
      y = best.y;
    }
    return { x: x, y: y };
  }

  function validateDestination(destinationId, world) {
    var place = world && world.places && world.places[destinationId];
    if (!place) {
      return { ok: false, destinationId: destinationId, reason: "unknown-destination" };
    }
    var originalX = num(place.x, 0);
    var originalY = num(place.y, 0);
    var x = originalX;
    var y = originalY;
    var isDoor = false;

    ((world && world.houses) || []).forEach(function (house) {
      if (house.id === destinationId && house.door) {
        x = num(house.door.x, x);
        y = num(house.door.y, y);
        isDoor = true;
      }
    });
    if (!isDoor) {
      var nudged = nudgeOutOfStructures(x, y, world);
      x = nudged.x;
      y = nudged.y;
    }

    var stage = getStage(world);
    x = clamp(x, STAGE_MARGIN_X, Math.max(STAGE_MARGIN_X, stage.width - NPC_BOX_W));
    y = clamp(y, STAGE_MARGIN_Y, Math.max(STAGE_MARGIN_Y, stage.height - NPC_BOX_H));

    return {
      ok: true,
      destinationId: destinationId,
      label: place.label || destinationId,
      x: x,
      y: y,
      entranceOffset: !isDoor && (x !== originalX || y !== originalY)
    };
  }

  return {
    DAY_MINUTES: DAY_MINUTES,
    RESOURCES: RESOURCES,
    RESOURCE_IDS: RESOURCE_IDS,
    INITIAL_STOCK: INITIAL_STOCK,
    SCHEDULE_YIELDS: SCHEDULE_YIELDS,
    deriveResources: deriveResources,
    formatResources: formatResources,
    validateDestination: validateDestination,
    resolveStandPoint: validateDestination
  };
});
