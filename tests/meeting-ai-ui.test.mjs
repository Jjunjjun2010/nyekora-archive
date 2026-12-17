import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ui = require("../village/meeting-ai-ui.js");
const storeApi = require("../village/meeting-ai-store.js");
const meetingStore = require("../village/meeting-store.js");
const meetingArchive = require("../meeting-archive.js");

const NPCS = [
  { id: "ruwata", name: "Ruwata", koName: "루와타", job: "전통 악기 제작자" },
  { id: "meira", name: "Meira", koName: "메이라", job: "직물 장인" },
  { id: "tarun", name: "Tarun", koName: "타룬", job: "강가 주민" },
  { id: "raweran", name: "Raweran", koName: "라웨란", job: "마을 장로" }
];

function makeOpinion(npcId, stance, text) {
  return {
    npcId,
    stance,
    opinion: text,
    focusElement: npcId + "가 주목한 요소",
    reasoning: npcId + "의 판단 이유",
    questions: ["확인 질문"],
    sourceRefs: [],
    uncertainties: ["아직 미정"]
  };
}

function makeEngine(handlers) {
  const calls = [];
  return {
    calls,
    async generateOpinion(payload) {
      calls.push(payload);
      const handler = handlers && handlers[payload.npc.id];
      if (typeof handler === "function") return handler(payload);
      return makeOpinion(payload.npc.id, "찬성", payload.npc.id + "의 의견");
    }
  };
}

test("stanceKey maps server stances to stable badge keys", () => {
  assert.equal(ui.stanceKey("찬성"), "agree");
  assert.equal(ui.stanceKey("조건부"), "conditional");
  assert.equal(ui.stanceKey("조건부 찬성"), "conditional");
  assert.equal(ui.stanceKey("반대"), "oppose");
  assert.equal(ui.stanceKey("보류"), "hold");
  assert.equal(ui.stanceKey("중립"), "hold");
  assert.equal(ui.stanceKey("알 수 없음"), "other");
  assert.equal(ui.stanceKey(""), "other");
});

test("friendlyError explains auth, config, network and rate limits", () => {
  assert.match(ui.friendlyError({ code: "not_authenticated", status: 401 }), /로그인/);
  assert.match(ui.friendlyError({ code: "not_configured" }), /설정/);
  assert.match(ui.friendlyError({ code: "timeout" }), /지연/);
  assert.match(ui.friendlyError({ code: "network" }), /연결/);
  assert.match(ui.friendlyError({ status: 429 }), /너무 많/);
  assert.match(ui.friendlyError({ code: "bad_response" }), /해석/);
  assert.equal(ui.friendlyError({ message: "AI 의견 형식이 올바르지 않습니다." }), "AI 의견 형식이 올바르지 않습니다.");
});

test("friendlyError explains truncated synthesis JSON and retryability", () => {
  const truncated = ui.friendlyError({
    code: "request_failed", type: "parse_error", finishReason: "length", status: 502
  });
  assert.match(truncated, /길어/);
  assert.match(truncated, /재시도 가능/);

  const malformed = ui.friendlyError({ code: "request_failed", type: "parse_error", status: 502 });
  assert.match(malformed, /해석/);
  assert.match(malformed, /재시도 가능/);

  assert.match(ui.friendlyError({ type: "missing_key", status: 500 }), /재시도 불가/);
  assert.match(ui.friendlyError({ status: 429, type: "rate_limit", retryAfter: 12 }), /12초/);
});

test("createRunner validates required inputs", () => {
  const engine = makeEngine();
  assert.throws(() => ui.createRunner({ engine, topic: "", memo: "메모", npcs: NPCS }), /주제/);
  assert.throws(() => ui.createRunner({ engine, topic: "주제", memo: "  ", npcs: NPCS }), /메모/);
  assert.throws(() => ui.createRunner({ engine, topic: "주제", memo: "메모", npcs: [] }), /NPC/);
  assert.throws(() => ui.createRunner({ engine: null, topic: "주제", memo: "메모", npcs: NPCS }), /엔진/);
});

