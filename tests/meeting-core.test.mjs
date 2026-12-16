import test from "node:test";
import assert from "node:assert/strict";
import {
  ALLOWED_NPC_IDS,
  buildOpinionMessages,
  buildRepairMessages,
  normalizeLore,
  normalizeNpc,
  normalizeStance,
  parseOpinion,
  undecidedTokens
} from "../supabase/functions/_shared/meeting-core.mjs";

const RUWATA = {
  id: "ruwata",
  name: "Ruwata",
  koName: "루와타",
  job: "전통 악기 제작자",
  personality: "신중하고 호기심이 많음",
  knowledge: ["수랄라", "수타리", "목재와 소리"],
  lens: "재료와 소리",
  values: ["검증", "장인성"]
};

const LORE = [
  { id: "sutari-metal-bars", t: "Sutari (금속 건반 악기)", s: "Canon", c: "music", claim: "Sutari는 금속 건반 악기다." },
  { id: "lang-name-basa", t: "언어 이름", s: "Proposal", c: "language", claim: "언어 이름은 니에코라 바사로 제안되었다." }
];

test("normalizeNpc only accepts the four meeting NPCs", () => {
  assert.deepEqual(ALLOWED_NPC_IDS, ["ruwata", "meira", "tarun", "raweran"]);
  assert.equal(normalizeNpc({ id: "ruwata" }).id, "ruwata");
  assert.equal(normalizeNpc({ id: "intruder" }), null);
  assert.equal(normalizeNpc(null), null);
});

test("normalizeLore drops invalid statuses and caps items", () => {
  const items = normalizeLore([
    { id: "a", t: "A", s: "Canon", claim: "c" },
    { id: "b", t: "B", s: "Rejected", claim: "c" },
    { id: "c", t: "C", s: "Unknown", claim: "c" }
  ], 6);
  assert.equal(items.length, 2);
  assert.deepEqual(items.map((item) => item.id), ["a", "c"]);
});

test("buildOpinionMessages includes full memo, topic, NPC guide, lore statuses and rules", () => {
  const memo = "첫 줄\n" + "긴 메모 ".repeat(120) + "\n마지막 줄: 단검 사용은 아직 미정이다";
  const messages = buildOpinionMessages({
    topic: "니에코라의 군사 또는 무술, 무기 체계",
    memo,
    npc: RUWATA,
    lore: LORE,
    previous: []
  });

  assert.equal(messages.length, 2);
  const system = messages[0].content;
  const user = messages[1].content;

  assert.match(system, /루와타/);
  assert.match(system, /전통 악기 제작자/);
  assert.match(system, /확정 Canon/);
  assert.match(system, /제안 Proposal/);
  assert.match(system, /미확인 Unknown/);
  assert.match(system, /충돌 Conflict/);
  assert.match(system, /미정/);
  assert.match(system, /JSON/);
  assert.match(system, /stance/);
  assert.match(system, /sourceRefs/);

  assert.ok(user.includes("니에코라의 군사 또는 무술, 무기 체계"));
  assert.ok(user.includes(memo), "원본 메모 전체가 그대로 포함되어야 한다");
  assert.match(user, /\[확정 Canon\] id=sutari-metal-bars/);
  assert.match(user, /\[제안 Proposal\] id=lang-name-basa/);
});

test("buildOpinionMessages does not add lore that was not provided", () => {
  const messages = buildOpinionMessages({
    topic: "의복과 직물",
    memo: "메모",
    npc: { id: "meira", koName: "메이라", job: "직물 장인" },
    lore: [],
    previous: []
  });
  const user = messages[1].content;
  assert.match(user, /관련 기록관 자료: 없음/);
  assert.doesNotMatch(user, /sutari-metal-bars/);
});

test("buildOpinionMessages includes previous opinions to avoid repetition", () => {
  const messages = buildOpinionMessages({
    topic: "사원과 건국 조상",
    memo: "메모",
    npc: { id: "meira", koName: "메이라", job: "직물 장인" },
    lore: [],
    previous: [
      { npcId: "ruwata", stance: "조건부", focusElement: "의례의 소리", opinion: "악기와 의례 소리를 먼저 보자." }
    ]
  });
  const user = messages[1].content;
  assert.match(user, /이미 나온 다른 NPC 의견/);
  assert.match(user, /ruwata/);
  assert.match(user, /의례의 소리/);
});

