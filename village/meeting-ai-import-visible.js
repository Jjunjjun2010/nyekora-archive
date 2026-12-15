/*
  니에코라 마을 - 기존 화면의 AI 회의 결과 가져오기

  이미 열려 있는(구버전) AI 회의 화면에는 결과가 메모리에만 있고
  저장 API가 없다. 이 스크립트를 그 화면의 콘솔에서 실행하면
  현재 표시된 카드를 읽어 새 자동 저장 형식(localStorage)으로 보존한다.

  사용 예 (기존 화면이 열린 상태에서):
    const s = document.createElement("script");
    s.src = "https://jjunjjun2010.github.io/nyekora-archive/village/meeting-ai-import-visible.js?v=" + Date.now();
    document.head.appendChild(s);

  - 새로고침 후 NPC 회의 → 저장된 AI 회의록에서 확인할 수 있다.
  - 전달 메모는 구버전 화면에 표시되지 않아 복원할 수 없으며, 그 사실을 note에 남긴다.
  - Canon/공식 기록관 데이터는 건드리지 않는다.
*/
(function (global) {
  "use strict";

  var KEY = "nyekora-village:ai-meetings:v1";

  function safeText(value) {
    return value == null ? "" : String(value);
  }

  function textOf(node) {
    return node ? safeText(node.textContent).replace(/\s+/g, " ").trim() : "";
  }

  function hash(text) {
    var value = 2166136261;
    for (var i = 0; i < text.length; i += 1) {
      value ^= text.charCodeAt(i);
      value = Math.imul(value, 16777619);
    }
    return (value >>> 0).toString(36);
  }

  function parseName(displayName, id) {
    var name = displayName || id;
    var match = displayName ? displayName.match(/^(.*?)\s*\(([^)]+)\)\s*$/) : null;
    return {
      name: match ? match[1].trim() : name,
      koName: match ? match[2].trim() : "",
      displayName: displayName || name
    };
  }

  function parseFields(card) {
    var out = { focusElement: "", reasoning: "", questions: [], uncertainties: [] };
    Array.prototype.forEach.call(card.querySelectorAll(".ai-field"), function (field) {
      var label = textOf(field.querySelector(".ai-field-label"));
      var values = Array.prototype.map.call(field.querySelectorAll(".ai-field-list li"), textOf).filter(Boolean);
      if (!values.length) {
        var single = textOf(field.querySelector(".ai-field-value"));
        if (single && single !== "언급 없음") values = [single];
      }
      if (label === "주요 검토 사항") out.focusElement = values[0] || "";
      else if (label === "판단 이유") out.reasoning = values[0] || "";
      else if (label === "추가 확인 질문") out.questions = values;
      else if (label.indexOf("미확정") !== -1) out.uncertainties = values;
    });
    return out;
  }

  function parseSources(card) {
    var text = textOf(card.querySelector(".ai-card-sources"));
    if (!text || text.indexOf("참고 기록:") !== 0) return [];
    return text.replace("참고 기록:", "").split(",").map(function (item) {
      return item.trim();
    }).filter(Boolean);
  }

  function run() {
    var doc = global.document;
    if (!doc) return null;
    var panel = doc.getElementById("ai-meeting-panel");
    if (!panel) {
      if (global.alert) global.alert("AI 회의 패널을 찾지 못했습니다.");
      return null;
    }

    var cards = Array.prototype.slice.call(panel.querySelectorAll(".ai-card[data-npc-id]"));
    if (!cards.length) {
      if (global.alert) global.alert("저장할 AI 의견 카드가 없습니다. 회의 결과가 표시된 상태에서 실행해 주세요.");
      return null;
    }

    var now = new Date().toISOString();
    var topic = textOf(panel.querySelector(".meeting-session-topic")) || "가져온 AI 회의";
    var npcs = [];
    var opinions = {};
    var errors = {};
    var statuses = {};
    var done = 0;
    var failed = 0;
    var signature = [];

    cards.forEach(function (card) {
      var id = safeText(card.getAttribute("data-npc-id")).trim();
      if (!id) return;
      var metaName = textOf(card.querySelector(".ai-card-meta b"));
      var metaSmall = textOf(card.querySelector(".ai-card-meta small"));
      var parts = metaSmall.split("·").map(function (item) { return item.trim(); });
      var name = parseName(metaName, id);
      npcs.push({
        id: id,
        name: name.name,
        koName: name.koName,
        displayName: name.displayName,
        job: parts[0] || "",
        lens: parts.slice(1).join(" · "),
        color: ""
      });

      var stance = textOf(card.querySelector(".ai-stance"));
      var opinionText = textOf(card.querySelector(".ai-opinion-text"));
      var errorText = textOf(card.querySelector(".ai-card-error-text"));

      if (errorText) {
        errors[id] = { message: errorText, code: "", status: 0 };
        statuses[id] = "error";
        failed += 1;
        signature.push(id + ":error:" + errorText);
      } else if (opinionText) {
        var fields = parseFields(card);
        opinions[id] = {
          npcId: id,
          stance: stance || "입장 미기재",
          opinion: opinionText,
          focusElement: fields.focusElement,
          reasoning: fields.reasoning,
          questions: fields.questions,
          sourceRefs: parseSources(card),
          uncertainties: fields.uncertainties
        };
        statuses[id] = "done";
        done += 1;
        signature.push(id + ":done:" + stance + ":" + opinionText);
      } else {
        statuses[id] = "pending";
        signature.push(id + ":pending");
      }
    });

    if (!npcs.length) {
      if (global.alert) global.alert("NPC 카드 정보를 읽지 못했습니다.");
      return null;
    }

    var recordId = "ai-import-" + hash(topic + "|" + signature.join("|"));
    var state = done + failed >= npcs.length
      ? (failed ? "partial" : "complete")
      : ((done || failed) ? "partial" : "draft");
    var existing = null;
    var store = { version: 1, records: {}, updatedAt: "" };
    try {
      var raw = global.localStorage.getItem(KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.records && typeof parsed.records === "object") store = parsed;
      }
      existing = store.records[recordId] || null;
    } catch (error) {
      // 저장소를 읽지 못하면 새 기록으로 진행한다.
    }

    var record = {
      id: recordId,
      kind: "ai-opinion",
      schemaVersion: 1,
      status: "Proposal",
      official: false,
      topic: topic,
      memo: "",
      createdAt: existing && existing.createdAt ? existing.createdAt : now,
      updatedAt: now,
      npcs: npcs,
      order: npcs.map(function (npc) { return npc.id; }),
      statuses: statuses,
      opinions: opinions,
      errors: errors,
      generation: {
        state: state,
        total: npcs.length,
        done: done,
        failed: failed,
        currentNpcId: "",
        startedAt: existing && existing.generation && existing.generation.startedAt
          ? existing.generation.startedAt
          : (done || failed ? now : ""),
        completedAt: now
      },
      cloudVersion: 0,
      cloudSyncedAt: "",
      cloudDirty: true,
      note: "기존 AI 회의 화면에서 가져온 기록입니다. 화면에 표시되지 않던 전달 메모는 복원되지 않았습니다.",
      importedFromDom: true
    };

    store.records[recordId] = record;
    store.updatedAt = now;
    try {
      global.localStorage.setItem(KEY, JSON.stringify(store));
    } catch (error) {
      if (global.alert) global.alert("브라우저 저장소에 기록하지 못했습니다: " + (error && error.message ? error.message : error));
      return null;
    }

    global.NyekoraMeetingAIImportResult = {
      id: recordId,
      topic: topic,
      done: done,
      failed: failed,
      total: npcs.length
    };

    if (global.alert) {
      global.alert(
        "현재 화면의 AI 의견 " + done + "개" +
        (failed ? " (실패 " + failed + "개)" : "") +
        "를 저장했습니다.\n\n" +
        "새로고침 후 마을의 NPC 회의 → 저장된 AI 회의록에서 확인할 수 있습니다.\n" +
        "전달 메모는 기존 화면에 표시되지 않아 복원되지 않았습니다."
      );
    }
    if (global.console && global.console.log) {
      global.console.log("[Nyekora] 기존 AI 회의 저장 완료", global.NyekoraMeetingAIImportResult);
    }
    return global.NyekoraMeetingAIImportResult;
  }

  global.NyekoraMeetingAIImportVisible = run;
  run();
})(typeof window !== "undefined" ? window : this);
