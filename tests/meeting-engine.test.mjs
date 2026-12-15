import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const npcs = require("../village/meeting-npcs.js");
const engine = require("../village/meeting-engine.js");

function makeMeeting(overrides) {
  return engine.createMeeting(Object.assign({
    id: "meeting-test-001",
    now: "2026-12-11T00:00:00.000Z",
    topic: "축제에서 새 직물 문양을 어떻게 쓸까",
    memo: "젊은 세대가 새 문양을 만들고 싶어 한다. 기존 전통 문양과 섞을지 고민 중이다.",
    participantIds: ["ruwata", "meira", "tarun", "raweran"],
    npcs: npcs.list()
  }, overrides || {}));
}

function fillMeeting(meeting) {
  for (let i = 0; i < meeting.npcs.length; i += 1) engine.addNextOpinion(meeting);
  for (let i = 0; i < meeting.npcs.length; i += 1) engine.addNextDebate(meeting);
  return meeting;
}

test("NPC profiles keep distinct jobs, knowledge and perspectives", () => {
  const list = npcs.list();
  assert.equal(list.length, 4);
  assert.deepEqual(list.map((npc) => npc.id), ["ruwata", "meira", "tarun", "raweran"]);
  assert.equal(new Set(list.map((npc) => npc.job)).size, 4);
  assert.equal(new Set(list.map((npc) => npc.personality)).size, 4);
  assert.ok(list.every((npc) => Array.isArray(npc.knowledge) && npc.knowledge.length >= 2));
  assert.ok(list.every((npc) => npc.note.includes("공식 설정이 아닙니다")));

  const tarun = list.find((npc) => npc.id === "tarun");
  assert.match(tarun.nameMeaning, /tara\(강\)/);
  assert.match(tarun.nameMeaning, /-un/);
});

test("individual opinions are sequential, non-empty and not copies of one another", () => {
  const meeting = makeMeeting();
  const turns = [];
  for (let i = 0; i < meeting.npcs.length; i += 1) turns.push(engine.addNextOpinion(meeting));

  assert.equal(turns.length, 4);
  assert.equal(new Set(turns.map((turn) => turn.npcId)).size, 4);
  assert.ok(turns.every((turn) => turn.text.length > 40));
  assert.equal(new Set(turns.map((turn) => turn.text)).size, 4);
  assert.ok(new Set(turns.map((turn) => turn.stance)).size >= 2);
  assert.equal(meeting.phase, "debate");
});

test("debate turns respond to a named participant and stay varied", () => {
  const meeting = makeMeeting({ id: "meeting-test-002", topic: "강가에 새 나루를 만들자" });
  for (let i = 0; i < meeting.npcs.length; i += 1) engine.addNextOpinion(meeting);

  const debateTurns = [];
  for (let i = 0; i < meeting.npcs.length; i += 1) debateTurns.push(engine.addNextDebate(meeting));

  assert.equal(debateTurns.length, 4);
  assert.ok(debateTurns.every((turn) => turn.text.length > 30));
  assert.ok(debateTurns.every((turn) => !!turn.replyTo));
  assert.equal(new Set(debateTurns.map((turn) => turn.text)).size, 4);
  assert.equal(meeting.phase, "open");
});

test("user can intervene during the meeting and NPCs react differently", () => {
  const meeting = makeMeeting({ id: "meeting-test-003" });
  for (let i = 0; i < 2; i += 1) engine.addNextOpinion(meeting);

  const added = engine.addUserMessage(meeting, "나루 근처에 아이들이 놀 곳도 함께 만들면 좋겠어요.");
  assert.equal(added.length, 5);
  assert.equal(added[0].speaker, "user");
  assert.ok(added.slice(1).every((turn) => turn.speaker === "npc"));
  assert.ok(added.slice(1).every((turn) => turn.text.length > 20));
  assert.equal(new Set(added.slice(1).map((turn) => turn.text)).size, 4);
});

