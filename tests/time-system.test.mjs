import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

const Time = require(path.join(root, "village", "time-system.js"));

test("P3-1 time: create/format/label defaults are deterministic", () => {
  const s = Time.createState({ dayIndex: 0, minuteOfDay: 6 * 60, paused: true, minutesPerTick: 10, seasonLengthDays: 30 });
  assert.equal(s.dayIndex, 0);
  assert.equal(s.minuteOfDay, 360);
  assert.equal(s.paused, true);
  assert.equal(Time.formatClock(s.minuteOfDay), "06:00");
  assert.equal(Time.formatDay(s.dayIndex), "Day 1");
  const label = Time.getLabel(s);
  assert.equal(label.clock, "06:00");
  assert.equal(label.day, "Day 1");
  assert.equal(label.season, "1계절");
  assert.equal(typeof label.weather, "string");
  assert.equal(typeof label.daypart, "string");
});

test("P3-1 time: tick advances and wraps day deterministically", () => {
  let s = Time.createState({ dayIndex: 0, minuteOfDay: 23 * 60 + 50, paused: false, minutesPerTick: 10, seasonLengthDays: 30 });
  let r = Time.tick(s);
  assert.equal(r.state.minuteOfDay, 0);
  assert.equal(r.state.dayIndex, 1);
  assert.equal(r.wrappedDay, true);
  assert.equal(r.changedDay, true);
  assert.equal(Time.formatDay(r.state.dayIndex), "Day 2");

  // paused tick does not advance
  const paused = Time.createState({ dayIndex: 0, minuteOfDay: 100, paused: true, minutesPerTick: 10 });
  const r2 = Time.tick(paused);
  assert.equal(r2.state.minuteOfDay, 100);
  assert.equal(r2.changedDay, false);
});

test("P3-1 time: season changes by seasonLengthDays and weather is deterministic", () => {
  const a = Time.createState({ dayIndex: 0, seasonLengthDays: 30 });
  const b = Time.createState({ dayIndex: 29, seasonLengthDays: 30 });
  const c = Time.createState({ dayIndex: 30, seasonLengthDays: 30 });
  const d = Time.createState({ dayIndex: 120, seasonLengthDays: 30 }); // wraps around 4 seasons
  assert.equal(a.seasonIndex, 0);
  assert.equal(b.seasonIndex, 0);
  assert.equal(c.seasonIndex, 1);
  assert.equal(d.seasonIndex, 0);

  // deterministic weather for same input
  const w1 = Time.getWeather(12, 1);
  const w2 = Time.getWeather(12, 1);
  assert.deepEqual(w1, w2);
  // season nudges weather
  const w3 = Time.getWeather(12, 2);
  assert.notEqual(w1.label + w1.index, w3.label + w3.index);
});

test("P3-1 time: serialize/restore roundtrip and invalid restore falls back", () => {
  const s = Time.createState({ dayIndex: 5, minuteOfDay: 720, paused: false, minutesPerTick: 10, tickMs: 1000, seasonLengthDays: 30 });
  const json = Time.serialize(s);
  const restored = Time.restore(json, { dayIndex: 0, minuteOfDay: 360, paused: true });
  assert.equal(restored.dayIndex, 5);
  assert.equal(restored.minuteOfDay, 720);
  assert.equal(restored.paused, false);
  assert.equal(restored.minutesPerTick, 10);

  const bad = Time.restore("{not json", { dayIndex: 0, minuteOfDay: 360, paused: true });
  assert.equal(bad.dayIndex, 0);
  assert.equal(bad.minuteOfDay, 360);
  assert.equal(bad.paused, true);

  const empty = Time.restore(null, { dayIndex: 2, minuteOfDay: 600, paused: true });
  assert.equal(empty.dayIndex, 2);
  assert.equal(empty.minuteOfDay, 600);
});