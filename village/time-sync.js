/* village/time-sync.js
 * P3-1: Supabase-backed village time anchor.
 *
 * Goal: "Nyekora time" keeps moving across refresh/re-entry without any
 * always-on server process (no token-wasting cron). We store an anchor in
 * Supabase; clients compute current time from (anchor + real elapsed).
 *
 * Fallback: localStorage anchor when Supabase is unavailable.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.NyekoraVillageTimeSync = factory(root);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  var TABLE = "nyekora_village_time";
  var ROW_ID = "global";
  var LS_KEY = "nyekora-village:time-anchor:v1";

  function nowMs() { return Date.now(); }

  function safeJsonParse(s) {
    try { return JSON.parse(s); } catch (e) { return null; }
  }

  function toInt(v, fallback) {
    var n = Number(v);
    return Number.isFinite(n) ? Math.floor(n) : fallback;
  }

  function getLocalAnchor() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      return raw ? safeJsonParse(raw) : null;
    } catch (e) { return null; }
  }

  function setLocalAnchor(obj) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(obj)); } catch (e) {}
  }

  function normalizeRow(row) {
    if (!row || typeof row !== "object") return null;
    return {
      id: ROW_ID,
      day_index: Math.max(0, toInt(row.day_index, 0)),
      minute_of_day: Math.max(0, toInt(row.minute_of_day, 360)),
      paused: !!row.paused,
      minutes_per_tick: Math.max(1, toInt(row.minutes_per_tick, 10)),
      tick_ms: Math.max(50, toInt(row.tick_ms, 1000)),
      season_length_days: Math.max(1, toInt(row.season_length_days, 30)),
      anchor_real_ms: row.anchor_real_ms == null ? null : toInt(row.anchor_real_ms, null),
      anchor_day_index: row.anchor_day_index == null ? null : Math.max(0, toInt(row.anchor_day_index, 0)),
      anchor_minute_of_day: row.anchor_minute_of_day == null ? null : Math.max(0, toInt(row.anchor_minute_of_day, 360)),
      updated_at: row.updated_at || null
    };
  }

  function makeAnchorFromState(state, running, realMs) {
    var ms = realMs == null ? nowMs() : realMs;
    return {
      id: ROW_ID,
      day_index: Math.max(0, toInt(state.dayIndex, 0)),
      minute_of_day: Math.max(0, toInt(state.minuteOfDay, 360)),
      paused: !running,
      minutes_per_tick: Math.max(1, toInt(state.minutesPerTick, 10)),
      tick_ms: Math.max(50, toInt(state.tickMs, 1000)),
      season_length_days: Math.max(1, toInt(state.seasonLengthDays, 30)),
      anchor_real_ms: running ? ms : null,
      anchor_day_index: running ? Math.max(0, toInt(state.dayIndex, 0)) : null,
      anchor_minute_of_day: running ? Math.max(0, toInt(state.minuteOfDay, 360)) : null,
      updated_at: new Date(ms).toISOString()
    };
  }

  // Compute effective state from an anchor row at a given real time.
  function resolveAnchor(row, realMs, timeSystem) {
    var r = normalizeRow(row);
    if (!r) return null;
    var base = {
      dayIndex: r.day_index,
      minuteOfDay: r.minute_of_day,
      paused: !!r.paused,
      minutesPerTick: r.minutes_per_tick,
      tickMs: r.tick_ms,
      seasonLengthDays: r.season_length_days
    };

    // If paused or missing anchor, return stored position.
    if (r.paused || r.anchor_real_ms == null || r.anchor_day_index == null || r.anchor_minute_of_day == null) {
      return { state: base, anchor: r, running: false };
    }

    var elapsedMs = Math.max(0, toInt(realMs, nowMs()) - r.anchor_real_ms);
    var ticks = Math.floor(elapsedMs / Math.max(50, r.tick_ms));
    var addMinutes = ticks * Math.max(1, r.minutes_per_tick);
    var total = (Math.max(0, r.anchor_day_index) * 1440) + Math.max(0, r.anchor_minute_of_day) + addMinutes;
    var dayIndex = Math.floor(total / 1440);
    var minuteOfDay = total % 1440;

    var resolved = {
      dayIndex: dayIndex,
      minuteOfDay: minuteOfDay,
      paused: false, // running
      minutesPerTick: r.minutes_per_tick,
      tickMs: r.tick_ms,
      seasonLengthDays: r.season_length_days
    };

    // Normalize via timeSystem if available (keeps season/weather consistent)
    if (timeSystem && typeof timeSystem.createState === "function") {
      var normalized = timeSystem.createState(resolved);
      normalized.paused = false;
      return { state: {
        dayIndex: normalized.dayIndex,
        minuteOfDay: normalized.minuteOfDay,
        paused: false,
        minutesPerTick: normalized.minutesPerTick,
        tickMs: normalized.tickMs,
        seasonLengthDays: normalized.seasonLengthDays
      }, anchor: r, running: true };
    }

    return { state: resolved, anchor: r, running: true };
  }

  function createClient() {
    try {
      var CFG = root.NYEKORA_CLOUD;
      if (!CFG || !CFG.url || !CFG.anonKey) return null;
      if (!root.supabase || typeof root.supabase.createClient !== "function") return null;
      return root.supabase.createClient(CFG.url, CFG.anonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
      });
    } catch (e) {
      return null;
    }
  }

  async function pull(client, timeSystem) {
    if (!client) client = createClient();
    if (!client) return { source: "none", row: null, resolved: null, client: null };
    try {
      var res = await client.from(TABLE).select("*").eq("id", ROW_ID).maybeSingle();
      if (!res.error && res.data) {
        var normalized = normalizeRow(res.data);
        setLocalAnchor(normalized);
        return { source: "supabase", row: normalized, resolved: resolveAnchor(normalized, nowMs(), timeSystem), client: client };
      }
    } catch (e) {
      // fall through
    }
    return { source: "local", row: null, resolved: null, client: client };
  }

  async function load(timeSystem) {
    var client = createClient();
    var remote = await pull(client, timeSystem);
    if (remote && remote.source === "supabase") return remote;

    // Fallback to local anchor
    var local = normalizeRow(getLocalAnchor());
    if (local) {
      return { source: "local", row: local, resolved: resolveAnchor(local, nowMs(), timeSystem), client: client };
    }
    return { source: "none", row: null, resolved: null, client: client };
  }

  async function save(state, running, client) {
    var row = makeAnchorFromState(state, running, nowMs());
    // Always save local anchor (offline fallback)
    setLocalAnchor(row);

    if (!client) client = createClient();
    if (!client) return { ok: false, source: "local", row: row, error: "no-client" };

    try {
      var res = await client.from(TABLE).upsert(row, { onConflict: "id" }).select().maybeSingle();
      if (res.error) {
        return { ok: false, source: "local", row: row, error: res.error.message || String(res.error) };
      }
      var saved = normalizeRow(res.data || row);
      setLocalAnchor(saved);
      return { ok: true, source: "supabase", row: saved, error: null };
    } catch (e) {
      return { ok: false, source: "local", row: row, error: String(e && e.message || e) };
    }
  }

  return {
    TABLE: TABLE,
    ROW_ID: ROW_ID,
    LS_KEY: LS_KEY,
    createClient: createClient,
    load: load,
    pull: pull,
    save: save,
    makeAnchorFromState: makeAnchorFromState,
    resolveAnchor: resolveAnchor,
    getLocalAnchor: getLocalAnchor,
    setLocalAnchor: setLocalAnchor
  };
});
