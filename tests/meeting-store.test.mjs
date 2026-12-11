import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function fakeStorage() {
  const data = new Map();
  return {
    _data: data,
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { data.set(key, String(value)); },
    removeItem(key) { data.delete(key); },
    clear() { data.clear(); }
  };
}

globalThis.localStorage = fakeStorage();
const store = require("../village/meeting-store.js");

function meeting(id) {
  return {
    id,
    topic: "테스트 회의",
    memo: "메모",
    participants: ["ruwata", "meira"],
    status: "reported",
    phase: "report",
    turns: [],
    report: { text: "보고서", sections: [] },
    createdAt: "2026-12-11T00:00:00.000Z",
    updatedAt: "2026-12-11T00:00:00.000Z"
  };
}

test("saves, lists, updates and removes meetings", () => {
  globalThis.localStorage.clear();
  assert.equal(store.listMeetings().length, 0);

  const saved = store.save(meeting("meeting-a"));
  assert.equal(saved.ok, true);
  assert.equal(store.listMeetings().length, 1);
  assert.equal(store.get("meeting-a").topic, "테스트 회의");

  const changed = meeting("meeting-a");
  changed.topic = "수정된 회의";
  assert.equal(store.save(changed).ok, true);
  assert.equal(store.get("meeting-a").topic, "수정된 회의");

  assert.equal(store.remove("meeting-a").ok, true);
  assert.equal(store.get("meeting-a"), null);
});

test("queues an archive report and records import state", () => {
  globalThis.localStorage.clear();
  const entry = {
    id: "meeting-entry-1",
    t: "[회의 제안] 테스트",
    s: "Proposal",
    meeting: { id: "meeting-a", participants: [] }
  };

  const queued = store.queueForArchive(entry);
  assert.equal(queued.ok, true);
  assert.equal(store.listPending().items.length, 1);
  assert.equal(store.listPending().items[0].meetingId, "meeting-a");

  assert.equal(store.isImported("meeting-a"), false);
  assert.equal(store.markImported("meeting-a", "meeting-entry-1").ok, true);
  assert.equal(store.isImported("meeting-a"), true);
  assert.equal(store.importedRecord("meeting-a").entryId, "meeting-entry-1");

  assert.equal(store.removePending("meeting-a").ok, true);
  assert.equal(store.listPending().items.length, 0);
});

test("does not write to the archive database key", () => {
  globalThis.localStorage.clear();
  globalThis.localStorage.setItem("nyekora-archive:v1:db", '{"v":1,"ent":{},"del":{},"log":[]}');
  store.save(meeting("meeting-b"));
  store.queueForArchive({ id: "meeting-entry-2", s: "Proposal", meeting: { id: "meeting-b" } });
  assert.equal(
    globalThis.localStorage.getItem("nyekora-archive:v1:db"),
    '{"v":1,"ent":{},"del":{},"log":[]}'
  );
});