test("runner generates NPC opinions sequentially and passes previous summaries", async () => {
  const engine = makeEngine();
  const memo = "첫 줄\n둘째 줄 " + "메모 ".repeat(300) + "\n단검 사용은 아직 미정이다";
  const runner = ui.createRunner({
    engine,
    topic: "무기 체계",
    memo,
    npcs: NPCS,
    lore: [{ id: "a", t: "A", s: "Canon", claim: "c" }],
    onChange: () => {}
  });

  await runner.run();

  assert.deepEqual(engine.calls.map((call) => call.npc.id), ["ruwata", "meira", "tarun", "raweran"]);
  assert.equal(engine.calls[0].memo, memo);
  assert.equal(engine.calls[0].topic, "무기 체계");
  assert.equal(engine.calls[0].previous.length, 0);
  assert.equal(engine.calls[1].previous[0].npcId, "ruwata");
  assert.equal(engine.calls[3].previous.length, 3);
  assert.equal(engine.calls[0].lore[0].id, "a");

  assert.deepEqual(runner.summary(), { total: 4, done: 4, failed: 0 });
  assert.equal(runner.state.statuses.ruwata, "done");
  assert.equal(runner.state.finished, true);
});

test("a failed NPC keeps earlier opinions and only that NPC is retried", async () => {
  let meiraShouldFail = true;
  const engine = makeEngine({
    meira: () => {
      if (meiraShouldFail) {
        throw Object.assign(new Error("AI 서버 오류 (502)"), {
          code: "request_failed",
          status: 502
        });
      }
      return makeOpinion("meira", "조건부", "재시도에서 성공한 의견");
    }
  });

  const runner = ui.createRunner({
    engine,
    topic: "의복 문양",
    memo: "문양은 아직 미정이다",
    npcs: NPCS,
    onChange: () => {}
  });

  await runner.run();

  assert.equal(runner.state.statuses.ruwata, "done");
  assert.equal(runner.state.statuses.meira, "error");
  assert.equal(runner.state.statuses.tarun, "done");
  assert.equal(runner.state.statuses.raweran, "done");
  assert.ok(runner.state.opinions.ruwata);
  assert.equal(runner.state.opinions.meira, undefined);
  assert.match(ui.friendlyError(runner.state.errors.meira), /502/);
  assert.deepEqual(runner.summary(), { total: 4, done: 3, failed: 1 });

  // 실패한 메이라 뒤의 NPC에게는 성공한 의견만 전달된다.
  const tarunCall = engine.calls.find((call) => call.npc.id === "tarun");
  assert.deepEqual(tarunCall.previous.map((item) => item.npcId), ["ruwata"]);

  meiraShouldFail = false;
  const callsBeforeRetry = engine.calls.length;
  const ok = await runner.retry("meira");

  assert.equal(ok, true);
  assert.equal(engine.calls.length, callsBeforeRetry + 1);
  assert.equal(engine.calls[engine.calls.length - 1].npc.id, "meira");
  assert.equal(runner.state.opinions.meira.opinion, "재시도에서 성공한 의견");
  assert.deepEqual(runner.summary(), { total: 4, done: 4, failed: 0 });
  assert.equal(runner.state.finished, true);
});

test("createRunner records the search result and passes rich lore to the engine", async () => {
  const engine = makeEngine();
  const runner = ui.createRunner({
    engine,
    topic: "주제",
    memo: "메모",
    npcs: NPCS,
    lore: [{ id: "a", t: "A", s: "Canon", claim: "c", reason: "이유" }],
    searchResult: "insufficient",
    onChange: () => {}
  });

  assert.equal(runner.state.searchResult, "insufficient");
  assert.equal(runner.state.lore.length, 1);

  await runner.run();
  assert.equal(engine.calls[0].lore[0].id, "a");
});

test("createRunner defaults the search result to none without lore", () => {
  const runner = ui.createRunner({
    engine: makeEngine(),
    topic: "주제",
    memo: "메모",
    npcs: NPCS,
    onChange: () => {}
  });
  assert.equal(runner.state.searchResult, "none");
  assert.deepEqual(runner.state.lore, []);
});

