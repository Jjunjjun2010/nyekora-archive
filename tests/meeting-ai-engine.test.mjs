import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const engine = require("../village/meeting-ai-engine.js");
const storeApi = require("../village/meeting-ai-store.js");

const NPC_LIST = [
  { id: "ruwata", name: "Ruwata", koName: "루와타", job: "전통 악기 제작자", personality: "신중", knowledge: ["수랄라"], lens: "재료와 소리", values: ["검증"] },
  { id: "meira", name: "Meira", koName: "메이라", job: "직물 장인", personality: "꼼꼼", knowledge: ["직물"], lens: "실과 옷감", values: ["쓰임"] },
  { id: "tarun", name: "Tarun", koName: "타룬", job: "강가 주민", personality: "활발", knowledge: ["강"], lens: "강과 현장", values: ["경험"] },
  { id: "raweran", name: "Raweran", koName: "라웨란", job: "마을 장로", personality: "신중", knowledge: ["구전"], lens: "구전과 관습", values: ["기억"] }
];

function setNpcProvider(list) {
  globalThis.NyekoraMeetingNpcs = {
    list() {
      return list || NPC_LIST;
    }
  };
}

function makeOpinion(npcId, stance, text) {
  return {
    npcId,
    stance,
    opinion: text,
    focusElement: npcId + "의 주목 요소",
    reasoning: npcId + "의 판단 이유",
    questions: [],
    sourceRefs: [],
    uncertainties: []
  };
}

test("generateOpinion passes the full memo unchanged and sanitizes the NPC", async () => {
  setNpcProvider();
  const memo = "첫 문장\n" + "아주 긴 메모 내용 ".repeat(400) + "\n마지막 문장: 단검은 아직 미정이다";
  let captured = null;

  globalThis.NyekoraMeetingAI = {
    async opinion(payload) {
      captured = payload;
      return { ok: true, opinion: makeOpinion(payload.npc.id, "조건부", "의견") };
    }
  };

  const result = await engine.generateOpinion({
    topic: "무기 체계",
    memo,
    npc: Object.assign({}, NPC_LIST[0], { secretField: "무시되어야 함" }),
    lore: [
      { id: "a", t: "A", s: "Canon", claim: "c" },
      { id: "b", t: "B", s: "Rejected", claim: "c" }
    ],
    previous: []
  });

  assert.equal(result.npcId, "ruwata");
  assert.equal(captured.memo, memo);
  assert.equal(captured.topic, "무기 체계");
  assert.equal(captured.npc.secretField, undefined);
  assert.deepEqual(captured.lore.map((item) => item.id), ["a"]);
});

test("generateOpinions runs in order and passes previous summaries", async () => {
  setNpcProvider();
  const calls = [];

  globalThis.NyekoraMeetingAI = {
    async opinion(payload) {
      calls.push({ npcId: payload.npc.id, previousCount: payload.previous.length });
      return {
        ok: true,
        opinion: makeOpinion(
          payload.npc.id,
          payload.npc.id === "raweran" ? "보류" : "조건부",
          payload.npc.id + "만의 의견"
        )
      };
    }
  };

  const opinions = await engine.generateOpinions({
    topic: "창과 무술",
    memo: "메모",
    npcs: NPC_LIST,
    lore: []
  });

  assert.deepEqual(calls.map((call) => call.npcId), ["ruwata", "meira", "tarun", "raweran"]);
  assert.deepEqual(calls.map((call) => call.previousCount), [0, 1, 2, 3]);
  assert.equal(new Set(opinions.map((item) => item.opinion)).size, 4);
});

