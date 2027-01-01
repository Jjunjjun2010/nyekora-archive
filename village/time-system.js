/* village/time-system.js
 * P3-1: deterministic village time/calendar/season/daypart/weather core.
 *
 * - No Canon mutation. No NPC identity changes.
 * - Pure state machine + deterministic derivations.
 * - Works in browser (window.NyekoraVillageTime) and Node tests (module.exports).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.NyekoraVillageTime = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DAY_MINUTES = 24 * 60;
  var DEFAULT_SEASONS = [
    { id: "season-1", label: "1계절" },
    { id: "season-2", label: "2계절" },
    { id: "season-3", label: "3계절" },
    { id: "season-4", label: "4계절" }
  ];
  // Minimal weather set (system placeholder; lore naming is Phase 5).
  var WEATHER_SET = ["맑음", "흐림", "비", "바람"];

  function clampInt(n, fallback) {
    n = Number(n);
    if (!Number.isFinite(n)) return fallback;
    return Math.floor(n);
  }

  function normalizeMinute(minute) {
    var m = clampInt(minute, 0);
    m = ((m % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
    return m;
  }

  function normalizeDay(dayIndex) {
    var d = clampInt(dayIndex, 0);
    return d < 0 ? 0 : d;
  }

  function getSeasonIndex(dayIndex, seasonLengthDays, seasonCount) {
    var d = normalizeDay(dayIndex);
    var len = Math.max(1, clampInt(seasonLengthDays, 30));
    var count = Math.max(1, clampInt(seasonCount, 4));
    return Math.floor(d / len) % count;
  }

  function getDaypart(minuteOfDay) {
    var m = normalizeMinute(minuteOfDay);
    if (m >= 300 && m < 540) return { id: "dawn", label: "새벽" };      // 05:00-09:00
    if (m >= 540 && m < 720) return { id: "morning", label: "아침" };   // 09:00-12:00
    if (m >= 720 && m < 1020) return { id: "day", label: "낮" };        // 12:00-17:00
    if (m >= 1020 && m < 1200) return { id: "evening", label: "저녁" }; // 17:00-20:00
    return { id: "night", label: "밤" };                                 // 20:00-05:00
  }

  // Deterministic weather from dayIndex + season (no randomness).
  function getWeather(dayIndex, seasonIndex) {
    var d = normalizeDay(dayIndex);
    var s = normalizeDay(seasonIndex);
    var idx = (d + s * 2) % WEATHER_SET.length;
    return { id: "w-" + idx, label: WEATHER_SET[idx], index: idx };
  }

  // Minimal tide phase (0..3) derived deterministically from minuteOfDay.
  function getTidePhase(minuteOfDay) {
    var m = normalizeMinute(minuteOfDay);
    var phase = Math.floor(m / 360) % 4; // 6-hour blocks
    var labels = ["밀물", "썰물", "밀물", "썰물"];
    return { phase: phase, label: labels[phase] };
  }

  function createState(opts) {
    opts = opts || {};
    var seasonLengthDays = Math.max(1, clampInt(opts.seasonLengthDays, 30));
    var seasons = Array.isArray(opts.seasons) && opts.seasons.length ? opts.seasons.slice() : DEFAULT_SEASONS.slice();
    var dayIndex = normalizeDay(opts.dayIndex);
    var minuteOfDay = normalizeMinute(opts.minuteOfDay != null ? opts.minuteOfDay : 6 * 60);
    var paused = opts.paused !== undefined ? !!opts.paused : true;
    var seasonIndex = getSeasonIndex(dayIndex, seasonLengthDays, seasons.length);

    return {
      version: 1,
      dayIndex: dayIndex,                 // 0-based (Day 1 표시)
      minuteOfDay: minuteOfDay,           // 0-1439
      paused: paused,
      minutesPerTick: Math.max(1, clampInt(opts.minutesPerTick, 10)),
      tickMs: Math.max(50, clampInt(opts.tickMs, 1000)),
      seasonLengthDays: seasonLengthDays,
      seasons: seasons,
      seasonIndex: seasonIndex,
      weather: getWeather(dayIndex, seasonIndex),
      tide: getTidePhase(minuteOfDay)
    };
  }

  function cloneState(state) {
    return JSON.parse(JSON.stringify(state));
  }

  function recalc(state) {
    state.dayIndex = normalizeDay(state.dayIndex);
    state.minuteOfDay = normalizeMinute(state.minuteOfDay);
    state.seasonIndex = getSeasonIndex(state.dayIndex, state.seasonLengthDays, state.seasons.length);
    state.weather = getWeather(state.dayIndex, state.seasonIndex);
    state.tide = getTidePhase(state.minuteOfDay);
    return state;
  }

  function tick(state) {
    // Advances one tick. Returns { state, wrappedDay, changedDay }.
    var s = cloneState(state);
    if (s.paused) {
      return { state: s, wrappedDay: false, changedDay: false };
    }
    var beforeDay = s.dayIndex;
    var next = s.minuteOfDay + Math.max(1, clampInt(s.minutesPerTick, 10));
    var wrappedDay = false;
    if (next >= DAY_MINUTES) {
      wrappedDay = true;
      s.dayIndex = s.dayIndex + Math.floor(next / DAY_MINUTES);
      next = next % DAY_MINUTES;
    }
    s.minuteOfDay = next;
    recalc(s);
    return { state: s, wrappedDay: wrappedDay, changedDay: s.dayIndex !== beforeDay };
  }

  function advanceDays(state, days) {
    var s = cloneState(state);
    s.dayIndex = normalizeDay(s.dayIndex + Math.max(0, clampInt(days, 0)));
    recalc(s);
    return s;
  }

  function setPaused(state, paused) {
    var s = cloneState(state);
    s.paused = !!paused;
    return s;
  }

  function formatClock(minuteOfDay) {
    var m = normalizeMinute(minuteOfDay);
    var hh = String(Math.floor(m / 60)).padStart(2, "0");
    var mm = String(m % 60).padStart(2, "0");
    return hh + ":" + mm;
  }

  function formatDay(dayIndex) {
    return "Day " + (normalizeDay(dayIndex) + 1);
  }

  function getLabel(state) {
    var s = recalc(cloneState(state));
    var season = s.seasons[s.seasonIndex] || { label: "계절" };
    var part = getDaypart(s.minuteOfDay);
    return {
      clock: formatClock(s.minuteOfDay),
      day: formatDay(s.dayIndex),
      dayIndex: s.dayIndex,
      season: season.label,
      seasonId: season.id,
      daypart: part.label,
      daypartId: part.id,
      weather: s.weather.label,
      tide: s.tide.label,
      text: formatDay(s.dayIndex) + " · " + season.label + " · " + part.label + " · " + s.weather.label
    };
  }

  function serialize(state) {
    var s = recalc(cloneState(state));
    return JSON.stringify({
      version: 1,
      dayIndex: s.dayIndex,
      minuteOfDay: s.minuteOfDay,
      paused: s.paused,
      minutesPerTick: s.minutesPerTick,
      tickMs: s.tickMs,
      seasonLengthDays: s.seasonLengthDays
    });
  }

  function restore(json, defaults) {
    var base = createState(defaults || {});
    if (!json) return base;
    var obj = null;
    try {
      obj = typeof json === "string" ? JSON.parse(json) : json;
    } catch (e) {
      return base;
    }
    if (!obj || typeof obj !== "object") return base;
    if (obj.dayIndex != null) base.dayIndex = normalizeDay(obj.dayIndex);
    if (obj.minuteOfDay != null) base.minuteOfDay = normalizeMinute(obj.minuteOfDay);
    if (obj.paused != null) base.paused = !!obj.paused;
    if (obj.minutesPerTick != null) base.minutesPerTick = Math.max(1, clampInt(obj.minutesPerTick, base.minutesPerTick));
    if (obj.tickMs != null) base.tickMs = Math.max(50, clampInt(obj.tickMs, base.tickMs));
    if (obj.seasonLengthDays != null) base.seasonLengthDays = Math.max(1, clampInt(obj.seasonLengthDays, base.seasonLengthDays));
    return recalc(base);
  }

  return {
    DAY_MINUTES: DAY_MINUTES,
    DEFAULT_SEASONS: DEFAULT_SEASONS,
    WEATHER_SET: WEATHER_SET,
    createState: createState,
    tick: tick,
    advanceDays: advanceDays,
    setPaused: setPaused,
    recalc: recalc,
    getSeasonIndex: getSeasonIndex,
    getDaypart: getDaypart,
    getWeather: getWeather,
    getTidePhase: getTidePhase,
    formatClock: formatClock,
    formatDay: formatDay,
    getLabel: getLabel,
    serialize: serialize,
    restore: restore
  };
});
