/*
  tests/object-badges.test.mjs — 마을 객체 상태 배지 모듈(object-badges.js) 검증
  - 기록관 연결(archiveId): 실제 항목 상태를 배지로 만드는지 (Canon/Unknown)
  - 마을 전용(villageOnly): 사유 문장에 적힌 기록관 id 중 실제 존재하는 것만 관련 링크로 노출하는지
  - Unknown/Proposal 배지에 "미확정" 원칙 문구가 들어가는지
  - HTML 이스케이프 (사유 문자열의 script 태그 무력화)
  - 기록관에 없는 archiveId 연결: 안전하게 "항목 없음" 배지 + 링크 유지
*/
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));

globalThis.SEED = [
  { id: "arch-harat-name", s: "Canon", t: "Harat(하랏): 사원", claim: "…" },
  { id: "selome-market", s: "Canon", t: "selome: 시장 의미 확장", claim: "…" },
  { id: "n-mxpdu0te", s: "Proposal", t: "광장 제안", claim: "…" },
  { id: "unknown-x", s: "Unknown", t: "미확인 항목", claim: "…" },
  { id: "rejected-y", s: "Rejected", t: "기각 항목", claim: "…" }
];
globalThis.NyekoraLore = undefined; // SEED 폴백 경로 고정

const badge = require(path.join(here, "..", "village", "object-badges.js"));

test("기록관 연결(Canon): 상태 배지 + 기록관 링크", () => {
  const info = badge.getBadgeInfo("arch-harat-name", null);
  assert.equal(info.kind, "archive");
  assert.equal(info.status, "Canon");
  assert.ok(info.label.includes("확정"));
  assert.ok(info.link.includes("archive.html#arch-harat-name"));
  const html = badge.renderHtml(info);
  assert.ok(html.includes("archive.html#arch-harat-name"));
  assert.ok(html.includes("Harat(하랏): 사원".length > 0 ? "확정" : "확정"));
});

test("Unknown 연결: 미확정 표시 + 임의 채움 금지 문구", () => {
  const info = badge.getBadgeInfo("unknown-x", null);
  assert.equal(info.status, "Unknown");
  assert.ok(info.label.includes("미확정"));
  assert.ok(info.note.includes("임의로 채우지 않습니다"));
});

test("Proposal 연결: 확정으로 취급하지 않는 문구", () => {
  const info = badge.getBadgeInfo("n-mxpdu0te", null);
  assert.equal(info.status, "Proposal");
  assert.ok(info.label.includes("미확정"));
});

test("마을 전용: 사유의 실제 기록관 id만 관련 링크로 노출", () => {
  const reason = "마을 시장 건물 배치. 관련 기록관 항목: selome-market(용어), n-mxpdu0te(제안), 없는-아이디는 무시(n-fake123)";
  const info = badge.getBadgeInfo(null, { reason });
  assert.equal(info.kind, "villageOnly");
  assert.equal(info.related.length, 2);
  assert.deepEqual(info.related.map(r => r.id).sort(), ["n-mxpdu0te", "selome-market"]);
  const html = badge.renderHtml(info);
  assert.ok(html.includes("selome-market"));
  // 링크 목록에는 없는 id가 들어가지 않는다 (사유 본문에는 그대로 남는다)
  assert.ok(!html.includes("archive.html#n-fake123"));
});

test("HTML 이스케이프: 사유의 script 태그는 렌더링되지 않는다", () => {
  const info = badge.getBadgeInfo(null, { reason: '악성 <script>alert("x")</script> 사유' });
  const html = badge.renderHtml(info);
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
});

test("기록관에 없는 archiveId: 항목 없음 배지 + 링크 유지", () => {
  const info = badge.getBadgeInfo("no-such-id", null);
  assert.equal(info.kind, "archive-missing");
  assert.ok(info.label.includes("항목 없음"));
  assert.ok(info.link.includes("archive.html#no-such-id"));
});

test("레지스트리 메타가 없는 객체는 배지 없음(null)", () => {
  assert.equal(badge.getBadgeInfo(null, null), null);
});

test("Rejected 항목은 배지 대상에서 빠진다", () => {
  const info = badge.getBadgeInfo("rejected-y", null);
  assert.equal(info.kind, "archive-missing");
});
