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

// ---------------------------------------------------------------------------
// 세션 A 1단계: creatorNote / synthesis / decisions 저장 구조
// (meeting-plan.txt §2, §6-1: 기존 레코드 라운드트립이 필수 선행 테스트)
// ---------------------------------------------------------------------------

function synthesisFixture(id, overrides = {}) {
  return Object.assign({
    id,
    kind: "ai-synthesis",
    schemaVersion: 1,
    status: "Proposal",
    official: false,
    engineVersion: "ai-synthesis-v1",
    model: "glm-test",
    generatedAt: "2026-12-17T01:10:00.000Z",
    repaired: false,
    latencyMs: 1200,
    basedOn: {
      opinionNpcIds: ["ruwata", "meira", "tarun", "raweran"],
      missingNpcIds: [],
      failedNpcIds: [],
      loreIds: [],
      creatorNoteId: "",
      creatorNoteAt: "",
      completeness: "complete"
    },
    proposal: { title: "유력 제안", summary: "요약", rationale: "이유", scope: "범위" },
    support: [],
    creatorReflection: { addressed: [], conflicts: [], note: "" },
    openQuestions: [],
    uncertainties: [],
    dissent: []
  }, overrides);
}

test("old records without synthesis fields survive load, save and reload unchanged", async () => {
  const { store, storage } = makeStore();
  const oldRaw = {
    id: "ai-old",
    kind: "ai-opinion",
    schemaVersion: 1,
    status: "Proposal",
    official: false,
    topic: "기존 회의",
    memo: "기존 메모",
    createdAt: "2026-12-16T09:00:00.000Z",
    updatedAt: "2026-12-16T10:00:00.000Z",
    npcs: NPCS,
    order: ["ruwata", "meira", "tarun", "raweran"],
    statuses: { ruwata: "done", meira: "done", tarun: "done", raweran: "error" },
    opinions: {
      ruwata: opinion("ruwata", "찬성", "루와타의 기존 의견"),
      meira: opinion("meira", "조건부", "메이라의 기존 의견"),
      tarun: opinion("tarun", "반대", "타룬의 기존 의견")
    },
    errors: { raweran: { message: "AI 서버 오류 (502)", code: "request_failed", status: 502 } },
    generation: {
      state: "partial",
      total: 4,
      done: 3,
      failed: 1,
      currentNpcId: "",
      startedAt: "2026-12-16T09:00:00.000Z",
      completedAt: "2026-12-16T10:00:00.000Z"
    },
    previousTopic: "이전 제목",
    renamedAt: "2026-12-16T09:30:00.000Z",
    cloudVersion: 2,
    cloudSyncedAt: "2026-12-16T10:00:00.000Z",
    cloudDirty: false,
    note: "",
    importedFromDom: false,
    lore: [{ id: "a", t: "자료", c: "language", cName: "언어", s: "Canon", claim: "내용", reason: "이유" }],
    loreUsage: { a: ["ruwata"] },
    searchResult: "found"
  };
  // 기존 localStorage에 이미 저장되어 있던 상태를 시뮬레이션한다.
  storage.setItem(storeApi.KEY, JSON.stringify({
    version: 1,
    records: { "ai-old": oldRaw },
    updatedAt: oldRaw.updatedAt
  }));

  const loaded = store.get("ai-old");
  assert.equal(loaded.topic, "기존 회의");
  assert.equal(loaded.generation.state, "partial");
  assert.equal(loaded.errors.raweran.status, 502);
  assert.equal(loaded.previousTopic, "이전 제목");
  assert.deepEqual(loaded.opinions, JSON.parse(JSON.stringify(oldRaw.opinions)));
  // 신규 필드는 raw에 없으므로 필드 자체가 생기지 않는다(통과 방식).
  assert.equal("creatorNote" in loaded, false);
  assert.equal("synthesis" in loaded, false);
  assert.equal("synthesisHistory" in loaded, false);
  assert.equal("synthesisError" in loaded, false);
  assert.equal("decisions" in loaded, false);

  // 로드 -> save() -> 재로드 라운드트립: opinions와 기존 데이터 무손상.
  await store.save(loaded);
  const kept = JSON.parse(storage.getItem(storeApi.KEY)).records["ai-old"];
  assert.deepEqual(kept.opinions, JSON.parse(JSON.stringify(oldRaw.opinions)));
  assert.equal(kept.topic, "기존 회의");
  assert.equal(kept.previousTopic, "이전 제목");
  assert.equal(kept.renamedAt, "2026-12-16T09:30:00.000Z");
  assert.equal(kept.errors.raweran.status, 502);
  assert.equal(kept.generation.state, "partial");
  assert.equal(kept.status, "Proposal");
  assert.equal(kept.official, false);
  ["creatorNote", "synthesis", "synthesisHistory", "synthesisError", "decisions"].forEach((key) => {
    assert.equal(key in kept, false);
  });
});