test("collectLore filters statuses and respects the limit", () => {
  globalThis.NyekoraLore = {
    getRelevant() {
      return {
        items: [
          { id: "a", t: "A", s: "Canon", claim: "c" },
          { id: "b", t: "B", s: "Rejected", claim: "c" },
          { id: "c", t: "C", s: "Proposal", claim: "c" },
          { id: "d", t: "D", s: "Unknown", claim: "c" },
          { id: "e", t: "E", s: "Conflict", claim: "c" }
        ]
      };
    }
  };
  const items = engine.collectLore("주제", "메모", 3);
  assert.equal(items.length, 3);
  assert.deepEqual(items.map((item) => item.s), ["Canon", "Proposal", "Unknown"]);

  delete globalThis.NyekoraLore;
  assert.deepEqual(engine.collectLore("주제", "메모"), []);
});

test("sanitizeNpc rejects unknown NPC ids", () => {
  assert.equal(engine.sanitizeNpc({ id: "intruder" }), null);
  assert.equal(engine.sanitizeNpc(NPC_LIST[1]).id, "meira");
});

test("demo returns Proposal metadata and four opinions", async () => {
  setNpcProvider();
  globalThis.NyekoraLore = {
    getRelevant() {
      return { items: [{ id: "a", t: "A", s: "Canon", claim: "c" }] };
    }
  };
  globalThis.NyekoraMeetingAI = {
    async opinion(payload) {
      return { ok: true, opinion: makeOpinion(payload.npc.id, "조건부", payload.npc.id + " 의견") };
    }
  };

  const result = await engine.demo("사원과 건국 조상", "메모", { onProgress() {} });
  assert.equal(result.status, "Proposal");
  assert.equal(result.official, false);
  assert.equal(result.opinions.length, 4);
  assert.deepEqual(result.lore.map((item) => item.id), ["a"]);
});

test("generateOpinions treats an empty npcs array as not provided", async () => {
  setNpcProvider();
  let calls = 0;
  globalThis.NyekoraMeetingAI = {
    async opinion(payload) {
      calls += 1;
      return { ok: true, opinion: makeOpinion(payload.npc.id, "조건부", payload.npc.id) };
    }
  };

  const opinions = await engine.generateOpinions({
    topic: "t",
    memo: "m",
    npcs: [],
    lore: []
  });
  assert.equal(calls, 4);
  assert.equal(opinions.length, 4);
});

test("NPC list falls back to get(id) when list() is empty", () => {
  const provider = {
    list() {
      return [];
    },
    get(id) {
      return NPC_LIST.find((npc) => npc.id === id) || null;
    }
  };
  assert.equal(engine.providerList(provider).length, 4);
});

test("resolveNpcList uses the provider when no explicit list is given", async () => {
  setNpcProvider();
  const list = await engine.resolveNpcList();
  assert.equal(list.length, 4);
  assert.deepEqual(list.map((npc) => npc.id), ["ruwata", "meira", "tarun", "raweran"]);
});

test("missing NPC provider produces a diagnostic error", async () => {
  delete globalThis.NyekoraMeetingNpcs;
  delete globalThis.NyekoraMeetingAI;
  await assert.rejects(
    () => engine.generateOpinions({ topic: "t", memo: "m", lore: [] }),
    /meeting-npcs\.js|NyekoraMeetingNpcs/
  );
});

test("generateOpinion requires a valid client", async () => {
  setNpcProvider();
  delete globalThis.NyekoraMeetingAI;
  await assert.rejects(
    () => engine.generateOpinion({ topic: "t", memo: "m", npc: NPC_LIST[0] }),
    /AI 클라이언트/
  );
});

test("collectMeetingLore returns rich lore when the provider supports it", () => {
  globalThis.NyekoraLore = {
    getMeetingLore() {
      return {
        all: [{ id: "a", t: "A", s: "Canon", claim: "c" }],
        searchResult: "found",
        statusCounts: { Canon: 1, Proposal: 0, Unknown: 0, Conflict: 0 }
      };
    }
  };

  const rich = engine.collectMeetingLore("주제", "메모");
  assert.equal(rich.searchResult, "found");
  assert.equal(rich.all[0].id, "a");

  delete globalThis.NyekoraLore;
  assert.equal(engine.collectMeetingLore("주제", "메모"), null);
});

