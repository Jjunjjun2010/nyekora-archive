import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const engine = require("../village/meeting-ai-engine.js");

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