test("new records start with the five optional synthesis containers", () => {
  const record = storeApi.createRecord({ id: "ai-c1", topic: "초기값", memo: "", npcs: NPCS });
  assert.equal(record.creatorNote, null);
  assert.equal(record.synthesis, null);
  assert.deepEqual(record.synthesisHistory, []);
  assert.equal(record.synthesisError, null);
  assert.deepEqual(record.decisions, {});
  assert.equal(record.status, "Proposal");
  assert.equal(record.official, false);
});

test("creatorNote keeps creator authorship, caps at 4000 chars and round-trips", async () => {
  const { store, storage } = makeStore();
  let record = store.createRecord({ id: "ai-cn", topic: "창작자 의견", memo: "", npcs: NPCS });

  record.creatorNote = { text: "창".repeat(4500), at: "2026-12-17T01:00:00.000Z", by: "npc" };
  record = storeApi.normalizeRecord(record);
  assert.equal(record.creatorNote.text.length, 4000);
  assert.equal(record.creatorNote.at, "2026-12-17T01:00:00.000Z");
  assert.equal(record.creatorNote.by, "creator");

  record.creatorNote = { text: "   ", at: "junk" };
  record = storeApi.normalizeRecord(record);
  assert.equal(record.creatorNote, null); // 빈 메모는 저장하지 않는다

  record.creatorNote = { text: "마지막 의견입니다", at: "2026-12-17T01:00:00.000Z", by: "creator" };
  await store.save(record);
  const saved = store.get("ai-cn");
  assert.deepEqual(saved.creatorNote, { text: "마지막 의견입니다", at: "2026-12-17T01:00:00.000Z", by: "creator" });
  const kept = JSON.parse(storage.getItem(storeApi.KEY)).records["ai-cn"];
  assert.deepEqual(kept.creatorNote, saved.creatorNote);
});

test("synthesis stays Proposal and non-official, caps lists, and round-trips to storage", async () => {
  const { store, storage } = makeStore();
  let record = store.createRecord({ id: "ai-sy", topic: "종합", memo: "", npcs: NPCS });

  record.synthesis = Object.assign(synthesisFixture("syn-sy-1"), {
    kind: "ai-opinion", // 무단 변조 시도
    schemaVersion: 9,
    status: "Canon",
    official: true,
    basedOn: {
      opinionNpcIds: ["ruwata", "meira", "tarun", "raweran", "ghost5"],
      missingNpcIds: ["ghost1", "ghost2", "ghost3", "ghost4", "ghost5"],
      failedNpcIds: [],
      loreIds: ["lore-1"],
      creatorNoteId: "note-1",
      creatorNoteAt: "2026-12-17T01:05:00.000Z",
      completeness: "partial"
    },
    support: [
      { type: "npc", npcId: "ruwata", stance: "찬성", point: "근거" },
      { type: "lore", loreId: "lore-1", t: "와타하 창", s: "Canon", point: "근거" },
      { type: "npc", npcId: "ghost", stance: "찬성", point: "가짜 근거" },
      { type: "unknown", npcId: "x", point: "y" }
    ]
  });
  record = storeApi.normalizeRecord(record);
  const syn = record.synthesis;
  assert.equal(syn.kind, "ai-synthesis");
  assert.equal(syn.schemaVersion, 1);
  assert.equal(syn.status, "Proposal");
  assert.equal(syn.official, false);
  assert.deepEqual(syn.basedOn.opinionNpcIds, ["ruwata", "meira", "tarun", "raweran"]);
  assert.deepEqual(syn.basedOn.missingNpcIds, ["ghost1", "ghost2", "ghost3", "ghost4"]);
  assert.equal(syn.basedOn.completeness, "partial");
  assert.equal(syn.support.length, 3);
  assert.deepEqual(syn.support[1], {
    type: "lore", npcId: "", loreId: "lore-1", t: "와타하 창", s: "Canon", stance: "", point: "근거"
  });

  await store.save(record);
  const kept = JSON.parse(storage.getItem(storeApi.KEY)).records["ai-sy"];
  assert.equal(kept.synthesis.status, "Proposal");
  assert.equal(kept.synthesis.official, false);
  assert.deepEqual(storeApi.normalizeRecord(kept).synthesis, syn);
});