test("report always has seven sections and Proposal-only status", () => {
  const meeting = fillMeeting(makeMeeting({ id: "meeting-test-004" }));
  const report = engine.finalizeMeeting(meeting);

  assert.equal(report.status, "Proposal");
  assert.equal(report.official, false);
  assert.equal(report.proposalOnly, true);
  assert.deepEqual(report.sections.map((section) => section.key), [
    "topic", "attendees", "opinions", "consensus", "disagreements", "research", "proposal"
  ]);
  assert.equal(report.sections.length, 7);
  assert.ok(report.text.includes("Proposal"));
  assert.ok(report.text.includes(meeting.topic));
  assert.ok(report.finalProposals.length >= 3);
  assert.equal(meeting.status, "reported");
});

test("archive entry is a Proposal and never auto-promotes to Canon", () => {
  const meeting = fillMeeting(makeMeeting({ id: "meeting-test-005" }));
  engine.finalizeMeeting(meeting);
  const entry = engine.buildArchiveEntry(meeting);

  assert.equal(entry.s, "Proposal");
  assert.notEqual(entry.s, "Canon");
  assert.ok(entry.tags.includes("meeting-report"));
  assert.ok(entry.tags.includes("npc-simulation"));
  assert.ok(entry.claim.includes("Proposal"));
  assert.equal(entry.meeting.status, "Proposal");
  assert.equal(entry.meeting.official, false);
  assert.equal(entry.meeting.report.sections.length, 7);
  assert.match(entry.src[0][0], /^custom:/);
});

test("same meeting id and topic produce deterministic text", () => {
  const a = fillMeeting(makeMeeting({ id: "meeting-deterministic" }));
  const b = fillMeeting(makeMeeting({ id: "meeting-deterministic" }));
  assert.deepEqual(a.turns.map((turn) => turn.text), b.turns.map((turn) => turn.text));
  assert.deepEqual(engine.buildReport(a).text, engine.buildReport(b).text);
});

const NAMING_TOPIC = "니에코라식 작명";
const NAMING_MEMO = `핵심 선언
Nyekora는 단일 혈통의 순수성을 내세우는 사회가 아니다. 서로 다른 출신과 전통을 지닌 이들이 피난처와 공동체의 약속을 공유하며 형성한 문화권이다. 이 사회는 출신 집단을 드러내는 성씨 사용을 지양하고, 구성원의 현재 책임과 공동체 기여를 더 중시한다.
이 원칙의 목적은 출신을 지우거나 개인의 기억을 금지하는 데 있지 않다. 혈통과 지역 표지가 차별, 세습 특권, 집단 보복의 근거가 되는 일을 막고, 새로운 공동체 안에서 동등한 소속을 만들려는 데 있다
나가족의 구체적 권한은 세 가지 축으로 설계할 수 있다: 공직 감찰, 집단 간 중재, 추방 또는 복권 심의. 제도명과 절차는 아직 결정되지 않았다.
Nyekora가 생물학적으로 어떤 종족인지, 서로 다른 출신 집단이 무엇이었는지, 동화가 자발적 합의인지 또는 강한 제도인지가 아직 정리되지 않았다`;

test("naming topic stays on naming and memo claims", () => {
  const meeting = fillMeeting(makeMeeting({
    id: "meeting-naming-topic",
    topic: NAMING_TOPIC,
    memo: NAMING_MEMO
  }));

  const topDomain = meeting.analysis.domains[0].domain;
  assert.notEqual(topDomain, "river");
  assert.equal(meeting.analysis.lensKey, "naming");
  assert.ok(meeting.analysis.claims.length >= 2);

  const allTurns = meeting.turns.map((turn) => turn.text).join(" ");
  assert.doesNotMatch(allTurns, /옷감|염색|물때|수위|강물|악기/);
  assert.match(allTurns, /성씨|이름|호칭|혈통|작명/);

  const report = meeting.report || engine.buildReport(meeting);
  const research = report.sections.find((section) => section.key === "research").items.join(" ");
  assert.match(research, /성씨|호칭|혈통/);
  assert.match(research, /나가족|동화|출신/);

  const focus = meeting.analysis.focus;
  assert.match(focus, /성씨|작명|혈통/);
});

