/*
  니에코라 마을 - AI NPC 회의 UI (meeting-ai-ui.js)

  - 기존 규칙 기반 회의(meeting-engine.js / meeting-ui.js)와 분리된 별도 패널이다.
  - NyekoraMeetingAIEngine(의견 생성)과 NyekoraMeetingAI(Edge Function 클라이언트)를
    그대로 재사용한다. 새 API나 프롬프트를 만들지 않는다.
  - NPC 의견은 NPC별로 순차 생성하며, 앞 NPC의 성공한 의견 요약을 다음 NPC에게 넘긴다.
  - 한 NPC가 실패해도 이미 생성된 의견은 유지하고, 실패한 NPC만 다시 시도할 수 있다.
  - 결과는 화면에만 표시한다. 공식 설정(Canon) 승격이나 자동 저장은 하지 않는다.
*/
(function (global) {
  "use strict";

  var VERSION = "ai-opinion-ui-v1";
  var MEMO_LIMIT = 12000;
  var TOPIC_LIMIT = 120;
  var NOTICE = "AI가 생성한 의견은 Proposal이며 공식 설정이 아닙니다. 자동 저장되지 않습니다.";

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

  /**
   * 입장 문자열을 색상/배지 클래스 키로 바꾼다. 서버는 찬성/반대/조건부/보류만
   * 보내지만, 예상 밖 문자열도 화면이 깨지지 않도록 방어한다.
   */
  function stanceKey(stance) {
    var text = safeText(stance).trim();
    if (/조건부|조건/.test(text)) return "conditional";
    if (/반대|거부/.test(text)) return "oppose";
    if (/보류|중립|유보/.test(text)) return "hold";
    if (/찬성|동의|지지/.test(text)) return "agree";
    return "other";
  }

  /**
   * 클라이언트/엔진 오류를 사용자가 읽을 수 있는 문장으로 바꾼다.
   * 원문 메시지(서버 응답)는 마지막 fallback으로만 사용한다.
   */
  function friendlyError(error) {
    var code = error && error.code ? String(error.code) : "";
    var status = error && error.status ? Number(error.status) : 0;
    if (code === "not_authenticated" || status === 401) {
      return "AI 회의를 사용하려면 로그인이 필요합니다. 기록관에서 로그인한 뒤 다시 시도해 주세요.";
    }
    if (code === "not_configured") {
      return "클라우드 AI 설정을 찾지 못했습니다. cloud-config.js를 확인해 주세요.";
    }
    if (code === "timeout") {
      return "AI 응답이 지연되고 있습니다. 잠시 후 다시 시도해 주세요.";
    }
    if (code === "network") {
      return "AI 서버에 연결하지 못했습니다. 네트워크 상태를 확인해 주세요.";
    }
    if (status === 429) {
      return "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.";
    }
    if (code === "bad_response" || (error && error.type === "parse_error")) {
      return "AI 응답을 해석하지 못했습니다. 다시 시도해 주세요.";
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

    var lore = Array.isArray(opts.lore) ? opts.lore.slice(0, 6) : [];
    var onChange = typeof opts.onChange === "function" ? opts.onChange : null;

    var state = {
      topic: topic,
      memo: memo,
      lore: lore,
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

    /** 최초 1회만 실행한다. 재시도는 retry(npcId)를 사용한다. */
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

    /** 실패한(또는 아직 생성되지 않은) NPC 하나만 다시 생성한다. */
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

  var api = {
    VERSION: VERSION,
    NOTICE: NOTICE,
    MEMO_LIMIT: MEMO_LIMIT,
    TOPIC_LIMIT: TOPIC_LIMIT,
    stanceKey: stanceKey,
    friendlyError: friendlyError,
    createRunner: createRunner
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

  var toggle = doc.getElementById("meeting-ai-toggle");
  var panel = doc.getElementById("ai-meeting-panel");
  var body = doc.getElementById("ai-meeting-body");
  var closeBtn = doc.getElementById("ai-meeting-close");

  if (!toggle || !panel || !body || !closeBtn) {
    if (global.console && global.console.warn) {
      global.console.warn("AI 회의 UI 요소를 찾지 못했습니다.");
    }
    return;
  }

  var state = {
    view: "start",
    topic: "",
    memo: "",
    runner: null,
    starting: false,
    startError: "",
    auth: "unknown", // unknown | checking | ready | logged_out | unavailable
    retryingAll: false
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

  function npcListForPreview() {
    if (Array.isArray(state.runner && state.runner.state.npcs) && state.runner.state.npcs.length) {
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
    if (state.auth === "ready") return "로그인 확인됨 · 네 NPC의 의견을 순서대로 생성합니다.";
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
    return ai.getSession().then(function (session) {
      state.auth = session && session.access_token ? "ready" : "logged_out";
    }).catch(function () {
      state.auth = "unknown";
    });
  }

  function rerenderStartIfVisible() {
    if (state.view === "start" && !panel.classList.contains("hidden")) renderStart();
  }

  function openPanel() {
    var rulesPanel = doc.getElementById("meeting-panel");
    if (rulesPanel && !rulesPanel.classList.contains("hidden")) {
      var rulesClose = doc.getElementById("meeting-close");
      if (rulesClose) rulesClose.click();
    }

    panel.classList.remove("hidden");
    doc.body.classList.add("meeting-open");

    if (state.view === "session" && state.runner) {
      renderSession();
      return;
    }

    renderStart();
    refreshAuth().then(rerenderStartIfVisible);
  }

  function closePanel() {
    panel.classList.add("hidden");
    doc.body.classList.remove("meeting-open");
    if (global.location && global.location.hash === "#meeting-ai") {
      try {
        global.history.replaceState(null, "", global.location.pathname + global.location.search);
      } catch (error) {
        // 해시 정리에 실패해도 패널은 닫힌다.
      }
    }
  }

  function renderStart() {
    state.view = "start";
    body.innerHTML = "";

    var wrap = el("div", "ai-meeting-view meeting-start");
    wrap.appendChild(el("p", "meeting-note", NOTICE + " 메모에 적힌 미정 사항은 미정으로 유지됩니다."));

    var authLine = el(
      "p",
      "ai-auth-status" + (state.auth === "logged_out" || state.auth === "unavailable" ? " is-warning" : ""),
      authMessage()
    );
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

    body.appendChild(wrap);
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

      var lore = typeof engine.collectLore === "function" ? engine.collectLore(topic, memo) : [];
      var runner = createRunner({
        engine: engine,
        topic: topic,
        memo: memo,
        npcs: npcs,
        lore: lore,
        onChange: onRunnerChange
      });

      state.runner = runner;
      state.starting = false;
      renderSession();
      runner.run();
    } catch (error) {
      state.starting = false;
      state.startError = friendlyError(error);
      renderStart();
    }
  }

  function onRunnerChange() {
    if (state.view === "session" && !panel.classList.contains("hidden")) renderSession();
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
      statusText = total + "명의 의견 생성이 끝났습니다. 결과는 Proposal이며 저장되지 않았습니다.";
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

    var grid = el("div", "ai-cards");
    snapshot.npcs.forEach(function (npc) {
      grid.appendChild(renderCard(snapshot, npc));
    });
    wrap.appendChild(grid);

    wrap.appendChild(el("p", "meeting-note", NOTICE + " Canon으로 자동 승격되지 않습니다."));

    var actions = el("div", "meeting-actions");

    if (counts.failed && !snapshot.running) {
      var retryAll = button("meeting-secondary", "실패한 NPC 모두 다시 시도");
      retryAll.disabled = state.retryingAll;
      retryAll.addEventListener("click", retryAllFailed);
      actions.appendChild(retryAll);
    }

    var editBtn = button("meeting-secondary", "입력 수정");
    editBtn.addEventListener("click", backToStart);
    actions.appendChild(editBtn);

    var close = button("meeting-link", "닫기");
    close.addEventListener("click", closePanel);
    actions.appendChild(close);

    wrap.appendChild(actions);
    body.innerHTML = "";
    body.appendChild(wrap);
    body.scrollTop = keepScroll;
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
    }
  }

  function backToStart() {
    if (state.runner && !global.confirm("입력 화면으로 돌아가면 지금까지 생성된 의견이 사라집니다. 계속할까요?")) {
      return;
    }
    state.runner = null;
    state.startError = "";
    renderStart();
  }

  toggle.addEventListener("click", openPanel);
  closeBtn.addEventListener("click", closePanel);

  var rulesToggle = doc.getElementById("meeting-toggle");
  if (rulesToggle) {
    rulesToggle.addEventListener("click", function () {
      if (!panel.classList.contains("hidden")) closePanel();
    });
  }

  doc.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !panel.classList.contains("hidden")) closePanel();
  });

  global.addEventListener("hashchange", function () {
    if (global.location.hash === "#meeting-ai") openPanel();
  });

  if (global.location && global.location.hash === "#meeting-ai") openPanel();
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
