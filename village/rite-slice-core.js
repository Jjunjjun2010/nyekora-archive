/*
  village/rite-slice-core.js — "코라-루와 성인 의례의 하루" 수직 슬라이스 코어 (P2-4)

  순수 데이터/상태머신 모듈 (DOM 없이 Node 테스트 가능).
  원칙:
  - Canon은 변경하지 않는다. Canon에 있는 사실만 statusKind="canon"으로 표시한다.
  - 미확정은 Proposal/Unknown으로 유지하고 임의로 채우지 않는다.
  - 성인 대상자·가족은 인물(NPC) 객체로 만들지 않고 "역할 마커"로만 표시한다.
  - 이미 마을에 있는 NPC(Raweran·Ruwata·Meira)의 역할 배치는 모두 제안(Proposal)이며,
    이들의 person Canon 등록도 하지 않는다.
*/
(function (global) {
  "use strict";

  var STORAGE_KEY = "nyekora-village:rite-slice:v1";
  var CLOCK_TRIGGER_HOUR = 8;
  var CLOCK_TRIGGER_MINUTES = CLOCK_TRIGGER_HOUR * 60;
  var MEMO_BUDGET = 1800; // proposal-inbox.js MAX_MEMO(2000)보다 여유 있게 작게 유지

  var ANCHORS = [
    { id: "soc-kora-ruwa-rite", label: "코라-루와의 성인 의례", fallbackStatus: "Canon" },
    { id: "soc-lifespan", label: "수명과 코라-루와 (kora-ruwa)", fallbackStatus: "Canon" },
    { id: "arch-harat-name", label: "Harat(하랏): 사원", fallbackStatus: "Canon" },
    { id: "arch-harat-structure", label: "Harat의 기본 구조", fallbackStatus: "Canon" },
    { id: "instr-surala-sutari", label: "Surala와 Sutari의 연주와 음색", fallbackStatus: "Canon" },
    { id: "house-design-proposal-2026-12-24", label: "마을 주택 3채 디자인 개선안", fallbackStatus: "Proposal" }
  ];

  // 미확정 항목: 절대 자동으로 채우거나 확정처럼 표시하지 않는다.
  var UNRESOLVED = [
    { id: "fruit-name", label: "원료 빨간 과일의 이름", kind: "Unknown", note: "기록관 soc-kora-ruwa-rite에도 '미정'으로 남아 있음" },
    { id: "cultivation", label: "원료 과일의 재배 조건", kind: "Unknown", note: "기록관 soc-kora-ruwa-rite에도 '미정'으로 남아 있음" },
    { id: "supply-org", label: "의례 물량 관리 기관", kind: "Unknown", note: "기록관 soc-kora-ruwa-rite에도 '미정'으로 남아 있음" },
    { id: "venue", label: "성인 의례 장소를 Harat으로 정한 배치", kind: "Proposal", note: "Harat이 사원인 것은 Canon, 이 의례 장소라는 설정은 Proposal" },
    { id: "order", label: "의례 진행 순서와 세부 절차", kind: "Unknown", note: "Canon에 진행 순서 규정 없음 — 표시 순서는 연출 제안" },
    { id: "target-identity", label: "성인 대상자의 이름·나이·신분", kind: "Unknown", note: "특정 NPC나 Canon 인물에 대입하지 않음 (역할 마커만 사용)" },
    { id: "family-scope", label: "가족 참석 범위와 인원", kind: "Unknown", note: "역할 마커만 사용, 인원 수도 미확정" },
    { id: "outfit", label: "의복 격식과 세부 형태", kind: "Unknown", note: "성인 의례용 의복 격식은 확정되어 있지 않음 (Meira 담당도 Proposal)" },
    { id: "npc-cast", label: "Raweran·Ruwata·Meira의 의례 참여와 배역", kind: "Proposal", note: "셋 모두 villageOnly 인물. 배역은 마을 연출상의 제안" }
  ];

  // 기존 지도 NPC 중 연출에 참여하는 NPC (모두 villageOnly, 역할은 Proposal)
  // 좌표는 58x82 NPC 버튼의 top-left 기준. Harat 건축물 상자는 x1055..1245, y320..460.
  var NPC_ROLES = [
    {
      npcId: "raweran",
      label: "Raweran",
      roleLabel: "장소·집결 안내 (제안)",
      gatherActivity: "성인 의례 집결 안내 준비 중 (연출·Proposal)",
      activity: "Harat 앞 집결 안내 위치 (배역 Proposal)",
      gatherPoint: { x: 548, y: 476 },
      targetPoint: { x: 1068, y: 462 }
    },
    {
      npcId: "ruwata",
      label: "Ruwata",
      roleLabel: "음악 — Surala 관련 (제안)",
      gatherActivity: "의례 음악(Surala) 준비 위치로 이동 (연출·Proposal)",
      activity: "Surala 의례 음악 담당 위치 (배역 Proposal)",
      gatherPoint: { x: 786, y: 480 },
      targetPoint: { x: 1204, y: 462 }
    },
    {
      npcId: "meira",
      label: "Meira",
      roleLabel: "의복 준비 (제안)",
      gatherActivity: "의복 준비 담당 대기 중 (연출·Proposal)",
      activity: "의복 준비 담당 대기 위치 (배역 Proposal)",
      gatherPoint: { x: 688, y: 482 },
      targetPoint: { x: 1126, y: 464 }
    }
  ];

  // 인물 NPC가 아닌 '역할 마커'. 지도에 사람 오브젝트(.npc)를 추가하지 않는다.
  var ROLE_MARKERS = [
    {
      key: "target",
      label: "대상자?",
      fullLabel: "성인 대상자",
      kind: "role-marker",
      status: "Unknown",
      note: "인물(NPC)이나 기록관 인물 항목이 아닌, 의례 동선만 보여주는 표지입니다. 성인 대상자의 이름·나이·신분은 미확정(Unknown)입니다.",
      originPoint: { x: 596, y: 432 },
      targetPoint: { x: 1098, y: 508 }
    },
    {
      key: "family",
      label: "가족?",
      fullLabel: "가족 (참석 범위 미확정)",
      kind: "role-marker",
      status: "Unknown",
      note: "인물(NPC)이나 기록관 인물 항목이 아닌, 의례 동선만 보여주는 표지입니다. 가족의 참석 범위와 인원은 미확정(Unknown)입니다.",
      originPoint: { x: 668, y: 432 },
      targetPoint: { x: 1180, y: 508 }
    }
  ];

  // 4개 진행 단계(prep → travel → rite → dismiss) + 종료(done)
  // npcDest: "gather"(광장 인근 준비 위치) | "harat"(Harat 앞) | "origin"(의례 전 위치)
  var STAGES = [
    {
      id: "prep",
      label: "아침 준비",
      durationMs: 8000,
      npcDest: "gather",
      markersVisible: true,
      markersAt: "origin",
      statusKind: "proposal",
      note: "역할 마커(대상자?·가족?)가 광장 쪽 길에 나타나고, 참여 NPC는 광장 인근 준비 위치로 모입니다. 시작 시각·준비 절차·주택 배치는 마을 연출 제안(Proposal)입니다.",
      anchors: ["house-design-proposal-2026-12-24"]
    },
    {
      id: "travel",
      label: "Harat으로 이동",
      durationMs: 8000,
      npcDest: "harat",
      markersVisible: true,
      markersAt: "target",
      statusKind: "proposal",
      note: "Harat이 사원이라는 것은 Canon이지만, 성인 의례를 Harat에서 거행하는지는 미확정입니다. Harat 앞 이동 동선은 연출 제안(Proposal)입니다.",
      anchors: ["arch-harat-name", "arch-harat-structure"]
    },
    {
      id: "rite",
      label: "의례 진행",
      durationMs: 0,
      npcDest: "harat",
      markersVisible: true,
      markersAt: "target",
      statusKind: "mixed",
      note: "Canon 근거가 있는 단계와 미확정 단계가 섞여 있습니다. 아래 하위 단계 배지(Canon/Proposal/Unknown)를 확인하세요.",
      anchors: ["soc-kora-ruwa-rite"],
      substeps: [
        {
          id: "gather",
          label: "집결·인사 (순서 제안)",
          durationMs: 6000,
          statusKind: "proposal",
          note: "Harat 앞에 모이는 순서와 인사 절차는 연출 제안(Proposal)입니다. Canon에 정해진 진행 순서가 없습니다.",
          anchors: ["arch-harat-name"]
        },
        {
          id: "drink",
          label: "코라-루와(빨간색) 마심",
          durationMs: 6000,
          statusKind: "canon",
          note: "Canon: 성인식에서 빨간색 코라-루와(빨간 과일 원료)를 마십니다. 원료 과일 이름·재배 조건·물량 관리 기관과 마시는 세부 절차는 미확정입니다.",
          anchors: ["soc-kora-ruwa-rite", "soc-lifespan"]
        },
        {
          id: "music",
          label: "Surala 연주 (의식 음악)",
          durationMs: 6000,
          statusKind: "canon",
          note: "Canon: Surala는 의식 음악에 쓰입니다. 다만 이 순서에 배치한 것과 연주자 Ruwata의 참여는 Proposal이며, Sutari 사용 여부도 이 의례에서 미확정입니다.",
          anchors: ["instr-surala-sutari"]
        },
        {
          id: "close",
          label: "마무리 절차 (미확정)",
          durationMs: 6000,
          statusKind: "unknown",
          note: "마무리 절차·축하·격식은 기록관에 확정된 내용이 없습니다. Unknown으로 남겨 두며 임의로 채우지 않습니다.",
          anchors: []
        }
      ]
    },
    {
      id: "dismiss",
      label: "산회·귀가",
      durationMs: 8000,
      npcDest: "origin",
      markersVisible: true,
      markersAt: "origin",
      statusKind: "proposal",
      note: "참여 NPC는 의례 전 위치로 돌아가고, 역할 마커는 광장 쪽으로 돌아간 뒤 사라집니다. 산회 동선은 연출 제안(Proposal)입니다.",
      anchors: []
    },
    {
      id: "done",
      label: "종료",
      durationMs: 0,
      terminal: true,
      npcDest: "origin",
      markersVisible: false,
      markersAt: "origin",
      statusKind: "proposal",
      note: "성인 의례 하루 연출이 끝났습니다. 자동 일과에 맡겨진 NPC는 일상으로 복귀하며, 기록관 Canon은 변경되지 않았습니다. 아래 버튼을 누를 때만 관찰 요약을 Proposal로 보냅니다.",
      anchors: []
    }
  ];

  function clampIndex(n, len) {
    n = Math.floor(Number(n) || 0);
    if (n < 0) return 0;
    if (n >= len) return len - 1;
    return n;
  }

  function getStage(state) {
    var idx = clampIndex(state && state.stageIndex, STAGES.length);
    return STAGES[idx];
  }

  function getSubstep(state) {
    var stage = getStage(state);
    if (!stage.substeps || !stage.substeps.length) return null;
    return stage.substeps[clampIndex(state && state.subIndex, stage.substeps.length)];
  }

  function getCurrentStep(state) {
    var stage = getStage(state);
    var sub = getSubstep(state);
    var base = {
      stageIndex: clampIndex(state && state.stageIndex, STAGES.length),
      subIndex: sub ? clampIndex(state && state.subIndex, stage.substeps.length) : 0,
      stageId: stage.id,
      stageLabel: stage.label,
      subId: sub ? sub.id : "",
      subLabel: sub ? sub.label : "",
      key: sub ? (stage.id + ":" + sub.id) : stage.id,
      label: sub ? (stage.label + " · " + sub.label) : stage.label,
      statusKind: sub ? sub.statusKind : stage.statusKind,
      note: sub ? sub.note : stage.note,
      anchors: (sub ? sub.anchors : stage.anchors).slice(),
      durationMs: sub ? sub.durationMs : stage.durationMs,
      npcDest: stage.npcDest,
      markersVisible: stage.markersVisible,
      markersAt: stage.markersAt,
      terminal: !!stage.terminal
    };
    return base;
  }

  function stepKey(state) {
    return getCurrentStep(state).key;
  }

  // 단계에 따른 NPC 목표 좌표. "origin"이면 null을 반환해 호출부가 원위치를 쓰게 한다.
  function npcPointFor(step, role) {
    if (!step || !role) return null;
    if (step.npcDest === "gather") return role.gatherPoint;
    if (step.npcDest === "harat") return role.targetPoint;
    return null; // origin
  }

  function npcActivityFor(step, role, status) {
    var text = step.npcDest === "gather" ? (role.gatherActivity || role.activity) : role.activity;
    if (status === "paused") return text + " [연출 일시정지]";
    return text;
  }

  function isActive(state) {
    return !!state && (state.status === "running" || state.status === "paused");
  }

  function nowText(nowIso) {
    return nowIso || new Date().toISOString();
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function createInitialState() {
    return {
      v: 1,
      status: "idle", // idle | running | paused | done
      stageIndex: 0,
      subIndex: 0,
      elapsedMs: 0,
      clockTrigger: false,
      startedAt: "",
      finishedAt: "",
      originPositions: null,
      visited: []
    };
  }

  function recordVisit(state, nowIso) {
    var key = stepKey(state);
    var last = state.visited.length ? state.visited[state.visited.length - 1].key : null;
    if (last === key) return;
    var s = getCurrentStep(state);
    state.visited.push({
      key: key,
      label: s.label,
      statusKind: s.statusKind,
      at: nowText(nowIso)
    });
    if (state.visited.length > 60) state.visited = state.visited.slice(-60);
  }

  function start(state, nowIso, originPositions) {
    var next = createInitialState();
    if (state && typeof state.clockTrigger === "boolean") next.clockTrigger = state.clockTrigger;
    next.status = "running";
    next.startedAt = nowText(nowIso);
    next.originPositions = originPositions ? clone(originPositions) : null;
    recordVisit(next, nowIso);
    return next;
  }

  function pause(state) {
    var next = clone(state || createInitialState());
    if (next.status === "running") next.status = "paused";
    return next;
  }

  function resume(state) {
    var next = clone(state || createInitialState());
    if (next.status === "paused") next.status = "running";
    return next;
  }

  function stop(state) {
    var next = createInitialState();
    if (state && typeof state.clockTrigger === "boolean") next.clockTrigger = state.clockTrigger;
    return next;
  }

  // 남부 공통 전이: 현재 단계의 다음 단계(또는 다음 서브단계)로 한 칸 이동
  function advanceOneStep(next, nowIso) {
    if (!next || next.status === "done") return;
    var stage = getStage(next);
    if (stage.substeps && next.subIndex + 1 < stage.substeps.length) {
      next.subIndex += 1;
    } else if (next.stageIndex + 1 < STAGES.length) {
      next.stageIndex += 1;
      next.subIndex = 0;
    }
    next.elapsedMs = 0;
    if (getStage(next).terminal) {
      next.status = "done";
      next.finishedAt = nowText(nowIso);
    }
    recordVisit(next, nowIso);
  }

  function advance(state, deltaMs, nowIso) {
    var next = clone(state || createInitialState());
    if (next.status !== "running") return next;
    var dt = Number(deltaMs);
    if (!isFinite(dt) || dt <= 0) return next;
    next.elapsedMs += dt;
    var guard = 0;
    while (next.status === "running" && guard < 64) {
      guard += 1;
      var step = getCurrentStep(next);
      if (step.terminal || !(step.durationMs > 0)) {
        next.status = "done";
        next.elapsedMs = 0;
        next.finishedAt = nowText(nowIso);
        recordVisit(next, nowIso);
        break;
      }
      if (next.elapsedMs < step.durationMs) break;
      var carry = next.elapsedMs - step.durationMs;
      advanceOneStep(next, nowIso);
      next.elapsedMs = next.status === "done" ? 0 : carry;
    }
    return next;
  }

  // 수동 "다음 단계": idle이면 첫 단계(아침 준비)를 일시정지 상태로 보여주고,
  // 이후 호출마다 한 단계씩 전진하며 일시정지를 유지한다(사용자가 장면을 확인 가능).
  function nextStep(state, nowIso) {
    var next = clone(state || createInitialState());
    if (next.status === "done") return next;
    if (next.status === "idle") {
      next.status = "paused";
      next.stageIndex = 0;
      next.subIndex = 0;
      next.elapsedMs = 0;
      next.startedAt = nowText(nowIso);
      recordVisit(next, nowIso);
      return next;
    }
    next.status = "paused";
    advanceOneStep(next, nowIso);
    return next;
  }

  // 마을 시계 트리거: 시계가 흐르는 중, 기능이 켜져 있고, 상태가 idle일 때만
  // 08:00(CLOCK_TRIGGER_MINUTES)을 지나는 순간 true를 반환한다.
  function shouldTriggerByClock(prevMinutes, nowMinutes, state, enabled, timePaused) {
    if (!enabled || timePaused || !state || state.status !== "idle") return false;
    var prev = Number(prevMinutes);
    var now = Number(nowMinutes);
    if (!isFinite(prev) || !isFinite(now)) return false;
    var T = CLOCK_TRIGGER_MINUTES;
    if (now >= prev) return prev < T && now >= T;
    // 자정(24:00 → 00:00)을 넘긴 구간
    return T > prev || T <= now;
  }

  function serialize(state) {
    return JSON.stringify(state);
  }

  function sanitizeOrigins(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    var out = {};
    Object.keys(raw).forEach(function (id) {
      var p = raw[id];
      if (!p || typeof p !== "object") return;
      var x = Number(p.x);
      var y = Number(p.y);
      if (!isFinite(x) || !isFinite(y)) return;
      out[id] = { x: x, y: y, status: String(p.status || "") };
    });
    return Object.keys(out).length ? out : null;
  }

  function deserialize(raw) {
    try {
      var data = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (!data || typeof data !== "object" || data.v !== 1) return null;
      if (["idle", "running", "paused", "done"].indexOf(data.status) < 0) return null;
      var st = createInitialState();
      st.clockTrigger = data.clockTrigger === true;
      st.stageIndex = clampIndex(data.stageIndex, STAGES.length);
      if (data.status === "done") st.stageIndex = STAGES.length - 1;
      st.status = data.status === "running" ? "paused" : data.status; // 복원 시 자동 재생 대신 일시정지
      var stage = getStage(st);
      st.subIndex = stage.substeps ? clampIndex(data.subIndex, stage.substeps.length) : 0;
      st.elapsedMs = Math.max(0, Number(data.elapsedMs) || 0);
      var dur = getCurrentStep(st).durationMs || 0;
      if (dur > 0) st.elapsedMs = Math.min(st.elapsedMs, dur);
      else st.elapsedMs = 0;
      st.startedAt = String(data.startedAt || "");
      st.finishedAt = String(data.finishedAt || "");
      st.originPositions = sanitizeOrigins(data.originPositions);
      if (Array.isArray(data.visited)) {
        st.visited = data.visited.filter(function (it) {
          return it && typeof it.key === "string" && typeof it.label === "string" &&
            ["canon", "proposal", "unknown"].indexOf(it.statusKind) >= 0;
        }).slice(-60).map(function (it) {
          return { key: it.key, label: it.label, statusKind: it.statusKind, at: String(it.at || "") };
        });
      }
      return st;
    } catch (e) {
      return null;
    }
  }

  function shortTime(iso) {
    if (!iso) return "";
    var t = Date.parse(iso);
    if (!isFinite(t)) return "";
    var d = new Date(t);
    function p2(n) { return (n < 10 ? "0" : "") + n; }
    return p2(d.getHours()) + ":" + p2(d.getMinutes());
  }

  function buildMemoText(state) {
    var st = state || createInitialState();
    var cur = getCurrentStep(st);
    var head = [
      "코라-루와 성인 의례의 하루 — 마을 P2-4 연출 관찰 요약.",
      "역할 마커·NPC 배역 이동 연출이며, 기록관 Canon은 변경하지 않았습니다.",
      "",
      "■ 미확정 (Proposal/Unknown 유지 — 임의로 채우지 않음)"
    ];
    UNRESOLVED.forEach(function (u) {
      head.push("- [" + u.kind + "] " + u.label);
    });
    head.push("");
    head.push("■ Canon 앵커와 확인 사실");
    ANCHORS.forEach(function (a) {
      head.push("- " + a.id + " (" + a.label + ")");
    });
    head.push("- Canon: 성인식에서 빨간색 코라-루와를 마심 / Surala는 의식 음악에 사용 / Harat은 사원.");
    head.push("- Harat 의례 장소 지정, 진행 순서, NPC 배역은 위와 같이 Proposal/Unknown입니다.");
    head.push("");
    head.push("■ 출연·표현 방식");
    head.push("- NPC(모두 villageOnly, Canon 인물 아님): " + NPC_ROLES.map(function (r) {
      return r.label + " = " + r.roleLabel;
    }).join(", "));
    head.push("- 대상자·가족은 인물 NPC로 만들지 않고 지도 위 '역할 마커'(대상자? / 가족?, Unknown)만 표시.");
    head.push("");
    head.push("■ 연출 진행 이력 (최종 상태: " + st.status + ", 현재 단계: " + cur.label + ")");

    var tail = [];
    var v = Array.isArray(st.visited) ? st.visited : [];
    if (!v.length) {
      tail.push("- (진행 이력 없음)");
    } else {
      tail.push("- 거친 단계 순서:");
      // 첫 항목과 최근 항목을 우선 남기되, 미확정·Canon 섹션이 잘리지 않게 길이 예산을 지킨다.
      var budgetLeft = MEMO_BUDGET - head.join("\n").length - 260;
      var indices = [];
      if (v.length <= 12) {
        for (var k = 0; k < v.length; k++) indices.push(k);
      } else {
        indices.push(0);
        for (var j = v.length - 11; j < v.length; j++) indices.push(j);
      }
      var picked = [];
      for (var p = indices.length - 1; p >= 0; p--) {
        var idx = indices[p];
        var item = v[idx];
        var line = "- [" + String(item.statusKind || "").toUpperCase() + "] " + item.label +
          (shortTime(item.at) ? " (" + shortTime(item.at) + ")" : "");
        if (budgetLeft - line.length - 1 < 0 && picked.length > 0) continue;
        budgetLeft -= line.length + 1;
        if (picked.length > 0 && idx !== indices[p + 1] - 1) {
          picked.unshift("- …(중간 생략)");
        }
        picked.unshift(line);
      }
      tail = tail.concat(picked);
    }
    tail.push("");
    tail.push("검토 요청: 위 Proposal/Unknown 항목 중 채택할 것만 기록관에서 검토해 주세요.");

    var text = head.concat(tail).join("\n");
    return text.slice(0, MEMO_BUDGET);
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    CLOCK_TRIGGER_HOUR: CLOCK_TRIGGER_HOUR,
    CLOCK_TRIGGER_MINUTES: CLOCK_TRIGGER_MINUTES,
    MEMO_BUDGET: MEMO_BUDGET,
    ANCHORS: ANCHORS,
    UNRESOLVED: UNRESOLVED,
    NPC_ROLES: NPC_ROLES,
    ROLE_MARKERS: ROLE_MARKERS,
    STAGES: STAGES,
    createInitialState: createInitialState,
    getStage: getStage,
    getSubstep: getSubstep,
    getCurrentStep: getCurrentStep,
    stepKey: stepKey,
    npcPointFor: npcPointFor,
    npcActivityFor: npcActivityFor,
    isActive: isActive,
    start: start,
    pause: pause,
    resume: resume,
    stop: stop,
    advance: advance,
    nextStep: nextStep,
    shouldTriggerByClock: shouldTriggerByClock,
    serialize: serialize,
    deserialize: deserialize,
    buildMemoText: buildMemoText
  };

  global.NyekoraRiteCore = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
