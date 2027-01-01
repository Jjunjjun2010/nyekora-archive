/* village/world-loop.js
 * P3-2 (Tier 1~3): deterministic resource loop + destination validation + routing.
 *
 * - Pure functions over data read from village-world.js. No Canon or NPC data mutation.
 * - No timers, no network, no randomness: same inputs always produce the same outputs,
 *   so every window/refresh sees the same world state (paired with the P3-1 world clock).
 * - Tier 1: schedule-derived resources. Tier 2: destination/entrance validation.
 *   Tier 3: grid A* waypoint routing + arrival-slot collision avoidance.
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

  // Tier 3 routing grid + arrival slot spacing.
  var CELL = 32;
  var SLOT_MIN_GAP = 34;
  var SLOT_RADII = [48, 84, 120];
  var MAX_SEARCH_RINGS = 8;

  // Conservative collision hints for path-based terrain (village-world.js holds the visuals).
  // Kept slightly inside the drawn silhouettes so walkways and house doors stay reachable.
  var TERRAIN_APPROX = {
    "mountain-range-north": { x: -60, y: -40, w: 1400, h: 132 },
    "hill-west": { x: -40, y: 316, w: 286, h: 244 },
    "hill-east": { x: 1042, y: 248, w: 300, h: 322 },
    "river-test": { x: -60, y: 636, w: 1400, h: 180 },
    "wetland-test": { x: 560, y: 590, w: 330, h: 85 }
  };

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
          // Production accrues after entering a schedule (strict > start), so the
          // 06:00 world start reports the initial stock rather than instant yields.
          if (day === totalDays && num(entry.start, 0) >= currentMinute) continue;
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

  function getTerrainRects(world) {
    var rects = [];
    var features = (world && world.terrain && world.terrain.features) || [];
    features.forEach(function (f) {
      if (!f) return;
      if (f.walkable === false && typeof f.x === "number" && typeof f.y === "number" &&
          typeof f.w === "number" && typeof f.h === "number") {
        rects.push({ id: f.id, x: f.x - 8, y: f.y - 8, w: f.w + 16, h: f.h + 16 });
      }
      if (f.id && TERRAIN_APPROX[f.id]) {
        var approx = TERRAIN_APPROX[f.id];
        rects.push({ id: f.id, x: approx.x, y: approx.y, w: approx.w, h: approx.h });
      }
    });
    return rects;
  }

  function pointHitsRects(x, y, rects) {
    for (var i = 0; i < rects.length; i += 1) {
      if (inRect(x, y, rects[i])) return true;
    }
    return false;
  }

  // Push a point out of building/house footprints to the nearest usable entrance side.
  // Priority: front (south) → back (north) → left → right; keep the original when
  // every candidate is itself blocked (e.g. door wedged between a building and a hill).
  function nudgeOutOfStructures(x, y, world) {
    var structures = getStructureRects(world);
    var terrain = getTerrainRects(world);
    var stage = getStage(world);
    var ox = x;
    var oy = y;

    for (var i = 0; i < structures.length; i += 1) {
      var r = structures[i];
      if (!inRect(x, y, r)) continue;

      var candidates = [
        { x: x, y: r.y + r.h + 8 },                 // front (south) doorway
        { x: x, y: r.y - 8 },                       // back
        { x: r.x - 8, y: y },                       // left
        { x: r.x + r.w + 8, y: y }                  // right
      ];

      var chosen = null;
      for (var c = 0; c < candidates.length; c += 1) {
        var p = {
          x: clamp(candidates[c].x, STAGE_MARGIN_X, Math.max(STAGE_MARGIN_X, stage.width - NPC_BOX_W)),
          y: clamp(candidates[c].y, STAGE_MARGIN_Y, Math.max(STAGE_MARGIN_Y, stage.height - NPC_BOX_H))
        };
        if (pointHitsRects(p.x, p.y, structures)) continue;
        if (pointHitsRects(p.x, p.y, terrain)) continue;
        chosen = p;
        break;
      }

      if (!chosen) return { x: ox, y: oy };
      x = chosen.x;
      y = chosen.y;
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

  /* ---------- Tier 3: grid routing + arrival-slot collision avoidance ---------- */

  function getObstacles(world) {
    return getStructureRects(world).concat(getTerrainRects(world));
  }

  var gridCache = null;

  function buildGrid(world) {
    if (gridCache && gridCache.world === world) return gridCache;
    var stage = getStage(world);
    var cols = Math.ceil(stage.width / CELL);
    var rows = Math.ceil(stage.height / CELL);
    var blocked = new Uint8Array(cols * rows);
    var obstacles = getObstacles(world);
    var carves = [];

    // Carve around the resolved stand points (post entrance offset) so every
    // destination cell is reachable even when the raw marker sits in a footprint.
    Object.keys((world && world.places) || {}).forEach(function (id) {
      var p = validateDestination(id, world);
      carves.push({ x: p.ok ? p.x : num(world.places[id].x, 0), y: p.ok ? p.y : num(world.places[id].y, 0), r: 26 });
    });
    ((world && world.houses) || []).forEach(function (h) {
      if (h.door) carves.push({ x: num(h.door.x, 0), y: num(h.door.y, 0), r: 26 });
    });
    ((world && world.npcs) || []).forEach(function (n) {
      carves.push({ x: num(n.x, 0), y: num(n.y, 0), r: 18 });
    });

    for (var r = 0; r < rows; r += 1) {
      for (var c = 0; c < cols; c += 1) {
        var px = c * CELL + CELL / 2;
        var py = r * CELL + CELL / 2;
        var isBlocked = px < STAGE_MARGIN_X || py < STAGE_MARGIN_Y ||
                        px > stage.width - STAGE_MARGIN_X || py > stage.height - STAGE_MARGIN_Y;
        for (var o = 0; !isBlocked && o < obstacles.length; o += 1) {
          if (inRect(px, py, obstacles[o])) isBlocked = true;
        }
        for (var k = 0; isBlocked && k < carves.length; k += 1) {
          if (Math.hypot(px - carves[k].x, py - carves[k].y) <= carves[k].r) isBlocked = false;
        }
        blocked[r * cols + c] = isBlocked ? 1 : 0;
      }
    }
    gridCache = { world: world, stage: stage, cols: cols, rows: rows, blocked: blocked };
    return gridCache;
  }

  function cellOf(grid, p) {
    var c = clamp(Math.floor(p.x / CELL), 0, grid.cols - 1);
    var r = clamp(Math.floor(p.y / CELL), 0, grid.rows - 1);
    return { c: c, r: r, index: r * grid.cols + c };
  }

  function isWalkableCell(grid, c, r) {
    if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return false;
    return grid.blocked[r * grid.cols + c] === 0;
  }

  function isWalkablePoint(point, world) {
    var grid = buildGrid(world);
    var cell = cellOf(grid, point);
    return isWalkableCell(grid, cell.c, cell.r);
  }

  function nearestWalkableCell(grid, p) {
    var start = cellOf(grid, p);
    if (isWalkableCell(grid, start.c, start.r)) return start;
    for (var radius = 1; radius <= MAX_SEARCH_RINGS; radius += 1) {
      for (var dr = -radius; dr <= radius; dr += 1) {
        for (var dc = -radius; dc <= radius; dc += 1) {
          if (Math.abs(dr) !== radius && Math.abs(dc) !== radius) continue;
          var c = start.c + dc;
          var r = start.r + dr;
          if (isWalkableCell(grid, c, r)) return { c: c, r: r, index: r * grid.cols + c };
        }
      }
    }
    return null;
  }

  var DIRS = [
    { dc: 1, dr: 0, cost: 10 },
    { dc: -1, dr: 0, cost: 10 },
    { dc: 0, dr: 1, cost: 10 },
    { dc: 0, dr: -1, cost: 10 },
    { dc: 1, dr: 1, cost: 14 },
    { dc: 1, dr: -1, cost: 14 },
    { dc: -1, dr: 1, cost: 14 },
    { dc: -1, dr: -1, cost: 14 }
  ];

  function heuristic(a, b) {
    var dc = Math.abs(a.c - b.c);
    var dr = Math.abs(a.r - b.r);
    return 10 * Math.max(dc, dr) + 4 * Math.min(dc, dr);
  }

  function findCellPath(grid, start, goal) {
    var size = grid.cols * grid.rows;
    var gScore = new Array(size).fill(Infinity);
    var fScore = new Array(size).fill(Infinity);
    var cameFrom = new Array(size).fill(-1);
    var closed = new Uint8Array(size);
    var open = [start.index];
    gScore[start.index] = 0;
    fScore[start.index] = heuristic(start, goal);

    while (open.length) {
      // Deterministic pick: lowest f, then lowest g, then lowest index.
      var bestPos = 0;
      for (var i = 1; i < open.length; i += 1) {
        var a = open[i];
        var b = open[bestPos];
        if (fScore[a] < fScore[b] ||
            (fScore[a] === fScore[b] && (gScore[a] < gScore[b] ||
            (gScore[a] === gScore[b] && a < b)))) {
          bestPos = i;
        }
      }
      var currentIdx = open.splice(bestPos, 1)[0];
      if (currentIdx === goal.index) {
        var out = [];
        var cur = currentIdx;
        while (cur !== -1) {
          out.push({ c: cur % grid.cols, r: Math.floor(cur / grid.cols) });
          cur = cameFrom[cur];
        }
        return out.reverse();
      }
      closed[currentIdx] = 1;
      var cc = currentIdx % grid.cols;
      var cr = Math.floor(currentIdx / grid.cols);

      for (var d = 0; d < DIRS.length; d += 1) {
        var dir = DIRS[d];
        var nc = cc + dir.dc;
        var nr = cr + dir.dr;
        if (!isWalkableCell(grid, nc, nr)) continue;
        // No corner cutting on diagonals.
        if (dir.dc && dir.dr &&
            (!isWalkableCell(grid, cc + dir.dc, cr) || !isWalkableCell(grid, cc, cr + dir.dr))) continue;
        var nIdx = nr * grid.cols + nc;
        if (closed[nIdx]) continue;
        var tentative = gScore[currentIdx] + dir.cost;
        if (tentative < gScore[nIdx]) {
          cameFrom[nIdx] = currentIdx;
          gScore[nIdx] = tentative;
          fScore[nIdx] = tentative + heuristic({ c: nc, r: nr }, goal);
          if (open.indexOf(nIdx) === -1) open.push(nIdx);
        }
      }
    }
    return null;
  }

  // Supercover cell traversal: true only when every grid cell the segment touches is walkable.
  // Sparse point sampling can clip blocked cell corners, which shows up as NPCs cutting
  // through building corners during the CSS transition.
  function gridLineClear(grid, a, b) {
    var x0 = a.x;
    var y0 = a.y;
    var x1 = b.x;
    var y1 = b.y;
    var c = clamp(Math.floor(x0 / CELL), 0, grid.cols - 1);
    var r = clamp(Math.floor(y0 / CELL), 0, grid.rows - 1);
    var c1 = clamp(Math.floor(x1 / CELL), 0, grid.cols - 1);
    var r1 = clamp(Math.floor(y1 / CELL), 0, grid.rows - 1);
    var dx = x1 - x0;
    var dy = y1 - y0;
    var stepC = dx > 0 ? 1 : (dx < 0 ? -1 : 0);
    var stepR = dy > 0 ? 1 : (dy < 0 ? -1 : 0);
    var tMaxX = stepC === 0 ? Infinity : (((stepC > 0 ? (c + 1) * CELL : c * CELL) - x0) / dx);
    var tMaxY = stepR === 0 ? Infinity : (((stepR > 0 ? (r + 1) * CELL : r * CELL) - y0) / dy);
    var tDeltaX = stepC === 0 ? Infinity : Math.abs(CELL / dx);
    var tDeltaY = stepR === 0 ? Infinity : Math.abs(CELL / dy);

    for (var guard = 0; guard < 4096; guard += 1) {
      if (!isWalkableCell(grid, c, r)) return false;
      if (c === c1 && r === r1) return true;
      if (tMaxX < tMaxY) {
        c += stepC;
        tMaxX += tDeltaX;
      } else if (tMaxY < tMaxX) {
        r += stepR;
        tMaxY += tDeltaY;
      } else {
        // Exact corner crossing: both side cells must also be walkable.
        if (!isWalkableCell(grid, c + stepC, r) || !isWalkableCell(grid, c, r + stepR)) return false;
        c += stepC;
        r += stepR;
        tMaxX += tDeltaX;
        tMaxY += tDeltaY;
      }
    }
    return false;
  }

  function simplifyPath(grid, points) {
    if (points.length <= 2) return points;
    var out = [points[0]];
    var anchor = 0;
    while (anchor < points.length - 1) {
      var next = points.length - 1;
      while (next > anchor + 1 && !gridLineClear(grid, points[anchor], points[next])) {
        next -= 1;
      }
      // The raw chain is cell-adjacent, apart from the exact start/goal endpoints.
      out.push(points[next]);
      anchor = next;
    }
    return out;
  }

  function routePath(start, goal, world) {
    var from = { x: num(start && start.x, 0), y: num(start && start.y, 0) };
    var to = { x: num(goal && goal.x, 0), y: num(goal && goal.y, 0) };
    if (dist(from, to) < 1) return [to];

    var grid = buildGrid(world);
    var startCell = nearestWalkableCell(grid, from);
    var goalCell = nearestWalkableCell(grid, to);
    // Graceful fallback: no valid grid route → direct movement, never throw.
    if (!startCell || !goalCell) return [to];

    var cells = findCellPath(grid, startCell, goalCell);
    if (!cells || !cells.length) return [to];

    var raw = [from];
    cells.forEach(function (cell) {
      var p = { x: cell.c * CELL + CELL / 2, y: cell.r * CELL + CELL / 2 };
      if (dist(raw[raw.length - 1], p) > 1) raw.push(p);
    });
    if (dist(raw[raw.length - 1], to) > 1) raw.push(to);
    else raw[raw.length - 1] = to;

    return simplifyPath(grid, raw);
  }

  // Deterministic separation when several NPCs share one destination (e.g. kalawa at 15:00).
  function assignArrivalSlots(assignments, world) {
    var list = (assignments || []).slice().sort(function (a, b) {
      return String(a.npcId).localeCompare(String(b.npcId));
    });
    var groups = {};
    list.forEach(function (a) {
      if (!a || !a.destinationId) return;
      if (!groups[a.destinationId]) groups[a.destinationId] = [];
      groups[a.destinationId].push(a.npcId);
    });

    var out = {};
    Object.keys(groups).sort().forEach(function (destId) {
      var base = validateDestination(destId, world);
      var used = [];
      groups[destId].forEach(function (npcId, index) {
        var point = base;
        if (base.ok && index > 0) {
          point = findFreeSlot(base, npcId, used, world) || base;
        }
        out[npcId] = Object.assign({ npcId: npcId, destinationId: destId }, point);
        used.push(out[npcId]);
      });
    });
    return out;
  }

  function findFreeSlot(base, npcId, used, world) {
    var stage = getStage(world);
    var seed = hashString(npcId + "@" + base.destinationId);
    for (var ri = 0; ri < SLOT_RADII.length; ri += 1) {
      for (var k = 0; k < 8; k += 1) {
        var angle = ((seed + k * 9973) % 3600) / 3600 * Math.PI * 2;
        var p = {
          x: clamp(base.x + Math.cos(angle) * SLOT_RADII[ri], STAGE_MARGIN_X, stage.width - NPC_BOX_W),
          y: clamp(base.y + Math.sin(angle) * SLOT_RADII[ri], STAGE_MARGIN_Y, stage.height - NPC_BOX_H)
        };
        if (!isWalkablePoint(p, world)) continue;
        var clear = true;
        for (var u = 0; u < used.length; u += 1) {
          if (dist(p, used[u]) < SLOT_MIN_GAP) { clear = false; break; }
        }
        if (clear) {
          return { ok: true, destinationId: base.destinationId, label: base.label, x: p.x, y: p.y };
        }
      }
    }
    return null;
  }

  function hashString(s) {
    var h = 2166136261;
    s = String(s || "");
    for (var i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  return {
    DAY_MINUTES: DAY_MINUTES,
    RESOURCES: RESOURCES,
    RESOURCE_IDS: RESOURCE_IDS,
    INITIAL_STOCK: INITIAL_STOCK,
    SCHEDULE_YIELDS: SCHEDULE_YIELDS,
    CELL: CELL,
    SLOT_MIN_GAP: SLOT_MIN_GAP,
    deriveResources: deriveResources,
    formatResources: formatResources,
    validateDestination: validateDestination,
    resolveStandPoint: validateDestination,
    routePath: routePath,
    assignArrivalSlots: assignArrivalSlots,
    buildGrid: buildGrid,
    isWalkablePoint: isWalkablePoint
  };
});
