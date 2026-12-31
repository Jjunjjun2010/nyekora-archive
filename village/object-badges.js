/*
  village/object-badges.js — 마을 객체 ↔ 기록관 상태 배지 (P2-1/P2-2 연결)

  - village-world.js가 부여한 archiveId / villageOnly:{reason} 메타를 받아
    기록관 항목의 실시간 상태(Canon/Proposal/Unknown/Conflict)를 배지로 만든다.
  - 기록관 데이터는 village 페이지가 이미 로드하는 npc-lore.js의 getEntries()를
    재사용한다(SEED + 브라우저 편집본 병합, Rejected 제외). 데이터를 수정하지 않는다.
  - villageOnly 사유 문장에 기록관 항목 id가 적혀 있으면, 실제 존재하는 항목만
    골라 "관련 기록관 항목" 링크로 보여준다(억지 연결 방지: 없는 id는 버린다).
  - Unknown/Proposal 배지에는 "미확정" 강조 문구를 넣어, AI·규칙이 임의로
    채우지 않는다는 원칙을 화면에 명시한다.
  - 이 파일은 읽기 전용 모듈이다. 세계 데이터·기록관 데이터를 변경하지 않는다.
*/
(function (global) {
  "use strict";

  var ARCHIVE_URL_BASE = "../archive.html#";

  var STATUS_LABEL = {
    Canon: "Canon · 확정",
    Proposal: "Proposal · 제안(미확정)",
    Unknown: "Unknown · 미확정",
    Conflict: "Conflict · 충돌",
    Rejected: "Rejected · 거부"
  };

  var STATUS_NOTE = {
    Canon: "기록관에서 확정된 설정입니다.",
    Proposal: "검토 중인 제안입니다. 확정 설정처럼 취급하지 않습니다.",
    Unknown: "아직 미확정인 내용입니다. 이 객체의 세부는 임의로 채우지 않습니다.",
    Conflict: "자료끼리 충돌 중인 내용입니다. 어느 쪽도 확정으로 보지 않습니다."
  };

  var entriesByIdCache = null;

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"]/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c];
    });
  }

  function getEntries() {
    try {
      if (global.NyekoraLore && typeof global.NyekoraLore.getEntries === "function") {
        return global.NyekoraLore.getEntries() || [];
      }
    } catch (error) { /* SEED 폴백으로 진행 */ }
    try {
      if (typeof SEED !== "undefined" && Array.isArray(SEED)) {
        return SEED.filter(function (entry) {
          return entry && entry.id && entry.s && entry.s !== "Rejected";
        });
      }
    } catch (error2) { /* 빈 목록 */ }
    return [];
  }

  function byId() {
    if (!entriesByIdCache) {
      entriesByIdCache = {};
      getEntries().forEach(function (entry) {
        if (entry && entry.id && !entriesByIdCache[entry.id]) {
          entriesByIdCache[entry.id] = entry;
        }
      });
    }
    return entriesByIdCache;
  }

  function archiveLink(id) {
    return ARCHIVE_URL_BASE + encodeURIComponent(id);
  }

  // villageOnly 사유 문장에서 실제 존재하는 기록관 항목 id만 골라낸다.
  function relatedReferences(text) {
    var tokens = String(text || "").match(/[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)+/g) || [];
    var seen = {};
    var out = [];
    tokens.forEach(function (token) {
      if (seen[token]) return;
      seen[token] = true;
      var entry = byId()[token];
      if (entry) {
        out.push({ id: token, title: entry.t || token, status: entry.s || "Unknown" });
      }
    });
    return out;
  }

  /*
    배지 정보를 만든다.
    @param archiveId   village-world 객체의 archiveId (있으면 기록관 연결)
    @param villageOnly village-world 객체의 villageOnly:{reason} (마을 전용)
    @return 배지 정보 객체 또는 null(레지스트리 메타 없음)
  */
  function getBadgeInfo(archiveId, villageOnly) {
    if (archiveId) {
      var entry = byId()[archiveId];
      if (!entry) {
        return {
          kind: "archive-missing",
          status: "",
          label: "기록관 항목 없음",
          note: "연결된 항목 id(" + archiveId + ")를 현재 기록관 데이터에서 찾지 못했습니다. 링크는 그대로 둡니다.",
          link: archiveLink(archiveId),
          related: []
        };
      }
      return {
        kind: "archive",
        status: entry.s,
        label: STATUS_LABEL[entry.s] || entry.s,
        note: STATUS_NOTE[entry.s] || "",
        title: entry.t || archiveId,
        link: archiveLink(archiveId),
        related: []
      };
    }
    if (villageOnly && typeof villageOnly === "object") {
      var reason = String(villageOnly.reason || "");
      return {
        kind: "villageOnly",
        status: "",
        label: "마을 전용 (기록관 미등록)",
        note: reason,
        link: "",
        related: relatedReferences(reason)
      };
    }
    return null;
  }

  function renderHtml(info) {
    if (!info) return "";
    var h = '<div class="object-badge">';
    var badgeClass = info.kind === "villageOnly" ? "village-only" : ("status-" + String(info.status || "none").toLowerCase());
    h += '<p class="badge-line"><span class="badge-chip ' + badgeClass + '">' + escapeHtml(info.label) + "</span></p>";
    if (info.note) {
      h += '<p class="badge-note">' + escapeHtml(info.note) + "</p>";
    }
    if (info.link) {
      h += '<p class="badge-link"><a href="' + escapeHtml(info.link) + '" target="_blank" rel="noopener">기록관 항목 보기 ↗</a></p>';
    }
    if (info.related && info.related.length) {
      h += '<p class="badge-related-title">관련 기록관 항목</p>';
      h += '<ul class="badge-related">';
      info.related.forEach(function (item) {
        h += '<li><a href="' + escapeHtml(archiveLink(item.id)) + '" target="_blank" rel="noopener">' +
             escapeHtml(item.title) + '</a> <span class="badge-sub">[' + escapeHtml(item.status) + "]</span></li>";
      });
      h += "</ul>";
    }
    h += "</div>";
    return h;
  }

  var api = {
    getBadgeInfo: getBadgeInfo,
    renderHtml: renderHtml,
    relatedReferences: relatedReferences,
    _byId: byId,
    _resetCache: function () { entriesByIdCache = null; }
  };
  global.NyekoraObjectBadge = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
