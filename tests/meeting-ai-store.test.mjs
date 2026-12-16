import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const storeApi = require("../village/meeting-ai-store.js");

const NPCS = [
  { id: "ruwata", name: "Ruwata", koName: "루와타", job: "전통 악기 제작자", lens: "재료와 소리", color: "#7fd6c2" },
  { id: "meira", name: "Meira", koName: "메이라", job: "직물 장인", lens: "실과 옷감", color: "#e6b36a" },
  { id: "tarun", name: "Tarun", koName: "타룬", job: "강가 주민", lens: "강과 현장 경험", color: "#7fb7e6" },
  { id: "raweran", name: "Raweran", koName: "라웨란", job: "마을 장로", lens: "구전과 관습", color: "#d8c08a" }
];

function makeStorage() {
  const map = new Map();
  return {
    map,
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    }
  };
}

function makeClock() {
  let time = Date.parse("2026-01-01T00:00:00.000Z");
  return () => new Date((time += 1000)).toISOString();
}

function makeCloud(options = {}) {
  const cloud = {
    availableFlag: options.available !== false,
    saves: [],
    remote: options.remote || [],
    fail: options.fail || null,
    async available() {
      return cloud.availableFlag;
    },
    async save(record) {
      cloud.saves.push(JSON.parse(JSON.stringify(record)));
      if (cloud.fail) {
        const failure = cloud.fail;
        cloud.fail = null;
        return Object.assign({ ok: false }, failure);
      }
      return { ok: true, version: (record.cloudVersion || 0) + 1 };
    },
    async list() {
      return { ok: true, records: cloud.remote };
    },
    async remove(meetingId) {
      cloud.removed = cloud.removed || [];
      cloud.removed.push(meetingId);
      if (cloud.removeFail) {
        const failure = cloud.removeFail;
        cloud.removeFail = null;
        return Object.assign({ ok: false }, failure);
      }
      cloud.remote = (cloud.remote || []).filter((record) => record && record.id !== meetingId);
      return { ok: true };
    }
  };
  return cloud;
}

function makeStore(overrides = {}) {
  const storage = overrides.storage || makeStorage();
  const cloud = overrides.cloud === undefined ? makeCloud() : overrides.cloud;
  const store = storeApi.createStore({
    storage,
    cloud,
    now: overrides.now || makeClock(),
    makeId: overrides.makeId || (() => "ai-test-1")
  });
  return { store, storage, cloud };
}

function opinion(npcId, stance, text) {
  return {
    npcId,
    stance,
    opinion: text,
    focusElement: "요소",
    reasoning: "이유",
    questions: ["질문"],
    sourceRefs: [],
    uncertainties: ["미정"]
  };
}

test("createRecord stores topic, memo, NPCs and is always a Proposal", () => {
  const record = storeApi.createRecord({
    id: "ai-1",
    topic: "무기 체계",
    memo: "단검은 아직 미정",
    npcs: NPCS,
    now: () => "2026-02-01T00:00:00.000Z"
  });

  assert.equal(record.id, "ai-1");
  assert.equal(record.topic, "무기 체계");
  assert.equal(record.memo, "단검은 아직 미정");
  assert.equal(record.npcs.length, 4);
  assert.equal(record.status, "Proposal");
  assert.equal(record.official, false);
  assert.equal(record.generation.state, "draft");
  assert.equal(record.statuses.ruwata, "pending");
});

test("save writes local first and never touches archive or Canon data", async () => {
  const { store, storage, cloud } = makeStore();
  const record = store.createRecord({ id: "ai-1", topic: "축제", memo: "날짜 미정", npcs: NPCS });

  const result = await store.save(record);

  assert.equal(result.ok, true);
  assert.equal(result.state, "synced");
  assert.equal(store.list().length, 1);
  assert.equal(store.get("ai-1").topic, "축제");
  assert.equal(store.get("ai-1").status, "Proposal");
  assert.equal(store.get("ai-1").official, false);
  assert.ok(storage.getItem(storeApi.KEY));
  assert.equal(storage.getItem("nyekora-archive:v1:db"), null);
  assert.equal(cloud.saves.length, 1);
  assert.equal(cloud.saves[0].official, false);
  assert.equal(cloud.saves[0].status, "Proposal");
});

