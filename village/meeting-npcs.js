/*
  니에코라 마을 - 임시 NPC 회의용 인물 정보

  - 기존 Ruwata 데이터 구조(id, name, displayName, job, personality, knowledge)를 따른다.
  - Ruwata는 village.js가 노출한 window.ruwataConversationState.npc 값을 우선 사용하고,
    없으면 아래 기본값을 사용한다.
  - 메이라, 타룬, 라웨란은 이번 회의 시뮬레이션을 위한 임시 인물 정보이며
    공식 설정(Canon)이 아니다.
  - 이 파일은 기록관 데이터를 수정하지 않는다. 읽기 전용 정보만 제공한다.
*/
(function (global) {
  "use strict";

  var STATUS_NOTICE = "회의 시뮬레이션용 임시 인물 정보입니다. 공식 설정이 아닙니다.";

  var baseRuwata = {
    id: "ruwata",
    archiveId: null,
    villageOnly: { reason: "NPC 회의 시뮬레이션용 임시 인물 프로필. 기록관 인물(person) Canon 항목 없음" },
    name: "Ruwata",
    koName: "루와타",
    displayName: "Ruwata (루와타)",
    gender: "male",
    ageGroup: "adult",
    job: "전통 악기 제작자",
    personality: "신중하고 호기심이 많음",
    knowledge: ["수랄라(Surala)", "수타리(Sutari)", "목재와 소리", "악기 제작"],
    nameMeaning: "ruwa(물) + wata(나무)",
    lens: "재료와 소리",
    values: ["검증", "장인성", "오래 쓰는 물건"],
    domains: { music: 1.25, craft: 1.15, architecture: 0.3, society: 0.25 },
    change: 0.45,
    caution: 0.6,
    color: "#7fd6c2",
    note: STATUS_NOTICE
  };

  var profiles = [
    baseRuwata,
    {
      id: "meira",
    archiveId: null,
    villageOnly: { reason: "NPC 회의 시뮬레이션용 임시 인물 프로필. 기록관 인물(person) Canon 항목 없음" },
      name: "Meira",
      koName: "메이라",
      displayName: "Meira (메이라)",
      gender: "female",
      ageGroup: "adult",
      job: "직물 장인",
      personality: "꼼꼼하고 실용적이며, 자기 의견을 분명히 말함",
      knowledge: ["직물 제작", "염색", "문양", "의복 문화"],
      nameMeaning: "임시 어원 메모만 있음 (공식 확정 아님)",
      lens: "실과 옷감",
      values: ["쓰임", "아름다움", "장인의 손"],
      domains: { clothing: 1.35, craft: 1.0, society: 0.35, history: 0.25 },
      change: 0.6,
      caution: 0.5,
      color: "#e6b36a",
      note: STATUS_NOTICE
    },
    {
      id: "tarun",
    archiveId: null,
    villageOnly: { reason: "NPC 회의 시뮬레이션용 임시 인물 프로필. 기록관 인물(person) Canon 항목 없음" },
      name: "Tarun",
      koName: "타룬",
      displayName: "Tarun (타룬)",
      gender: "male",
      ageGroup: "young",
      job: "강가 주민",
      personality: "활발하고 직설적이며, 새로운 변화를 먼저 해 보려 함",
      knowledge: ["강과 물가 생활", "계절 물때", "젊은 세대의 생활"],
      nameMeaning: "tara(강) + -un (창작 어원 설정)",
      lens: "강과 현장 경험",
      values: ["현장 경험", "빠른 시도", "세대의 변화"],
      domains: { river: 1.35, society: 0.7, trade: 0.6, clothing: 0.2, craft: 0.2 },
      change: 0.85,
      caution: 0.3,
      color: "#7fb7e6",
      note: STATUS_NOTICE
    },
    {
      id: "raweran",
    archiveId: null,
    villageOnly: { reason: "NPC 회의 시뮬레이션용 임시 인물 프로필. 기록관 인물(person) Canon 항목 없음" },
      name: "Raweran",
      koName: "라웨란",
      displayName: "Raweran (라웨란)",
      gender: "male",
      ageGroup: "elder",
      job: "마을 장로",
      personality: "신중하고 이야기를 좋아하며, 필요하면 변화도 검토함",
      knowledge: ["옛 관습", "전통", "역사", "구전 지식"],
      nameMeaning: "임시 어원 메모만 있음 (공식 확정 아님)",
      lens: "구전과 관습",
      values: ["기억", "설명 가능함", "세대 간 합의"],
      domains: { history: 1.2, society: 1.0, ritual: 0.9, architecture: 0.4 },
      change: 0.4,
      caution: 0.7,
      color: "#d8c08a",
      note: STATUS_NOTICE
    }
  ];

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function safeText(value) {
    return value == null ? "" : String(value);
  }

  function mergeRuwata() {
    var live = null;
    try {
      if (global.ruwataConversationState && global.ruwataConversationState.npc) {
        live = global.ruwataConversationState.npc;
      }
    } catch (error) {
      live = null;
    }
    if (!live) return clone(baseRuwata);

    var merged = clone(baseRuwata);
    merged.displayName = safeText(live.displayName) || merged.displayName;
    merged.job = safeText(live.job) || merged.job;
    merged.personality = safeText(live.personality) || merged.personality;
    if (Array.isArray(live.knowledge) && live.knowledge.length) {
      merged.knowledge = live.knowledge.map(safeText).filter(Boolean);
    }
    return merged;
  }

  function list() {
    return profiles.map(function (profile) {
      if (profile.id === "ruwata") return mergeRuwata();
      return clone(profile);
    });
  }

  function get(id) {
    var items = list();
    for (var i = 0; i < items.length; i += 1) {
      if (items[i].id === id) return items[i];
    }
    return null;
  }

  function snapshot(profile) {
    if (!profile) return null;
    return {
      id: safeText(profile.id),
      name: safeText(profile.name),
      koName: safeText(profile.koName || profile.name),
      displayName: safeText(profile.displayName),
      gender: safeText(profile.gender),
      ageGroup: safeText(profile.ageGroup),
      job: safeText(profile.job),
      personality: safeText(profile.personality),
      knowledge: (profile.knowledge || []).map(safeText),
      nameMeaning: safeText(profile.nameMeaning),
      lens: safeText(profile.lens),
      values: (profile.values || []).map(safeText),
      domains: clone(profile.domains || {}),
      change: typeof profile.change === "number" ? profile.change : 0.5,
      caution: typeof profile.caution === "number" ? profile.caution : 0.5,
      color: safeText(profile.color),
      note: safeText(profile.note || STATUS_NOTICE)
    };
  }

  var api = {
    STATUS_NOTICE: STATUS_NOTICE,
    list: list,
    get: get,
    snapshot: snapshot
  };

  global.NyekoraMeetingNpcs = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
