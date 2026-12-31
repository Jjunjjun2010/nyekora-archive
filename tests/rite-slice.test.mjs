import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

globalThis.window = globalThis;
require(path.join(root, "village", "village-world.js"));
const WORLD = globalThis.NyekoraVillageWorld;
const Core = require(path.join(root, "village", "rite-slice-core.js"));

const T0 = "2026-12-31T09:00:00.000Z";

test("전체 재생: 4단계·서브단계를 정해진 순서로 거쳐 done에 도달하고 대용량 delta도 건너뛰지 않음", () => {
  let s = Core.start(Core.createInitialState(), T0, null);
  const seen = [Core.stepKey(s)];
  for (let t = 0; t < 200; t++) {
    s = Core.advance(s, 500, T0);
    const k = Core.stepKey(s);
    if (seen[seen.length - 1] !== k) seen.push(k);
  }
  const expected = ["prep", "travel", "rite:gather", "rite:drink", "rite:music", "rite:close", "dismiss", "done"];
  assert.deepEqual(seen, expected);
  assert.equal(s.status, "done");

  let big = Core.advance(Core.start(Core.createInitialState(), T0, null), 17500, T0);
  assert.equal(Core.stepKey(big), "rite:gather");
  assert.equal(big.elapsedMs, 1500);
});

test("일시정지·재개·수동 다음 단계·저장 복원", () => {
  let s = Core.start(Core.createInitialState(), T0, { ruwata: { x: 930, y: 510, status: "작업" } });
  s = Core.pause(Core.advance(s, 3000, T0));
  assert.equal(Core.advance(s, 5000, T0).elapsedMs, 3000); // 일시정지 중 시간 안 감

  const restored = Core.deserialize(Core.serialize(s));
  assert.equal(restored.status, "paused"); // 재생 중이어도 복원 시 일시정지
  assert.deepEqual(restored.originPositions, s.originPositions);
  assert.equal(Core.deserialize("broken"), null);

  let manual = Core.nextStep(Core.createInitialState(), T0); // idle에서 누륵면 첫 단계를 일시정지로 표시
  assert.equal(manual.status, "paused");
  assert.equal(Core.stepKey(manual), "prep");
});

test("Canon / Proposal / Unknown 구분과 출연 원칙, 메모 길이 예산", () => {
  let s = Core.start(Core.createInitialState(), T0, null);
  const kinds = { prep: Core.getCurrentStep(s).statusKind };
  for (let i = 0; i < 8 && s.status !== "done"; i++) {
    s = Core.nextStep(s, T0);
    kinds[Core.stepKey(s)] = Core.getCurrentStep(s).statusKind;
  }
  assert.equal(kinds["rite:drink"], "canon");
  assert.equal(kinds["rite:music"], "canon");
  assert.equal(kinds["rite:close"], "unknown");
  assert.equal(kinds["travel"], "proposal");

  // 기존 villageOnly NPC 3명만 사용, 역할 마커는 NPC와 충돌하지 않음
  assert.deepEqual(Core.NPC_ROLES.map(r => r.npcId).sort(), ["meira", "raweran", "ruwata"]);
  for (const r of Core.NPC_ROLES) {
    assert.ok(WORLD.getWorldObjectById(r.npcId).villageOnly);
  }
  for (const m of Core.ROLE_MARKERS) {
    assert.ok(!WORLD.getById(m.key));
    assert.equal(m.status, "Unknown");
  }

  s.visited = Array.from({ length: 60 }, (_, i) => ({ key: "k" + i, label: "긴 단계 이름 테스트 ".repeat(5) + i, statusKind: "proposal", at: T0 }));
  const memo = Core.buildMemoText(s);
  assert.ok(memo.length <= Core.MEMO_BUDGET && memo.length < 2000);
  for (const u of Core.UNRESOLVED) assert.ok(memo.includes(u.label));
  for (const a of Core.ANCHORS) assert.ok(memo.includes(a.id));
});
