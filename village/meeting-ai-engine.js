/*
  니에코라 마을 - AI NPC 의견 생성 엔진 (meeting-ai-engine.js)

  - 기존 규칙 기반 회의 엔진(meeting-engine.js, rules-v1)과 완전히 분리된 모듈이다.
  - 이번 단계에서는 'NPC별 의견 생성'만 담당한다.
    (토론·사용자 반응·최종 보고서는 이후 단계)
  - Edge Function(meeting-ai)의 opinion action을 호출한다.
  - 결과는 항상 Proposal 성격이며, Canon을 자동 변경하지 않는다.

  사용 예 (마을 페이지 콘솔, 로그인 상태):
    NyekoraMeetingAIEngine.demo(
      "니에코라의 군사 또는 무술, 무기 체계",
      "wataha 창: 물고기를 잡는 작살에서 유래한 니에코라 병사의 대표 무기\n..."
    ).then(console.log)
*/
(function (global) {
  "use strict";

  var VERSION = "ai-opinion-v2";
  var ALLOWED_NPC_IDS = ["ruwata", "meira", "tarun", "raweran"];
  var LORE_STATUSES = { Canon: true, Proposal: true, Unknown: true, Conflict: true };
  var DEFAULT_LORE_LIMIT = 12;

  // 이 스크립트의 위치를 기준으로 meeting-npcs.js를 찾을 수 있게 한다.
  var SELF_SRC = (function () {
    try {
      return global.document && global.document.currentScript
        ? global.document.currentScript.src
        : "";
    } catch (error) {
      return "";
    }
  })();
  var SCRIPT_BASE = SELF_SRC ? SELF_SRC.replace(/[^/]*$/, "") : "village/";
  var npcLoadPromise = null;

  function safeText(value) {
    return value == null ? "" : String(value);
  }

  function clip(value, maxLength) {
    var text = safeText(value).replace(/\s+/g, " ").trim();
    if (text.length <= maxLength) return text;
    return text.slice(0, Math.max(0, maxLength - 1)).trim() + "…";
  }

  function toArray(value) {
    return Array.isArray(value) ? value.map(safeText).filter(Boolean) : [];
  }

  function sanitizeNpc(npc) {
    if (!npc || typeof npc !== "object") return null;
    var id = safeText(npc.id).trim();
    if (ALLOWED_NPC_IDS.indexOf(id) === -1) return null;
    return {
      id: id,
      name: clip(npc.name, 40) || id,
      koName: clip(npc.koName, 40),
      job: clip(npc.job, 80),
      personality: clip(npc.personality, 240),
      knowledge: toArray(npc.knowledge).slice(0, 8).map(function (item) { return clip(item, 80); }),
      lens: clip(npc.lens, 80),
      values: toArray(npc.values).slice(0, 6).map(function (item) { return clip(item, 80); })
    };
  }

  function sanitizeLore(items, limit) {
    var max = typeof limit === "number" ? limit : DEFAULT_LORE_LIMIT;
    var out = [];
    var seen = {};
    (Array.isArray(items) ? items : []).forEach(function (item) {
      if (!item || typeof item !== "object") return;
      var id = safeText(item.id).trim();
      var title = safeText(item.t).trim();
      var status = safeText(item.s);
      var claim = safeText(item.claim).trim();
      if (!id || !title || !claim || !LORE_STATUSES[status] || seen[id]) return;
      seen[id] = true;
      out.push({
        id: clip(id, 80),
        t: clip(title, 120),
        s: status,
        c: clip(item.c, 40),
        claim: clip(claim, 900)
      });
    });
    return out.slice(0, max);
  }

  /**
   * 여러 형태의 NPC 제공자에서 목록을 최대한 복원한다.
   * - list()가 정상 배열을 주면 사용
   * - list()가 비었으면 get(id)로 4명을 직접 조회
   */
  function providerList(provider) {
    var list = [];
    if (!provider || typeof provider !== "object") return list;

    if (typeof provider.list === "function") {
      try {
        var raw = provider.list();
        if (Array.isArray(raw)) list = raw.slice();
      } catch (error) {
        list = [];
      }
    }

    if (!list.length && typeof provider.get === "function") {
      ALLOWED_NPC_IDS.forEach(function (id) {
        try {
          var npc = provider.get(id);
          if (npc) list.push(npc);
        } catch (error) {
          // 개별 조회 실패는 무시하고 다음 id를 시도한다.
        }
      });
    }

    return list;
  }

  /**
   * NPC 제공자가 없을 때 기존 meeting-npcs.js를 동적으로 다시 불러온다.
   * 프로필을 새로 만들지 않고 기존 파일만 재사용한다.
   */
  function loadNpcScript() {
    if (npcLoadPromise) return npcLoadPromise;
    if (!global.document || typeof global.document.createElement !== "function") {
      npcLoadPromise = Promise.resolve(null);
      return npcLoadPromise;
    }
    npcLoadPromise = new Promise(function (resolve) {
      var script = global.document.createElement("script");
      script.src = SCRIPT_BASE + "meeting-npcs.js?v=" + encodeURIComponent(VERSION);
      script.async = true;
      script.onload = function () {
        resolve(global.NyekoraMeetingNpcs || null);
      };
      script.onerror = function () {
        resolve(null);
      };
      (global.document.head || global.document.body).appendChild(script);
    });
    return npcLoadPromise;
  }

  async function resolveNpcList(explicit) {
    // 명시 목록이 있으면 우선 사용하되, 빈 배열은 '미지정'으로 취급한다.
    if (Array.isArray(explicit) && explicit.length) return explicit;

    var list = providerList(global.NyekoraMeetingNpcs);
    if (list.length) return list;

    var loaded = await loadNpcScript();
    list = providerList(loaded || global.NyekoraMeetingNpcs);
    return list;
  }

  /**
   * 기록관에서 주제/메모와 관련된 항목만 가져온다.
   * 제공자가 없거나 결과가 없으면 빈 배열을 돌려준다. (억지 인용 금지)
   */
  function collectLore(topic, memo, limit) {
    var provider = global.NyekoraLore;
    if (!provider || typeof provider.getRelevant !== "function") return [];
    try {
      var query = safeText(topic) + " " + safeText(memo);
      var result = provider.getRelevant(query, { limit: limit || DEFAULT_LORE_LIMIT });
      var items = result && result.items ? result.items : (Array.isArray(result) ? result : []);
      return sanitizeLore(items, limit || DEFAULT_LORE_LIMIT);
    } catch (error) {
      return [];
    }
  }

  /**
   * 회의용 확장 검색. 기록관이 getMeetingLore를 제공하면 상태별로 나눈 결과를 돌려주고,
   * 없으면 null을 돌려준다. (호출부는 collectLore로 대체 가능)
   */
  function collectMeetingLore(topic, memo, options) {
    var provider = global.NyekoraLore;
    if (!provider || typeof provider.getMeetingLore !== "function") return null;
    try {
      return provider.getMeetingLore(topic, memo, options || {});
    } catch (error) {
      return null;
    }
  }

  /**
   * NPC 의견의 sourceRefs를 실제로 전달한 기록관 자료와 대조해
   * 자료 id별로 참고한 NPC 목록을 만든다.
   *   { [loreId]: [npcId, ...] }
   */
  function buildLoreUsage(loreItems, opinions) {
    var valid = {};
    (Array.isArray(loreItems) ? loreItems : []).forEach(function (item) {
      if (item && item.id) valid[item.id] = true;
    });

    var usage = {};
    Object.keys(opinions || {}).forEach(function (npcId) {
      var opinion = opinions[npcId];
      var refs = opinion && Array.isArray(opinion.sourceRefs) ? opinion.sourceRefs : [];
      refs.forEach(function (refId) {
        if (!valid[refId]) return;
        if (!usage[refId]) usage[refId] = [];
        if (usage[refId].indexOf(npcId) === -1) usage[refId].push(npcId);
      });
    });
    return usage;
  }

  function client() {
    return global.NyekoraMeetingAI || null;
  }

  function summarize(opinion) {
    return {
      npcId: opinion.npcId,
      stance: opinion.stance,
      focusElement: opinion.focusElement,
      opinion: clip(opinion.opinion, 240)
    };
  }

  async function generateOpinion(options) {
    var opts = options || {};
    var topic = safeText(opts.topic).trim();
    var memo = safeText(opts.memo);
    if (!topic) throw new Error("회의 주제가 필요합니다.");
    if (!memo.trim()) throw new Error("사용자 메모가 필요합니다.");

    var npc = sanitizeNpc(opts.npc);
    if (!npc) throw new Error("NPC 정보가 올바르지 않습니다.");

    var api = client();
    if (!api || typeof api.opinion !== "function") {
      throw new Error("AI 클라이언트를 불러오지 못했습니다. (meeting-ai-client.js)");
    }

    var response = await api.opinion({
      topic: topic,
      memo: memo, // 원본 메모 전체를 그대로 전달한다.
      npc: npc,
      lore: sanitizeLore(opts.lore, DEFAULT_LORE_LIMIT),
      previous: Array.isArray(opts.previous) ? opts.previous.slice(0, 4) : []
    });

    if (!response || !response.opinion || typeof response.opinion !== "object") {
      throw new Error("AI 의견 응답이 올바르지 않습니다.");
    }
    return response.opinion;
  }

  /**
   * 네 NPC의 의견을 순서대로 생성한다.
   * 앞 NPC의 요약을 다음 NPC에게 전달해 같은 관점의 반복을 줄인다.
   */
  async function generateOpinions(options) {
    var opts = options || {};
    var list = await resolveNpcList(opts.npcs);

    var selected = [];
    list.forEach(function (npc) {
      var safe = sanitizeNpc(npc);
      if (safe && !selected.some(function (item) { return item.id === safe.id; })) {
        selected.push(safe);
      }
    });
    if (!selected.length) {
      throw new Error(
        "회의용 NPC 정보를 찾지 못했습니다. meeting-npcs.js 로드 여부와 window.NyekoraMeetingNpcs를 확인해 주세요."
      );
    }

    var lore = sanitizeLore(opts.lore, DEFAULT_LORE_LIMIT);
    var results = [];
    var previous = [];

    for (var i = 0; i < selected.length; i += 1) {
      var opinion = await generateOpinion({
        topic: opts.topic,
        memo: opts.memo,
        npc: selected[i],
        lore: lore,
        previous: previous.slice()
      });
      results.push(opinion);
      previous.push(summarize(opinion));
      if (typeof opts.onProgress === "function") {
        try {
          opts.onProgress(i, opinion, selected.length);
        } catch (error) {
          // 진행 콜백 오류는 생성 흐름을 막지 않는다.
        }
      }
    }

    return results;
  }

  /**
   * 콘솔/개발용 데모. 기록관 검색 → 4명 의견 생성까지 한 번에 수행한다.
   */
  async function demo(topic, memo, options) {
    var opts = options || {};
    var lore = opts.lore ? sanitizeLore(opts.lore, DEFAULT_LORE_LIMIT) : collectLore(topic, memo);
    var onProgress = opts.onProgress;
    if (!onProgress && global.console && typeof global.console.log === "function") {
      onProgress = function (index, opinion, total) {
        global.console.log("[AI 의견 " + (index + 1) + "/" + total + "] " + opinion.npcId + " (" + opinion.stance + "): " + opinion.opinion);
      };
    }
    var opinions = await generateOpinions({
      topic: topic,
      memo: memo,
      npcs: opts.npcs,
      lore: lore,
      onProgress: onProgress
    });
    return {
      version: VERSION,
      status: "Proposal",
      official: false,
      topic: topic,
      memo: memo,
      lore: lore,
      opinions: opinions
    };
  }

  var api = {
    VERSION: VERSION,
    ALLOWED_NPC_IDS: ALLOWED_NPC_IDS,
    sanitizeNpc: sanitizeNpc,
    sanitizeLore: sanitizeLore,
    collectLore: collectLore,
    collectMeetingLore: collectMeetingLore,
    buildLoreUsage: buildLoreUsage,
    providerList: providerList,
    resolveNpcList: resolveNpcList,
    generateOpinion: generateOpinion,
    generateOpinions: generateOpinions,
    demo: demo
  };

  global.NyekoraMeetingAIEngine = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
