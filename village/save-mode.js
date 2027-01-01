/* village/save-mode.js
 * P3-2 API 절약모드 (L0 상시 절감 / L1 수동 폴백 / L2 일일 한도 자동 전환)
 *
 * - 마을 앱이 쓰는 유료 LLM API(채팅·회의 AI) 호출을 줄이기 위한 클라이언트 정책이다.
 * - 순수 로컬 상태(localStorage)만 사용한다: 타이머·폴링·네트워크·상시 프로세스 없음.
 * - 호출이 발생할 때만 사용량을 기록하고, 캐시 항목 수 상한을 유지한다.
 * - Canon 데이터와 village-world.js의 NPC 8명은 건드리지 않는다.
 * - 수치들은 시스템 임시값이며 Canon 로어가 아니다.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.NyekoraSaveMode = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var STATE_KEY = "nyekora-village:save-mode:v1";
  var USAGE_KEY = "nyekora-village:api-usage:v1";
  var CACHE_KEY = "nyekora-village:reply-cache:v1";

  var DAILY_TOKEN_LIMIT = 6000;      // L2 자동 전환 기준 (시스템 임시값)
  var COOLDOWN_MS = 3000;            // L0 전송 쿨다운 (1s -> 3s)
  var MAX_CACHE_ENTRIES = 80;
  var MAX_HISTORY = 8;               // L0 대화 히스토리 상한
  var MAX_HISTORY_CHARS = 500;
  var MAX_MEMORY_FACTS = 4;
  var MAX_MEMORY_SUMMARY_CHARS = 400;
  var MAX_LORE_ITEMS = 3;
  var MEETING_SAVE_NPC_LIMIT = 2;    // L1/L2 회의 의견 라운드 축소 (4 -> 2)

  var listeners = [];
  var enabled = false;
  var lastAuto = false;

  function storage() {
    try {
      return globalThis.localStorage || null;
    } catch (error) {
      return null;
    }
  }

  function readJson(key, fallback) {
    var store = storage();
    if (!store) return fallback;
    try {
      var raw = store.getItem(key);
      if (!raw) return fallback;
      var data = JSON.parse(raw);
      return data && typeof data === "object" ? data : fallback;
    } catch (error) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    var store = storage();
    if (!store) return false;
    try {
      store.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      return false;
    }
  }

  function safeText(value) {
    return value == null ? "" : String(value);
  }

  function utcDay() {
    return new Date().toISOString().slice(0, 10);
  }

  function loadState() {
    var data = readJson(STATE_KEY, {});
    enabled = data.enabled === true;
    lastAuto = autoCapReached();
  }

  function loadUsage() {
    var data = readJson(USAGE_KEY, {});
    var day = utcDay();
    if (data.day !== day) {
      return { day: day, tokens: 0, calls: 0 };
    }
    return {
      day: day,
      tokens: Math.max(0, Number(data.tokens) || 0),
      calls: Math.max(0, Number(data.calls) || 0)
    };
  }

  function saveUsage(usage) {
    writeJson(USAGE_KEY, usage);
    var nowAuto = autoCapReached();
    if (nowAuto !== lastAuto) {
      lastAuto = nowAuto;
      emit();
    }
  }

  function usage() {
    var data = loadUsage();
    data.limit = DAILY_TOKEN_LIMIT;
    data.auto = data.tokens >= DAILY_TOKEN_LIMIT;
    return data;
  }

  function autoCapReached() {
    var data = loadUsage();
    return data.tokens >= DAILY_TOKEN_LIMIT;
  }

  function active() {
    return enabled || autoCapReached();
  }

  function reason() {
    if (enabled) return "manual";
    if (autoCapReached()) return "daily-cap";
    return "";
  }

  function estimateTokens(value) {
    var chars = typeof value === "string" ? value.length : JSON.stringify(value || {}).length;
    return Math.max(1, Math.ceil(chars / 3));
  }

  function recordUsage(tokens) {
    var data = loadUsage();
    var delta = Math.max(0, Math.ceil(Number(tokens) || 0));
    data.tokens += delta;
    data.calls += 1;
    saveUsage(data);
    return data;
  }

  function setEnabled(value) {
    var next = !!value;
    var changed = next !== enabled;
    enabled = next;
    writeJson(STATE_KEY, { enabled: enabled });
    if (changed) emit();
    return enabled;
  }

  function toggle() {
    return setEnabled(!enabled);
  }

  function onChange(listener) {
    if (typeof listener !== "function") return function () {};
    listeners.push(listener);
    return function () {
      listeners = listeners.filter(function (item) { return item !== listener; });
    };
  }

  function emit() {
    var snapshot = status();
    listeners.forEach(function (listener) {
      try {
        listener(snapshot);
      } catch (error) {
        // 개별 리스너 오류는 절약모드 동작을 막지 않는다.
      }
    });
  }

  function status() {
    var data = usage();
    return {
      enabled: enabled,
      auto: data.auto,
      active: active(),
      reason: reason(),
      cooldownMs: COOLDOWN_MS,
      dailyTokens: data.tokens,
      dailyLimit: DAILY_TOKEN_LIMIT,
      dailyCalls: data.calls,
      day: data.day
    };
  }

  // ---------- L0: 캐시 + 페이로드 상한 ----------

  function normalizeQuestion(text) {
    return safeText(text).toLowerCase().replace(/\s+/g, " ").trim().slice(0, 300);
  }

  function buildCacheKey(npcId, question, gameDay, loreIds) {
    var ids = (Array.isArray(loreIds) ? loreIds.slice() : []).sort();
    return [
      safeText(npcId),
      String(gameDay == null ? "" : gameDay),
      normalizeQuestion(question),
      ids.join(",")
    ].join("\u0000");
  }

  function loadCache() {
    var data = readJson(CACHE_KEY, {});
    return data && typeof data.entries === "object" && data.entries ? data.entries : {};
  }

  function cacheGet(key) {
    var entries = loadCache();
    var hit = Object.prototype.hasOwnProperty.call(entries, key) ? entries[key] : null;
    return hit && typeof hit.reply === "string" ? hit.reply : "";
  }

  function cacheSet(key, reply, gameDay) {
    if (!key || typeof reply !== "string" || !reply.trim()) return false;
    var entries = loadCache();
    entries[key] = { reply: reply, day: String(gameDay == null ? "" : gameDay) };
    var keys = Object.keys(entries);
    if (keys.length > MAX_CACHE_ENTRIES) {
      // 키 순서로 결정론적으로 오래된 항목을 정리한다.
      keys.sort().slice(0, keys.length - MAX_CACHE_ENTRIES).forEach(function (old) {
        delete entries[old];
      });
    }
    return writeJson(CACHE_KEY, { entries: entries });
  }

  function clearCache() {
    return writeJson(CACHE_KEY, { entries: {} });
  }

  function capHistory(history) {
    var list = Array.isArray(history) ? history.slice(-MAX_HISTORY) : [];
    return list.map(function (item) {
      return {
        role: item && item.role === "assistant" ? "assistant" : "user",
        content: safeText(item && item.content).slice(0, MAX_HISTORY_CHARS)
      };
    }).filter(function (item) {
      return !!item.content;
    });
  }

  function capMemory(memory) {
    if (!memory) return null;
    var facts = Array.isArray(memory.facts) ? memory.facts.slice(0, MAX_MEMORY_FACTS) : [];
    var summary = safeText(memory.summary).slice(0, MAX_MEMORY_SUMMARY_CHARS);
    if (!summary && !facts.length) return null;
    return { summary: summary, facts: facts.map(function (fact) { return safeText(fact).slice(0, 120); }) };
  }

  function capLore(payload) {
    if (!Array.isArray(payload)) return payload;
    return payload.slice(0, MAX_LORE_ITEMS);
  }

  function meetingNpcLimit(total) {
    var count = Math.max(0, Number(total) || 0);
    return active() ? Math.min(count, MEETING_SAVE_NPC_LIMIT) : count;
  }

  loadState();

  return {
    STATE_KEY: STATE_KEY,
    USAGE_KEY: USAGE_KEY,
    CACHE_KEY: CACHE_KEY,
    DAILY_TOKEN_LIMIT: DAILY_TOKEN_LIMIT,
    COOLDOWN_MS: COOLDOWN_MS,
    MAX_HISTORY: MAX_HISTORY,
    MAX_HISTORY_CHARS: MAX_HISTORY_CHARS,
    MAX_MEMORY_FACTS: MAX_MEMORY_FACTS,
    MEETING_SAVE_NPC_LIMIT: MEETING_SAVE_NPC_LIMIT,
    status: status,
    enabled: function () { return enabled; },
    auto: autoCapReached,
    active: active,
    reason: reason,
    setEnabled: setEnabled,
    toggle: toggle,
    onChange: onChange,
    usage: usage,
    estimateTokens: estimateTokens,
    recordUsage: recordUsage,
    cooldownMs: function () { return COOLDOWN_MS; },
    buildCacheKey: buildCacheKey,
    cacheGet: cacheGet,
    cacheSet: cacheSet,
    clearCache: clearCache,
    capHistory: capHistory,
    capMemory: capMemory,
    capLore: capLore,
    meetingNpcLimit: meetingNpcLimit
  };
});