test("runner ignores a second run and a retry while busy", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const engine = makeEngine({
    ruwata: () => gate.then(() => makeOpinion("ruwata", "찬성", "첫 의견"))
  });

  const runner = ui.createRunner({
    engine,
    topic: "축제",
    memo: "축제 날짜는 미정",
    npcs: NPCS,
    onChange: () => {}
  });

  const firstRun = runner.run();
  while (engine.calls.length === 0) await Promise.resolve();

  assert.equal(await runner.run(), false);
  assert.equal(await runner.retry("meira"), false);

  release();
  await firstRun;

  assert.equal(engine.calls.filter((call) => call.npc.id === "ruwata").length, 1);
  assert.deepEqual(runner.summary(), { total: 4, done: 4, failed: 0 });
});


// ---------------------------------------------------------------------------
// 세션 B 3~5단계: 종합 → 결정 → 기록관 Proposal 저장 전체 흐름
// ---------------------------------------------------------------------------

function makeStorage() {
  const map = new Map();
  return {
    map,
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(key, String(value)); },
    removeItem(key) { map.delete(key); }
  };
}

function makeSynthesis(id) {
  return {
    id,
    kind: "ai-synthesis",
    schemaVersion: 1,
    status: "Proposal",
    official: false,
    engineVersion: "ai-synthesis-v1",
    model: "glm-5.3-flash",
    generatedAt: "2026-12-17T05:00:00.000Z",
    repaired: false,
    latencyMs: 900,
    basedOn: {
      opinionNpcIds: ["ruwata", "meira", "tarun", "raweran"],
      missingNpcIds: [],
      failedNpcIds: [],
      loreIds: ["lore-1"],
      creatorNoteId: "",
      creatorNoteAt: "",
      completeness: "complete"
    },
    proposal: {
      title: "유력 제안 제목",
      summary: "채택될 제안 본문",
      rationale: "타당한 이유",
      scope: "적용 범위"
    },
    support: [{ type: "npc", npcId: "ruwata", stance: "찬성", point: "근거 요지" }],
    creatorReflection: {
      addressed: ["창작자 의견 반영"],
      conflicts: ["상충 항목"],
      note: "판단 요약"
    },
    openQuestions: ["미해결 질문"],
    uncertainties: ["불확실성"],
    dissent: [{ npcId: "tarun", point: "반대 요지" }]
  };
}

function setupFlow(decision, options) {
  const storage = makeStorage();
  globalThis.localStorage = storage;
  globalThis.isRO = () => false;
  globalThis.alert = () => {};
  globalThis.E = [];
  globalThis.FL = "";
  globalThis.route = () => {};
  const commits = [];
  globalThis.commit = (type, id, before, after, why, flash) => {
    commits.push({ type, id, before, after, why, flash });
  };
  const canonBefore = JSON.stringify({ v: 1, ent: { "canon-1": { id: "canon-1", s: "Canon" } }, log: [], del: {} });
  storage.setItem("nyekora-archive:v1:db", canonBefore);

  const aiStore = storeApi.createStore({ storage, cloud: null });
  let record = aiStore.createRecord({
    id: "ai-flow", topic: "직물 문양", memo: "메모 원문",
    npcs: NPCS, lore: [{ id: "lore-1", t: "자료", s: "Canon", claim: "근거" }]
  });
  const statuses = {};
  const opinions = {};
  NPCS.forEach((npc) => {
    statuses[npc.id] = "done";
    opinions[npc.id] = makeOpinion(npc.id, "찬성", npc.id + "의 원문 의견");
  });
  record = aiStore.applyRunnerState(record, {
    topic: "직물 문양", memo: "메모 원문", npcs: NPCS,
    statuses, opinions, errors: {}, running: false
  });
  record.creatorNote = { text: "창작자 최종 의견 원문", at: "2026-12-17T05:00:00.000Z", by: "creator" };
  record.synthesis = makeSynthesis("syn-flow");
  record = aiStore.saveLocal(record, { touch: false }).record;

  return { storage, aiStore, record, commits, canonBefore, options };
}

