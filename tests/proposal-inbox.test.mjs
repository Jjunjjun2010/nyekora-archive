import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const inbox = require(path.join(here, "..", "proposal-inbox.js"));

test("send creates pending", () => {
  const storage = {};
  globalThis.localStorage = {
    getItem: (k) => (storage[k] ? storage[k] : null),
    setItem: (k, v) => { storage[k] = v; }
  };
  // re-load so KEY is empty
  delete require.cache[require.resolve(path.join(here, "..", "proposal-inbox.js"))];
  const fresh = require(path.join(here, "..", "proposal-inbox.js"));
  const item = fresh.send({ objectId: "kalawa", objectKind: "plaza", memo: "광장 관찰" });
  assert.equal(item.status, "pending");
  assert.equal(fresh.pending(), 1);
  assert.equal(fresh.list().length, 1);
});

test("updateStatus marks adopted", () => {
  const storage = {};
  globalThis.localStorage = {
    getItem: (k) => (storage[k] ? storage[k] : null),
    setItem: (k, v) => { storage[k] = v; }
  };
  delete require.cache[require.resolve(path.join(here, "..", "proposal-inbox.js"))];
  const fresh = require(path.join(here, "..", "proposal-inbox.js"));
  const it = fresh.send({ objectId: "x", memo: "m" });
  fresh.updateStatus(it.id, "adopted", "foo-id");
  const loaded = fresh.list().find(i => i.id === it.id);
  assert.equal(loaded.status, "adopted");
  assert.equal(loaded.adoptedId, "foo-id");
  assert.equal(fresh.pending(), 0);
});