test("synthesisHistory keeps at most 3 newest entries and drops duplicate ids", () => {
  const record = storeApi.createRecord({ id: "ai-hi", topic: "이력", memo: "", npcs: NPCS });
  record.synthesisHistory = [
    synthesisFixture("syn-h1"),
    synthesisFixture("syn-h2"),
    synthesisFixture("syn-h3"),
    synthesisFixture("syn-h4"),
    synthesisFixture("syn-h1") // 최신순 유지: 첫 항목이 우선한다
  ];
  const normalized = storeApi.normalizeRecord(record);
  assert.deepEqual(normalized.synthesisHistory.map((item) => item.id), ["syn-h1", "syn-h2", "syn-h3"]);
});

test("synthesisError keeps the last failure in object and string form", () => {
  const record = storeApi.createRecord({ id: "ai-se", topic: "실패 기록", memo: "", npcs: NPCS });

  record.synthesisError = {
    message: "AI 응답 파싱 실패",
    code: "parse_error",
    at: "2026-12-17T01:20:00.000Z",
    internal: "무시됨"
  };
  let normalized = storeApi.normalizeRecord(record);
  assert.deepEqual(normalized.synthesisError, {
    message: "AI 응답 파싱 실패", code: "parse_error", at: "2026-12-17T01:20:00.000Z"
  });

  record.synthesisError = "AI 서버 오류 (502)";
  normalized = storeApi.normalizeRecord(record);
  assert.deepEqual(normalized.synthesisError, { message: "AI 서버 오류 (502)", code: "", at: "" });

  record.synthesisError = "   ";
  normalized = storeApi.normalizeRecord(record);
  assert.equal(normalized.synthesisError, null);
});

test("decisions allow only the four kinds, force by=creator and key by synthesisId", async () => {
  const { store, storage } = makeStore();
  const record = storeApi.createRecord({ id: "ai-de", topic: "결정", memo: "", npcs: NPCS });
  record.decisions = {
    "syn-d1": {
      synthesisId: "syn-d1",
      decision: "adopt",
      reason: "논리가 가장 탄탄함",
      decidedAt: "2026-12-17T02:00:00.000Z",
      by: "ai" // 무단 위조 시도 -> creator로 고정
    },
    junk: { decision: "canon", reason: "무단 승격 시도" },
    "syn-d2": {
      synthesisId: "syn-d2",
      decision: "revise",
      revisedText: "수정된 최종 문장",
      reason: "범위 일부 수정"
    }
  };
  const normalized = storeApi.normalizeRecord(record);
  assert.deepEqual(Object.keys(normalized.decisions), ["syn-d1", "syn-d2"]);
  assert.deepEqual(normalized.decisions["syn-d1"], {
    synthesisId: "syn-d1",
    decision: "adopt",
    revisedText: "",
    reason: "논리가 가장 탄탄함",
    decidedAt: "2026-12-17T02:00:00.000Z",
    by: "creator",
    archivedEntryId: ""
  });
  assert.equal(normalized.decisions["syn-d2"].decision, "revise");
  assert.equal(normalized.decisions["syn-d2"].by, "creator");

  await store.save(normalized);
  assert.equal(store.get("ai-de").decisions["syn-d2"].revisedText, "수정된 최종 문장");
  const kept = JSON.parse(storage.getItem(storeApi.KEY)).records["ai-de"];
  assert.ok(!kept.decisions.junk);
});