test("each generated opinion updates the same record sequentially", async () => {
  const { store } = makeStore();
  let record = store.createRecord({ id: "ai-1", topic: "의복", memo: "문양 미정", npcs: NPCS });
  const snapshot = {
    topic: "의복",
    memo: "문양 미정",
    npcs: NPCS,
    statuses: {},
    opinions: {},
    errors: {},
    running: true
  };

  NPCS.forEach((npc) => {
    snapshot.statuses[npc.id] = "running";
  });

  for (let index = 0; index < NPCS.length; index += 1) {
    const npc = NPCS[index];
    snapshot.statuses[npc.id] = "done";
    snapshot.opinions[npc.id] = opinion(npc.id, "조건부", npc.id + " 의견");
    record = store.applyRunnerState(record, snapshot);
    const result = await store.save(record);
    assert.equal(result.ok, true);
    const saved = store.get("ai-1");
    assert.equal(Object.keys(saved.opinions).length, index + 1);
    assert.equal(saved.generation.done, index + 1);
    assert.equal(saved.createdAt, record.createdAt);
  }

  snapshot.running = false;
  record = store.applyRunnerState(record, snapshot);
  await store.save(record);
  const finalRecord = store.get("ai-1");
  assert.equal(finalRecord.generation.state, "complete");
  assert.equal(finalRecord.generation.done, 4);
  assert.equal(finalRecord.memo, "문양 미정");
  assert.equal(finalRecord.opinions.raweran.stance, "조건부");
});

test("a failed NPC is stored without losing earlier opinions, and sync can retry", async () => {
  const cloud = makeCloud({
    fail: { code: "500", error: "일시적 오류" }
  });
  const { store } = makeStore({ cloud });
  let record = store.createRecord({ id: "ai-1", topic: "무술", memo: "미정", npcs: NPCS });
  const snapshot = {
    topic: "무술",
    memo: "미정",
    npcs: NPCS,
    statuses: { ruwata: "done", meira: "error", tarun: "done", raweran: "done" },
    opinions: {
      ruwata: opinion("ruwata", "찬성", "루와타 의견"),
      tarun: opinion("tarun", "반대", "타룬 의견"),
      raweran: opinion("raweran", "보류", "라웨란 의견")
    },
    errors: { meira: { message: "AI 서버 오류 (502)", code: "request_failed", status: 502 } },
    running: false
  };
  record = store.applyRunnerState(record, snapshot);

  const first = await store.save(record);
  assert.equal(first.localOk, true);
  assert.equal(first.cloudOk, false);
  assert.equal(store.statusOf("ai-1").state, "error");

  const saved = store.get("ai-1");
  assert.equal(Object.keys(saved.opinions).length, 3);
  assert.equal(saved.errors.meira.status, 502);
  assert.equal(saved.generation.failed, 1);
  assert.equal(saved.generation.state, "partial");

  const retried = await store.sync("ai-1");
  assert.equal(retried.ok, true);
  assert.equal(store.statusOf("ai-1").state, "synced");
  assert.ok(store.get("ai-1").cloudSyncedAt);
  assert.equal(store.get("ai-1").opinions.ruwata.opinion, "루와타 의견");
});

test("logged-out saves stay local and can sync later", async () => {
  const cloud = makeCloud({ available: false });
  const { store } = makeStore({ cloud });
  const record = store.createRecord({ id: "ai-1", topic: "강", memo: "메모", npcs: NPCS });

  const result = await store.save(record);
  assert.equal(result.state, "local");
  assert.equal(store.statusOf("ai-1").state, "local");
  assert.equal(store.get("ai-1").topic, "강");
  assert.equal(cloud.saves.length, 0);

  cloud.availableFlag = true;
  const all = await store.syncAll();
  assert.equal(all.synced, 1);
  assert.equal(cloud.saves.length, 1);
  assert.equal(store.statusOf("ai-1").state, "synced");
});

