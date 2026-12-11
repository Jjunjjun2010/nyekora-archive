/*
  니에코라 마을 - 임시 회의 기록 저장소

  - 회의 진행 상황과 완성된 제안 보고서를 localStorage에 저장한다.
  - 기록관 공식 데이터(localStorage["nyekora-archive:v1:db"])는 직접 수정하지 않는다.
  - "기록관에 저장"을 누르면 이 저장소의 대기열(pending)에 보고서를 넣고,
    기록관의 회의록 화면에서 소유자가 Proposal 항목으로 저장한다.
  - 기존 Supabase 동기화는 기록관이 저장할 때 그대로 재사용된다.
  - 브라우저와 테스트(Node)에서 함께 쓸 수 있도록 UMD 형태로 노출한다.
*/
(function (global) {
  "use strict";

  var KEY = "nyekora-village:meetings:v1";
  var PENDING_KEY = "nyekora-village:meeting-pending:v1";
  var IMPORTED_KEY = "nyekora-village:meeting-imported:v1";

  function safeText(value) {
    return value == null ? "" : String(value);
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function getStorage() {
    try {
      return global.localStorage || null;
    } catch (error) {
      return null;
    }
  }

  function readJson(key, fallback) {
    var storage = getStorage();
    if (!storage) return { ok: false, value: fallback, error: "브라우저 저장소를 사용할 수 없습니다." };
    var raw;
    try {
      raw = storage.getItem(key);
    } catch (error) {
      return { ok: false, value: fallback, error: "저장된 회의 기록을 읽지 못했습니다." };
    }
    if (!raw) return { ok: true, value: fallback, error: "" };
    try {
      return { ok: true, value: JSON.parse(raw), error: "" };
    } catch (error) {
      try {
        if (!storage.getItem(key + ":corrupt")) storage.setItem(key + ":corrupt", raw);
      } catch (ignore) {
        // 원문 보존에 실패해도 읽기는 계속한다.
      }
      return { ok: false, value: fallback, error: "저장된 회의 기록 형식이 올바르지 않아 원문을 보존했습니다." };
    }
  }

  function writeJson(key, value) {
    var storage = getStorage();
    if (!storage) return { ok: false, error: "브라우저 저장소를 사용할 수 없습니다." };
    try {
      storage.setItem(key, JSON.stringify(value));
      return { ok: true, error: "" };
    } catch (error) {
      return { ok: false, error: "회의 기록 저장 공간이 부족합니다." };
    }
  }

  function validMeeting(meeting) {
    return !!(meeting && typeof meeting === "object" && safeText(meeting.id) && safeText(meeting.topic));
  }

  function normalizeStore(raw) {
    var source = raw && typeof raw === "object" ? raw : {};
    var meetings = source.meetings && typeof source.meetings === "object" ? source.meetings : {};
    return { version: 1, meetings: meetings, updatedAt: safeText(source.updatedAt) };
  }

  function loadAll() {
    var result = readJson(KEY, { version: 1, meetings: {}, updatedAt: "" });
    var store = normalizeStore(result.value);
    var list = Object.keys(store.meetings).map(function (id) {
      return store.meetings[id];
    }).filter(validMeeting);
    return { ok: result.ok, meetings: list, error: result.error, store: store };
  }

  function listMeetings() {
    return loadAll().meetings.slice().sort(function (a, b) {
      return safeText(b.updatedAt || b.createdAt).localeCompare(safeText(a.updatedAt || a.createdAt));
    });
  }

  function get(id) {
    var result = loadAll();
    return result.store.meetings[id] || null;
  }

  function save(meeting) {
    if (!validMeeting(meeting)) {
      return { ok: false, meeting: null, error: "저장할 회의 정보가 올바르지 않습니다." };
    }
    var result = loadAll();
    var store = result.store;
    var next = clone(meeting);
    next.updatedAt = next.updatedAt || nowIso();
    store.meetings[next.id] = next;
    store.updatedAt = nowIso();
    var written = writeJson(KEY, store);
    return { ok: written.ok, meeting: next, error: written.error || result.error };
  }

  function remove(id) {
    var result = loadAll();
    var store = result.store;
    if (!store.meetings[id]) return { ok: true, error: "" };
    delete store.meetings[id];
    store.updatedAt = nowIso();
    var written = writeJson(KEY, store);
    return { ok: written.ok, error: written.error };
  }

  function normalizePending(raw) {
    var source = raw && typeof raw === "object" ? raw : {};
    var items = Array.isArray(source.items) ? source.items : [];
    return {
      version: 1,
      items: items.filter(function (item) {
        return item && item.entry && safeText(item.meetingId);
      }),
      updatedAt: safeText(source.updatedAt)
    };
  }

  function listPending() {
    var result = readJson(PENDING_KEY, { version: 1, items: [], updatedAt: "" });
    var pending = normalizePending(result.value);
    return {
      ok: result.ok,
      items: pending.items.slice().sort(function (a, b) {
        return safeText(b.queuedAt).localeCompare(safeText(a.queuedAt));
      }),
      error: result.error
    };
  }

  function queueForArchive(entry) {
    if (!entry || !entry.id) {
      return { ok: false, items: [], error: "기록관에 보낼 보고서가 올바르지 않습니다." };
    }
    var meetingId = safeText(entry.meeting && entry.meeting.id) || safeText(entry.id);
    var pending = listPending();
    var items = pending.items.filter(function (item) { return item.meetingId !== meetingId; });
    items.unshift({
      meetingId: meetingId,
      entry: clone(entry),
      queuedAt: nowIso()
    });
    var written = writeJson(PENDING_KEY, { version: 1, items: items.slice(0, 20), updatedAt: nowIso() });
    return { ok: written.ok, items: items, error: written.error };
  }

  function removePending(meetingId) {
    var pending = listPending();
    var items = pending.items.filter(function (item) { return item.meetingId !== meetingId; });
    var written = writeJson(PENDING_KEY, { version: 1, items: items, updatedAt: nowIso() });
    return { ok: written.ok, items: items, error: written.error };
  }

  function normalizeImported(raw) {
    var source = raw && typeof raw === "object" ? raw : {};
    var items = source.items && typeof source.items === "object" ? source.items : {};
    return { version: 1, items: items, updatedAt: safeText(source.updatedAt) };
  }

  function readImported() {
    var result = readJson(IMPORTED_KEY, { version: 1, items: {}, updatedAt: "" });
    return { ok: result.ok, value: normalizeImported(result.value), error: result.error };
  }

  function markImported(meetingId, entryId, options) {
    if (!meetingId) return { ok: false, error: "회의 ID가 없습니다." };
    var result = readImported();
    var store = result.value;
    store.items[meetingId] = {
      entryId: safeText(entryId),
      importedAt: nowIso(),
      localOnly: !!(options && options.localOnly)
    };
    store.updatedAt = nowIso();
    var written = writeJson(IMPORTED_KEY, store);
    return { ok: written.ok, error: written.error };
  }

  function resetImported(meetingId) {
    if (!meetingId) return { ok: false, error: "회의 ID가 없습니다." };
    var result = readImported();
    var store = result.value;
    if (store.items[meetingId]) {
      delete store.items[meetingId];
      store.updatedAt = nowIso();
      writeJson(IMPORTED_KEY, store);
    }
    return { ok: true, error: "" };
  }

  function isImported(meetingId) {
    var result = readImported();
    return !!result.value.items[meetingId];
  }

  function importedRecord(meetingId) {
    var result = readImported();
    return result.value.items[meetingId] || null;
  }

  var api = {
    KEY: KEY,
    PENDING_KEY: PENDING_KEY,
    IMPORTED_KEY: IMPORTED_KEY,
    loadAll: loadAll,
    listMeetings: listMeetings,
    get: get,
    save: save,
    remove: remove,
    listPending: listPending,
    queueForArchive: queueForArchive,
    removePending: removePending,
    markImported: markImported,
    resetImported: resetImported,
    isImported: isImported,
    importedRecord: importedRecord
  };

  global.NyekoraMeetingStore = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