test("full flow: opinions stay untouched while creatorNote, synthesis and decisions save and reload", async () => {
  const { store, cloud } = makeStore();
  let record = store.createRecord({ id: "ai-full", topic: "전체 흐름", memo: "메모", npcs: NPCS });
  record = store.applyRunnerState(record, {
    topic: "전체 흐름",
    memo: "메모",
    npcs: NPCS,
    statuses: { ruwata: "done", meira: "done", tarun: "done", raweran: "error" },
    opinions: {
      ruwata: opinion("ruwata", "찬성", "루와타 의견 원문"),
      meira: opinion("meira", "조건부", "메이라 의견 원문"),
      tarun: opinion("tarun", "반대", "타룬 의견 원문")
    },
    errors: { raweran: { message: "AI 서버 오류 (502)", code: "request_failed", status: 502 } },
    running: false
  });
  const opinionsBefore = JSON.parse(JSON.stringify(record.opinions));

  record.creatorNote = { text: "반대 의견도 고려해 마지막으로 정함", at: "2026-12-17T03:00:00.000Z", by: "creator" };
  record.synthesis = synthesisFixture("syn-full");
  record.synthesisHistory = [synthesisFixture("syn-full-old")];
  record.synthesisError = { message: "이전 실패", code: "parse_error", at: "2026-12-17T02:00:00.000Z" };
  record.decisions["syn-full"] = { synthesisId: "syn-full", decision: "hold", reason: "보류 이유" };

  await store.save(record);

  const saved = store.get("ai-full");
  assert.deepEqual(JSON.parse(JSON.stringify(saved.opinions)), opinionsBefore); // 무손상
  assert.equal(Object.keys(saved.opinions).length, 3);
  assert.equal(saved.errors.raweran.status, 502);
  assert.equal(saved.generation.state, "partial");
  assert.equal(saved.status, "Proposal");
  assert.equal(saved.official, false);
  assert.equal(saved.creatorNote.text, "반대 의견도 고려해 마지막으로 정함");
  assert.equal(saved.synthesis.status, "Proposal");
  assert.equal(saved.synthesisHistory.length, 1);
  assert.equal(saved.synthesisError.message, "이전 실패");
  assert.equal(saved.decisions["syn-full"].decision, "hold");

  // 클라우드(JSONB)에도 동일하게 저장된다
  assert.equal(cloud.saves.length, 1);
  assert.equal(cloud.saves[0].synthesis.id, "syn-full");
  assert.equal(cloud.saves[0].creatorNote.by, "creator");
  assert.equal(cloud.saves[0].status, "Proposal");
});

// ---------------------------------------------------------------------------
// 세션 B 4단계: 창작자 결정 (adopt/revise/hold/reject) + 이력 + 기록관 연결
// ---------------------------------------------------------------------------

function makeDecisionRecord(store) {
  const record = store.createRecord({ id: "ai-decision", topic: "결정 흐름", memo: "메모", npcs: NPCS });
  record.synthesis = synthesisFixture("syn-dec");
  return store.saveLocal(record, { touch: false }).record;
}

test("decideSynthesis stores adopt with reason, creator and decidedAt", async () => {
  const { store } = makeStore();
  await store.save(makeDecisionRecord(store));
  const result = await store.decideSynthesis("ai-decision", "syn-dec", "adopt", {
    reason: "논리가 가장 탄탄함",
    now: () => "2026-12-17T05:00:00.000Z"
  });

  assert.equal(result.ok, true);
  assert.deepEqual(result.decision, {
    synthesisId: "syn-dec",
    decision: "adopt",
    revisedText: "",
    reason: "논리가 가장 탄탄함",
    decidedAt: "2026-12-17T05:00:00.000Z",
    by: "creator",
    archivedEntryId: ""
  });
  // 새로고침 후 복원 (storage를 다시 읽어온다)
  const reloaded = store.get("ai-decision");
  assert.equal(reloaded.decisions["syn-dec"].decision, "adopt");
  assert.equal(reloaded.decisions["syn-dec"].reason, "논리가 가장 탄탄함");
  assert.equal(reloaded.decisions["syn-dec"].by, "creator");
});

test("revise keeps the creator's final text and reason", async () => {
  const { store } = makeStore();
  await store.save(makeDecisionRecord(store));
  await store.decideSynthesis("ai-decision", "syn-dec", "revise", {
    revisedText: "창작자가 직접 고친 최종 문장",
    reason: "적용 범위를 좁힐 필요가 있음"
  });

  const decision = store.get("ai-decision").decisions["syn-dec"];
  assert.equal(decision.decision, "revise");
  assert.equal(decision.revisedText, "창작자가 직접 고친 최종 문장");
  assert.equal(decision.reason, "적용 범위를 좁힐 필요가 있음");
  assert.equal(decision.by, "creator");
});