test("missing cloud table is reported while the local copy remains", async () => {
  const cloud = makeCloud({
    fail: { code: "PGRST205", error: "Could not find the table 'public.meeting_ai_records'" }
  });
  const { store } = makeStore({ cloud });
  const record = store.createRecord({ id: "ai-1", topic: "표", memo: "메모", npcs: NPCS });

  await store.save(record);

  assert.equal(store.statusOf("ai-1").state, "missing");
  assert.equal(store.get("ai-1").topic, "표");
});

test("pull imports newer cloud records and keeps newer local records", async () => {
  const cloud = makeCloud();
  const { store } = makeStore({ cloud });

  const localOld = store.createRecord({ id: "ai-old", topic: "로컬 우선", memo: "", npcs: NPCS });
  localOld.updatedAt = "2026-03-01T00:00:00.000Z";
  store.saveLocal(localOld, { touch: false });

  const localNew = store.createRecord({ id: "ai-new", topic: "로컬 최신", memo: "", npcs: NPCS });
  localNew.updatedAt = "2026-05-01T00:00:00.000Z";
  store.saveLocal(localNew, { touch: false });

  cloud.remote = [
    {
      id: "ai-old",
      topic: "클라우드 최신",
      memo: "클라우드 메모",
      npcs: NPCS,
      updatedAt: "2026-04-01T00:00:00.000Z",
      opinions: { ruwata: opinion("ruwata", "찬성", "클라우드 의견") },
      generation: { state: "partial", total: 4, done: 1, failed: 0 }
    },
    {
      id: "ai-new",
      topic: "오래된 클라우드",
      memo: "",
      npcs: NPCS,
      updatedAt: "2026-04-01T00:00:00.000Z"
    },
    {
      id: "ai-remote",
      topic: "새 클라우드",
      memo: "",
      npcs: NPCS,
      updatedAt: "2026-06-01T00:00:00.000Z"
    }
  ];

  const result = await store.pull();
  assert.equal(result.ok, true);
  assert.equal(store.get("ai-old").topic, "클라우드 최신");
  assert.equal(store.get("ai-old").generation.state, "partial");
  assert.equal(store.get("ai-new").topic, "로컬 최신");
  assert.equal(store.get("ai-remote").topic, "새 클라우드");
  assert.equal(store.get("ai-remote").status, "Proposal");
  assert.equal(store.get("ai-remote").official, false);
});

test("meeting records keep referenced lore and per-NPC usage across save", async () => {
  const { store } = makeStore();
  const lore = [
    {
      id: "a",
      t: "확정 설정",
      c: "language",
      cName: "언어",
      s: "Canon",
      claim: "확정 내용",
      reason: "제목에 '문법' 포함"
    },
    {
      id: "b",
      t: "제안 설정",
      c: "music",
      cName: "음악",
      s: "Proposal",
      claim: "제안 내용",
      reason: "관련 카테고리(음악)"
    }
  ];

  let record = store.createRecord({
    id: "ai-1",
    topic: "문법",
    memo: "메모",
    npcs: NPCS,
    lore,
    searchResult: "found"
  });

  const snapshot = {
    topic: "문법",
    memo: "메모",
    npcs: NPCS,
    lore,
    searchResult: "found",
    statuses: { ruwata: "done", meira: "done", tarun: "pending", raweran: "pending" },
    opinions: {
      ruwata: Object.assign(opinion("ruwata", "찬성", "루와타 의견"), { sourceRefs: ["a"] }),
      meira: Object.assign(opinion("meira", "조건부", "메이라 의견"), { sourceRefs: ["b"] })
    },
    errors: {},
    running: true
  };

  record = store.applyRunnerState(record, snapshot);
  await store.save(record);

  const saved = store.get("ai-1");
  assert.equal(saved.lore.length, 2);
  assert.equal(saved.lore[0].s, "Canon");
  assert.equal(saved.lore[0].reason, "제목에 '문법' 포함");
  assert.deepEqual(saved.loreUsage.a, ["ruwata"]);
  assert.deepEqual(saved.loreUsage.b, ["meira"]);
  assert.equal(saved.searchResult, "found");
  assert.equal(saved.status, "Proposal");
  assert.equal(saved.official, false);
});

test("search result defaults to none when no lore is present", () => {
  const record = storeApi.createRecord({ id: "ai-2", topic: "빈 검색", memo: "", npcs: NPCS });
  assert.equal(record.searchResult, "none");
  assert.deepEqual(record.lore, []);
  assert.deepEqual(record.loreUsage, {});
});