test("report includes memo status marks without treating them as Canon", () => {
  const meeting = fillMeeting(makeMeeting({
    id: "meeting-status-marks",
    topic: NAMING_TOPIC,
    memo: "확정\n확정\n가안\n미정\n성씨 사용을 지양하는 원칙을 둔다.\n나가족의 권한은 아직 결정되지 않았다."
  }));
  const report = engine.finalizeMeeting(meeting);
  const topicSection = report.sections.find((section) => section.key === "topic").items.join("\n");
  assert.match(topicSection, /확정 2개/);
  assert.match(topicSection, /가안 1개/);
  assert.match(topicSection, /미정 1개/);
  assert.ok(report.text.includes("Proposal"));
});

test("Raweran is not unconditionally conservative", () => {
  const history = makeMeeting({
    id: "meeting-history-topic",
    topic: "마을의 오래된 구전과 역사 기록을 정리하자",
    memo: "장로와 젊은 세대가 함께 옛이야기를 기록으로 남기길 원한다."
  });
  const risky = makeMeeting({
    id: "meeting-risky-topic",
    topic: "금지 규칙 없이 위험한 강가 놀이를 바로 시작하자",
    memo: "준비 없이 오늘부터 아이들이 물가에서 새 놀이를 하자는 제안이다."
  });
  assert.equal(history.analysis.stances.raweran, "support");
  assert.equal(risky.analysis.stances.raweran, "cautious");
});

const TEMPLE_TOPIC = "건국시조 사원 건설";
const TEMPLE_MEMO = `나가 사원과 별도로 건국시조(첫 번째 사람들)를 기념하는 사원
동남아 여러 지역에서 온 조상들의 석상
초기 의복을 보여주는 요소`;

test("founding temple meeting uses topic-specific lenses", () => {
  const meeting = fillMeeting(makeMeeting({
    id: "meeting-founding-temple",
    topic: TEMPLE_TOPIC,
    memo: TEMPLE_MEMO
  }));

  const lenses = meeting.analysis.lenses;
  assert.ok(Array.isArray(lenses) && lenses.length >= 2);
  assert.ok(lenses.includes("architecture") || lenses.includes("religion") || lenses.includes("monument") || lenses.includes("history"));

  const allTurns = meeting.turns.map((turn) => turn.text).join(" ");

  // 각 NPC가 전문 분야에 맞는 관점으로 발언해야 함
  assert.match(allTurns, /소리|악기|음악|의례/); // 루와타: 음악·악기·의례
  assert.match(allTurns, /의복|직물|문양|석상|복식/); // 메이라: 의복·직물·문양·석상
  assert.match(allTurns, /주민|방문|이용|접근|생활/); // 타룬: 주민 접근성·방문·이용
  assert.match(allTurns, /건국|시조|조상|구전|전통|기억|관습/); // 라웨란: 건국 역사·조상·전승·관습

  // 메모의 구체적 요소가 반영되어야 함
  assert.match(allTurns, /건국시조|첫 번째 사람들|조상|석상|초기 의복/);

  // 일반 템플릿 남용 방지: "작은 범위"가 모든 발언에 반복되지 않아야 함
  const smallTestCount = (allTurns.match(/작은 범위/g) || []).length;
  assert.ok(smallTestCount <= 2, "작은 범위 템플릿이 과도하게 반복됨: " + smallTestCount);

  const report = meeting.report || engine.buildReport(meeting);
  assert.equal(report.status, "Proposal");
  assert.equal(report.official, false);
  assert.deepEqual(report.sections.map((section) => section.key), [
    "topic", "attendees", "opinions", "consensus", "disagreements", "research", "proposal"
  ]);
});

