import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

// 기록관 검색기(npc-lore.js)는 SEED/CATS 전역을 읽는다.
globalThis.CATS = {
  language: "언어",
  music: "음악",
  history: "역사",
  clothing: "의복",
  society: "사회·관습",
  architecture: "건축"
};

globalThis.SEED = [
  // 언어: Proposal (문법/어순 검색 대상)
  {
    id: "lang-proposal-order",
    t: "문법 어순 제안",
    c: "language",
    s: "Proposal",
    claim: "문장 어순은 아직 검토 중이다.",
    tags: ["grammar"]
  },
  // 언어: Canon (검색어에는 안 걸리지만 같은 태그를 공유 → Canon 보강 대상)
  {
    id: "lang-canon-tone",
    t: "성조 체계",
    c: "language",
    s: "Canon",
    claim: "두 가지 성조가 구분된다.",
    tags: ["grammar"]
  },
  // 건축: Canon (교차 카테고리 검색 대상)
  {
    id: "arch-naga-temple",
    t: "나가 사원 평면",
    c: "architecture",
    s: "Canon",
    claim: "나가 사원은 사각 기단 위에 세워진다.",
    tags: ["temple", "naga"]
  },
  // 사회: Unknown (교차 카테고리)
  {
    id: "soc-naga-ritual",
    t: "나가 관련 의례",
    c: "society",
    s: "Unknown",
    claim: "나가 관련 의례는 아직 확인되지 않았다.",
    tags: ["ritual"]
  },
  // 의례: Unknown / Conflict (자료 부족 판정 테스트)
  {
    id: "soc-unknown-ritual",
    t: "의례 미확인",
    c: "society",
    s: "Unknown",
    claim: "의례는 아직 미확인이다.",
    tags: ["ritual"]
  },
  {
    id: "soc-conflict-ritual",
    t: "의례 충돌",
    c: "society",
    s: "Conflict",
    claim: "의례 기록이 서로 충돌한다.",
    tags: ["ritual"]
  },
  // Rejected: 검색에서 제외되어야 한다.
  {
    id: "rej-old-grammar",
    t: "문법 폐기안",
    c: "language",
    s: "Rejected",
    claim: "문법 폐기안이다.",
    tags: ["grammar"]
  }
];

const require = createRequire(import.meta.url);
const lore = require("../village/npc-lore.js");

test("getMeetingLore returns an empty result for a blank query", () => {
  const result = lore.getMeetingLore("", "");
  assert.equal(result.searchResult, "none");
  assert.equal(result.all.length, 0);
  assert.equal(result.totalFound, 0);
});

test("getMeetingLore reports no result for an unrelated query without asserting absence", () => {
  const result = lore.getMeetingLore("zzz없는말qqq", "");
  assert.equal(result.searchResult, "none");
  assert.deepEqual(result.all, []);
});

test("getMeetingLore searches across categories, not just one", () => {
  const result = lore.getMeetingLore("나가 사원", "");
  const ids = result.all.map((item) => item.id);

  assert.ok(ids.includes("arch-naga-temple"), "건축(Canon)을 찾아야 한다");
  assert.ok(ids.includes("soc-naga-ritual"), "사회(Unknown)도 찾아야 한다");
  assert.ok(result.groups.Canon.some((item) => item.id === "arch-naga-temple"));
  assert.ok(result.groups.Unknown.some((item) => item.id === "soc-naga-ritual"));
  assert.ok(Object.keys(result.byCategory).length >= 2, "여러 카테고리가 포함되어야 한다");
});

test("getMeetingLore actively supplements related Canon sharing a tag", () => {
  const result = lore.getMeetingLore("문법 어순", "");
  assert.ok(
    result.groups.Canon.some((item) => item.id === "lang-canon-tone"),
    "검색어에 직접 걸리지 않아도 같은 태그의 Canon을 보강해야 한다"
  );
  assert.ok(result.groups.Proposal.some((item) => item.id === "lang-proposal-order"));
});

test("getMeetingLore attaches a relevance reason and category name", () => {
  const result = lore.getMeetingLore("나가 사원", "");
  const temple = result.all.find((item) => item.id === "arch-naga-temple");
  assert.ok(temple);
  assert.ok(temple.reason && temple.reason.length > 0);
  assert.equal(temple.cName, "건축");
});

test("getMeetingLore marks only Unknown/Conflict results as insufficient", () => {
  const result = lore.getMeetingLore("의례", "");
  assert.equal(result.searchResult, "insufficient");
  assert.equal(result.hasCanon, false);
  assert.equal(result.hasProposal, false);
  assert.ok(result.statusCounts.Unknown > 0);
});

test("getMeetingLore marks a normal hit as found", () => {
  const result = lore.getMeetingLore("나가 사원", "");
  assert.equal(result.searchResult, "found");
  assert.equal(result.hasCanon, true);
});

test("getMeetingLore excludes Rejected entries", () => {
  const result = lore.getMeetingLore("문법 어순", "");
  const ids = result.all.map((item) => item.id);
  assert.ok(!ids.includes("rej-old-grammar"));
});

test("getMeetingLore balances the AI payload by status", () => {
  const many = [];
  for (let i = 0; i < 8; i += 1) {
    many.push({ id: "canon-" + i, t: "공통 주제 확정 " + i, c: "language", s: "Canon", claim: "공통 주제 확정 내용", tags: ["grammar"] });
    many.push({ id: "prop-" + i, t: "공통 주제 제안 " + i, c: "language", s: "Proposal", claim: "공통 주제 제안 내용", tags: ["grammar"] });
  }
  const previous = globalThis.SEED;
  globalThis.SEED = many;
  try {
    const result = lore.getMeetingLore("공통 주제", "");
    assert.ok(result.promptItems.length <= 12);
    assert.ok(result.statusCounts.Canon > 4);
    const canonInPrompt = result.promptItems.filter((item) => item.s === "Canon").length;
    const proposalInPrompt = result.promptItems.filter((item) => item.s === "Proposal").length;
    assert.ok(canonInPrompt >= 4, "Canon을 최소 4개까지는 제공해야 한다");
    assert.ok(proposalInPrompt >= 4, "Proposal을 최소 4개까지는 제공해야 한다");
  } finally {
    globalThis.SEED = previous;
  }
});

test("legacy getRelevant still works", () => {
  const result = lore.getRelevant("나가 사원", { limit: 4 });
  assert.ok(Array.isArray(result.items));
  assert.ok(result.items.length > 0);
  assert.ok(Array.isArray(result.payload));
});
