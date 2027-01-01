import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const modulePath = path.join(root, "village", "save-mode.js");

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
    clear: () => { map.clear(); }
  };
}

function loadFresh() {
  globalThis.localStorage = fakeStorage();
  delete require.cache[require.resolve(modulePath)];
  return require(modulePath);
}

test("L0: cache keys are deterministic per NPC, question, game day and lore", () => {
  const Save = loadFresh();
  const a = Save.buildCacheKey("ruwata", "  수랄라   이야기  ", 1, ["b", "a"]);
  const b = Save.buildCacheKey("ruwata", "수랄라 이야기", 1, ["a", "b"]);
  const c = Save.buildCacheKey("ruwata", "수랄라 이야기", 2, ["a", "b"]);
  const d = Save.buildCacheKey("meira", "수랄라 이야기", 1, ["a", "b"]);
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.notEqual(a, d);

  assert.equal(Save.cacheGet(a), "");
  assert.equal(Save.cacheSet(a, "기록관에 남아 있어요.", 1), true);
  assert.equal(Save.cacheGet(a), "기록관에 남아 있어요.");
  assert.equal(Save.cacheGet(c), "");
  assert.equal(Save.cacheSet("", "무시", 1), false);
});

test("L0: history, memory and lore payloads are capped", () => {
  const Save = loadFresh();
  const history = Array.from({ length: 20 }, (_, i) => ({
    role: i % 2 ? "assistant" : "user",
    content: "가".repeat(900) + i
  }));
  const capped = Save.capHistory(history);
  assert.equal(capped.length, Save.MAX_HISTORY);
  assert.ok(capped.every((m) => m.content.length <= Save.MAX_HISTORY_CHARS));

  const memory = Save.capMemory({
    summary: "요약".repeat(400),
    facts: Array.from({ length: 20 }, (_, i) => "사실" + i)
  });
  assert.equal(memory.facts.length, 4);
  assert.equal(memory.summary.length, 400);
  assert.equal(Save.capMemory({ summary: "", facts: [] }), null);
  assert.equal(Save.capLore([1, 2, 3, 4, 5]).length, 3);
});

test("L1: manual toggle persists and switches chat/meeting behavior", () => {
  const Save = loadFresh();
  assert.equal(Save.active(), false);
  assert.equal(Save.reason(), "");
  assert.equal(Save.meetingNpcLimit(4), 4);

  assert.equal(Save.setEnabled(true), true);
  assert.equal(Save.active(), true);
  assert.equal(Save.reason(), "manual");
  assert.equal(Save.meetingNpcLimit(4), 2);
  assert.equal(Save.cooldownMs(), 3000);

  const reloaded = (delete require.cache[require.resolve(modulePath)], require(modulePath));
  assert.equal(reloaded.enabled(), true);

  assert.equal(Save.toggle(), false);
  assert.equal(Save.active(), false);
});

test("L2: daily token cap auto-activates save mode and resets on the next UTC day", () => {
  const Save = loadFresh();
  assert.equal(Save.auto(), false);

  Save.recordUsage(Save.DAILY_TOKEN_LIMIT);
  assert.equal(Save.auto(), true);
  assert.equal(Save.active(), true);
  assert.equal(Save.reason(), "daily-cap");
  assert.equal(Save.meetingNpcLimit(4), 2);
  assert.equal(Save.usage().calls, 1);

  const store = globalThis.localStorage;
  const usage = JSON.parse(store.getItem(Save.USAGE_KEY));
  usage.day = "2000-01-01";
  store.setItem(Save.USAGE_KEY, JSON.stringify(usage));

  const nextDay = (delete require.cache[require.resolve(modulePath)], require(modulePath));
  assert.equal(nextDay.auto(), false);
  assert.equal(nextDay.usage().tokens, 0);
});

test("onChange notifies listeners only on real state transitions", () => {
  const Save = loadFresh();
  const seen = [];
  const off = Save.onChange((state) => seen.push(state.active));
  Save.setEnabled(true);
  Save.setEnabled(true);
  Save.setEnabled(false);
  off();
  Save.setEnabled(true);
  assert.deepEqual(seen, [true, false]);
});
