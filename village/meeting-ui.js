/*
  니에코라 마을 - 임시 NPC 회의 UI

  - 회의 주제/메모 입력, 참석 NPC 선택, 순차 의견, 토론, 사용자 개입, 보고서 작성을 담당한다.
  - 회의 기록은 meeting-store.js에 저장하고, 기록관 저장은 meeting-archive.js의
    대기열을 통해 기존 기록관 commit() 경로로 넘긴다.
  - 이 파일은 기존 기록관 데이터나 Ruwata 대화/기억 저장 키를 건드리지 않는다.
*/
(function () {
  "use strict";

  var engine = window.NyekoraMeetingEngine;
  var npcsApi = window.NyekoraMeetingNpcs;
  var store = window.NyekoraMeetingStore;

  var panel = document.getElementById("meeting-panel");
  var body = document.getElementById("meeting-body");
  var closeBtn = document.getElementById("meeting-close");

  if (!engine || !npcsApi || !store || !panel || !body || !closeBtn) {
    console.warn("NPC 회의 UI 요소를 찾지 못했습니다.");
    return;
  }

  var AUTO_MS = 850;
  var state = {
    meeting: null,
    timer: null,
    mode: "start",
    paused: false
  };

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"]/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch];
    });
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = String(text);
    return node;
  }

  function formatTime(value) {
    if (!value) return "";
    var date = new Date(value);
    if (isNaN(date.getTime())) return String(value);
    return date.toLocaleString("ko-KR");
  }

  function clearTimer() {
    if (state.timer !== null) {
      window.clearTimeout(state.timer);
      state.timer = null;
    }
  }

  function openPanel() {
    if (window.NyekoraMeetingAIUI && typeof window.NyekoraMeetingAIUI.close === "function") {
      window.NyekoraMeetingAIUI.close();
    }
    panel.classList.remove("hidden");
    document.body.classList.add("meeting-open");
    if (!state.meeting || state.mode === "start") renderStart();
    else if (state.meeting.status === "reported") renderReport();
    else renderSession();
  }

  function closePanel() {
    clearTimer();
    panel.classList.add("hidden");
    document.body.classList.remove("meeting-open");
    if (location.hash === "#meeting-rules") {
      try {
        history.replaceState(null, "", location.pathname + location.search);
      } catch (error) {
        // 해시 정리에 실패해도 패널은 닫힌다.
      }
    }
  }

  function phaseLabel(meeting) {
    if (!meeting) return "";
    if (meeting.status === "reported" || meeting.phase === "report") return "보고서 완성";
    if (meeting.phase === "debate") return "2단계 · NPC 간 토론";
    if (meeting.phase === "open") return "3단계 · 추가 의견과 보고서";
    return "1단계 · NPC 개별 의견";
  }

  function renderStart() {
    clearTimer();
    state.meeting = null;
    state.mode = "start";
    state.paused = false;

    var npcOptions = npcsApi.list().map(function (npc) {
      return '<label class="meeting-npc-option">' +
        '<input type="checkbox" name="meeting-npc" value="' + esc(npc.id) + '" checked>' +
        '<span class="meeting-npc-dot" style="background:' + esc(npc.color) + '"></span>' +
        '<span class="meeting-npc-copy">' +
        '<b>' + esc(npc.displayName) + "</b>" +
        '<small>' + esc(npc.job) + " · " + esc(npc.personality) + "</small>" +
        '<small class="lc">지식: ' + esc((npc.knowledge || []).join(", ")) + "</small>" +
        "</span></label>";
    }).join("");

    var history = store.listMeetings().slice(0, 6);
    var historyHtml = history.length
      ? history.map(function (meeting) {
        var status = meeting.status === "reported" ? "보고서 있음" : "진행 중";
        return '<div class="meeting-history-row">' +
          '<div><b>' + esc(meeting.topic) + "</b>" +
          '<div class="lc">' + esc(status) + " · " + esc(formatTime(meeting.updatedAt || meeting.createdAt)) + "</div></div>" +
          '<div class="meeting-history-actions">' +
          '<button type="button" class="meeting-link" data-action="open" data-id="' + esc(meeting.id) + '">열기</button>' +
          (meeting.report && meeting.report.text
            ? '<button type="button" class="meeting-link" data-action="queue" data-id="' + esc(meeting.id) + '">기록관에 보내기</button>'
            : "") +
          '<button type="button" class="meeting-link danger" data-action="delete" data-id="' + esc(meeting.id) + '">삭제</button>' +
          "</div></div>";
      }).join("")
      : '<p class="meeting-note">아직 저장된 회의가 없습니다.</p>';

    body.innerHTML =
      '<div class="meeting-start">' +
      '<p class="meeting-note">세계관 메모를 안건으로 올리면 NPC들이 각자의 직업과 경험에 따라 의견을 냅니다. ' +
      "회의 결과는 공식 설정이 아니며, 기록관에는 Proposal로만 저장됩니다.</p>" +
      '<form class="meeting-form" id="meeting-start-form">' +
      '<label>회의 주제<input id="meeting-topic" type="text" maxlength="120" required placeholder="예: 축제에서 새 직물 문양을 쓸지"></label>' +
      '<label>세계관 메모<textarea id="meeting-memo" rows="5" maxlength="2000" placeholder="아직 정해지지 않은 설정, 고민, 참고할 내용을 적어 주세요."></textarea></label>' +
      '<fieldset><legend>참석 NPC (두 명 이상)</legend>' + npcOptions + "</fieldset>" +
      '<p class="meeting-error" id="meeting-error" role="alert"></p>' +
      '<div class="meeting-actions">' +
      '<button class="meeting-primary" type="submit">회의 시작</button>' +
      '<button class="meeting-secondary" type="button" id="meeting-open-ai">AI 의견 회의</button>' +
      '<a class="meeting-secondary" href="../archive.html#meetings" target="_blank" rel="noopener">기록관 회의록</a>' +
      "</div></form>" +
      '<h3 class="meeting-subtitle">지난 회의록</h3>' +
      '<div class="meeting-history" id="meeting-history">' + historyHtml + "</div>" +
      "</div>";

    var form = document.getElementById("meeting-start-form");
    var error = document.getElementById("meeting-error");
    var openAi = document.getElementById("meeting-open-ai");
    if (openAi) {
      openAi.addEventListener("click", function () {
        if (window.NyekoraMeetingAIUI && typeof window.NyekoraMeetingAIUI.open === "function") {
          window.NyekoraMeetingAIUI.open();
        }
      });
    }
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var topic = document.getElementById("meeting-topic").value.trim();
      var memo = document.getElementById("meeting-memo").value.trim();
      var checked = Array.prototype.slice.call(
        form.querySelectorAll('input[name="meeting-npc"]:checked')
      ).map(function (input) { return input.value; });

      if (!topic) { error.textContent = "회의 주제를 입력해 주세요."; return; }
      if (checked.length < 2) { error.textContent = "NPC를 두 명 이상 선택해 주세요."; return; }

      try {
        var meeting = engine.createMeeting({
          topic: topic,
          memo: memo,
          participantIds: checked,
          npcs: npcsApi.list()
        });
        store.save(meeting);
        state.meeting = meeting;
        renderSession();
        scheduleNext(500);
      } catch (err) {
        error.textContent = err && err.message ? err.message : "회의를 시작하지 못했습니다.";
      }
    });

    document.getElementById("meeting-history").addEventListener("click", function (event) {
      var button = event.target.closest("button[data-action]");
      if (!button) return;
      var action = button.getAttribute("data-action");
      var id = button.getAttribute("data-id");
      var meeting = store.get(id);
      if (!meeting) return;

      if (action === "open") {
        state.meeting = meeting;
        if (meeting.status === "reported" || meeting.phase === "report") renderReport();
        else renderSession();
      } else if (action === "queue") {
        if (queueToArchive(meeting)) {
          window.alert("기록관 저장 대기열에 넣었습니다. 열리는 기록관 회의록 화면에서 ‘기록관에 저장 (Proposal)’을 눌러 완료해 주세요.");
          openArchive();
        }
      } else if (action === "delete") {
        if (!window.confirm("이 회의 기록을 삭제할까요? 기록관에 이미 저장한 항목은 그대로 남습니다.")) return;
        store.remove(id);
        renderStart();
      }
    });
  }

  function turnPhaseLabel(turn) {
    if (turn.phase === "opinion") return "개별 의견";
    if (turn.phase === "debate") return "토론";
    if (turn.phase === "reaction") return "반응";
    return "";
  }

  function findTurn(meeting, id) {
    if (!id) return null;
    for (var i = 0; i < meeting.turns.length; i += 1) {
      if (meeting.turns[i].id === id) return meeting.turns[i];
    }
    return null;
  }

  function buildTurnNode(meeting, turn) {
    var row = el("div", "meeting-turn " + (turn.speaker === "user" ? "user" : "npc"));
    var avatar = el("span", "meeting-avatar", turn.speaker === "user" ? "나" : String(turn.name || "?").slice(0, 1));
    if (turn.color) avatar.style.background = turn.color;
    row.appendChild(avatar);

    var content = el("div", "meeting-turn-content");
    var head = el("div", "meeting-turn-head");
    head.appendChild(el("b", null, turn.speaker === "user" ? "사용자" : (turn.name || "NPC")));
    if (turn.job) head.appendChild(el("span", "meeting-turn-job", turn.job));
    var label = turnPhaseLabel(turn);
    if (label) head.appendChild(el("span", "meeting-turn-phase", label));
    var target = findTurn(meeting, turn.replyTo);
    if (target && target.speaker === "npc") {
      head.appendChild(el("span", "meeting-turn-reply", "→ " + (findTurn(meeting, turn.replyTo) || {}).name + "의 의견"));
    }
    content.appendChild(head);
    content.appendChild(el("p", "meeting-turn-text", turn.text));

    if (Array.isArray(turn.refs) && turn.refs.length) {
      var refs = el("div", "meeting-turn-refs");
      refs.appendChild(document.createTextNode("참고 기록: "));
      turn.refs.slice(0, 3).forEach(function (ref, index) {
        if (index > 0) refs.appendChild(document.createTextNode(" · "));
        refs.appendChild(document.createTextNode((ref.t || ref.id || "기록") + " "));
        var status = el("span", "meeting-ref-status", ref.s || "Unknown");
        refs.appendChild(status);
      });
      content.appendChild(refs);
    }

    row.appendChild(content);
    return row;
  }

  function renderSession() {
    clearTimer();
    state.mode = "session";
    state.paused = false;
    var meeting = state.meeting;
    if (!meeting) { renderStart(); return; }
    if (meeting.status === "reported" || meeting.phase === "report") { renderReport(); return; }

    body.innerHTML =
      '<div class="meeting-session">' +
      '<div class="meeting-session-head">' +
      '<p class="meeting-session-topic">' + esc(meeting.topic) + "</p>" +
      '<span class="meeting-phase" id="meeting-phase">' + esc(phaseLabel(meeting)) + "</span>" +
      "</div>" +
      '<div class="meeting-transcript" id="meeting-transcript" aria-live="polite"></div>' +
      '<p class="meeting-open-hint hidden" id="meeting-open-hint">토론이 끝났습니다. 추가 의견을 보내거나 보고서를 작성하세요.</p>' +
      '<form class="meeting-user-form" id="meeting-user-form">' +
      '<label class="sr-only" for="meeting-user-input">회의에 보낼 의견</label>' +
      '<input id="meeting-user-input" type="text" maxlength="300" autocomplete="off" placeholder="회의 중 의견 보내기">' +
      '<button type="submit">의견 보내기</button>' +
      "</form>" +
      '<div class="meeting-actions">' +
      '<button class="meeting-secondary" type="button" id="meeting-skip">남은 의견 바로 보기</button>' +
      '<button class="meeting-secondary" type="button" id="meeting-pause">일시정지</button>' +
      '<button class="meeting-primary" type="button" id="meeting-report">보고서 작성</button>' +
      '<button class="meeting-link" type="button" id="meeting-abort">회의 중단</button>' +
      "</div></div>";

    var transcript = document.getElementById("meeting-transcript");
    meeting.turns.forEach(function (turn) {
      transcript.appendChild(buildTurnNode(meeting, turn));
    });
    transcript.scrollTop = transcript.scrollHeight;

    document.getElementById("meeting-user-form").addEventListener("submit", function (event) {
      event.preventDefault();
      sendUserMessage();
    });
    document.getElementById("meeting-skip").addEventListener("click", skipCurrentPhase);
    document.getElementById("meeting-pause").addEventListener("click", togglePause);
    document.getElementById("meeting-report").addEventListener("click", function () {
      finishReport();
    });
    document.getElementById("meeting-abort").addEventListener("click", function () {
      if (!window.confirm("회의를 중단하고 목록으로 돌아갈까요? 지금까지의 기록은 저장됩니다.")) return;
      clearTimer();
      if (state.meeting) store.save(state.meeting);
      renderStart();
    });

    updateSessionChrome();
    if (meeting.phase === "opinions" || meeting.phase === "debate") scheduleNext(300);
  }

  function appendTurn(turn) {
    var meeting = state.meeting;
    if (!meeting || !turn) return;
    var transcript = document.getElementById("meeting-transcript");
    if (!transcript) return;
    transcript.appendChild(buildTurnNode(meeting, turn));
    transcript.scrollTop = transcript.scrollHeight;
  }

  function updateSessionChrome() {
    var meeting = state.meeting;
    if (!meeting) return;
    var phase = document.getElementById("meeting-phase");
    if (phase) phase.textContent = phaseLabel(meeting);
    var hint = document.getElementById("meeting-open-hint");
    if (hint) hint.classList.toggle("hidden", meeting.phase !== "open");
    var skip = document.getElementById("meeting-skip");
    if (skip) {
      skip.classList.toggle("hidden", meeting.phase !== "opinions" && meeting.phase !== "debate");
      skip.textContent = meeting.phase === "debate" ? "남은 토론 바로 보기" : "남은 의견 바로 보기";
    }
    var pause = document.getElementById("meeting-pause");
    if (pause) {
      var canPause = meeting.phase === "opinions" || meeting.phase === "debate";
      pause.hidden = !canPause;
      pause.textContent = state.paused ? "재개" : "일시정지";
    }
    var reportBtn = document.getElementById("meeting-report");
    if (reportBtn) {
      var hasOpinion = meeting.turns.some(function (turn) { return turn.phase === "opinion"; });
      reportBtn.disabled = !hasOpinion;
    }
  }

  function scheduleNext(delay) {
    clearTimer();
    if (state.paused) return;
    if (!state.meeting || state.mode !== "session") return;
    if (state.meeting.status === "reported" || state.meeting.phase === "report") return;
    state.timer = window.setTimeout(function () {
      state.timer = null;
      advance();
    }, delay == null ? AUTO_MS : delay);
  }

  function advance() {
    var meeting = state.meeting;
    if (!meeting || state.mode !== "session") return;
    var before = meeting.phase;
    var turn = null;

    if (meeting.phase === "opinions") turn = engine.addNextOpinion(meeting);
    else if (meeting.phase === "debate") turn = engine.addNextDebate(meeting);

    if (turn) {
      store.save(meeting);
      appendTurn(turn);
    }
    if (meeting.phase !== before || !turn) updateSessionChrome();
    if (meeting.phase === "opinions" || meeting.phase === "debate") {
      scheduleNext(turn ? AUTO_MS : 450);
    } else {
      store.save(meeting);
      updateSessionChrome();
    }
  }

  function togglePause() {
    state.paused = !state.paused;
    if (state.paused) {
      clearTimer();
    } else if (state.meeting && (state.meeting.phase === "opinions" || state.meeting.phase === "debate")) {
      scheduleNext(250);
    }
    updateSessionChrome();
  }

  function skipCurrentPhase() {
    var meeting = state.meeting;
    if (!meeting) return;
    clearTimer();
    var target = meeting.phase;
    var guard = 0;
    while (meeting.phase === target && guard < 12) {
      var turn = target === "opinions" ? engine.addNextOpinion(meeting) : engine.addNextDebate(meeting);
      if (turn) appendTurn(turn);
      if (!turn && meeting.phase === target) break;
      guard += 1;
    }
    store.save(meeting);
    updateSessionChrome();
    if (meeting.phase === "opinions" || meeting.phase === "debate") scheduleNext(450);
  }

  function sendUserMessage() {
    var meeting = state.meeting;
    if (!meeting) return;
    var input = document.getElementById("meeting-user-input");
    if (!input) return;
    var text = input.value.trim();
    if (!text) return;

    clearTimer();
    state.paused = false;
    var turns = engine.addUserMessage(meeting, text);
    if (!turns.length) return;
    store.save(meeting);
    turns.forEach(appendTurn);
    input.value = "";
    updateSessionChrome();
    if (meeting.phase === "opinions" || meeting.phase === "debate") scheduleNext(700);
  }

  function finishReport() {
    var meeting = state.meeting;
    if (!meeting) return;
    clearTimer();
    var opinionCount = meeting.turns.filter(function (turn) { return turn.phase === "opinion"; }).length;
    if (opinionCount && meeting.phase !== "open" && meeting.phase !== "report") {
      if (!window.confirm("아직 토론이 끝나지 않았습니다. 지금 보고서를 작성할까요? (남은 단계는 건너뜁니다.)")) return;
    }
    engine.finalizeMeeting(meeting);
    store.save(meeting);
    renderReport();
  }

  function queueToArchive(meeting) {
    if (!meeting || !meeting.report) {
      alert("먼저 회의 보고서를 작성해 주세요.");
      return false;
    }
    var record = store.importedRecord ? store.importedRecord(meeting.id) : null;
    if (record && record.localOnly && store.resetImported) {
      store.resetImported(meeting.id);
    }
    var entry = engine.buildArchiveEntry(meeting);
    var result = store.queueForArchive(entry);
    if (!result.ok) {
      alert(result.error || "기록관 저장 대기열에 넣지 못했습니다.");
      return false;
    }
    meeting.archiveQueuedAt = new Date().toISOString();
    meeting.archiveEntry = entry;
    store.save(meeting);
    return true;
  }

  function openArchive() {
    var url = "../archive.html#meetings";
    var opened = window.open(url, "_blank");
    if (opened) {
      try { opened.opener = null; } catch (error) { /* 무시 */ }
    }
    return opened;
  }

  function renderReport() {
    clearTimer();
    state.mode = "report";
    var meeting = state.meeting;
    if (!meeting) { renderStart(); return; }
    var report = meeting.report || engine.buildReport(meeting);
    if (!meeting.report) {
      meeting.report = report;
      store.save(meeting);
    }
    var record = store.importedRecord ? store.importedRecord(meeting.id) : null;
    var imported = !!(record && !record.localOnly);
    var localOnly = !!(record && record.localOnly);
    var queued = !!meeting.archiveQueuedAt;

    body.innerHTML =
      '<div class="meeting-report">' +
      '<div class="meeting-session-head">' +
      '<p class="meeting-session-topic">' + esc(meeting.topic) + "</p>" +
      '<span class="meeting-badge">Proposal · 공식 설정 아님</span>' +
      "</div>" +
      '<p class="meeting-note">' + esc(report.notice) + "</p>" +
      '<div class="meeting-report-text">' + esc(report.text) + "</div>" +
      '<p class="meeting-queue-note hidden" id="meeting-queue-note"></p>' +
      '<div class="meeting-actions">' +
      '<button class="meeting-primary" type="button" id="meeting-save-archive"' + (imported ? " disabled" : "") + ">" +
      (imported ? "기록관에 저장됨" : (queued ? "기록관 저장 대기 중 · 다시 열기" : (localOnly ? "이 브라우저에만 보관됨 · 기록관에서 저장하기" : "기록관에서 저장하기"))) +
      "</button>" +
      '<button class="meeting-secondary" type="button" id="meeting-copy">보고서 복사</button>' +
      '<button class="meeting-secondary" type="button" id="meeting-report-open-ai">AI 의견 회의</button>' +
      '<button class="meeting-secondary" type="button" id="meeting-list">회의록 목록</button>' +
      '<button class="meeting-link" type="button" id="meeting-close-report">닫기</button>' +
      "</div></div>";

    var saveBtn = document.getElementById("meeting-save-archive");
    if (!imported) {
      saveBtn.addEventListener("click", function () {
        if (!queueToArchive(meeting)) return;
        renderReport();
        var note = document.getElementById("meeting-queue-note");
        if (note) {
          note.classList.remove("hidden");
          note.innerHTML = '기록관 저장 대기열에 넣었습니다. <a href="../archive.html#meetings" target="_blank" rel="noopener">기록관 회의록 열기</a>에서 <b>기록관에 저장 (Proposal)</b>을 눌러 완료해 주세요.';
        }
        openArchive();
      });
    }

    document.getElementById("meeting-copy").addEventListener("click", function () {
      var text = report.text;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          var note = document.getElementById("meeting-queue-note");
          if (note) {
            note.classList.remove("hidden");
            note.textContent = "보고서를 클립보드에 복사했습니다.";
          }
        }).catch(function () {});
      } else {
        var area = document.createElement("textarea");
        area.value = text;
        panel.appendChild(area);
        area.select();
        try { document.execCommand("copy"); } catch (error) { /* 무시 */ }
        area.remove();
      }
    });
    var reportOpenAi = document.getElementById("meeting-report-open-ai");
    if (reportOpenAi) {
      reportOpenAi.addEventListener("click", function () {
        if (window.NyekoraMeetingAIUI && typeof window.NyekoraMeetingAIUI.open === "function") {
          window.NyekoraMeetingAIUI.open();
        }
      });
    }
    document.getElementById("meeting-list").addEventListener("click", renderStart);
    document.getElementById("meeting-close-report").addEventListener("click", closePanel);

    if (queued) {
      var note = document.getElementById("meeting-queue-note");
      if (note) {
        note.classList.remove("hidden");
        note.innerHTML = '기록관 저장 대기 중입니다. <a href="../archive.html#meetings" target="_blank" rel="noopener">기록관 회의록 열기</a>';
      }
    } else if (localOnly) {
      var localNote = document.getElementById("meeting-queue-note");
      if (localNote) {
        localNote.classList.remove("hidden");
        localNote.textContent = "이 브라우저에만 보관된 상태입니다. 공식 기록관 항목으로 저장하려면 다시 기록관에 보내 주세요.";
      }
    }
  }

  // 통합 메뉴(#meeting-toggle)는 meeting-ai-ui.js가 처리한다.
  // 규칙 기반 화면은 이 API를 통해 같은 패널에서 연다.
  window.NyekoraMeetingUI = {
    open: openPanel,
    close: closePanel
  };

  closeBtn.addEventListener("click", closePanel);
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !panel.classList.contains("hidden")) closePanel();
  });

  window.addEventListener("hashchange", function () {
    if (location.hash === "#meeting-rules") openPanel();
  });

  if (location.hash === "#meeting-rules") openPanel();
})();