test("collectMeetingLore returns null when only legacy getRelevant exists", () => {
  globalThis.NyekoraLore = {
    getRelevant() {
      return { items: [{ id: "a", t: "A", s: "Canon", claim: "c" }] };
    }
  };
  assert.equal(engine.collectMeetingLore("주제", "메모"), null);
  delete globalThis.NyekoraLore;
});

test("buildLoreUsage maps referenced lore ids to NPC ids", () => {
  const usage = engine.buildLoreUsage(
    [{ id: "a" }, { id: "b" }, { id: "c" }],
    {
      ruwata: { sourceRefs: ["a", "zzz"] },
      meira: { sourceRefs: ["a", "b"] },
      tarun: { sourceRefs: [] }
    }
  );

  assert.deepEqual(usage.a, ["ruwata", "meira"]);
  assert.deepEqual(usage.b, ["meira"]);
  assert.equal(usage.c, undefined);
  assert.equal(usage.zzz, undefined);
});

test("buildLoreUsage ignores opinions that did not cite any provided lore", () => {
  const usage = engine.buildLoreUsage([{ id: "a" }], {
    raweran: { sourceRefs: ["unknown-id"] }
  });
  assert.deepEqual(usage, {});
});

// ---------------------------------------------------------------------------
// 세션 A 2단계: buildSynthesisPayload + stanceKey 공용화
// (meeting-plan.txt §3, §6-2: AI 호출 0회, 서버/UI 미수정)
// ---------------------------------------------------------------------------

function makeRecord(overrides = {}) {
  return Object.assign({
    id: "ai-synthesis-test",
    topic: "직물 문양과 전통",
    memo: "첫 문장\n둘째 문장",
    order: ["ruwata", "meira", "tarun", "raweran"],
    npcs: NPC_LIST,
    statuses: {},
    opinions: {},
    errors: {},
    lore: [],
    loreUsage: {},
    creatorNote: null
  }, overrides);
}

test("buildSynthesisPayload blocks synthesis when there are no opinions", () => {
  const payload = engine.buildSynthesisPayload(makeRecord());

  assert.equal(payload.canSynthesize, false);
  assert.equal(payload.reason, "종합할 의견이 없습니다");
  assert.deepEqual(payload.opinions, []);
  assert.equal(payload.completeness, "partial");
  assert.deepEqual(payload.missingNpcIds, ["ruwata", "meira", "tarun", "raweran"]);
  assert.deepEqual(payload.failedNpcIds, []);
  assert.equal(payload.topic, "직물 문양과 전통");
  assert.equal(payload.memo, "첫 문장\n둘째 문장");
});

test("buildSynthesisPayload allows one opinion as a partial meeting", () => {
  const record = makeRecord({
    opinions: { tarun: makeOpinion("tarun", "찬성", "한 건만 나온 의견") }
  });
  const payload = engine.buildSynthesisPayload(record);

  assert.equal(payload.canSynthesize, true);
  assert.equal(payload.reason, "");
  assert.equal(payload.completeness, "partial");
  assert.equal(payload.opinionCount, 1);
  assert.equal(payload.npcCount, 4);
  assert.deepEqual(payload.missingNpcIds, ["ruwata", "meira", "raweran"]);
  assert.deepEqual(payload.opinions[0], {
    npcId: "tarun",
    stance: "찬성",
    opinion: "한 건만 나온 의견",
    focusElement: "tarun의 주목 요소",
    reasoning: "tarun의 판단 이유",
    questions: [],
    uncertainties: [],
    sourceRefs: []
  });
});