test("founding temple NPCs address memo elements", () => {
  const meeting = fillMeeting(makeMeeting({
    id: "meeting-temple-memo-elements",
    topic: TEMPLE_TOPIC,
    memo: TEMPLE_MEMO
  }));

  const elements = meeting.analysis.memoElements;
  assert.ok(elements.length >= 2);

  const allTurns = meeting.turns.map((turn) => turn.text).join(" ");
  // 메모 요소 중 하나 이상이 각 NPC 발언에 반영되어야 함
  assert.match(allTurns, /건국시조|첫 번째 사람들|조상|석상|초기 의복/);
});

const MILITARY_TOPIC = "니에코라의 군사 또는 무술, 무기 체계";
const MILITARY_MEMO = `wataha 창: 물고기를 잡는 작살에서 유래한 니에코라 병사의 대표 무기
Tema Welan의 무술은 실랏이나 무에타이와 유사한 방향
부채는 물리적 공격이 아니라 방어와 바람을 다루는 도구
단검의 공격/호신용 사용은 아직 미정이다`;

test("military meeting separates theme from undecided elements", () => {
  const meeting = fillMeeting(makeMeeting({
    id: "meeting-military-topic",
    topic: MILITARY_TOPIC,
    memo: MILITARY_MEMO
  }));

  // 전체 주제가 정확히 추출되는가?
  assert.equal(meeting.topic, MILITARY_TOPIC);

  // 미정 요소만 별도로 구분되는가?
  const categories = meeting.analysis.memoCategories;
  assert.ok(Array.isArray(categories.undecided));
  assert.ok(categories.undecided.some(function (u) { return /단검/.test(u); }));
  assert.ok(!categories.undecided.some(function (u) { return /wataha|무술|부채/.test(u); }));

  // 키 요소(미정 아님)가 존재하는가?
  assert.ok(categories.keyElements.length >= 2);
  assert.ok(categories.keyElements.some(function (k) { return /wataha/.test(k); }));

  // 미정이 핵심 쟁점(focus)으로 선택되지 않아야 함
  assert.ok(!meeting.analysis.focus.includes("단검"));

  const allTurns = meeting.turns.map((turn) => turn.text).join(" ");

  // 각 NPC가 최소한 하나의 메모 요소를 직접 언급하는가?
  assert.match(allTurns, /wataha|부채|단검|무술|Tema/);

  // NPC별 의견이 주제와 연결되는가?
  assert.match(allTurns, /군사|방위|무술|무기|무술|군인|병사/);

  // 일반적인 템플릿 반복 방지: "작은 범위"가 모든 발언에 과도하게 반복되지 않아야 함
  const smallTestCount = (allTurns.match(/작은 범위/g) || []).length;
  assert.ok(smallTestCount <= 2, "작은 범위 템플릿이 과도하게 반복됨: " + smallTestCount);

  const report = meeting.report || engine.buildReport(meeting);
  assert.equal(report.status, "Proposal");
  assert.equal(report.official, false);
  assert.deepEqual(report.sections.map((section) => section.key), [
    "topic", "attendees", "opinions", "consensus", "disagreements", "research", "proposal"
  ]);
});

test("military meeting NPCs address topic-specific memo elements", () => {
  const meeting = fillMeeting(makeMeeting({
    id: "meeting-military-memo",
    topic: MILITARY_TOPIC,
    memo: MILITARY_MEMO
  }));

  const allTurns = meeting.turns.map((turn) => turn.text).join(" ");

  // 루와타: 군사 활동에서 사용되는 신호와 악기, 전통 의례의 소리
  assert.match(allTurns, /소리|악기|음악|의례/);

  // 메이라: 병사들의 복식, 장식, 활동에 적합한 직물
  assert.match(allTurns, /의복|직물|문양|복식|부채/);

  // 타룬: 강과 수상 생활에서의 방위 및 주민의 관점
  assert.match(allTurns, /주민|방위|수상|강|생활/);

  // 라웨란: 과거 건국 전승과 나가·가루다 관련 역사, 방위 관습
  assert.match(allTurns, /구전|전통|관습|역사|전승/);

  // 미정인 단검을 확정된 사실처럼 말하지 않음
  assert.ok(!allTurns.includes("단검은"));
  assert.ok(!allTurns.includes("단검을 사용"));
});