test("parseOpinion accepts fenced JSON and normalizes fields", () => {
  const raw = [
    "```json",
    JSON.stringify({
      npcId: "ruwata",
      stance: "conditional",
      opinion: "부채는 방어와 바람을 다루는 도구로 보입니다.",
      focusElement: "부채의 역할",
      reasoning: "메모에서 부채를 방어 도구로 설명했기 때문입니다.",
      questions: ["부채의 상징성은 무엇인가?"],
      sourceRefs: ["sutari-metal-bars", "invented-id"],
      uncertainties: ["단검 사용 여부는 미정이다."]
    }),
    "```"
  ].join("\n");

  const result = parseOpinion(raw, {
    npcId: "ruwata",
    memo: "부채는 방어 도구다.",
    allowedSourceIds: ["sutari-metal-bars"]
  });

  assert.equal(result.ok, true);
  assert.equal(result.opinion.npcId, "ruwata");
  assert.equal(result.opinion.stance, "조건부");
  assert.deepEqual(result.opinion.sourceRefs, ["sutari-metal-bars"]);
  assert.equal(result.opinion.questions.length, 1);
});

test("parseOpinion rejects invalid or empty responses", () => {
  assert.equal(parseOpinion("설명만 있고 JSON이 없음", {}).ok, false);
  assert.equal(parseOpinion('{"npcId":"ruwata"}', {}).ok, false);
  assert.equal(parseOpinion("", {}).ok, false);
});

test("normalizeStance maps synonyms safely", () => {
  assert.equal(normalizeStance("support"), "찬성");
  assert.equal(normalizeStance("지지"), "찬성");
  assert.equal(normalizeStance("conditional"), "조건부");
  assert.equal(normalizeStance("반대"), "반대");
  assert.equal(normalizeStance("알 수 없음"), "보류");
});

test("undecided memo elements are detected", () => {
  const tokens = undecidedTokens("wataha 창: 작살에서 유래한 무기\n단검의 공격/호신용 사용은 아직 미정이다");
  assert.ok(tokens.includes("단검"));
});

test("parseOpinion keeps user-marked undecided items as uncertainties", () => {
  const raw = JSON.stringify({
    npcId: "tarun",
    stance: "조건부",
    opinion: "단검은 병사들이 호신용으로 쓸 수 있다고 봅니다.",
    focusElement: "단검",
    reasoning: "현장에서 필요할 수 있기 때문입니다.",
    questions: [],
    sourceRefs: [],
    uncertainties: []
  });
  const result = parseOpinion(raw, {
    npcId: "tarun",
    memo: "단검의 공격/호신용 사용은 아직 미정이다.",
    allowedSourceIds: []
  });
  assert.equal(result.ok, true);
  assert.ok(result.opinion.uncertainties.some((item) => item.includes("단검")));
  assert.match(result.opinion.uncertainties.join(" "), /미정/);
});

test("undecided note survives even when the model returns three uncertainties", () => {
  const raw = JSON.stringify({
    npcId: "tarun",
    stance: "조건부",
    opinion: "단검은 호신용으로 쓸 수 있다고 봅니다.",
    focusElement: "단검",
    reasoning: "현장에서 필요할 수 있습니다.",
    questions: [],
    sourceRefs: [],
    uncertainties: ["하나", "둘", "셋"]
  });
  const result = parseOpinion(raw, {
    npcId: "tarun",
    memo: "단검의 공격/호신용 사용은 아직 미정이다.",
    allowedSourceIds: []
  });
  assert.equal(result.ok, true);
  assert.equal(result.opinion.uncertainties.length, 3);
  assert.ok(result.opinion.uncertainties.some((item) => item.includes("단검")));
});

test("parseOpinion handles prose, arrays, wrappers, trailing commas and single quotes", () => {
  const good = {
    npcId: "ruwata",
    stance: "찬성",
    opinion: "의견입니다.",
    focusElement: "요소",
    reasoning: "이유",
    questions: [],
    sourceRefs: [],
    uncertainties: []
  };

  const prose = "안녕하세요. 아래 의견입니다.\n" + JSON.stringify(good) + "\n감사합니다.";
  assert.equal(parseOpinion(prose, {}).ok, true);

  const asArray = "[" + JSON.stringify(good) + "]";
  assert.equal(parseOpinion(asArray, {}).ok, true);

  const asWrapper = JSON.stringify({ opinions: [good] });
  assert.equal(parseOpinion(asWrapper, {}).ok, true);

  const trailing = JSON.stringify(good, null, 1).replace(/}$/, ",\n}");
  assert.equal(parseOpinion(trailing, {}).ok, true);

  const single = prose.replace(/"/g, "'").replace("'안녕하세요. 아래 의견입니다.\n", "'안녕하세요 아래 의견입니다\n");
  assert.equal(parseOpinion(single, {}).ok, true);
});