test("buildSynthesisPayload orders successful opinions and reports the failed NPC", () => {
  // 객체 키 순서를 일부러 어긋나게 해 record.order 기준임을 검증한다.
  const record = makeRecord({
    opinions: {
      tarun: makeOpinion("tarun", "반대", "타룬 의견"),
      ruwata: makeOpinion("ruwata", "찬성", "루와타 의견"),
      meira: makeOpinion("meira", "조건부", "메이라 의견")
    },
    statuses: { ruwata: "done", meira: "done", tarun: "done", raweran: "error" },
    errors: { raweran: { message: "AI 서버 오류 (502)", code: "request_failed", status: 502 } }
  });
  const payload = engine.buildSynthesisPayload(record);

  assert.deepEqual(payload.opinions.map((item) => item.npcId), ["ruwata", "meira", "tarun"]);
  assert.equal(payload.completeness, "partial");
  assert.equal(payload.canSynthesize, true);
  assert.deepEqual(payload.failedNpcIds, ["raweran"]);
  assert.deepEqual(payload.missingNpcIds, ["raweran"]);
  assert.deepEqual(payload.dissentHints, {
    agree: ["ruwata"], oppose: ["tarun"], conditional: ["meira"], hold: [], other: []
  });
});

test("buildSynthesisPayload marks a fully completed meeting as complete", () => {
  const opinions = {};
  const statuses = {};
  NPC_LIST.forEach((npc) => {
    opinions[npc.id] = makeOpinion(npc.id, "찬성", npc.id + "의 의견");
    statuses[npc.id] = "done";
  });
  const payload = engine.buildSynthesisPayload(makeRecord({ opinions, statuses }));

  assert.equal(payload.canSynthesize, true);
  assert.equal(payload.completeness, "complete");
  assert.equal(payload.opinionCount, 4);
  assert.deepEqual(payload.opinions.map((item) => item.npcId),
    ["ruwata", "meira", "tarun", "raweran"]);
  assert.deepEqual(payload.missingNpcIds, []);
  assert.deepEqual(payload.failedNpcIds, []);
});

test("buildSynthesisPayload preserves the creator note verbatim", () => {
  const longNote = "창작자 최종 의견 — 원문 유지\n" + "가".repeat(5000);
  const record = makeRecord({
    opinions: { ruwata: makeOpinion("ruwata", "찬성", "의견") },
    creatorNote: { text: longNote, at: "2026-12-17T03:00:00.000Z", by: "creator" }
  });

  assert.equal(engine.buildSynthesisPayload(record).creatorNote, longNote);
  assert.equal(engine.buildSynthesisPayload(record, { text: longNote }).creatorNote, longNote);
  assert.equal(engine.buildSynthesisPayload(record, longNote).creatorNote, longNote);
  assert.equal(engine.buildSynthesisPayload(record).creatorNote.length, longNote.length); // 자르지 않음
});

test("buildSynthesisPayload carries lore up to 12 with statuses, usage and no archive material", () => {
  const lore = [];
  for (let index = 0; index < 13; index += 1) {
    lore.push({
      id: "l" + index,
      t: "자료 " + index,
      s: index % 2 ? "Proposal" : "Canon",
      claim: "근거 " + index,
      c: "language",
      reason: "이유"
    });
  }
  const record = makeRecord({
    opinions: {
      ruwata: Object.assign(makeOpinion("ruwata", "찬성", "의견"), { sourceRefs: ["l0"] })
    },
    lore,
    loreUsage: { l0: ["ruwata"] }
  });

  const payload = engine.buildSynthesisPayload(record);
  assert.equal(payload.lore.length, 12);
  assert.deepEqual(payload.lore[0], lore[0]);
  assert.equal(payload.lore[1].s, "Proposal"); // 참고 자료 상태 유지
  assert.deepEqual(payload.loreUsage, { l0: ["ruwata"] });
  assert.deepEqual(payload.opinions[0].sourceRefs, ["l0"]); // 원문 유지

  const empty = engine.buildSynthesisPayload(makeRecord({
    opinions: { ruwata: makeOpinion("ruwata", "찬성", "의견") }
  }));
  assert.deepEqual(empty.lore, []);
  assert.deepEqual(empty.loreUsage, {});
});

