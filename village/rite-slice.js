/*
  village/rite-slice.js — "코라-루와 성인 의례의 하루" 연출 DOM 컨트롤러 (P2-4)

  - 상태머신과 원칙 데이터는 rite-slice-core.js(window.NyekoraRiteCore)가 담당.
  - NPC 이동·자동 일과 제어는 village.js가 노출한 bridge(window.NyekoraVillageChoreography)를 사용.
  - 대상자·가족은 지도에 인물 NPC(.npc)로 만들지 않고 .rite-marker(역할 표시)만 만든다.
  - Canon 데이터를 변경하지 않는다. 관찰 요약은 수동 클릭 시에만 Proposal 수신함으로 본다.
*/
(function (global) {
  "use strict";

  var Core = global.NyekoraRiteCore || null;
  if (!Core || !global.document) return;

  var doc = global.document;
  var STORAGE_KEY = Core.STORAGE_KEY;
  var TICK_MS = 500;

  var state = Core.createInitialState();
  var lastSummarySnapshot = null;

  var panel = doc.getElementById("rite-panel");
  var toggleBtn = doc.getElementById("rite-toggle");
  var closeBtn = doc.getElementById("rite-close");
  var stageLabel = doc.getElementById("rite-stage-label");
  var subBadge = doc.getElementById("rite-sub-badge");
  var progressFill = doc.getElementById("rite-progress-fill");
  var noteEl = doc.getElementById("rite-note");
  var anchorsEl = doc.getElementById("rite-anchors");
  var unresolvedEl = doc.getElementById("rite-unresolved");
  var castEl = doc.getElementById("rite-cast");
  var trailEl = doc.getElementById("rite-trail");
  var clockCheckbox = doc.getElementById("rite-clock-trigger");
  var btnStart = doc.getElementById("rite-btn-start");
  var btnPause = doc.getElementById("rite-btn-pause");
  var btnNext = doc.getElementById("rite-btn-next");
  var btnStop = doc.getElementById("rite-btn-stop");
  var btnProposal = doc.getElementById("rite-send-proposal");
  var proposalStatus = doc.getElementById("rite-proposal-status");

  var markers = {}; // key -> button element
  var lastSaveWallMs = 0;
  var lastSavedJson = "";
  var lastGameMinutes = null;
  var lastMoveSig = {};
  var controlHeld = false;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"]/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c];
    });
  }

  function getBridge() {
    return global.NyekoraVillageChoreography || null;
  }

  function saveState(force) {
    try {
      var json = Core.serialize(state);
      if (!force && json === lastSavedJson) return;
      if (global.localStorage) global.localStorage.setItem(STORAGE_KEY, json);
      lastSavedJson = json;
    } catch (e) { /* 저장 실패가 연출 자체를 막지는 않음 */ }
  }

  function clearSaved() {
    try {
      if (global.localStorage) global.localStorage.removeItem(STORAGE_KEY);
    } catch (e) { /* 무시 */ }
    lastSavedJson = "";
  }

  function loadSaved() {
    try {
      var raw = global.localStorage ? global.localStorage.getItem(STORAGE_KEY) : null;
      if (!raw) return false;
      var restored = Core.deserialize(raw);
      if (!restored || restored.status === "idle") return false;
      state = restored;
      if (restored.visited && restored.visited.length) {
        lastSummarySnapshot = JSON.parse(JSON.stringify(restored));
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function createRoleMarkers() {
    var stageEl = doc.getElementById("stage");
    if (!stageEl) return;
    Core.ROLE_MARKERS.forEach(function (spec) {
      var existing = doc.getElementById("rite-marker-" + spec.key);
      if (existing) {
        markers[spec.key] = existing;
        return;
      }
      var btn = doc.createElement("button");
      btn.type = "button";
      // 의도적으로 'npc' 클래스를 쓰지 않는다. 사람 NPC가 아니라 '역할 마커'이기 때문.
      btn.className = "rite-marker hidden";
      btn.id = "rite-marker-" + spec.key;
      btn.setAttribute("data-role-marker", spec.key);
      btn.setAttribute("data-status", "Unknown");
      btn.setAttribute("aria-label", "역할 마커: " + spec.fullLabel + " (인물 아님, Unknown)");
      btn.style.left = spec.originPoint.x + "px";
      btn.style.top = spec.originPoint.y + "px";
      btn.innerHTML = '<span class="rite-marker-tag" aria-hidden="true">역할</span> ' + esc(spec.label);

      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        showMarkerInfo(spec);
      });
      stageEl.appendChild(btn);
      markers[spec.key] = btn;
    });
  }

  function setMarkerHidden(el, hidden) {
    el.classList.toggle("hidden", hidden);
    el.setAttribute("aria-hidden", hidden ? "true" : "false");
    el.tabIndex = hidden ? -1 : 0;
  }

  function syncControl(current, force) {
    var bridge = getBridge();
    if (!bridge || !bridge.setChoreographyControl) return;
    var shouldHold = Core.isActive(current); // running | paused 동안만 NPC 일과 제어
    if (!force && shouldHold === controlHeld) return;
    var ids = Core.NPC_ROLES.map(function (r) { return r.npcId; });
    bridge.setChoreographyControl(ids, shouldHold);
    controlHeld = shouldHold;
  }

  function applyPositions(current, force) {
    var bridge = getBridge();
    var step = Core.getCurrentStep(current);
    var origins = current.originPositions || {};

    if (bridge && bridge.moveNpcToPoint) {
      Core.NPC_ROLES.forEach(function (role) {
        var orig = origins[role.npcId];
        var pt = Core.npcPointFor(step, role);
        if (!pt) pt = orig ? { x: orig.x, y: orig.y } : role.gatherPoint;

        var statusText = Core.npcActivityFor(step, role, current.status);
        if (current.status === "done" && orig && orig.status) {
          statusText = orig.status;
        }
        var sig = role.npcId + "@" + Math.round(pt.x) + "," + Math.round(pt.y) + "#" + statusText;
        if (force || lastMoveSig[role.npcId] !== sig) {
          bridge.moveNpcToPoint(role.npcId, pt.x, pt.y, statusText);
          lastMoveSig[role.npcId] = sig;
        }
      });
    }

    // 위치 이동을 먼저 지시한 뒤 제어권을 해제해야( done/stop ) 자동 일과가 즉시 덮어쓰지 않고 자연 복귀한다.
    syncControl(current, force);

    Core.ROLE_MARKERS.forEach(function (spec) {
      var el = markers[spec.key];
      if (!el) return;
      var visible = !!step.markersVisible && current.status !== "idle";
      if (visible) {
        var at = step.markersAt === "origin" ? "origin" : "target";
        var pt = at === "origin" ? spec.originPoint : spec.targetPoint;
        el.style.left = pt.x + "px";
        el.style.top = pt.y + "px";
        el.setAttribute("data-at", at);
      } else {
        el.removeAttribute("data-at");
      }
      setMarkerHidden(el, !visible);
    });
  }

  function captureOrigins() {
    var bridge = getBridge();
    if (bridge && bridge.captureNpcOrigins) {
      return bridge.captureNpcOrigins(Core.NPC_ROLES.map(function (r) { return r.npcId; }));
    }
    return {};
  }

  function statusBadgeHtml(kind) {
    var map = {
      canon: { cls: "canon", text: "Canon · 확정 근거" },
      proposal: { cls: "proposal", text: "Proposal · 제안(미확정)" },
      unknown: { cls: "unknown", text: "Unknown · 미확정" }
    };
    var m = map[kind] || map.unknown;
    return '<span class="rite-badge rite-badge-' + m.cls + '">' + esc(m.text) + "</span>";
  }

  function renderStaticLists() {
    if (unresolvedEl) {
      unresolvedEl.innerHTML = Core.UNRESOLVED.map(function (u) {
        var cls = u.kind === "Proposal" ? "proposal" : "unknown";
        return '<li><span class="rite-mini-tag rite-mini-' + cls + '">' + esc(u.kind) + '</span> <b>' + esc(u.label) + '</b>' +
          '<br><span class="rite-sub">미확정 — 임의로 채우지 않음 · ' + esc(u.note) + "</span></li>";
      }).join("");
    }
    if (castEl) {
      var npcHtml = Core.NPC_ROLES.map(function (r) {
        return "<li><b>" + esc(r.label) + "</b> — " + esc(r.roleLabel) + ' <span class="rite-sub">(villageOnly NPC · Proposal)</span></li>';
      }).join("");
      var markerHtml = Core.ROLE_MARKERS.map(function (m) {
        return "<li><b>" + esc(m.label) + "</b> (역할 마커) — " + esc(m.fullLabel) + ' <span class="rite-sub">(Unknown · 인물 NPC 아님)</span></li>';
      }).join("");
      castEl.innerHTML = npcHtml + markerHtml;
    }
  }

  function renderAnchors(ids) {
    if (!anchorsEl) return;
    if (!ids || !ids.length) {
      anchorsEl.innerHTML = '<li class="rite-sub">이 단계에 직접 연결된 기록관 항목이 없습니다 (미확정 유지).</li>';
      return;
    }
    anchorsEl.innerHTML = ids.map(function (id) {
      var label = id;
      var fallback = "Unknown";
      var i;
      for (i = 0; i < Core.ANCHORS.length; i++) {
        if (Core.ANCHORS[i].id === id) {
          label = Core.ANCHORS[i].label;
          fallback = Core.ANCHORS[i].fallbackStatus;
          break;
        }
      }
      var statusText = fallback;
      var stClass = fallback === "Canon" ? "canon" : "proposal";
      try {
        if (global.NyekoraObjectBadge && global.NyekoraObjectBadge.getBadgeInfo) {
          var info = global.NyekoraObjectBadge.getBadgeInfo(id, null);
          if (info) {
            if (info.status) statusText = info.status;
            else statusText = "항목 없음";
            if (info.status === "Canon") stClass = "canon";
            else if (info.status === "Proposal") stClass = "proposal";
            else stClass = "unknown";
          }
        }
      } catch (e) { /* 폴백 유지 */ }
      return '<li><a href="../archive.html#' + encodeURIComponent(id) + '" target="_blank" rel="noopener">' +
        esc(label) + '</a> <span class="rite-anchor-status rite-anchor-' + stClass + '">' + esc(statusText) + "</span></li>";
    }).join("");
  }

  function render() {
    var step = Core.getCurrentStep(state);
    if (panel) panel.setAttribute("data-status", state.status);
    if (stageLabel) {
      stageLabel.textContent = step.stageId === "done"
        ? "완료 · " + step.label
        : (step.stageIndex + 1) + "/4 · " + step.label;
    }
    if (subBadge) {
      subBadge.innerHTML = statusBadgeHtml(step.statusKind);
      if (state.status === "running") {
        subBadge.innerHTML += ' <span class="rite-run-tag">재생 중</span>';
      } else if (state.status === "paused") {
        subBadge.innerHTML += ' <span class="rite-run-tag rite-run-paused">일시정지</span>';
      }
    }
    if (progressFill) {
      var pct = step.durationMs > 0
        ? Math.min(100, Math.round((state.elapsedMs / step.durationMs) * 100))
        : (state.status === "done" ? 100 : 0);
      progressFill.style.width = pct + "%";
    }
    if (noteEl) noteEl.textContent = step.note;
    renderAnchors(step.anchors);

    if (clockCheckbox) clockCheckbox.checked = !!state.clockTrigger;

    if (trailEl) {
      var v = state.visited || [];
      if (!v.length) {
        trailEl.innerHTML = '<span class="rite-sub">아직 시작 전입니다. "시작" 또는 "다음 단계"를 누르거나 시계 연동을 켜 보세요.</span>';
      } else {
        var items = v.map(function (it) {
          return '<span class="rite-trail-item rite-trail-' + esc(it.statusKind) + '">' + esc(it.label) + "</span>";
        });
        trailEl.innerHTML = '<span class="rite-sub">거친 단계 (' + v.length + '개)</span><div class="rite-trail-list">' + items.join("") + "</div>";
      }
    }

    if (btnStart) {
      btnStart.textContent = state.status === "paused" ? "▶ 재개" : (state.status === "done" ? "↻ 다시 시작" : "▶ 시작");
      btnStart.disabled = (state.status === "running");
    }
    if (btnPause) btnPause.disabled = (state.status !== "running");
    if (btnNext) btnNext.disabled = (state.status === "done");
    if (btnProposal && proposalStatus && !proposalStatus.textContent) {
      proposalStatus.textContent = "자동으로 수신함에 보내지 않습니다. 버튼을 누를 때만 Proposal 후보 1건이 생성됩니다.";
    }
  }

  function rememberSummary(s) {
    if (s && s.visited && s.visited.length) {
      lastSummarySnapshot = JSON.parse(JSON.stringify(s));
    }
  }

  function commitState(newState, forcePositions) {
    state = newState;
    rememberSummary(state);
    applyPositions(state, !!forcePositions);
    render();
    saveState(true);
  }

  function doStart() {
    if (state.status === "paused" || state.status === "running") {
      commitState(Core.resume(state));
    } else {
      // idle 또는 done에서 새로 시작: 현재 NPC 위치를 새 원위치 스냅샷으로 기록
      lastMoveSig = {};
      commitState(Core.start(state, new Date().toISOString(), captureOrigins()), true);
    }
    openPanel();
  }

  function doPause() {
    commitState(Core.pause(state));
  }

  function doNext() {
    var next;
    if (state.status === "idle") {
      var origins = captureOrigins();
      next = Core.nextStep(state, new Date().toISOString());
      next.originPositions = origins;
      lastMoveSig = {};
      commitState(next, true);
    } else {
      commitState(Core.nextStep(state, new Date().toISOString()), true);
    }
    openPanel();
  }

  function doStop() {
    var origins = state.originPositions;
    var bridge = getBridge();
    // 1) 먼저 원위치로 이동 지시 → 2) 제어 해제 (자동 일과 ON이면 일과가 이어서 적용됨)
    if (bridge && bridge.restoreNpcOrigins && origins) {
      bridge.restoreNpcOrigins(origins);
    }
    if (bridge && bridge.setChoreographyControl) {
      bridge.setChoreographyControl(Core.NPC_ROLES.map(function (r) { return r.npcId; }), false);
    }
    controlHeld = false;
    Core.ROLE_MARKERS.forEach(function (spec) {
      if (markers[spec.key]) setMarkerHidden(markers[spec.key], true);
    });
    lastMoveSig = {};
    state = Core.stop(state);
    clearSaved();
    render();
    if (proposalStatus) proposalStatus.textContent = "의례 연출을 중단·정리했습니다 (수신함 자동 전송 없음). 이전 관찰 요약은 아래 버튼으로 보낼 수 있습니다.";
  }

  function logRiteEvent(extraNote) {
    try {
      var key = "nyekora-village:events:v1";
      var raw = global.localStorage ? global.localStorage.getItem(key) : null;
      var d = raw ? JSON.parse(raw) : { v: 1, events: [] };
      if (!d || !Array.isArray(d.events)) d = { v: 1, events: [] };
      d.events.unshift({
        topic: "코라-루와 성인 의례 하루 (P2-4 연출 수직 슬라이스)",
        createdAt: new Date().toISOString(),
        anchors: Core.ANCHORS.map(function (a) { return a.id; }),
        participants: ["역할 마커: 성인 대상자", "역할 마커: 가족", "Raweran", "Ruwata", "Meira"],
        note: extraNote || ""
      });
      if (d.events.length > 50) d.events = d.events.slice(0, 50);
      global.localStorage.setItem(key, JSON.stringify(d));
    } catch (e) { /* 이벤트 로그 실패는 Proposal 전송을 막지 않음 */ }
  }

  function sendObservationProposal() {
    if (!proposalStatus) return;
    var inbox = global.NyekoraProposalInbox;
    if (!inbox || !inbox.send) {
      proposalStatus.textContent = "수신함 모듈(proposal-inbox.js)이 로드되지 않았습니다.";
      return;
    }
    var sourceState = (state.visited && state.visited.length) ? state : (lastSummarySnapshot || state);
    var memo = Core.buildMemoText(sourceState);
    var anchorIds = Core.ANCHORS.map(function (a) { return a.id; });

    var archiveStatus = "Canon";
    try {
      if (global.NyekoraObjectBadge && global.NyekoraObjectBadge.getBadgeInfo) {
        var info = global.NyekoraObjectBadge.getBadgeInfo("soc-kora-ruwa-rite", null);
        if (info && info.status) archiveStatus = info.status;
      }
    } catch (e) { /* 기본값 유지 */ }

    var res = inbox.send({
      objectId: "rite-slice:kora-ruwa",
      objectKind: "rite-slice",
      objectName: "성인 의례의 하루 연출 관찰",
      archiveId: "soc-kora-ruwa-rite",
      archiveStatus: archiveStatus,
      category: "society",
      titleSuggest: "코라-루와 성인 의례의 하루 (연출 관찰·제안)",
      memo: memo,
      anchors: anchorIds
    });
    if (!res || !res.ok) {
      proposalStatus.textContent = "전송 실패: " + ((res && res.error) || "저장 오류");
      return;
    }
    logRiteEvent("연출 상태: " + sourceState.status + ", 거친 단계 " + (sourceState.visited || []).length + "개");
    proposalStatus.textContent = res.deduped
      ? "같은 대기 제안이 있어 기존 건을 갱신했습니다 (전체 대기 " + inbox.pending() + "건, Canon 무수정)."
      : "Proposal 수신함에 1건 보냈습니다 (전체 대기 " + inbox.pending() + "건, Canon 무수정).";
  }

  function showMarkerInfo(spec) {
    var infoPanel = doc.getElementById("info-panel");
    var infoTitle = doc.getElementById("info-title");
    var infoDesc = doc.getElementById("info-desc");
    var objectRegistry = doc.getElementById("object-registry");
    var npcDetails = doc.getElementById("npc-details");
    var npcActions = doc.getElementById("npc-actions");
    var outboxPanel = doc.getElementById("outbox-panel");
    if (!infoPanel || !infoTitle || !infoDesc) return;

    infoTitle.textContent = spec.fullLabel + " — 역할 마커";
    infoDesc.textContent = spec.note;
    if (npcDetails) npcDetails.classList.add("hidden");
    if (npcActions) npcActions.classList.add("hidden");
    if (outboxPanel) outboxPanel.classList.add("hidden");
    if (objectRegistry) {
      objectRegistry.innerHTML =
        '<div class="object-badge"><p class="badge-line"><span class="badge-chip status-unknown">Unknown · 미확정 (인물 아님)</span></p>' +
        '<p class="badge-note">지도 위 동선 표시용 역할 마커입니다. NPC나 기록관 person 항목으로 등록되지 않으며, 이름·나이·신분·인원을 임의로 채우지 않습니다.</p></div>';
      objectRegistry.classList.remove("hidden");
    }
    infoPanel.classList.remove("hidden");
  }

  function openPanel() {
    if (!panel) return;
    panel.classList.remove("hidden");
    if (toggleBtn) toggleBtn.setAttribute("aria-expanded", "true");
  }

  function closePanel() {
    if (!panel) return;
    panel.classList.add("hidden");
    if (toggleBtn) toggleBtn.setAttribute("aria-expanded", "false");
  }

  function onTick() {
    var bridge = getBridge();

    // 마을 시계 08:00 트리거 (옵션이 켜져 있고 시계가 흐를 때만)
    if (bridge && typeof bridge.getGameMinutes === "function") {
      var gm = bridge.getGameMinutes();
      var timePaused = bridge.isTimePaused ? bridge.isTimePaused() : true;
      if (lastGameMinutes !== null && Core.shouldTriggerByClock(lastGameMinutes, gm, state, !!state.clockTrigger, timePaused)) {
        lastGameMinutes = gm;
        doStart();
        if (proposalStatus) proposalStatus.textContent = "마을 시계 " + Core.CLOCK_TRIGGER_HOUR + ":00 도달 — 시계 트리거로 의례 연출을 시작했습니다.";
        return;
      }
      lastGameMinutes = gm;
    }

    if (state.status !== "running") return;
    state = Core.advance(state, TICK_MS, new Date().toISOString());
    rememberSummary(state);
    applyPositions(state, false);
    render();
    var nowWall = Date.now();
    if (state.status !== "running" || nowWall - lastSaveWallMs >= 2000) {
      lastSaveWallMs = nowWall;
      saveState(state.status !== "running");
    }
  }

  function init() {
    createRoleMarkers();
    renderStaticLists();

    if (toggleBtn) toggleBtn.addEventListener("click", function () {
      if (panel && !panel.classList.contains("hidden")) closePanel();
      else openPanel();
    });
    if (closeBtn) closeBtn.addEventListener("click", closePanel);
    if (btnStart) btnStart.addEventListener("click", doStart);
    if (btnPause) btnPause.addEventListener("click", doPause);
    if (btnNext) btnNext.addEventListener("click", doNext);
    if (btnStop) btnStop.addEventListener("click", doStop);
    if (btnProposal) btnProposal.addEventListener("click", sendObservationProposal);
    if (clockCheckbox) clockCheckbox.addEventListener("change", function () {
      state.clockTrigger = !!clockCheckbox.checked;
      saveState(true);
    });

    render();

    if (loadSaved()) {
      applyPositions(state, true);
      render();
      openPanel();
      if (proposalStatus) proposalStatus.textContent = "이전 세션의 의례 연출 상태를 복원했습니다 (안전을 위해 일시정지/보관 상태).";
    }

    global.setInterval(onTick, TICK_MS);
  }

  var api = {
    isActive: function () { return Core.isActive(state); },
    getState: function () { return JSON.parse(JSON.stringify(state)); },
    openPanel: openPanel,
    closePanel: closePanel,
    start: doStart,
    pause: doPause,
    nextStep: doNext,
    stop: doStop
  };

  global.NyekoraRiteSlice = api;
  if (doc.readyState === "loading") {
    doc.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(typeof window !== "undefined" ? window : this);