test("runner state keeps proposal status and clears a stale running mark when finished", () => {
  const record = storeApi.createRecord({
    id: "ai-1",
    topic: "군사",
    memo: "미정",
    npcs: NPCS,
    now: () => "2026-02-01T00:00:00.000Z"
  });

  const running = storeApi.applyRunnerState(record, {
    topic: "군사",
    memo: "미정",
    npcs: NPCS,
    statuses: { ruwata: "running", meira: "pending", tarun: "done", raweran: "error" },
    opinions: { tarun: opinion("tarun", "반대", "타룬 의견") },
    errors: { raweran: new Error("실패") },
    running: true
  }, { now: () => "2026-02-01T00:01:00.000Z" });

  assert.equal(running.id, "ai-1");
  assert.equal(running.createdAt, "2026-02-01T00:00:00.000Z");
  assert.equal(running.generation.state, "running");
  assert.equal(running.generation.currentNpcId, "ruwata");
  assert.equal(running.status, "Proposal");
  assert.equal(running.official, false);

  const finished = storeApi.applyRunnerState(running, {
    topic: "군사",
    memo: "미정",
    npcs: NPCS,
    statuses: { ruwata: "pending", meira: "pending", tarun: "done", raweran: "error" },
    opinions: { tarun: opinion("tarun", "반대", "타룬 의견") },
    errors: { raweran: "실패" },
    running: false
  }, { now: () => "2026-02-01T00:02:00.000Z" });

  assert.equal(finished.generation.state, "partial");
  assert.equal(finished.statuses.ruwata, "pending");
  assert.equal(finished.errors.raweran.message, "실패");
  assert.equal(finished.official, false);
});

test("rename changes only the meeting title and never touches Canon fields", async () => {
  const { store } = makeStore();
  const record = storeApi.createRecord({ id: "ai-1", topic: "문법 재정비", memo: "조사 충돌", npcs: NPCS });
  await store.save(record);

  const result = await store.rename("ai-1", "  문법   재정비(구)  ");
  assert.equal(result.ok, true);

  const saved = store.get("ai-1");
  assert.equal(saved.topic, "문법 재정비(구)");
  assert.equal(saved.previousTopic, "문법 재정비");
  assert.equal(saved.status, "Proposal");
  assert.equal(saved.official, false);
  assert.equal(saved.memo, "조사 충돌");
  assert.equal(store.list().length, 1);
});

test("rename rejects an empty title", async () => {
  const { store } = makeStore();
  await store.save(storeApi.createRecord({ id: "ai-1", topic: "제목", memo: "메모", npcs: NPCS }));
  const result = await store.rename("ai-1", "   ");
  assert.equal(result.ok, false);
  assert.equal(store.get("ai-1").topic, "제목");
});

test("remove deletes the local record and the cloud copy so pull cannot revive it", async () => {
  const { store, storage, cloud } = makeStore();
  await store.save(storeApi.createRecord({ id: "ai-1", topic: "지울 회의", memo: "메모", npcs: NPCS }));
  cloud.remote = [JSON.parse(JSON.stringify(store.get("ai-1")))];

  const result = await store.remove("ai-1");
  assert.equal(result.ok, true);
  assert.equal(result.cloudOk, true);
  assert.deepEqual(cloud.removed, ["ai-1"]);
  assert.equal(store.get("ai-1"), null);
  assert.equal(store.list().length, 0);

  const parsed = JSON.parse(storage.getItem(storeApi.KEY));
  assert.deepEqual(Object.keys(parsed.records), []);

  await store.pull();
  assert.equal(store.get("ai-1"), null);
});

test("remove keeps working locally when the cloud delete fails", async () => {
  const { store, cloud } = makeStore();
  await store.save(storeApi.createRecord({ id: "ai-1", topic: "회의", memo: "메모", npcs: NPCS }));
  cloud.removeFail = { code: "not_authenticated" };

  const result = await store.remove("ai-1");
  assert.equal(result.ok, true);
  assert.equal(result.localOk, true);
  assert.equal(result.cloudOk, false);
  assert.equal(store.get("ai-1"), null);
});