test("stanceKey is shared from the engine and drives dissentHints", () => {
  assert.equal(engine.stanceKey("찬성"), "agree");
  assert.equal(engine.stanceKey("동의"), "agree");
  assert.equal(engine.stanceKey("반대"), "oppose");
  assert.equal(engine.stanceKey("거부"), "oppose");
  assert.equal(engine.stanceKey("조건부 찬성"), "conditional"); // 조건부가 최우선 (기존 UI와 동일)
  assert.equal(engine.stanceKey("보류"), "hold");
  assert.equal(engine.stanceKey("기타 의견"), "other");

  const payload = engine.buildSynthesisPayload(makeRecord({
    opinions: {
      ruwata: makeOpinion("ruwata", "조건부 찬성", "의견1"),
      meira: makeOpinion("meira", "반대", "의견2"),
      tarun: makeOpinion("tarun", "보류", "의견3")
    }
  }));
  assert.deepEqual(payload.dissentHints, {
    agree: [], oppose: ["meira"], conditional: ["ruwata"], hold: ["tarun"], other: []
  });
});

test("buildSynthesisPayload consumes real stored records without any AI client", () => {
  let record = storeApi.createRecord({ id: "ai-compat", topic: "저장 호환", memo: "메모", npcs: NPC_LIST });
  record = storeApi.applyRunnerState(record, {
    topic: "저장 호환",
    memo: "메모",
    npcs: NPC_LIST,
    statuses: { ruwata: "done", meira: "done", tarun: "pending", raweran: "pending" },
    opinions: {
      ruwata: makeOpinion("ruwata", "찬성", "저장된 루와타 의견"),
      meira: makeOpinion("meira", "조건부", "저장된 메이라 의견")
    },
    errors: {},
    running: false
  });
  record.creatorNote = { text: "저장된 최종 의견", at: "2026-12-17T03:00:00.000Z", by: "creator" };
  delete globalThis.NyekoraMeetingAI; // 순수 함수이므로 AI 클라이언트가 없어도 동작한다.

  const payload = engine.buildSynthesisPayload(record);
  assert.equal(payload.canSynthesize, true);
  assert.equal(payload.completeness, "partial");
  assert.equal(payload.creatorNote, "저장된 최종 의견");
  assert.deepEqual(payload.opinions.map((item) => item.npcId), ["ruwata", "meira"]);
  assert.deepEqual(payload.failedNpcIds, []);
  assert.deepEqual(payload.missingNpcIds, ["tarun", "raweran"]);
  assert.deepEqual(Object.keys(payload.opinions[0]), [
    "npcId", "stance", "opinion", "focusElement", "reasoning",
    "questions", "uncertainties", "sourceRefs"
  ]);
  assert.equal(payload.opinions[0].opinion, "저장된 루와타 의견");
});

// ---------------------------------------------------------------------------
// 세션 B 3단계: generateSynthesis — AI 호출 정확히 1회
// ---------------------------------------------------------------------------

function stubSynthesis(overrides = {}) {
  const calls = [];
  globalThis.NyekoraMeetingAI = {
    async synthesis(payload) {
      calls.push(payload);
      return Object.assign({
        ok: true,
        action: "synthesis",
        status: "Proposal",
        official: false,
        model: "glm-5.3-flash",
        synthesis: {
          proposal: { title: "유력 제안", summary: "제안 본문", rationale: "타당한 이유", scope: "적용 범위" },
          support: [{ type: "npc", npcId: "ruwata", stance: "찬성", point: "근거 요지" }],
          creatorReflection: { addressed: ["창작자 의견 반영"], conflicts: ["상충 항목"], note: "판단 요약" },
          openQuestions: ["미해결 질문"],
          uncertainties: ["불확실성"],
          dissent: [{ npcId: "tarun", point: "반대 요지" }]
        },
        repaired: false,
        latency_ms: 900
      }, overrides);
    }
  };
  return calls;
}

function fullOpinions() {
  const opinions = {};
  const statuses = {};
  NPC_LIST.forEach((npc) => {
    opinions[npc.id] = makeOpinion(npc.id, "찬성", npc.id + "의 원문 의견");
    statuses[npc.id] = "done";
  });
  return { opinions, statuses };
}

