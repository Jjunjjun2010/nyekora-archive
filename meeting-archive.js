/*
  니에코라 기록관 - 임시 NPC 회의록 화면

  - 마을에서 만든 회의 보고서를 기록관에 "Proposal" 항목으로 저장한다.
  - 저장은 기존 기록관의 commit() 경로를 그대로 사용하므로
    변경 이력·자동 백업·Supabase 동기화가 기존 구조대로 동작한다.
  - 자동으로 Canon으로 바꾸거나 기존 공식 설정을 수정하지 않는다.
  - 마을에서 "기록관에 저장"을 누르면 이 화면의 대기열에 보고서가 나타난다.
*/
(function (global) {
  "use strict";

  var NOTICE = "회의 결과는 공식 설정이 아닙니다. 이 화면에서는 Proposal로만 저장할 수 있습니다.";

  function safeText(value) {
    return value == null ? "" : String(value);
  }

  function escapeHtml(value) {
    return safeText(value).replace(/[&<>"]/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch];
    });
  }

  function formatTime(value) {
    if (!value) return "";
    var date = new Date(value);
    if (isNaN(date.getTime())) return safeText(value);
    return date.toLocaleString("ko-KR");
  }

  function readOnly() {
    try {
      return typeof isRO === "function" ? isRO() : false;
    } catch (error) {
      return false;
    }
  }

  function currentEntries() {
    try {
      return typeof E !== "undefined" && Array.isArray(E) ? E : [];
    } catch (error) {
      return [];
    }
  }

  function store() {
    return global.NyekoraMeetingStore || null;
  }

  function savedReports(entries) {
    return (entries || []).filter(function (entry) {
      return entry && !entry.localOnly && Array.isArray(entry.tags) && entry.tags.indexOf("meeting-report") !== -1;
    }).sort(function (a, b) {
      var at = a.meeting && a.meeting.createdAt ? a.meeting.createdAt : "";
      var bt = b.meeting && b.meeting.createdAt ? b.meeting.createdAt : "";
      return safeText(bt).localeCompare(safeText(at));
    });
  }

  function statusBadge(entry) {
    var status = safeText(entry.s || "Proposal");
    return '<span class="badge ' + escapeHtml(status) + '">' + escapeHtml(status) + " · 제안</span>";
  }

  function pendingCard(item, imported) {
    var entry = item.entry || {};
    var meeting = entry.meeting || {};
    var participants = (meeting.participants || []).map(function (person) {
      return person.koName || person.name || person.id;
    }).join(", ");
    var savedEntry = currentEntries().filter(function (existing) { return existing.id === entry.id; })[0] || null;
    var saved = imported || !!(savedEntry && !savedEntry.localOnly);

    return '<article class="meeting-card meeting-pending">' +
      '<div class="meeting-card-head"><h3>' + escapeHtml(entry.t || "회의 제안") + "</h3>" +
      (saved ? '<span class="badge Canon">저장됨</span>' : '<span class="badge Proposal">저장 대기</span>') + "</div>" +
      '<p class="lc">참석자: ' + escapeHtml(participants || "-") + " · 만든 시각: " + escapeHtml(formatTime(item.queuedAt)) + "</p>" +
      '<p>' + escapeHtml(entry.claim || "") + "</p>" +
      '<div class="bar">' +
      (saved
        ? '<a class="btn" href="#' + escapeHtml(entry.id) + '">기록관 항목 열기</a>'
        : (readOnly()
          ? '<button class="btn2" type="button" onclick="NyekoraMeetingArchive.saveLocalOnly(\'' + escapeHtml(item.meetingId).replace(/'/g, "\\'") + '\')">이 브라우저에만 보관 (동기화 안 됨)</button>'
          : '<button class="btn" type="button" onclick="NyekoraMeetingArchive.importPending(\'' + escapeHtml(item.meetingId).replace(/'/g, "\\'") + '\')">기록관에 저장 (Proposal)</button>')) +
      "</div>" +
      (saved ? "" : (readOnly() ? '<p class="lc">방문자는 공식 기록관을 수정할 수 없습니다. 아래 버튼은 이 브라우저에만 Proposal 사본을 남기며 클라우드로 동기화되지 않습니다.</p>' : "")) +
      "</article>";
  }

  function savedCard(entry) {
    var meeting = entry.meeting || {};
    var participants = (meeting.participants || []).map(function (person) {
      return person.koName || person.name || person.id;
    }).join(", ");
    return '<article class="meeting-card">' +
      '<div class="meeting-card-head"><h3><a href="#' + escapeHtml(entry.id) + '">' + escapeHtml(entry.t || entry.id) + "</a></h3>" +
      statusBadge(entry) + "</div>" +
      '<p class="lc">참석자: ' + escapeHtml(participants || "-") +
      (meeting.createdAt ? " · 회의 시각: " + escapeHtml(formatTime(meeting.createdAt)) : "") + "</p>" +
      '<p>' + escapeHtml(entry.claim || "") + "</p>" +
      '<div class="bar"><a class="btn2" href="#' + escapeHtml(entry.id) + '">상세 보기</a></div>' +
      "</article>";
  }

  function localCard(meeting) {
    var report = meeting.report || {};
    var participants = (meeting.participants || []).map(function (id) {
      var profile = (meeting.npcs || []).filter(function (npc) { return npc.id === id; })[0];
      return profile ? (profile.koName || profile.name || id) : id;
    }).join(", ");
    return '<article class="meeting-card meeting-local">' +
      '<div class="meeting-card-head"><h3>' + escapeHtml(meeting.topic || "회의록") + "</h3>" +
      '<span class="badge Proposal">Proposal · 이 브라우저</span></div>' +
      '<p class="lc">참석자: ' + escapeHtml(participants || "-") +
      " · 회의 시각: " + escapeHtml(formatTime(meeting.createdAt)) + "</p>" +
      '<p class="lc">공식 기록관 항목으로 저장되지는 않았습니다. 이 브라우저의 회의 기록에 남아 있습니다.</p>' +
      '<details><summary>제안 보고서 펼쳐 보기</summary><div class="meeting-report-text">' +
      escapeHtml(report.text || "") + "</div></details>" +
      '<div class="bar">' +
      (meeting.archiveEntry
        ? '<button class="btn2" type="button" onclick="NyekoraMeetingArchive.requeueLocal(\'' + escapeHtml(meeting.id).replace(/'/g, "\\'") + '\')">기록관에 저장 대기열에 넣기</button>'
        : "") +
      '<a class="btn2" href="village/village.html#meeting-rules">마을에서 다시 저장하기</a>' +
      "</div>" +
      "</article>";
  }

  function renderView() {
    var entries = currentEntries();
    var reports = savedReports(entries);
    var officialIds = {};
    reports.forEach(function (entry) {
      if (entry.meeting && entry.meeting.id) officialIds[entry.meeting.id] = true;
    });
    var pending = store() ? store().listPending() : { ok: false, items: [] };
    var pendingItems = pending.items || [];
    var pendingIds = {};
    pendingItems.forEach(function (item) {
      pendingIds[item.meetingId] = true;
    });
    var allLocal = store() ? store().listMeetings() : [];
    var localReports = allLocal.filter(function (meeting) {
      return meeting && (meeting.status === "reported" || meeting.phase === "report") &&
        meeting.report && meeting.report.text && !officialIds[meeting.id] && !pendingIds[meeting.id];
    }).sort(function (a, b) {
      return safeText(b.updatedAt || b.createdAt).localeCompare(safeText(a.updatedAt || a.createdAt));
    });
    var importedMap = {};

    pendingItems.forEach(function (item) {
      var record = store() && store().importedRecord ? store().importedRecord(item.meetingId) : null;
      importedMap[item.meetingId] = !!(record && !record.localOnly);
    });

    return '<main class="nyekora-meetings">' +
      '<div class="crumb"><a href="#">처음</a> / NPC 회의록</div>' +
      "<h2>NPC 회의록</h2>" +
      '<p class="note">' + escapeHtml(NOTICE) + "</p>" +
      '<div class="bar"><a class="btn" href="village/village.html#meeting">마을에서 회의 열기</a>' +
      '<a class="btn2" href="#all">전체 기록 보기</a></div>' +

      '<section class="section"><h3>기록관에 저장 대기 중</h3>' +
      (pendingItems.length
        ? pendingItems.map(function (item) { return pendingCard(item, importedMap[item.meetingId]); }).join("")
        : '<p class="note">저장 대기 중인 회의 보고서가 없습니다. 마을에서 회의를 마친 뒤 ‘기록관에 저장’을 눌러 주세요.</p>') +
      "</section>" +

      '<section class="section"><h3>저장된 회의 제안 보고서</h3>' +
      (reports.length
        ? reports.map(savedCard).join("")
        : '<p class="note">아직 기록관에 저장된 회의 보고서가 없습니다.</p>') +
      "</section>" +

      (localReports.length
        ? '<section class="section"><h3>이 브라우저에만 남아 있는 회의록</h3>' +
          '<p class="note">공식 기록관 항목이 아니라 이 브라우저의 회의 기록입니다. 방문자 저장은 클라우드로 동기화되지 않습니다.</p>' +
          localReports.map(localCard).join("") + "</section>"
        : "") +

      '<p class="note">저장된 보고서는 모두 <b>Proposal</b> 상태입니다. Canon 승격은 기록관 상세 화면에서 작성자가 직접 검토한 뒤에만 할 수 있습니다.</p>' +
      "</main>";
  }

  function importPending(meetingId) {
    var meetingStore = store();
    if (!meetingStore) {
      alert("회의 저장 모듈을 불러오지 못했습니다.");
      return false;
    }
    if (readOnly()) {
      alert("읽기 전용입니다. 소유자 계정으로 로그인한 뒤 저장해 주세요.");
      return false;
    }

    var pending = meetingStore.listPending();
    var item = (pending.items || []).filter(function (candidate) {
      return candidate.meetingId === meetingId;
    })[0];
    if (!item || !item.entry) {
      alert("저장할 회의 보고서를 찾지 못했습니다.");
      return false;
    }

    var entry = item.entry;
    var existing = currentEntries().filter(function (candidate) { return candidate.id === entry.id; })[0] || null;
    var already = !!(existing && !existing.localOnly);
    if (!already && typeof commit !== "function") {
      alert("기록관 저장 기능을 사용할 수 없습니다. 페이지를 새로고침해 주세요.");
      return false;
    }

    if (!already) {
      commit(
        "create",
        entry.id,
        null,
        entry,
        "NPC 회의 시뮬레이션 보고서를 Proposal로 저장",
        "회의록을 기록관에 제안(Proposal)으로 저장했습니다. 공식 설정으로 자동 승인되지 않습니다."
      );
    }

    meetingStore.markImported(meetingId, entry.id);
    meetingStore.removePending(meetingId);

    try {
      if (typeof FL !== "undefined") {
        FL = "회의록을 기록관에 제안(Proposal)으로 저장했습니다. 공식 설정으로 자동 승인되지 않습니다.";
      }
      if (typeof route === "function") route();
    } catch (error) {
      // route()는 기존 화면 갱신용이다. 실패해도 저장 자체는 유지된다.
    }
    return true;
  }

  function hasPending() {
    return !!(store() && store().listPending().items.length);
  }

  function requeueLocal(meetingId) {
    var meetingStore = store();
    if (!meetingStore) return false;
    var meeting = meetingStore.get(meetingId);
    if (!meeting || !meeting.archiveEntry) {
      alert("이 회의록은 마을 회의 패널에서 다시 저장해 주세요.");
      return false;
    }
    var result = meetingStore.queueForArchive(meeting.archiveEntry);
    if (!result.ok) {
      alert(result.error || "저장 대기열에 넣지 못했습니다.");
      return false;
    }
    try {
      if (typeof route === "function") route();
    } catch (error) {
      // 저장 대기열은 이미 기록되었다.
    }
    return true;
  }

  function saveLocalOnly(meetingId) {
    var meetingStore = store();
    if (!meetingStore) {
      alert("회의 저장 모듈을 불러오지 못했습니다.");
      return false;
    }
    var pending = meetingStore.listPending();
    var item = (pending.items || []).filter(function (candidate) {
      return candidate.meetingId === meetingId;
    })[0];
    if (!item || !item.entry) {
      alert("보관할 회의 보고서를 찾지 못했습니다.");
      return false;
    }

    var entry = JSON.parse(JSON.stringify(item.entry));
    entry.localOnly = true;
    entry.tags = (entry.tags || []).concat(["local-draft"]).filter(function (tag, index, list) {
      return list.indexOf(tag) === index;
    });

    try {
      if (typeof DB === "undefined" || typeof save !== "function" || typeof rebuild !== "function") {
        alert("이 브라우저 기록관에 접근할 수 없습니다. 페이지를 새로고침해 주세요.");
        return false;
      }
      if (!DB.ent[entry.id]) {
        if (typeof abDone !== "undefined" && !abDone && typeof abk === "function") {
          abk("회의록 로컬 보관 전");
          abDone = true;
        }
        DB.ent[entry.id] = entry;
        DB.log.push({
          n: DB.log.length + 1,
          t: new Date().toISOString(),
          type: "create",
          id: entry.id,
          b: null,
          a: JSON.parse(JSON.stringify(entry)),
          why: "NPC 회의 보고서를 이 브라우저에만 Proposal로 보관 (클라우드 동기화 안 됨)"
        });
        save();
        rebuild();
        if (typeof FL !== "undefined") {
          FL = "회의록을 이 브라우저에만 Proposal로 보관했습니다. 공식 기록관 클라우드에는 저장되지 않았습니다.";
        }
      }
    } catch (error) {
      alert("이 브라우저에 보관하지 못했습니다: " + (error && error.message ? error.message : error));
      return false;
    }

    meetingStore.markImported(meetingId, entry.id, { localOnly: true });
    meetingStore.removePending(meetingId);
    var meeting = meetingStore.get(meetingId);
    if (meeting) {
      meeting.localOnlyArchivedAt = new Date().toISOString();
      meeting.archiveEntry = item.entry;
      meetingStore.save(meeting);
    }
    try {
      if (typeof route === "function") route();
    } catch (error) {
      // 저장 자체는 유지된다.
    }
    return true;
  }

  var api = {
    NOTICE: NOTICE,
    renderView: renderView,
    importPending: importPending,
    saveLocalOnly: saveLocalOnly,
    requeueLocal: requeueLocal,
    hasPending: hasPending,
    savedReports: savedReports
  };

  global.NyekoraMeetingArchive = api;
  if (typeof module === "object" && module.exports) module.exports = api;

  // archive.html에서 #meetings로 바로 들어온 경우, 이 스크립트가 늦게 로드되어도 화면을 다시 그린다.
  try {
    if (global.location && global.location.hash.slice(1) === "meetings" && typeof route === "function") {
      route();
    }
  } catch (error) {
    // 초기 라우팅 실패는 무시한다.
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
