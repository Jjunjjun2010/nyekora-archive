/*
  니에코라 마을 - 통합 NPC 회의 UI (meeting-ai-ui.js)

  - 마을의 "NPC 회의" 메뉴 하나로 열리는 기본 화면이다.
    AI 의견 생성이 기본이고, 기존 규칙 기반 회의는 같은 패널에서 버튼으로 연다.
  - NyekoraMeetingAIEngine / NyekoraMeetingAI / NyekoraMeetingAIStore를 재사용한다.
  - NPC 의견이 하나 생성될 때마다 meeting-ai-store를 통해 자동 저장한다.
    (로그인 시 로컬 + Supabase, 비로그인 시 localStorage)
  - 회의 결과는 항상 Proposal이며 official:false다. Canon/기록관 공식 데이터는 건드리지 않는다.
  - 실패한 NPC만 재시도하고, 재시도 결과도 같은 회의 기록에 반영한다.
*/
(function (global) {
  "use strict";

  var VERSION = "ai-opinion-ui-v2";
  var MEMO_LIMIT = 12000;
  var TOPIC_LIMIT = 120;
  var NOTICE = "AI가 생성한 의견은 Proposal이며 공식 설정이 아닙니다. 회의 기록만 자동 저장됩니다.";

  function safeText(value) {
    return value == null ? "" : String(value);
  }

  function clip(value, maxLength) {
    var text = safeText(value).replace(/\s+/g, " ").trim();
    if (text.length <= maxLength) return text;
    return text.slice(0, Math.max(0, maxLength - 1)).trim() + "…";
  }

  function toArray(value) {
    return Array.isArray(value)
      ? value.map(safeText).map(function (item) { return item.trim(); }).filter(Boolean)
      : [];
  }

  function stanceKey(stance) {
    var shared = global.NyekoraMeetingAIEngine;
    if (shared && typeof shared.stanceKey === "function") return shared.stanceKey(stance);
    // 엔진이 아직 로드되지 않은 경우의 동일한 기본 분류.
    var text = safeText(stance).trim();
    if (/조건부|조건/.test(text)) return "conditional";
    if (/반대|거부/.test(text)) return "oppose";
    if (/보류|중립|유보/.test(text)) return "hold";
    if (/찬성|동의|지지/.test(text)) return "agree";
    return "other";
  }

  function friendlyError(error) {
    var code = error && error.code ? String(error.code) : "";
    var type = error && error.type ? String(error.type) : "";
    var status = error && error.status ? Number(error.status) : 0;
    var retryAfter = error && typeof error.retryAfter === "number" ? error.retryAfter : 0;
    if (code === "not_authenticated" || status === 401) {
      return "AI 회의를 사용하려면 로그인이 필요합니다. 기록관에서 로그인한 뒤 다시 시도해 주세요.";
    }
    if (code === "not_configured") {
      return "클라우드 AI 설정을 찾지 못했습니다. cloud-config.js를 확인해 주세요. (재시도 불가)";
    }
    if (code === "missing_key" || type === "missing_key") {
      return "서버에 AI 키가 설정되지 않았습니다. 관리자에게 문의해 주세요. (재시도 불가)";
    }
    if (code === "bad_response" || type === "parse_error") {
      if (error && error.finishReason === "length") {
        return "AI 응답이 길어 JSON이 잘렸습니다. 다시 시도하거나 메모·의견 분량을 줄여 주세요. (재시도 가능)";
      }
      return "AI 응답을 해석하지 못했습니다. 잠시 후 다시 시도해 주세요. 반복되면 메모·의견 분량을 줄여 보세요. (재시도 가능)";
    }
    if (code === "timeout" || type === "timeout") {
      return "AI 응답이 지연되고 있습니다. 잠시 후 다시 시도해 주세요. (재시도 가능)";
    }
    if (code === "network" || type === "upstream_error") {
      return "AI 서버에 연결하지 못했습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요. (재시도 가능)";
    }
    if (status === 429 || type === "rate_limit") {
      return "요청이 너무 많습니다." + (retryAfter ? " 약 " + retryAfter + "초 후" : " 잠시 후") +
        " 다시 시도해 주세요.";
    }
    if (code === "bad_request") {
      return "요청 내용을 처리할 수 없습니다. 메모와 의견을 확인한 뒤 다시 시도해 주세요. (재시도 가능)";
    }
    if (error && error.message) return String(error.message);
    return "의견을 생성하지 못했습니다.";
  }

  function uniqueNpcs(list) {
    var seen = {};
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (npc) {
      if (!npc || typeof npc !== "object") return;
      var id = safeText(npc.id).trim();
      if (!id || seen[id]) return;
      seen[id] = true;
      out.push(npc);
    });
    return out;
  }

  /**
   * NPC별 순차 생성을 담당하는 상태 머신. DOM과 분리되어 있어 테스트할 수 있다.
   * onChange(state)는 상태가 바뀔 때마다 호출된다.
   */
  function createRunner(options) {
    var opts = options || {};
    var engine = opts.engine;
    if (!engine || typeof engine.generateOpinion !== "function") {
      throw new Error("AI 의견 엔진을 불러오지 못했습니다.");
    }

    var topic = safeText(opts.topic).trim();
    var memo = safeText(opts.memo);
    if (!topic) throw new Error("회의 주제를 입력해 주세요.");
    if (!memo.trim()) throw new Error("회의에 전달할 설정 메모를 입력해 주세요.");

    var npcs = uniqueNpcs(opts.npcs);
    if (!npcs.length) {
      throw new Error("회의용 NPC 정보를 찾지 못했습니다. meeting-npcs.js 로드 여부를 확인해 주세요.");
    }

    // P3-2 API 절약모드(L1/L2): 회의 의견 라운드를 줄여 AI 호출 수를 제한한다.
    var saveMode = global.NyekoraSaveMode || null;
    if (opts.maxNpcs != null) {
      npcs = npcs.slice(0, Math.max(1, Number(opts.maxNpcs) || npcs.length));
    } else if (saveMode && typeof saveMode.meetingNpcLimit === "function") {
      npcs = npcs.slice(0, saveMode.meetingNpcLimit(npcs.length));
    }

    var lore = Array.isArray(opts.lore) ? opts.lore.slice(0, 20) : [];
    var searchResult = opts.searchResult || (lore.length ? "found" : "none");
    var onChange = typeof opts.onChange === "function" ? opts.onChange : null;

    var state = {
      topic: topic,
      memo: memo,
      lore: lore,
      searchResult: searchResult,
      npcs: npcs,
      statuses: {},
      opinions: {},
      errors: {},
      running: false,
      finished: false,
      started: false
    };

    npcs.forEach(function (npc) {
      state.statuses[safeText(npc.id)] = "pending";
    });

    function notify() {
      if (!onChange) return;
      try {
        onChange(state);
      } catch (error) {
        // 화면 갱신 오류가 생성 흐름을 막지 않게 한다.
      }
    }

    function previousFor(npcId) {
      var previous = [];
      for (var i = 0; i < npcs.length; i += 1) {
        var id = safeText(npcs[i].id);
        if (id === npcId) continue;
        var opinion = state.opinions[id];
        if (!opinion) continue;
        previous.push({
          npcId: id,
          stance: safeText(opinion.stance),
          focusElement: clip(opinion.focusElement, 240),
          opinion: clip(opinion.opinion, 240)
        });
        if (previous.length >= 4) break;
      }
      return previous;
    }

    async function generateOne(npc) {
      var id = safeText(npc.id);
      state.statuses[id] = "running";
      delete state.errors[id];
      notify();

      try {
        var opinion = await engine.generateOpinion({
          topic: topic,
          memo: memo,
          npc: npc,
          lore: lore,
          previous: previousFor(id)
        });
        if (!opinion || typeof opinion !== "object") {
          throw new Error("AI 의견 응답이 올바르지 않습니다.");
        }
        state.opinions[id] = opinion;
        state.statuses[id] = "done";
        delete state.errors[id];
      } catch (error) {
        state.statuses[id] = "error";
        state.errors[id] = error || new Error("의견을 생성하지 못했습니다.");
      }

      notify();
      return state.statuses[id] === "done";
    }

    async function run() {
      if (state.running || state.started) return false;
      state.started = true;
      state.running = true;
      state.finished = false;
      notify();

      for (var i = 0; i < npcs.length; i += 1) {
        await generateOne(npcs[i]);
      }

      state.running = false;
      state.finished = true;
      notify();
      return true;
    }

    async function retry(npcId) {
      if (state.running) return false;
      var target = null;
      for (var i = 0; i < npcs.length; i += 1) {
        if (safeText(npcs[i].id) === safeText(npcId)) target = npcs[i];
      }
      if (!target) return false;

      state.running = true;
      state.finished = false;
      notify();
      await generateOne(target);
      state.running = false;
      state.finished = npcs.every(function (npc) {
        var status = state.statuses[safeText(npc.id)];
        return status === "done" || status === "error";
      });
      notify();
      return state.statuses[safeText(npcId)] === "done";
    }

    function summary() {
      var total = npcs.length;
      var done = 0;
      var failed = 0;
      npcs.forEach(function (npc) {
        var status = state.statuses[safeText(npc.id)];
        if (status === "done") done += 1;
        else if (status === "error") failed += 1;
      });
      return { total: total, done: done, failed: failed };
    }

    return {
      state: state,
      run: run,
      retry: retry,
      previousFor: previousFor,
      summary: summary
    };
  }

  var DECISION_KINDS = ["adopt", "revise", "hold", "reject"];

  function readOnlyMode(options) {
    if (options && options.readOnly !== undefined) return !!options.readOnly;
    try {
      return typeof isRO === "function" && !!isRO();
    } catch (error) {
      return false;
    }
  }

  /** 창작자 결정 입력 검증. 읽기 전용 방문자와 사유 없는 결정은 거부한다. */
  function canDecide(options) {
    var opts = options || {};
    var kind = safeText(opts.decision);
    if (DECISION_KINDS.indexOf(kind) === -1) {
      return { ok: false, state: "invalid_decision", message: "결정 값이 올바르지 않습니다." };
    }
    if (!safeText(opts.synthesisId).trim()) {
      return { ok: false, state: "invalid_synthesis", message: "종합 제안을 찾지 못했습니다." };
    }
    if (readOnlyMode(opts)) {
      return { ok: false, state: "read_only", message: "읽기 전용 방문자는 결정을 기록할 수 없습니다." };
    }
    if (!safeText(opts.reason).trim()) {
      return { ok: false, state: "reason_required", message: "결정 사유를 입력해 주세요." };
    }
    if (kind === "revise" && !safeText(opts.revisedText).trim()) {
      return { ok: false, state: "revised_text_required", message: "수정할 내용을 입력해 주세요." };
    }
    return { ok: true, state: "ok", message: "" };
  }

  /**
   * 채택/수정된 제안을 기록관 Proposal 항목으로 조립한다.
   * 보류/거부는 null을 돌려 기록관으로 보내지 않는다.
   */
  function buildArchiveEntry(record, synthesis, decision) {
    if (!record || !synthesis || !decision) return null;
    var kind = safeText(decision.decision);
    if (kind !== "adopt" && kind !== "revise") return null;

    var proposal = synthesis.proposal && typeof synthesis.proposal === "object" ? synthesis.proposal : {};
    var title = clip(proposal.title, 200) || safeText(record.topic) || "AI 회의 제안";
    var finalText = kind === "revise" ? safeText(decision.revisedText) : safeText(proposal.summary);
    var participants = (Array.isArray(record.npcs) ? record.npcs : []).map(function (npc) {
      return {
        id: safeText(npc && npc.id),
        koName: safeText(npc && npc.koName),
        name: safeText(npc && npc.name)
      };
    });
    var supportLines = (Array.isArray(synthesis.support) ? synthesis.support : []).map(function (item) {
      return "- " + (safeText(item.npcId) || safeText(item.loreId)) + ": " + safeText(item.point);
    });
    var reflection = synthesis.creatorReflection && typeof synthesis.creatorReflection === "object"
      ? synthesis.creatorReflection : {};
    var sections = [
      { key: "proposal", title: "유력 제안", text: title + "\n" + finalText },
      { key: "basis", title: "근거", text: supportLines.join("\n") || "근거가 제공되지 않았습니다." },
      {
        key: "creator",
        title: "창작자 의견 반영",
        text: "반영: " + toArray(reflection.addressed).join(", ") +
          "\n상충/미반영: " + toArray(reflection.conflicts).join(", ") +
          "\n" + safeText(reflection.note)
      },
      {
        key: "decision",
        title: "창작자 결정",
        text: (kind === "revise" ? "수정 채택" : "채택") + " · 사유: " + safeText(decision.reason) +
          (kind === "revise" ? "\n최종 문장: " + finalText : "")
      }
    ];
    var reportText = sections.map(function (section) {
      return "[" + section.title + "]\n" + section.text;
    }).join("\n\n") + "\n\nProposal · 공식 설정이 아닙니다. Canon으로 자동 승격되지 않습니다.";

    var safeRecordId = safeText(record.id).replace(/[^A-Za-z0-9_-]/g, "");
    var safeSynthesisId = safeText(synthesis.id).replace(/[^A-Za-z0-9_-]/g, "");
    return {
      id: "ai-meeting-" + safeRecordId + "-" + safeSynthesisId,
      t: title,
      c: "meeting",
      s: "Proposal",
      official: false,
      v: 2,
      lg: "ko",
      tags: ["meeting-report", "npc-simulation", "ai-synthesis"],
      claim: clip(finalText || title, 600),
      src: [],
      ex: "",
      meeting: {
        id: safeText(record.id) + ":" + safeText(synthesis.id),
        topic: safeText(record.topic),
        memo: safeText(record.memo),
        createdAt: safeText(record.createdAt),
        status: "reported",
        participants: participants,
        synthesisId: safeText(synthesis.id),
        decision: JSON.parse(JSON.stringify(decision)),
        official: false,
        report: {
          status: "Proposal",
          official: false,
          proposalOnly: true,
          sections: sections,
          text: reportText,
          finalProposals: [{ title: title, summary: finalText }]
        }
      }
    };
  }

  /**
   * 채택/수정 제안을 기존 queueForArchive -> importPending -> commit 경로로 저장하고,
   * 성공하면 기록관 항목 id를 결정 기록에 연결한다. 중복 저장은 차단한다.
   */
  async function archiveDecision(recordId, synthesisId, options) {
    var opts = options || {};
    var aiStore = opts.store || global.NyekoraMeetingAIStore;
    if (!aiStore || typeof aiStore.get !== "function") {
      return { ok: false, state: "error", error: "회의 저장 모듈을 찾지 못했습니다." };
    }
    if (readOnlyMode(opts)) {
      return { ok: false, state: "read_only", error: "읽기 전용 방문자는 기록관에 저장할 수 없습니다." };
    }
    var record = aiStore.get(recordId);
    if (!record) return { ok: false, state: "error", error: "회의 기록을 찾지 못했습니다." };

    var synId = safeText(synthesisId).trim();
    var synthesis = null;
    if (record.synthesis && record.synthesis.id === synId) synthesis = record.synthesis;
    (Array.isArray(record.synthesisHistory) ? record.synthesisHistory : []).forEach(function (item) {
      if (item && item.id === synId) synthesis = item;
    });
    var decision = record.decisions && record.decisions[synId];
    if (!synthesis || !decision) {
      return { ok: false, state: "error", error: "종합 또는 결정 기록을 찾지 못했습니다." };
    }
    if (decision.archivedEntryId) {
      return {
        ok: false, state: "already_archived", entryId: decision.archivedEntryId,
        error: "이미 기록관에 저장된 제안입니다."
      };
    }
    if (decision.decision !== "adopt" && decision.decision !== "revise") {
      return { ok: false, state: "not_adopted", error: "채택 또는 수정된 제안만 저장할 수 있습니다." };
    }

    var entry = buildArchiveEntry(record, synthesis, decision);
    if (!entry) return { ok: false, state: "error", error: "기록관 항목을 만들지 못했습니다." };
    var meetingStore = opts.meetingStore || global.NyekoraMeetingStore;
    if (!meetingStore || typeof meetingStore.queueForArchive !== "function") {
      return { ok: false, state: "error", error: "기록관 대기열을 사용할 수 없습니다." };
    }
    var queued = meetingStore.queueForArchive(entry);
    if (!queued.ok) {
      return { ok: false, state: "error", error: queued.error || "저장 대기열에 넣지 못했습니다." };
    }

    if (opts.commit !== false) {
      var archive = opts.archive || global.NyekoraMeetingArchive;
      if (archive && typeof archive.importPending === "function" && !archive.importPending(entry.meeting.id)) {
        return { ok: false, state: "error", error: "기록관 저장을 완료하지 못했습니다.", entryId: entry.id };
      }
    }
    if (typeof aiStore.markSynthesisArchived === "function") {
      aiStore.markSynthesisArchived(recordId, synId, entry.id);
    }
    return { ok: true, state: "archived", entryId: entry.id, entry: entry };
  }

  var api = {
    VERSION: VERSION,
    NOTICE: NOTICE,
    MEMO_LIMIT: MEMO_LIMIT,
    TOPIC_LIMIT: TOPIC_LIMIT,
    stanceKey: stanceKey,
    friendlyError: friendlyError,
    createRunner: createRunner,
    canDecide: canDecide,
    buildArchiveEntry: buildArchiveEntry,
    archiveDecision: archiveDecision
  };

  global.NyekoraMeetingAIUI = api;
  if (typeof module === "object" && module.exports) module.exports = api;

  if (typeof global.document === "undefined" || !global.document.getElementById) return;

  /* ------------------------------------------------------------------
     DOM UI
     ------------------------------------------------------------------ */

  var doc = global.document;
  var engine = global.NyekoraMeetingAIEngine;
  var ai = global.NyekoraMeetingAI;
  var npcsApi = global.NyekoraMeetingNpcs;
  var store = global.NyekoraMeetingAIStore || null;

  var toggle = doc.getElementById("meeting-toggle");
  var panel = doc.getElementById("ai-meeting-panel");
  var body = doc.getElementById("ai-meeting-body");
  var closeBtn = doc.getElementById("ai-meeting-close");

  if (!panel || !body || !closeBtn) {
    if (global.console && global.console.warn) {
      global.console.warn("AI 회의 UI 요소를 찾지 못했습니다.");
    }
    return;
  }

  var state = {
    view: "start", // start | session | saved
    topic: "",
    memo: "",
    runner: null,
    record: null,
    savedRecord: null,
    starting: false,
    startError: "",
    auth: "unknown",
    retryingAll: false,
    storeReady: false,
    cloudSynced: false,
    saveError: ""
  };

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = safeText(text);
    return node;
  }

  function button(className, label) {
    var node = el("button", className, label);
    node.type = "button";
    return node;
  }

  function displayName(npc) {
    return safeText(npc.displayName) || safeText(npc.name) || safeText(npc.id);
  }

  function shortName(npc) {
    return safeText(npc.koName) || safeText(npc.name) || safeText(npc.id);
  }

  function formatTime(value) {
    if (!value) return "";
    var date = new Date(value);
    if (isNaN(date.getTime())) return safeText(value);
    return date.toLocaleString("ko-KR");
  }

  function npcListForPreview() {
    if (state.runner && Array.isArray(state.runner.state.npcs) && state.runner.state.npcs.length) {
      return state.runner.state.npcs;
    }
    if (npcsApi && typeof npcsApi.list === "function") {
      try {
        var list = npcsApi.list();
        if (Array.isArray(list) && list.length) return uniqueNpcs(list);
      } catch (error) {
        // 미리보기 실패는 치명적이지 않다.
      }
    }
    return [];
  }

  function authMessage() {
    if (!ai) return "AI 클라이언트를 불러오지 못했습니다. (meeting-ai-client.js)";
    if (state.auth === "unavailable") return "클라우드 AI 설정을 찾지 못했습니다.";
    if (state.auth === "logged_out") return "로그인이 필요합니다. 기록관에서 로그인한 뒤 이용해 주세요.";
    if (state.auth === "checking") return "로그인 상태를 확인하는 중…";
    if (state.auth === "ready") return "로그인 확인됨 · 회의 기록이 로컬과 클라우드에 자동 저장됩니다.";
    return "";
  }

  function refreshAuth() {
    if (!ai) {
      state.auth = "unavailable";
      return Promise.resolve();
    }
    if (typeof ai.configured === "function" && !ai.configured()) {
      state.auth = "unavailable";
      return Promise.resolve();
    }
    if (typeof ai.getSession !== "function") {
      state.auth = "unknown";
      return Promise.resolve();
    }
    state.auth = "checking";
    updateAuthLine();
    return ai.getSession().then(function (session) {
      state.auth = session && session.access_token ? "ready" : "logged_out";
    }).catch(function () {
      state.auth = "unknown";
    }).then(function () {
      updateAuthLine();
    });
  }

  function updateAuthLine() {
    var node = doc.getElementById("ai-auth-status");
    if (!node) return;
    node.textContent = authMessage();
    node.className = "ai-auth-status" +
      (state.auth === "logged_out" || state.auth === "unavailable" ? " is-warning" : "");
  }

  function captureStartInputs() {
    var topicInput = doc.getElementById("ai-topic");
    var memoInput = doc.getElementById("ai-memo");
    if (topicInput) state.topic = topicInput.value;
    if (memoInput) state.memo = memoInput.value;
  }

  function initStore() {
    if (state.storeReady || !store) return;
    state.storeReady = true;
    if (typeof store.init === "function") store.init();
    if (typeof store.onStatus === "function") {
      store.onStatus(function () {
        updateSaveStatus();
        if (state.view === "start") updateSavedList();
      });
    }
  }

  function maybeCloudSync() {
    if (!store || state.auth !== "ready") {
      updateSavedList();
      return;
    }
    if (state.cloudSynced) return;
    state.cloudSynced = true;
    store.pull().then(function (result) {
      if (result && result.ok) return store.syncAll();
      return null;
    }).then(function () {
      updateSavedList();
    }).catch(function () {
      updateSavedList();
    });
  }

  function openPanel() {
    if (!panel.classList.contains("hidden")) return;
    if (global.NyekoraMeetingUI && typeof global.NyekoraMeetingUI.close === "function") {
      global.NyekoraMeetingUI.close();
    }
    panel.classList.remove("hidden");
    doc.body.classList.add("meeting-open");
    initStore();
    refreshAuth().then(function () {
      // The active view renders immediately below, before this async session
      // check finishes. Re-render after auth resolves so controls don't retain
      // disabled states computed while auth was still "checking".
      if (!panel.classList.contains("hidden")) renderCurrentView();
      maybeCloudSync();
    });

    if (state.view === "session" && state.runner) renderSession();
    else if (state.view === "saved" && state.savedRecord) renderSaved();
    else renderStart();
  }

  function closePanel() {
    captureStartInputs();
    panel.classList.add("hidden");
    doc.body.classList.remove("meeting-open");
    if (global.location) {
      var hash = global.location.hash;
      if (hash === "#meeting" || hash === "#meeting-ai") {
        try {
          global.history.replaceState(null, "", global.location.pathname + global.location.search);
        } catch (error) {
          // 해시 정리에 실패해도 패널은 닫힌다.
        }
      }
    }
  }

  function openRules() {
    if (state.runner && state.runner.state.running) return;
    closePanel();
    if (global.NyekoraMeetingUI && typeof global.NyekoraMeetingUI.open === "function") {
      global.NyekoraMeetingUI.open();
    } else {
      var rulesPanel = doc.getElementById("meeting-panel");
      if (rulesPanel) rulesPanel.classList.remove("hidden");
    }
  }

    // 저장된 회의록 선택 상태(체크박스). 렌더링 사이에 유지된다.
  var selectedMeetings = {};

    function selectedMeetingIds() {
    return Object.keys(selectedMeetings).filter(function (id) { return selectedMeetings[id]; });
  }

  function updateExportCount() {
    var node = doc.getElementById("ai-saved-export-count");
    if (!node) return;
    node.textContent = selectedMeetingIds().length + "건 선택됨";
  }

  function copySelectedMeetings() {
    var ids = selectedMeetingIds();
    if (!ids.length) {
      global.alert ? global.alert("먼저 내보낼 회의록을 선택하세요.") : null;
      return;
    }
    var records = ids.map(function (id) { return store.get(id); }).filter(Boolean);
    if (!records.length) {
      selectedMeetings = {};
      updateSavedList();
      return;
    }
    var payload = {
      exportedAt: new Date().toISOString(),
      count: records.length,
      records: records
    };
    var text = JSON.stringify(payload, null, 2);

    function fallbackCopy() {
      var ta = doc.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      doc.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = doc.execCommand("copy"); } catch (error) { ok = false; }
      doc.body.removeChild(ta);
      return ok;
    }

    var done = function (ok) {
      if (ok) {
        global.alert ? global.alert("선택한 " + records.length + "건의 회의록을 클립보드에 복사했습니다.") : null;
      } else {
        global.prompt ? global.prompt("복사에 실패했습니다. 아래 텍스트를 직접 복사하세요.", text) : null;
      }
    };

    if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
      global.navigator.clipboard.writeText(text).then(function () { done(true); }, function () {
        done(fallbackCopy());
      });
    } else {
      done(fallbackCopy());
    }
  }

  function updateSavedList() {
    var container = doc.getElementById("ai-saved-list");
    if (!container) return;

    // 사라진 회의록의 선택 상태는 정리한다.
    var liveIds = {};
    try {
      store.list().forEach(function (record) { liveIds[record.id] = true; });
    } catch (error) { /* 목록 조회 실패는 선택 유지에 영향 없음 */ }
    Object.keys(selectedMeetings).forEach(function (id) {
      if (!liveIds[id]) delete selectedMeetings[id];
    });

    container.innerHTML = "";
    if (!store) {
      container.appendChild(el("p", "meeting-note", "회의 저장 모듈을 불러오지 못했습니다."));
      return;
    }

    var records;
    try {
      records = store.list().slice(0, 6);
    } catch (error) {
      records = [];
    }

    if (!records.length) {
      container.appendChild(el("p", "meeting-note", "아직 저장된 AI 회의가 없습니다. 회의를 시작하면 의견마다 자동 저장됩니다."));
      return;
    }

    // 복사 도구 모음 (선택 개수 + 복사 버튼)
    var toolsBar = el("div", "ai-saved-export");
    var countLabel = el("span", "ai-saved-export-count",
      selectedMeetingIds().length + "건 선택됨");
    countLabel.id = "ai-saved-export-count";
    var copyBtn = button("meeting-secondary ai-export-btn", "선택한 회의록 JSON으로 복사");
    copyBtn.addEventListener("click", copySelectedMeetings);
    toolsBar.appendChild(countLabel);
    toolsBar.appendChild(copyBtn);
    container.appendChild(toolsBar);

    records.forEach(function (record) {
      var row = el("div", "ai-saved-row");
      row.classList.add("is-selectable");

      var pick = doc.createElement("input");
      pick.type = "checkbox";
      pick.className = "ai-saved-pick";
      pick.checked = !!selectedMeetings[record.id];
      pick.setAttribute("data-id", record.id);
      pick.setAttribute("data-action", "pick");
      pick.setAttribute("aria-label", "내보내기 선택: " + (record.topic || "제목 없는 회의"));
      row.appendChild(pick);

      var main = el("div", "ai-saved-main");
      main.appendChild(el("b", null, record.topic || "제목 없는 회의"));

      var metaBits = [];
      var generated = record.generation || {};
      if (generated.state === "complete") metaBits.push(generated.done + "/" + generated.total + " 완료");
      else if (generated.state === "partial") metaBits.push(generated.done + "/" + generated.total + " 완료 · " + generated.failed + "명 실패");
      else if (generated.state === "running") metaBits.push("중단됨 · " + generated.done + "/" + generated.total + " 완료");
      else metaBits.push("초안");
      metaBits.push(formatTime(record.updatedAt || record.createdAt));
      metaBits.push(record.cloudSyncedAt ? "클라우드" : "로컬");
      main.appendChild(el("div", "ai-saved-meta", metaBits.filter(Boolean).join(" · ")));
      row.appendChild(main);

      var tools = el("div", "ai-saved-tools");

      var open = button("meeting-link", "열기");
      open.setAttribute("data-id", record.id);
      open.setAttribute("data-action", "open");
      tools.appendChild(open);

      var renameBtn = button("meeting-link ai-saved-btn", "이름변경");
      renameBtn.setAttribute("data-id", record.id);
      renameBtn.setAttribute("data-action", "rename");
      tools.appendChild(renameBtn);

      var deleteBtn = button("meeting-link ai-saved-btn is-danger", "삭제");
      deleteBtn.setAttribute("data-id", record.id);
      deleteBtn.setAttribute("data-action", "delete");
      tools.appendChild(deleteBtn);

      row.appendChild(tools);
      container.appendChild(row);
    });
  }

  function renderStart() {
    if (state.view !== "start") captureStartInputs();
    state.view = "start";
    body.innerHTML = "";

    var wrap = el("div", "ai-meeting-view meeting-start");
    wrap.appendChild(el("p", "meeting-note",
      "AI 의견 회의가 기본입니다. 회의 기록은 의견이 생성될 때마다 자동 저장되며, 결과는 Proposal로만 보관됩니다."));

    var authLine = el("p", "ai-auth-status", authMessage());
    authLine.id = "ai-auth-status";
    authLine.setAttribute("aria-live", "polite");
    wrap.appendChild(authLine);

    var form = el("form", "meeting-form ai-start-form");
    form.id = "ai-start-form";

    var topicLabel = el("label");
    topicLabel.appendChild(doc.createTextNode("회의 주제"));
    var topicInput = el("input");
    topicInput.type = "text";
    topicInput.id = "ai-topic";
    topicInput.maxLength = TOPIC_LIMIT;
    topicInput.required = true;
    topicInput.autocomplete = "off";
    topicInput.placeholder = "예: 군사 또는 무술, 무기 체계";
    topicInput.value = state.topic;
    topicLabel.appendChild(topicInput);
    form.appendChild(topicLabel);

    var memoLabel = el("label");
    var memoHead = el("span", "ai-label-row");
    memoHead.appendChild(el("span", null, "회의에 전달할 설정 메모"));
    var counter = el("span", "ai-counter", "");
    memoHead.appendChild(counter);
    memoLabel.appendChild(memoHead);
    var memoInput = el("textarea");
    memoInput.id = "ai-memo";
    memoInput.rows = 7;
    memoInput.maxLength = MEMO_LIMIT;
    memoInput.placeholder = "이미 정해진 설정, 고민, 아직 미정인 요소를 그대로 적어 주세요.";
    memoInput.value = state.memo;
    memoLabel.appendChild(memoInput);
    form.appendChild(memoLabel);

    function updateCounter() {
      counter.textContent = memoInput.value.length.toLocaleString("ko-KR") +
        " / " + MEMO_LIMIT.toLocaleString("ko-KR") + "자";
    }
    updateCounter();
    memoInput.addEventListener("input", updateCounter);

    var fieldset = el("fieldset");
    fieldset.appendChild(el("legend", null, "참석 NPC (4명 고정)"));
    var preview = npcListForPreview();
    if (preview.length) {
      preview.forEach(function (npc) {
        var row = el("div", "ai-npc-preview-row");
        var dot = el("span", "meeting-npc-dot");
        if (npc.color) dot.style.background = safeText(npc.color);
        row.appendChild(dot);
        var copy = el("span", "meeting-npc-copy");
        copy.appendChild(el("b", null, displayName(npc)));
        copy.appendChild(el("small", null, [npc.job, npc.lens].filter(Boolean).join(" · ")));
        row.appendChild(copy);
        fieldset.appendChild(row);
      });
    } else {
      fieldset.appendChild(el("p", "meeting-note", "NPC 정보를 불러오지 못했습니다. meeting-npcs.js 로드 여부를 확인해 주세요."));
    }
    form.appendChild(fieldset);

    var errorEl = el("p", "meeting-error", state.startError);
    errorEl.id = "ai-start-error";
    errorEl.setAttribute("role", "alert");
    form.appendChild(errorEl);

    var actions = el("div", "meeting-actions");
    var startBtn = el("button", "meeting-primary", "회의 시작");
    startBtn.type = "submit";
    startBtn.disabled = !engine || state.starting;
    actions.appendChild(startBtn);

    var rulesBtn = button("meeting-secondary", "규칙 기반 회의");
    rulesBtn.addEventListener("click", openRules);
    actions.appendChild(rulesBtn);

    var closeStart = button("meeting-link", "닫기");
    closeStart.addEventListener("click", closePanel);
    actions.appendChild(closeStart);
    form.appendChild(actions);

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      if (state.starting) return;

      var topic = topicInput.value.trim();
      var memo = memoInput.value;
      state.topic = topic;
      state.memo = memo;

      var problem = "";
      if (!topic) problem = "회의 주제를 입력해 주세요.";
      else if (!memo.trim()) problem = "회의에 전달할 설정 메모를 입력해 주세요.";
      else if (!engine) problem = "AI 의견 엔진을 불러오지 못했습니다. (meeting-ai-engine.js)";

      if (problem) {
        state.startError = problem;
        errorEl.textContent = problem;
        return;
      }

      state.startError = "";
      errorEl.textContent = "";
      startMeeting(topic, memo, startBtn, errorEl);
    });

    wrap.appendChild(form);

    if (!engine) {
      wrap.appendChild(el("p", "meeting-error", "AI 의견 엔진을 불러오지 못했습니다. (meeting-ai-engine.js)"));
    }

    var savedHead = el("div", "ai-saved-head");
    savedHead.appendChild(el("h3", "meeting-subtitle", "저장된 AI 회의록"));
    var refresh = button("meeting-link", "새로고침");
    refresh.addEventListener("click", function () {
      state.cloudSynced = false;
      maybeCloudSync();
    });
    savedHead.appendChild(refresh);
    wrap.appendChild(savedHead);

    var savedList = el("div", "ai-saved-list");
    savedList.id = "ai-saved-list";
    savedList.addEventListener("click", function (event) {
      var target = event.target.closest ? event.target.closest("button[data-id], input[data-action='pick']") : null;
            if (!target) return;
            var id = target.getAttribute("data-id");
            var action = target.getAttribute("data-action") || "open";
            if (action === "pick") { selectedMeetings[id] = !!target.checked; updateExportCount(); return; }
            if (action === "rename") { renameSaved(id); return; }
            if (action === "delete") { deleteSaved(id); return; }
            openSaved(id);
          });
    wrap.appendChild(savedList);

    body.appendChild(wrap);
    updateSavedList();
  }

  function renameSaved(id) {
    if (!store || typeof store.rename !== "function") return;
    var record = store.get(id);
    if (!record) { updateSavedList(); return; }

    var next = global.prompt ? global.prompt("새 회의록 제목을 입력하세요.", record.topic || "") : null;
    if (next == null) return;
    var title = safeText(next).replace(/\s+/g, " ").trim();
    if (!title || title === record.topic) return;

    store.rename(id, title).then(function (result) {
      if (state.savedRecord && state.savedRecord.id === id && result && result.record) {
        state.savedRecord = result.record;
        if (state.view === "saved") renderSaved();
      }
      updateSavedList();
    }).catch(function () {
      updateSavedList();
    });
  }

  function deleteSaved(id) {
    if (!store || typeof store.remove !== "function") return;
    var record = store.get(id);
    if (!record) { updateSavedList(); return; }

    var ok = global.confirm
      ? global.confirm("이 AI 회의록을 삭제할까요?\n\n" + (record.topic || "제목 없는 회의"))
      : true;
    if (!ok) return;

    store.remove(id).then(function () {
      if (state.savedRecord && state.savedRecord.id === id) {
        state.savedRecord = null;
        state.record = null;
        state.runner = null;
        if (state.view === "saved") renderStart();
      }
      updateSavedList();
    }).catch(function () {
      updateSavedList();
    });
  }

  function openSaved(id) {
    if (!store) return;
    var record = store.get(id);
    if (!record) {
      updateSavedList();
      return;
    }
    captureStartInputs();
    state.saveError = "";
    state.savedRecord = record;
    state.record = null;
    state.runner = null;
    state.view = "saved";
    renderSaved();
  }

  async function startMeeting(topic, memo, startBtn, errorEl) {
    if (state.starting) return;
    state.starting = true;
    startBtn.disabled = true;
    startBtn.textContent = "준비 중…";
    if (errorEl) errorEl.textContent = "";

    try {
      var npcs = await engine.resolveNpcList();
      npcs = uniqueNpcs(npcs);
      if (!npcs.length) {
        throw new Error("회의용 NPC 정보를 찾지 못했습니다. meeting-npcs.js 로드 여부를 확인해 주세요.");
      }

      var meetingLore = typeof engine.collectMeetingLore === "function"
        ? engine.collectMeetingLore(topic, memo)
        : null;
      var lore;
      var searchResult;
      if (meetingLore && Array.isArray(meetingLore.all)) {
        lore = meetingLore.all;
        searchResult = meetingLore.searchResult || (lore.length ? "found" : "none");
      } else {
        lore = typeof engine.collectLore === "function" ? engine.collectLore(topic, memo) : [];
        searchResult = lore.length ? "found" : "none";
      }

      var runner = createRunner({
        engine: engine,
        topic: topic,
        memo: memo,
        npcs: npcs,
        lore: lore,
        searchResult: searchResult,
        onChange: onRunnerChange
      });

      state.runner = runner;
      state.savedRecord = null;
      state.record = store
        ? store.createRecord({ topic: topic, memo: memo, npcs: npcs, lore: lore, searchResult: searchResult })
        : null;
      state.starting = false;
      state.view = "session";
      syncRecordFromRunner();
      renderSession();
      persistCurrent("start");
      runner.run();
    } catch (error) {
      state.starting = false;
      state.startError = friendlyError(error);
      renderStart();
    }
  }

  function onRunnerChange() {
    syncRecordFromRunner();
    persistCurrent("opinion");
    if (state.view === "session" && !panel.classList.contains("hidden")) renderSession();
  }

  function syncRecordFromRunner() {
    if (!store || !state.runner) return state.record;
    if (!state.record) {
      state.record = store.createRecord({
        topic: state.runner.state.topic,
        memo: state.runner.state.memo,
        npcs: state.runner.state.npcs,
        lore: state.runner.state.lore,
        searchResult: state.runner.state.searchResult
      });
    }
    state.record = store.applyRunnerState(state.record, state.runner.state);
    return state.record;
  }

  function persistCurrent(reason) {
    if (!state.record) {
      state.saveError = "저장할 회의 기록이 없습니다.";
      updateSaveStatus();
      return;
    }
    if (!store) {
      state.saveError = "회의 저장 모듈을 불러오지 못했습니다. (meeting-ai-store.js)";
      updateSaveStatus();
      return;
    }
    state.saveError = "";
    var targetId = state.record.id;
    store.save(state.record, { reason: reason }).then(function (result) {
      if (state.record && state.record.id === targetId && result && result.record) {
        if (result.record.cloudSyncedAt) {
          state.record.cloudVersion = result.record.cloudVersion;
          state.record.cloudSyncedAt = result.record.cloudSyncedAt;
          state.record.cloudDirty = false;
        }
      }
      updateSaveStatus();
      if (state.view === "start") updateSavedList();
    }).catch(function (error) {
      state.saveError = friendlyError(error);
      updateSaveStatus();
    });
    updateSaveStatus();
  }

  function recordStatus(record) {
    if (!store) {
      return { state: "error", message: "회의 저장 모듈을 불러오지 못했습니다.", canRetry: false };
    }
    var status = record ? store.statusOf(record.id) : null;
    if (status) {
      return {
        state: status.state || "local",
        message: status.message || "",
        canRetry: status.state === "error" || status.state === "missing"
      };
    }
    if (record && record.cloudSyncedAt) {
      return { state: "synced", message: "로컬 + 클라우드에 저장됨", canRetry: false };
    }
    if (record) {
      return {
        state: "local",
        message: "로컬에 저장됨 · 로그인하면 클라우드에 동기화됩니다.",
        canRetry: !!record.cloudDirty
      };
    }
    return { state: "local", message: "아직 저장되지 않았습니다.", canRetry: false };
  }

  function updateSaveStatus() {
    var node = doc.getElementById("ai-save-status");
    if (!node) return;

    var record = state.view === "saved" ? state.savedRecord : state.record;
    var status = state.saveError
      ? { state: "error", message: state.saveError, canRetry: false }
      : recordStatus(record);

    node.className = "ai-save-status is-" + status.state;
    node.innerHTML = "";

    var text = el("span", "ai-save-text", status.message);
    node.appendChild(text);

    if (record && record.updatedAt) {
      node.appendChild(el("span", "ai-save-meta", "마지막 저장 " + formatTime(record.updatedAt)));
    }

    if (status.canRetry && record) {
      var retry = button("meeting-link ai-save-retry", "다시 시도");
      retry.addEventListener("click", function () {
        retrySave(record.id);
      });
      node.appendChild(retry);
    }
  }

  function retrySave(id) {
    if (!store || !id) return;
    state.saveError = "";
    store.sync(id).then(function () {
      if (state.view === "saved") {
        state.savedRecord = store.get(id) || state.savedRecord;
      }
      updateSaveStatus();
      updateSavedList();
    }).catch(function (error) {
      state.saveError = friendlyError(error);
      updateSaveStatus();
    });
    updateSaveStatus();
  }

  function manualSave() {
    if (state.view === "saved" && state.savedRecord) {
      retrySave(state.savedRecord.id);
      return;
    }
    if (!state.runner) return;
    syncRecordFromRunner();
    persistCurrent("manual");
  }

  function field(label, items, kind) {
    var box = el("div", "ai-field" + (kind === "muted" ? " is-muted" : ""));
    box.appendChild(el("span", "ai-field-label", label));
    if (kind === "list") {
      var list = el("ul", "ai-field-list");
      items.forEach(function (item) { list.appendChild(el("li", null, item)); });
      box.appendChild(list);
    } else {
      box.appendChild(el("p", "ai-field-value", items.join(" ")));
    }
    return box;
  }

  var LORE_STATUS_LABEL = {
    Canon: "Canon · 확정",
    Proposal: "Proposal · 제안",
    Unknown: "Unknown · 미확인",
    Conflict: "Conflict · 충돌"
  };

  function loreStatusKey(status) {
    if (status === "Canon") return "canon";
    if (status === "Proposal") return "proposal";
    if (status === "Conflict") return "conflict";
    return "unknown";
  }

  function npcNameMap(npcs) {
    var map = {};
    (Array.isArray(npcs) ? npcs : []).forEach(function (npc) {
      var id = safeText(npc.id);
      if (id) map[id] = shortName(npc);
    });
    return map;
  }

  function renderLoreItem(entry, npcIds, nameById) {
    var li = el("li", "ai-lore-item");
    var top = el("div", "ai-lore-item-top");
    top.appendChild(el(
      "span",
      "ai-lore-status is-" + loreStatusKey(entry.s),
      LORE_STATUS_LABEL[entry.s] || safeText(entry.s) || "Unknown"
    ));
    var cat = safeText(entry.cName) || safeText(entry.categoryName) || safeText(entry.c);
    if (cat) top.appendChild(el("span", "ai-lore-cat", cat));
    top.appendChild(el("b", "ai-lore-name", safeText(entry.t) || safeText(entry.id)));
    li.appendChild(top);

    if (safeText(entry.reason)) {
      li.appendChild(el("p", "ai-lore-reason", "관련 이유: " + safeText(entry.reason)));
    }

    var names = (Array.isArray(npcIds) ? npcIds : []).map(function (id) {
      return (nameById && nameById[id]) || id;
    }).filter(Boolean);
    if (names.length) {
      li.appendChild(el("p", "ai-lore-used-by", "참고한 NPC: " + names.join(", ")));
    }
    return li;
  }

  /**
   * 별도의 '참고한 기록관 자료' 영역.
   * - 자료를 NPC가 실제로 사용한 경우 / 검색했지만 사용하지 않은 경우를 구분한다.
   * - 검색 결과가 없거나 부족한 경우에도 그 사실을 표시한다.
   */
  function renderLorePanel(lore, loreUsage, searchResult, npcs, summary) {
    var wrap = el("section", "ai-lore");
    var items = Array.isArray(lore) ? lore : [];
    var usage = loreUsage && typeof loreUsage === "object" ? loreUsage : {};
    var nameById = npcNameMap(npcs);

    var head = el("div", "ai-lore-head");
    head.appendChild(el("h3", "ai-lore-title", "참고한 기록관 자료"));
    if (summary) head.appendChild(el("span", "ai-lore-summary", summary));
    wrap.appendChild(head);

    if (!items.length || searchResult === "none") {
      wrap.appendChild(el(
        "p",
        "ai-lore-note is-empty",
        "관련 기록관 자료를 찾지 못했습니다. 이는 해당 설정이 존재하지 않는다는 뜻이 아니며, 근거가 부족한 부분은 추측으로 채우지 않았습니다."
      ));
      return wrap;
    }

    if (searchResult === "insufficient") {
      wrap.appendChild(el(
        "p",
        "ai-lore-note is-thin",
        "관련 자료가 충분치 않습니다. 확정된 기준이 부족하므로, 남은 부분은 확인이 필요한 사항으로 남겼습니다."
      ));
    }

    var used = [];
    var unused = [];
    items.forEach(function (entry) {
      if (usage[entry.id] && usage[entry.id].length) used.push(entry);
      else unused.push(entry);
    });

    if (used.length) {
      var usedGroup = el("div", "ai-lore-group");
      usedGroup.appendChild(el("span", "ai-lore-group-label", "NPC가 실제로 참고한 자료"));
      var usedList = el("ul", "ai-lore-list");
      used.forEach(function (entry) {
        usedList.appendChild(renderLoreItem(entry, usage[entry.id], nameById));
      });
      usedGroup.appendChild(usedList);
      wrap.appendChild(usedGroup);
    }

    if (unused.length) {
      var details = el("details", "ai-lore-unused");
      details.appendChild(el("summary", null, "검색했지만 사용하지 않은 자료 " + unused.length + "건"));
      var unusedList = el("ul", "ai-lore-list");
      unused.forEach(function (entry) {
        unusedList.appendChild(renderLoreItem(entry, [], nameById));
      });
      details.appendChild(unusedList);
      wrap.appendChild(details);
    }

    return wrap;
  }

  function renderCard(snapshot, npc) {
    var id = safeText(npc.id);
    var status = snapshot.statuses[id];
    var card = el("article", "ai-card");
    card.setAttribute("data-npc-id", id);

    var head = el("div", "ai-card-head");
    var avatar = el("span", "ai-card-avatar", shortName(npc).slice(0, 1));
    if (npc.color) avatar.style.background = safeText(npc.color);
    var meta = el("div", "ai-card-meta");
    meta.appendChild(el("b", null, displayName(npc)));
    meta.appendChild(el("small", null, [npc.job, npc.lens].filter(Boolean).join(" · ")));
    head.appendChild(avatar);
    head.appendChild(meta);

    if (status === "done") {
      var opinion = snapshot.opinions[id] || {};
      var stance = safeText(opinion.stance).trim() || "입장 미기재";
      var badge = el("span", "ai-stance ai-stance-" + stanceKey(stance), stance);
      head.appendChild(badge);
      card.appendChild(head);

      card.appendChild(el("p", "ai-opinion-text", safeText(opinion.opinion) || "의견 본문이 비어 있습니다."));
      card.appendChild(field(
        "주요 검토 사항",
        [safeText(opinion.focusElement).trim() || "언급 없음"],
        safeText(opinion.focusElement).trim() ? null : "muted"
      ));

      if (safeText(opinion.reasoning).trim()) {
        card.appendChild(field("판단 이유", [safeText(opinion.reasoning).trim()]));
      }

      var uncertainties = toArray(opinion.uncertainties);
      card.appendChild(field(
        "미확정 요소 · 주의 사항",
        uncertainties.length ? uncertainties : ["언급 없음"],
        uncertainties.length ? "list" : "muted"
      ));

      var questions = toArray(opinion.questions);
      if (questions.length) {
        card.appendChild(field("추가 확인 질문", questions, "list"));
      }

      var foot = el("div", "ai-card-foot");
      foot.appendChild(el("span", "ai-card-proposal", "Proposal"));
      var refs = toArray(opinion.sourceRefs);
      foot.appendChild(el("span", "ai-card-sources", refs.length
        ? "참고 기록: " + refs.join(", ")
        : "참고 기록 없음"));
      card.appendChild(foot);
      return card;
    }

    if (status === "running") {
      head.appendChild(el("span", "ai-stance ai-stance-running", "응답 중"));
      card.classList.add("is-running");
      card.appendChild(head);
      var loading = el("div", "ai-card-loading");
      loading.appendChild(el("span", "ai-spinner"));
      loading.appendChild(el("span", null, "의견을 정리하는 중…"));
      card.appendChild(loading);
      return card;
    }

    if (status === "error") {
      head.appendChild(el("span", "ai-stance ai-stance-error", "실패"));
      card.classList.add("is-error");
      card.appendChild(head);
      card.appendChild(el("p", "ai-card-error-text", friendlyError(snapshot.errors[id])));
      var retryBtn = button("meeting-secondary ai-retry", "다시 시도");
      retryBtn.disabled = !!snapshot.running;
      retryBtn.addEventListener("click", function () { retryNpc(id); });
      card.appendChild(retryBtn);
      return card;
    }

    head.appendChild(el("span", "ai-stance ai-stance-pending", "대기"));
    card.appendChild(head);
    card.appendChild(el("p", "ai-card-wait", "아직 차례가 되지 않았습니다."));
    return card;
  }

  function generationLabel(record) {
    var generation = record && record.generation ? record.generation : {};
    if (generation.state === "complete") return generation.done + "/" + generation.total + "명 완료";
    if (generation.state === "partial") {
      return generation.done + "/" + generation.total + "명 완료 · " + generation.failed + "명 실패";
    }
    if (generation.state === "running") {
      return "중단됨 · " + generation.done + "/" + generation.total + " 완료 (저장된 시점 기준)";
    }
    return "초안";
  }

  function memoDetails(memo) {
    var details = el("details", "ai-memo-box");
    details.appendChild(el("summary", null, "전달 메모 보기"));
    details.appendChild(el("pre", "ai-memo-text", safeText(memo) || "저장된 메모가 없습니다."));
    return details;
  }

  function renderCurrentView() {
    if (state.view === "saved") renderSaved();
    else renderSession();
  }

  function persistReviewRecord(record, reason) {
    if (!store || !record) return Promise.resolve(null);
    return store.save(record, { reason: reason || "review" }).then(function (result) {
      var saved = result && result.record ? result.record : record;
      if (state.view === "saved" && state.savedRecord) state.savedRecord = saved;
      else state.record = saved;
      updateSaveStatus();
      return saved;
    }).catch(function (error) {
      state.saveError = friendlyError(error);
      updateSaveStatus();
      return null;
    });
  }

  function textList(label, items) {
    if (!Array.isArray(items) || !items.length) return null;
    var box = el("div", "ai-review-list");
    box.appendChild(el("span", "ai-field-label", label));
    var list = el("ul", "ai-field-list");
    items.forEach(function (item) {
      list.appendChild(el("li", null, safeText(item && item.point ? item.point : item)));
    });
    box.appendChild(list);
    return box;
  }

  /** 창작자 최종 의견 → 종합 → 결정 → 기록관 저장까지 한 패널에서 처리한다. */
  function renderReviewPanel(record) {
    if (!record) return el("div");
    var wrap = el("section", "ai-review");
    var ro = readOnlyMode();
    wrap.appendChild(el("h3", null, "창작자 검토 — 종합과 결정"));

    // 1. 창작자 최종 의견 (원문 보존, 종합 시 최우선 제약)
    var noteArea = el("textarea", "ai-note-input");
    noteArea.rows = 4;
    noteArea.maxLength = 4000;
    noteArea.placeholder = "NPC 의견을 모두 읽은 뒤 남기는 최종 의견 (선택)";
    noteArea.disabled = ro;
    noteArea.value = record.creatorNote && record.creatorNote.text ? record.creatorNote.text : "";
    noteArea.addEventListener("change", function () {
      var text = noteArea.value;
      var next = JSON.parse(JSON.stringify(record));
      next.creatorNote = text.trim()
        ? { text: text.slice(0, 4000), at: new Date().toISOString(), by: "creator" }
        : null;
      persistReviewRecord(next, "creator-note").then(renderCurrentView);
    });
    wrap.appendChild(el("label", "ai-review-label", "창작자 최종 의견"));
    wrap.appendChild(noteArea);

    var synthesis = record.synthesis;
    var actions = el("div", "meeting-actions");

    // 2. 종합 실행 (AI 호출 정확히 1회)
    var opinionCount = record.opinions ? Object.keys(record.opinions).length : 0;
    var synthBtn = button("meeting-secondary", synthesis ? "다시 종합 (AI 1회)" : "유력 제안 종합 (AI 1회)");
    synthBtn.disabled = ro || !opinionCount || !engine || typeof engine.generateSynthesis !== "function" ||
      !ai || typeof ai.synthesis !== "function" || state.auth !== "ready";
    if (synthBtn.disabled) {
      synthBtn.title = ro
        ? "읽기 전용 모드에서는 종합할 수 없습니다."
        : !opinionCount
          ? "종합할 NPC 의견이 없습니다."
          : state.auth !== "ready"
            ? "로그인 확인이 끝난 뒤 종합할 수 있습니다."
            : "종합 기능을 불러오지 못했습니다.";
    }
    synthBtn.addEventListener("click", function () {
      synthBtn.disabled = true;
      synthBtn.textContent = "종합 중…";
      Promise.resolve().then(function () {
        return engine.generateSynthesis({
          record: record,
          creatorNote: record.creatorNote,
          now: function () { return new Date().toISOString(); }
        });
      }).then(function (generated) {
        var next = JSON.parse(JSON.stringify(record));
        var history = Array.isArray(next.synthesisHistory) ? next.synthesisHistory.slice(0, 3) : [];
        if (next.synthesis) history.unshift(next.synthesis);
        next.synthesisHistory = history.slice(0, 3);
        next.synthesis = generated;
        next.synthesisError = null;
        return persistReviewRecord(next, "synthesis");
      }).then(function () {
        renderCurrentView();
      }).catch(function (error) {
        // 실패 원인과 재시도 가능 여부를 남기고, 다음 열람 때도 보이게 저장한다.
        var message = friendlyError(error);
        state.saveError = message;
        var next = JSON.parse(JSON.stringify(record));
        next.synthesisError = {
          message: message,
          code: safeText(error && error.code),
          at: new Date().toISOString()
        };
        persistReviewRecord(next, "synthesis-error").then(renderCurrentView);
      });
    });
    actions.appendChild(synthBtn);

    // 3. 종합 카드 — NPC 발언이 아니라 '종합'임을 고정 표시
    if (synthesis) {
      var card = el("div", "ai-synthesis-card");
      card.appendChild(el("span", "meeting-badge", "종합 · NPC 발언 아님"));
      if (synthesis.basedOn && synthesis.basedOn.completeness === "partial") {
        card.appendChild(el("span", "meeting-badge is-partial", "부분 회의 · " +
          safeText(synthesis.basedOn.opinionNpcIds ? synthesis.basedOn.opinionNpcIds.length : 0) + "건"));
      }
      var proposal = synthesis.proposal && typeof synthesis.proposal === "object" ? synthesis.proposal : {};
      card.appendChild(el("h4", null, safeText(proposal.title)));
      card.appendChild(el("p", null, safeText(proposal.summary)));
      card.appendChild(el("p", "ai-synthesis-rationale", safeText(proposal.rationale)));
      card.appendChild(el("p", "ai-synthesis-scope", safeText(proposal.scope)));
      [
        textList("근거", synthesis.support),
        textList("창작자 의견 반영", (synthesis.creatorReflection || {}).addressed),
        textList("상충·미반영", (synthesis.creatorReflection || {}).conflicts),
        textList("미해결 질문", synthesis.openQuestions),
        textList("불확실성", synthesis.uncertainties),
        textList("NPC 간 이견", synthesis.dissent)
      ].forEach(function (node) { if (node) card.appendChild(node); });
      wrap.appendChild(card);

      // 4. 창작자 결정 — AI가 대신 내리지 않는다.
      var reason = el("textarea", "ai-reason-input");
      reason.rows = 2;
      reason.maxLength = 2000;
      reason.placeholder = "결정 사유 (필수)";
      reason.disabled = ro;
      var revised = el("textarea", "ai-revised-input");
      revised.rows = 3;
      revised.maxLength = 4000;
      revised.placeholder = "수정 채택 시 최종 문장";
      revised.disabled = ro;
      wrap.appendChild(el("label", "ai-review-label", "창작자 결정 사유"));
      wrap.appendChild(reason);
      wrap.appendChild(el("label", "ai-review-label", "수정된 제안 (수정 채택 시)"));
      wrap.appendChild(revised);

      [["adopt", "채택"], ["revise", "수정 채택"], ["hold", "보류"], ["reject", "거부"]].forEach(function (kind) {
        var decideBtn = button("meeting-secondary", kind[1]);
        decideBtn.disabled = ro || !store || typeof store.decideSynthesis !== "function";
        decideBtn.addEventListener("click", function () {
          var check = canDecide({
            decision: kind[0],
            synthesisId: synthesis.id,
            reason: reason.value,
            revisedText: revised.value,
            readOnly: ro
          });
          if (!check.ok) {
            state.saveError = check.message;
            renderCurrentView();
            return;
          }
          store.decideSynthesis(record.id, synthesis.id, kind[0], {
            reason: reason.value,
            revisedText: revised.value,
            now: function () { return new Date().toISOString(); }
          }).then(function (result) {
            if (!result.ok) state.saveError = result.error;
            else {
              state.saveError = "";
              if (state.view === "saved") state.savedRecord = result.record;
              else state.record = result.record;
            }
            renderCurrentView();
          }).catch(function (error) {
            state.saveError = friendlyError(error);
            renderCurrentView();
          });
        });
        actions.appendChild(decideBtn);
      });

      var decision = record.decisions && record.decisions[synthesis.id];
      if (decision) {
        var label = { adopt: "채택", revise: "수정 채택", hold: "보류", reject: "거부" }[decision.decision] || decision.decision;
        wrap.appendChild(el("p", "ai-decision-line", "결정: " + label + " · 사유: " + safeText(decision.reason) +
          " · " + formatTime(decision.decidedAt)));
        if (decision.decision === "revise" && decision.revisedText) {
          wrap.appendChild(el("p", "ai-decision-final", "최종 문장: " + safeText(decision.revisedText)));
        }
        if (decision.decision === "adopt" || decision.decision === "revise") {
          var archiveBtn = button("meeting-primary",
            decision.archivedEntryId ? "기록관에 저장됨" : "기록관에 Proposal 저장");
          archiveBtn.disabled = ro || !!decision.archivedEntryId;
          archiveBtn.addEventListener("click", function () {
            archiveDecision(record.id, synthesis.id, { store: store }).then(function (result) {
              if (!result.ok) state.saveError = result.error;
              else state.saveError = "";
              renderCurrentView();
            }).catch(function (error) {
              state.saveError = friendlyError(error);
              renderCurrentView();
            });
          });
          actions.appendChild(archiveBtn);
        }
      }
      (Array.isArray(record.decisionHistory) ? record.decisionHistory : []).forEach(function (past) {
        if (!past || past.synthesisId !== synthesis.id) return;
        wrap.appendChild(el("p", "ai-decision-history", "이전 결정: " + safeText(past.decision) +
          " · " + safeText(past.reason)));
      });
    }

    if (record.synthesisError && record.synthesisError.message) {
      wrap.appendChild(el("p", "meeting-note ai-synthesis-error", "최근 종합 실패: " +
        safeText(record.synthesisError.message) +
        (record.synthesisError.at ? " (" + formatTime(record.synthesisError.at) + ")" : "")));
    }

    if (ro) {
      wrap.appendChild(el("p", "meeting-note", "읽기 전용 방문자는 결정하거나 기록관에 저장할 수 없습니다."));
    }
    wrap.appendChild(actions);
    return wrap;
  }

  function renderSession() {
    var runner = state.runner;
    if (!runner) {
      renderStart();
      return;
    }

    var keepScroll = state.view === "session" ? body.scrollTop : 0;
    state.view = "session";

    var snapshot = runner.state;
    var total = snapshot.npcs.length;
    var counts = runner.summary();
    var runningNpc = null;
    snapshot.npcs.forEach(function (npc) {
      if (snapshot.statuses[safeText(npc.id)] === "running") runningNpc = npc;
    });

    var wrap = el("div", "ai-meeting-view meeting-session");

    var head = el("div", "meeting-session-head");
    head.appendChild(el("p", "meeting-session-topic", snapshot.topic));
    head.appendChild(el("span", "meeting-badge", "Proposal · 공식 설정 아님"));
    wrap.appendChild(head);

    var progress = el("div", "ai-progress");
    progress.setAttribute("role", "status");
    progress.setAttribute("aria-live", "polite");

    var statusText;
    if (snapshot.running) {
      if (runningNpc) {
        var index = snapshot.npcs.indexOf(runningNpc) + 1;
        statusText = "의견 생성 중 · " + index + "/" + total + " · " + displayName(runningNpc);
      } else {
        statusText = "의견 생성을 준비하는 중…";
      }
    } else if (counts.failed) {
      statusText = counts.done + "/" + total + "명 완료 · " + counts.failed +
        "명 실패 — 실패한 카드에서만 다시 시도할 수 있습니다.";
    } else {
      statusText = total + "명의 의견 생성이 끝났습니다. 결과는 Proposal이며 회의 기록으로 저장됩니다.";
    }

    var progressHead = el("div", "ai-progress-text");
    progressHead.appendChild(el("span", null, statusText));
    progressHead.appendChild(el("strong", null, counts.done + "/" + total));
    progress.appendChild(progressHead);

    var track = el("div", "ai-progress-track");
    var fill = el("div", "ai-progress-fill" + (snapshot.running ? " is-running" : ""));
    var percent = total ? Math.round(((counts.done + counts.failed) / total) * 100) : 0;
    fill.style.width = percent + "%";
    track.appendChild(fill);
    progress.appendChild(track);
    wrap.appendChild(progress);

    var saveStatus = el("div", "ai-save-status");
    saveStatus.id = "ai-save-status";
    saveStatus.setAttribute("role", "status");
    saveStatus.setAttribute("aria-live", "polite");
    wrap.appendChild(saveStatus);

    wrap.appendChild(memoDetails(snapshot.memo));

    var loreUsage = engine && typeof engine.buildLoreUsage === "function"
      ? engine.buildLoreUsage(snapshot.lore, snapshot.opinions)
      : {};
    var loreSummary = snapshot.lore && snapshot.lore.length
      ? snapshot.lore.length + "건 제공"
      : "";
    wrap.appendChild(renderLorePanel(
      snapshot.lore,
      loreUsage,
      snapshot.searchResult,
      snapshot.npcs,
      loreSummary
    ));

    var grid = el("div", "ai-cards");
    snapshot.npcs.forEach(function (npc) {
      grid.appendChild(renderCard(snapshot, npc));
    });
    wrap.appendChild(grid);

    wrap.appendChild(renderReviewPanel(state.record || syncRecordFromRunner()));

    wrap.appendChild(el("p", "meeting-note", NOTICE + " Canon으로 자동 승격되지 않습니다."));

    var actions = el("div", "meeting-actions");

    var saveNow = button("meeting-secondary", "지금 저장");
    saveNow.disabled = !store || !state.record;
    saveNow.addEventListener("click", manualSave);
    actions.appendChild(saveNow);

    if (counts.failed && !snapshot.running) {
      var retryAll = button("meeting-secondary", "실패한 NPC 모두 다시 시도");
      retryAll.disabled = state.retryingAll;
      retryAll.addEventListener("click", retryAllFailed);
      actions.appendChild(retryAll);
    }

    var editBtn = button("meeting-secondary", "입력 수정");
    editBtn.disabled = snapshot.running;
    if (snapshot.running) editBtn.title = "의견 생성이 끝난 뒤 이동할 수 있습니다.";
    editBtn.addEventListener("click", backToStart);
    actions.appendChild(editBtn);

    var rulesBtn = button("meeting-secondary", "규칙 기반 회의");
    rulesBtn.disabled = snapshot.running;
    if (snapshot.running) rulesBtn.title = "의견 생성이 끝난 뒤 이동할 수 있습니다.";
    rulesBtn.addEventListener("click", openRules);
    actions.appendChild(rulesBtn);

    var close = button("meeting-link", "닫기");
    close.addEventListener("click", closePanel);
    actions.appendChild(close);

    wrap.appendChild(actions);
    body.innerHTML = "";
    body.appendChild(wrap);
    body.scrollTop = keepScroll;
    updateSaveStatus();
  }

  function renderSaved() {
    var record = state.savedRecord;
    if (!record) {
      renderStart();
      return;
    }

    var keepScroll = state.view === "saved" ? body.scrollTop : 0;
    state.view = "saved";

    var statuses = {};
    var npcs = Array.isArray(record.npcs) ? record.npcs : [];
    npcs.forEach(function (npc) {
      var id = safeText(npc.id);
      if (record.opinions[id]) statuses[id] = "done";
      else if (record.errors[id]) statuses[id] = "error";
      else statuses[id] = "pending";
    });
    var snapshot = {
      topic: record.topic,
      memo: record.memo,
      lore: record.lore || [],
      searchResult: record.searchResult || ((record.lore && record.lore.length) ? "found" : "none"),
      npcs: npcs,
      statuses: statuses,
      opinions: record.opinions || {},
      errors: record.errors || {},
      running: false
    };

    var wrap = el("div", "ai-meeting-view meeting-session");

    var head = el("div", "meeting-session-head");
    head.appendChild(el("p", "meeting-session-topic", record.topic));
    head.appendChild(el("span", "meeting-badge", "Proposal · 공식 설정 아님"));
    wrap.appendChild(head);

    var meta = el("p", "ai-saved-meta ai-saved-detail-meta",
      generationLabel(record) + " · 회의 " + formatTime(record.createdAt) +
      (record.updatedAt && record.updatedAt !== record.createdAt ? " · 수정 " + formatTime(record.updatedAt) : ""));
    wrap.appendChild(meta);

    if (record.importedFromDom || record.note) {
      wrap.appendChild(el("p", "meeting-note", record.note || "기존 화면에서 가져온 회의 기록입니다."));
    }

    var saveStatus = el("div", "ai-save-status");
    saveStatus.id = "ai-save-status";
    saveStatus.setAttribute("role", "status");
    saveStatus.setAttribute("aria-live", "polite");
    wrap.appendChild(saveStatus);

    wrap.appendChild(memoDetails(record.memo));

    var loreSummary = record.lore && record.lore.length
      ? record.lore.length + "건 제공"
      : "";
    wrap.appendChild(renderLorePanel(
      record.lore || [],
      record.loreUsage || {},
      snapshot.searchResult,
      npcs,
      loreSummary
    ));

    var grid = el("div", "ai-cards");
    npcs.forEach(function (npc) {
      grid.appendChild(renderCard(snapshot, npc));
    });
    wrap.appendChild(grid);

    wrap.appendChild(renderReviewPanel(record));

    wrap.appendChild(el("p", "meeting-note", NOTICE + " Canon으로 자동 승격되지 않습니다."));

    var actions = el("div", "meeting-actions");

    var retry = button("meeting-secondary", "다시 저장");
    retry.disabled = !store;
    retry.addEventListener("click", function () { retrySave(record.id); });
    actions.appendChild(retry);

    var list = button("meeting-secondary", "회의록 목록");
    list.addEventListener("click", function () {
      state.savedRecord = null;
      state.record = null;
      state.runner = null;
      renderStart();
    });
    actions.appendChild(list);

    var rulesBtn = button("meeting-secondary", "규칙 기반 회의");
    rulesBtn.addEventListener("click", openRules);
    actions.appendChild(rulesBtn);

    var close = button("meeting-link", "닫기");
    close.addEventListener("click", closePanel);
    actions.appendChild(close);

    wrap.appendChild(actions);
    body.innerHTML = "";
    body.appendChild(wrap);
    body.scrollTop = keepScroll;
    updateSaveStatus();
  }

  function retryNpc(npcId) {
    var runner = state.runner;
    if (!runner || runner.state.running) return;
    runner.retry(npcId).catch(function (error) {
      if (global.console && global.console.error) global.console.error(error);
    });
  }

  async function retryAllFailed() {
    var runner = state.runner;
    if (!runner || runner.state.running || state.retryingAll) return;
    state.retryingAll = true;
    renderSession();
    try {
      var failedIds = runner.state.npcs
        .filter(function (npc) { return runner.state.statuses[safeText(npc.id)] === "error"; })
        .map(function (npc) { return safeText(npc.id); });
      for (var i = 0; i < failedIds.length; i += 1) {
        await runner.retry(failedIds[i]);
      }
    } finally {
      state.retryingAll = false;
      renderSession();
      updateSavedList();
    }
  }

  function backToStart() {
    if (state.runner && state.runner.state.running) return;
    captureStartInputs();
    if (state.record) {
      state.topic = state.record.topic;
      state.memo = state.record.memo;
    }
    state.runner = null;
    state.record = null;
    state.savedRecord = null;
    renderStart();
  }

    api.open = openPanel;
  api.close = closePanel;
  api.saveCurrent = manualSave;
  api.renderSavedList = updateSavedList;
  api.renameSaved = renameSaved;
  api.deleteSaved = deleteSaved;

  if (toggle) toggle.addEventListener("click", openPanel);
  closeBtn.addEventListener("click", closePanel);

  doc.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !panel.classList.contains("hidden")) closePanel();
  });

  if (global.addEventListener) {
    global.addEventListener("hashchange", function () {
      var hash = global.location.hash;
      if (hash === "#meeting" || hash === "#meeting-ai") openPanel();
    });
  }

  if (global.location && (global.location.hash === "#meeting" || global.location.hash === "#meeting-ai")) {
    openPanel();
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