test("generateSynthesis calls AI exactly once and returns a Proposal synthesis", async () => {
  const calls = stubSynthesis();
  const full = fullOpinions();
  const record = makeRecord({
    opinions: full.opinions,
    statuses: full.statuses,
    lore: [{ id: "lore-1", t: "자료", s: "Canon", claim: "근거" }],
    loreUsage: { "lore-1": ["ruwata"] }
  });

  const synthesis = await engine.generateSynthesis({
    record,
    makeId: () => "syn-test-1",
    now: () => "2026-12-17T04:00:00.000Z"
  });

  assert.equal(calls.length, 1); // 재시도/복구 호출 없음
  assert.deepEqual(calls[0].opinions.map((item) => item.npcId),
    ["ruwata", "meira", "tarun", "raweran"]);
  assert.equal(synthesis.id, "syn-test-1");
  assert.equal(synthesis.kind, "ai-synthesis");
  assert.equal(synthesis.status, "Proposal");
  assert.equal(synthesis.official, false);
  assert.equal(synthesis.model, "glm-5.3-flash");
  assert.equal(synthesis.generatedAt, "2026-12-17T04:00:00.000Z");
  assert.equal(synthesis.latencyMs, 900);
  assert.equal(synthesis.proposal.title, "유력 제안");
  assert.deepEqual(synthesis.creatorReflection.addressed, ["창작자 의견 반영"]);
  assert.deepEqual(synthesis.openQuestions, ["미해결 질문"]);
  assert.deepEqual(synthesis.uncertainties, ["불확실성"]);
  assert.deepEqual(synthesis.dissent, [{ npcId: "tarun", point: "반대 요지" }]);
  assert.equal(synthesis.basedOn.completeness, "complete");
  assert.deepEqual(synthesis.basedOn.loreIds, ["lore-1"]);
  assert.equal("decision" in synthesis, false); // 서버/AI는 결정을 내리지 않는다
  assert.equal("by" in synthesis, false);
});

test("generateSynthesis supports a partial meeting with a creator note", async () => {
  const calls = stubSynthesis();
  const record = makeRecord({
    opinions: {
      ruwata: makeOpinion("ruwata", "찬성", "루와타 의견"),
      meira: makeOpinion("meira", "조건부", "메이라 의견"),
      tarun: makeOpinion("tarun", "반대", "타룬 의견")
    },
    statuses: { ruwata: "done", meira: "done", tarun: "done", raweran: "error" },
    errors: { raweran: { message: "502", code: "request_failed" } }
  });
  const creatorNote = { text: "창작자 최종 의견 원문", at: "2026-12-17T03:30:00.000Z", by: "creator" };

  const synthesis = await engine.generateSynthesis({
    record,
    creatorNote,
    makeId: () => "syn-partial",
    now: () => "2026-12-17T04:00:00.000Z"
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].creatorNote, creatorNote.text);
  assert.equal(synthesis.basedOn.completeness, "partial");
  assert.deepEqual(synthesis.basedOn.opinionNpcIds, ["ruwata", "meira", "tarun"]);
  assert.deepEqual(synthesis.basedOn.missingNpcIds, ["raweran"]);
  assert.deepEqual(synthesis.basedOn.failedNpcIds, ["raweran"]);
  assert.equal(synthesis.basedOn.creatorNoteAt, "2026-12-17T03:30:00.000Z");
});

test("generateSynthesis refuses an empty meeting before calling AI", async () => {
  const calls = stubSynthesis();
  await assert.rejects(
    () => engine.generateSynthesis({ record: makeRecord() }),
    /종합할 의견이 없습니다/
  );
  assert.equal(calls.length, 0);
});

test("generateSynthesis rejects a malformed AI response", async () => {
  globalThis.NyekoraMeetingAI = { async synthesis() { return { ok: true, status: "Proposal" }; } };
  const record = makeRecord({ opinions: { ruwata: makeOpinion("ruwata", "찬성", "의견") } });
  await assert.rejects(() => engine.generateSynthesis({ record }), /올바르지 않습니다/);
});