test("truncated responses are rejected safely", () => {
  const truncated = '{"npcId":"ruwata","stance":"조건부","opinion":"의미가 없어진 응';
  const result = parseOpinion(truncated, {});
  assert.equal(result.ok, false);
  assert.equal(result.reason, "json_parse");
});

test("normalizeStance maps Korean polarity words", () => {
  assert.equal(normalizeStance("긍정"), "찬성");
  assert.equal(normalizeStance("부정"), "반대");
  assert.equal(normalizeStance("중립"), "보류");
});

test("buildRepairMessages can request a compact reply", () => {
  const base = buildOpinionMessages({ topic: "t", memo: "m", npc: RUWATA, lore: [], previous: [] });
  const compact = buildRepairMessages(base, "긴 응답", { compact: true });
  assert.equal(compact.length, 4);
  assert.match(compact[3].content, /2문장/);
  const plain = buildRepairMessages(base, "긴 응답");
  assert.doesNotMatch(plain[3].content, /응답이 잘리거나/);
});

test("buildRepairMessages handles an empty reply without echoing it", () => {
  const base = buildOpinionMessages({ topic: "t", memo: "m", npc: RUWATA, lore: [], previous: [] });
  const repaired = buildRepairMessages(base, "   ");
  assert.equal(repaired.length, 3);
  assert.match(repaired[2].content, /비어 있었다/);
  assert.match(repaired[2].content, /JSON/);
});

test("buildRepairMessages asks for JSON only after a bad response", () => {
  const base = buildOpinionMessages({ topic: "t", memo: "m", npc: RUWATA, lore: [], previous: [] });
  const repaired = buildRepairMessages(base, "설명만 있음");
  assert.equal(repaired.length, 4);
  assert.equal(repaired[2].role, "assistant");
  assert.match(repaired[3].content, /JSON/);
});

test("buildOpinionMessages separates the user memo from archive lore", () => {
  const messages = buildOpinionMessages({
    topic: "문법",
    memo: "사용자가 적은 메모",
    npc: RUWATA,
    lore: [{ id: "canon-1", t: "확정", s: "Canon", c: "language", claim: "확정 내용" }],
    previous: []
  });
  const user = messages[1].content;
  assert.match(user, /\[사용자 메모 — 참고 입력/);
  assert.match(user, /기록관 확정 자료와 별개/);
});

test("buildOpinionMessages states the three-way distinction and consistency review", () => {
  const messages = buildOpinionMessages({
    topic: "문법",
    memo: "메모",
    npc: RUWATA,
    lore: [
      { id: "canon-1", t: "확정", s: "Canon", c: "language", claim: "확정 내용" },
      { id: "prop-1", t: "제안", s: "Proposal", c: "language", claim: "제안 내용" },
      { id: "unk-1", t: "미확인", s: "Unknown", c: "language", claim: "미확인 내용" },
      { id: "con-1", t: "충돌", s: "Conflict", c: "language", claim: "충돌 내용" }
    ],
    previous: []
  });
  const system = messages[0].content;
  const user = messages[1].content;

  assert.match(system, /기존 확정 설정/);
  assert.match(system, /작성자가 검토 중인 설정/);
  assert.match(system, /새로운 제안/);
  assert.match(system, /일치하는가, 구체화하는가, 충돌하는가/);
  assert.match(system, /중복 제시하지 않는다/);

  assert.match(user, /관련 기록관 자료/);
  assert.match(user, /\[확정 Canon\] id=canon-1/);
  assert.match(user, /\[제안 Proposal\] id=prop-1/);
  assert.match(user, /\[미확인 Unknown\] id=unk-1/);
  assert.match(user, /\[충돌 Conflict\] id=con-1/);
});

test("buildOpinionMessages warns against invention when no lore is found", () => {
  const messages = buildOpinionMessages({ topic: "t", memo: "m", npc: RUWATA, lore: [], previous: [] });
  const user = messages[1].content;
  assert.match(user, /관련 기록관 자료: 없음/);
  assert.match(user, /설정이 존재하지 않는다/);
  assert.match(user, /추측으로 빈 부분을 채우지 말고/);
});

test("normalizeLore accepts up to twelve items for the meeting prompt", () => {
  const many = [];
  for (let i = 0; i < 20; i += 1) {
    many.push({ id: "id-" + i, t: "T" + i, s: "Canon", c: "language", claim: "c" + i });
  }
  const messages = buildOpinionMessages({ topic: "t", memo: "m", npc: RUWATA, lore: many, previous: [] });
  const user = messages[1].content;
  assert.match(user, /id=id-11/);
  assert.doesNotMatch(user, /id=id-12/);
});
