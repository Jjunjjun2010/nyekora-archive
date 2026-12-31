import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const modPath = path.join(here, "..", "proposal-inbox.js");

function freshInbox(storageSeed) {
  const storage = Object.assign({}, storageSeed || {});
  globalThis.localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null),
    setItem: (k, v) => { storage[k] = v; },
    removeItem: (k) => { delete storage[k]; }
  };
  // reset window listeners between tests
  globalThis.window = globalThis;
  globalThis.addEventListener = () => {};
  delete require.cache[require.resolve(modPath)];
  return { inbox: require(modPath), storage };
}

test("send creates pending", () => {
  const { inbox } = freshInbox();
  const res = inbox.send({ objectId: "kalawa", objectKind: "plaza", memo: "광장 관찰" });
  assert.equal(res.ok, true);
  assert.equal(res.deduped, false);
  assert.equal(res.item.status, "pending");
  assert.equal(inbox.pending(), 1);
  assert.equal(inbox.list().length, 1);
});

test("updateStatus marks adopted", () => {
  const { inbox } = freshInbox();
  const res = inbox.send({ objectId: "x", memo: "m" });
  const r2 = inbox.updateStatus(res.item.id, "adopted", "foo-id");
  assert.equal(r2.ok, true);
  assert.equal(r2.changed, true);
  const loaded = inbox.list().find(i => i.id === res.item.id);
  assert.equal(loaded.status, "adopted");
  assert.equal(loaded.adoptedId, "foo-id");
  assert.equal(inbox.pending(), 0);
});

test("dedup: same object+memo updates existing pending instead of creating new", () => {
  const { inbox } = freshInbox();
  const a = inbox.send({ objectId: "kalawa", objectKind: "plaza", memo: "  같은 메모  ", titleSuggest: "A" });
  const b = inbox.send({ objectId: "kalawa", objectKind: "plaza", memo: "같은 메모", titleSuggest: "B" });
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.equal(b.deduped, true);
  assert.equal(b.item.id, a.item.id);
  assert.equal(inbox.pending(), 1);
  assert.equal(inbox.list().length, 1);
  assert.equal(inbox.list()[0].titleSuggest, "B");
});

test("different memo is not deduped", () => {
  const { inbox } = freshInbox();
  inbox.send({ objectId: "kalawa", memo: "메모1" });
  inbox.send({ objectId: "kalawa", memo: "메모2" });
  assert.equal(inbox.pending(), 2);
});

test("memo is trimmed and capped at MAX_MEMO", () => {
  const { inbox } = freshInbox();
  const longMemo = "x".repeat(5000);
  const res = inbox.send({ objectId: "x", memo: "  " + longMemo + "  " });
  assert.equal(res.ok, true);
  assert.equal(res.item.memo.length, inbox.MAX_MEMO);
});

test("onChange listener is called on notify and unsubscribe works", () => {
  const { inbox } = freshInbox();
  let calls = 0;
  const off = inbox.onChange(() => { calls++; });
  inbox.send({ objectId: "a", memo: "m1" });
  assert.equal(calls >= 1, true);
  const afterFirst = calls;
  off();
  inbox.send({ objectId: "b", memo: "m2" });
  assert.equal(calls, afterFirst); // no more calls after unsubscribe
});

test("save failure is surfaced", () => {
  const { inbox } = freshInbox();
  // force setItem to throw
  globalThis.localStorage.setItem = () => { throw new Error("quota"); };
  const res = inbox.send({ objectId: "x", memo: "m" });
  assert.equal(res.ok, false);
  assert.match(res.error, /quota/);
});