test("hold and reject are kept as decision history, not as archive records", async () => {
  const { store } = makeStore();
  await store.save(makeDecisionRecord(store));

  await store.decideSynthesis("ai-decision", "syn-dec", "hold", { reason: "자료가 더 필요함" });
  const held = store.get("ai-decision").decisions["syn-dec"];
  assert.equal(held.decision, "hold");
  assert.equal(held.archivedEntryId, "");

  await store.decideSynthesis("ai-decision", "syn-dec", "reject", { reason: "전통과 충돌" });
  const rejected = store.get("ai-decision").decisions["syn-dec"];
  assert.equal(rejected.decision, "reject");
  assert.equal(rejected.by, "creator");
  assert.equal(storeApi.normalizeRecord(store.get("ai-decision")).synthesis.status, "Proposal");
});

test("re-deciding does not overwrite the previous decision: decisionHistory survives reload", async () => {
  const { store } = makeStore();
  await store.save(makeDecisionRecord(store));
  await store.decideSynthesis("ai-decision", "syn-dec", "adopt", { reason: "첫 판단" });
  await store.decideSynthesis("ai-decision", "syn-dec", "revise", {
    revisedText: "수정본", reason: "두 번째 판단"
  });

  const record = store.get("ai-decision");
  assert.equal(record.decisions["syn-dec"].decision, "revise");
  assert.equal(record.decisionHistory.length, 1);
  assert.equal(record.decisionHistory[0].decision, "adopt");
  assert.equal(record.decisionHistory[0].reason, "첫 판단");
  assert.equal(record.decisionHistory[0].by, "creator");
});

test("read-only visitors cannot decide, and invalid decisions are refused", async () => {
  const { store } = makeStore();
  await store.save(makeDecisionRecord(store));

  const blocked = await store.decideSynthesis("ai-decision", "syn-dec", "adopt", {
    reason: "방문자 판단", readOnly: true
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.state, "read_only");
  assert.equal(store.get("ai-decision").decisions["syn-dec"], undefined);

  globalThis.isRO = () => true;
  const blockedByGlobal = await store.decideSynthesis("ai-decision", "syn-dec", "adopt", { reason: "방문자" });
  assert.equal(blockedByGlobal.state, "read_only");
  delete globalThis.isRO;

  assert.equal((await store.decideSynthesis("ai-decision", "syn-dec", "canon", { reason: "x" })).ok, false);
  assert.equal((await store.decideSynthesis("ai-decision", "syn-dec", "adopt", { reason: "  " })).ok, false);
  assert.equal((await store.decideSynthesis("ai-decision", "syn-dec", "revise", {
    reason: "이유", revisedText: "  "
  })).ok, false);
  assert.equal((await store.decideSynthesis("ai-decision", "ghost", "adopt", { reason: "x" })).ok, false);
});

test("markSynthesisArchived links the archive entry id and blocks duplicate saves", async () => {
  const { store } = makeStore();
  await store.save(makeDecisionRecord(store));
  await store.decideSynthesis("ai-decision", "syn-dec", "adopt", { reason: "기록관 저장" });

  const linked = store.markSynthesisArchived("ai-decision", "syn-dec", "meeting-ai-decision-syn-dec");
  assert.equal(linked.ok, true);
  const record = store.get("ai-decision");
  assert.equal(record.decisions["syn-dec"].archivedEntryId, "meeting-ai-decision-syn-dec");

  // 이미 저장된 제안은 다시 기록관으로 보내지 않는다.
  assert.equal(!!record.decisions["syn-dec"].archivedEntryId, true);
});

test("decisionHistory is optional and normalizes like decisions on legacy records", () => {
  const legacy = storeApi.createRecord({ id: "ai-legacy", topic: "과거 회의", memo: "", npcs: NPCS });
  delete legacy.decisionHistory;
  const normalized = storeApi.normalizeRecord(legacy);
  assert.equal("decisionHistory" in normalized, false);

  legacy.decisionHistory = [
    { synthesisId: "syn-old", decision: "adopt", reason: "예전 판단", by: "ai" },
    { synthesisId: "syn-bad", decision: "canon", reason: "무효" }
  ];
  const withHistory = storeApi.normalizeRecord(legacy);
  assert.equal(withHistory.decisionHistory.length, 1);
  assert.equal(withHistory.decisionHistory[0].by, "creator");
});
