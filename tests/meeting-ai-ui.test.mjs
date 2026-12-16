import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ui = require("../village/meeting-ai-ui.js");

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