test("canDecide refuses read-only visitors, empty reasons and missing revised text", () => {
  const base = { decision: "adopt", synthesisId: "syn-flow", reason: "사유" };
  assert.equal(ui.canDecide(base).ok, true);
  assert.equal(ui.canDecide(Object.assign({}, base, { readOnly: true })).state, "read_only");
  assert.equal(ui.canDecide(Object.assign({}, base, { reason: "  " })).state, "reason_required");
  assert.equal(ui.canDecide(Object.assign({}, base, { decision: "canon" })).state, "invalid_decision");
  assert.equal(ui.canDecide(Object.assign({}, base, { decision: "revise" })).state, "revised_text_required");
  assert.equal(ui.canDecide(Object.assign({}, base, { decision: "revise", revisedText: "수정본" })).ok, true);
});

test("stanceKey now delegates to the engine's shared implementation", () => {
  const saved = globalThis.NyekoraMeetingAIEngine;
  globalThis.NyekoraMeetingAIEngine = {
    stanceKey(stance) { return stance === "찬성" ? "shared-agree" : "shared-other"; }
  };
  assert.equal(ui.stanceKey("찬성"), "shared-agree");
  globalThis.NyekoraMeetingAIEngine = saved;
  assert.equal(ui.stanceKey("찬성"), "agree"); // 엔진 미로드 시 동일 기본 분류
});

test("buildArchiveEntry is Proposal/non-official and uses the revised final text", () => {
  const { record } = setupFlow("revise");
  const decision = {
    synthesisId: "syn-flow", decision: "revise", revisedText: "창작자가 고친 최종 문장",
    reason: "수정 사유", decidedAt: "2026-12-17T05:30:00.000Z", by: "creator", archivedEntryId: ""
  };
  const entry = ui.buildArchiveEntry(record, record.synthesis, decision);
  assert.equal(entry.s, "Proposal");
  assert.equal(entry.official, false);
  assert.ok(entry.tags.includes("meeting-report"));
  assert.equal(entry.t, "유력 제안 제목");
  assert.match(entry.meeting.report.text, /창작자가 고친 최종 문장/);
  assert.match(entry.meeting.report.text, /수정 사유/);
  assert.match(entry.meeting.report.text, /Proposal/);
  assert.equal(entry.meeting.decision.by, "creator");
  assert.equal(ui.buildArchiveEntry(record, record.synthesis, {
    decision: "hold", reason: "보류"
  }), null); // 보류는 기록관으로 보내지 않는다
});

test("full flow: adopt an AI synthesis and save it to the archive as a Proposal", async () => {
  const ctx = setupFlow("adopt");
  const decided = await ctx.aiStore.decideSynthesis(ctx.record.id, "syn-flow", "adopt", {
    reason: "가장 타당한 안이어서 채택"
  });
  assert.equal(decided.ok, true);

  const archived = await ui.archiveDecision(ctx.record.id, "syn-flow", { store: ctx.aiStore });
  assert.equal(archived.ok, true);
  assert.equal(archived.state, "archived");
  assert.equal(ctx.commits.length, 1);
  const saved = ctx.commits[0].after;
  assert.equal(ctx.commits[0].type, "create");
  assert.equal(saved.s, "Proposal");
  assert.equal(saved.official, false);
  assert.ok(saved.tags.includes("meeting-report"));
  assert.match(saved.meeting.report.text, /채택될 제안 본문/);
  assert.equal(ctx.aiStore.get(ctx.record.id).decisions["syn-flow"].archivedEntryId, archived.entryId);
  assert.equal(ctx.storage.getItem("nyekora-archive:v1:db"), ctx.canonBefore); // Canon 무변경
  assert.equal(meetingStore.listPending().items.length, 0); // 기존 importPending 경로가 대기열 비움
});

test("full flow: partial opinions, revise, then archive the creator's final text", async () => {
  const ctx = setupFlow("revise");
  const record = ctx.aiStore.get(ctx.record.id);
  record.synthesis.basedOn.completeness = "partial";
  record.synthesis.basedOn.opinionNpcIds = ["ruwata", "meira"];
  record.synthesis.basedOn.missingNpcIds = ["tarun", "raweran"];
  ctx.aiStore.saveLocal(record, { touch: false });

  const decided = await ctx.aiStore.decideSynthesis(ctx.record.id, "syn-flow", "revise", {
    revisedText: "창작자가 최종 수정한 제안",
    reason: "적용 범위를 좁힘"
  });
  assert.equal(decided.decision.revisedText, "창작자가 최종 수정한 제안");

  const archived = await ui.archiveDecision(ctx.record.id, "syn-flow", { store: ctx.aiStore });
  assert.equal(archived.ok, true);
  const saved = ctx.commits[0].after;
  assert.equal(saved.s, "Proposal");
  assert.match(saved.meeting.report.text, /창작자가 최종 수정한 제안/);
  assert.match(saved.meeting.report.text, /적용 범위를 좁힘/);
});

test("hold and reject stay in the meeting record and are never sent to the archive", async () => {
  for (const kind of ["hold", "reject"]) {
    const ctx = setupFlow(kind);
    await ctx.aiStore.decideSynthesis(ctx.record.id, "syn-flow", kind, { reason: "추후 검토" });
    const blocked = await ui.archiveDecision(ctx.record.id, "syn-flow", { store: ctx.aiStore });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.state, "not_adopted");
    assert.equal(ctx.commits.length, 0);
    assert.equal(ctx.aiStore.get(ctx.record.id).decisions["syn-flow"].decision, kind);
  }
});

test("duplicate archive saves and read-only visitors are blocked", async () => {
  const ctx = setupFlow("adopt");
  await ctx.aiStore.decideSynthesis(ctx.record.id, "syn-flow", "adopt", { reason: "채택" });
  await ui.archiveDecision(ctx.record.id, "syn-flow", { store: ctx.aiStore });
  const duplicate = await ui.archiveDecision(ctx.record.id, "syn-flow", { store: ctx.aiStore });
  assert.equal(duplicate.state, "already_archived");
  assert.equal(ctx.commits.length, 1);

  const readOnly = await ui.archiveDecision(ctx.record.id, "syn-flow", {
    store: ctx.aiStore, readOnly: true
  });
  assert.equal(readOnly.state, "read_only");
});

test("synthesis and decision survive a reload, and legacy records still open", async () => {
  const ctx = setupFlow("adopt");
  await ctx.aiStore.decideSynthesis(ctx.record.id, "syn-flow", "adopt", { reason: "사유" });
  ui.archiveDecision(ctx.record.id, "syn-flow", { store: ctx.aiStore });

  // 새로고침 = 같은 storage로 새 스토어 인스턴스 생성
  const freshStore = storeApi.createStore({ storage: ctx.storage, cloud: null });
  const restored = freshStore.get(ctx.record.id);
  assert.equal(restored.synthesis.id, "syn-flow");
  assert.equal(restored.decisions["syn-flow"].decision, "adopt");
  assert.equal(restored.decisions["syn-flow"].reason, "사유");
  assert.ok(restored.decisions["syn-flow"].archivedEntryId);
  assert.equal(restored.creatorNote.text, "창작자 최종 의견 원문");
  assert.equal(Object.keys(restored.opinions).length, 4);
  assert.equal(restored.status, "Proposal");
  assert.equal(restored.official, false);

  const legacy = { id: "ai-old", topic: "과거 회의", memo: "메모", npcs: NPCS,
    opinions: { ruwata: makeOpinion("ruwata", "찬성", "예전 의견") } };
  ctx.storage.setItem("nyekora-village:ai-meetings:v1", JSON.stringify({
    version: 1, records: { "ai-old": legacy }, updatedAt: ""
  }));
  assert.equal(freshStore.get("ai-old").opinions.ruwata.opinion, "예전 의견");
  assert.equal(freshStore.get("ai-old").synthesis, undefined);
});
