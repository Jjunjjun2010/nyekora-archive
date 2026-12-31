/*
  proposal-inbox.js — 마을 ↔ 기록관 Proposal 수신함 (P2-3)
  - 마을에서 관찰한 임시 설정을 기록관으로 보내는 "Proposal 후보"를 localStorage에 담는다.
  - village와 archive가 같은 origin을 쓰므로(같은 브라우저, 같은 localStorage),
    마을 쪽 send / 기록관 쪽 import 가 나란히 동작한다.
  - Canon은 절대 자동 변경하지 않는다. 상태는 항상 "pending"(제안 전) →
    기록관 쪽에서 검토 후 Proposal로 가져오면 "adopted", 무시하면 "dismissed".
  - 데이터를 수정하지 않는다. 기록관 Canon 본문에 직접 쓰지 않는다.
*/
(function (global) {
  "use strict";

  var KEY = "nyekora-village:proposal-inbox:v1";
  var MAX_MEMO = 2000;
  var MAX_ITEMS = 200;

  function loadRaw() {
    try {
      var raw = global.localStorage ? global.localStorage.getItem(KEY) : null;
      if (!raw) return { v: 1, items: [] };
      var data = JSON.parse(raw);
      if (!data || data.v !== 1 || !Array.isArray(data.items)) return { v: 1, items: [] };
      return data;
    } catch (e) {
      return { v: 1, items: [] };
    }
  }

  function saveRaw(data) {
    try {
      if (global.localStorage) global.localStorage.setItem(KEY, JSON.stringify(data));
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e || "save_failed") };
    }
  }

  function genId() {
    return "vp-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  function normalizeMemo(memo) {
    return String(memo || "").trim().slice(0, MAX_MEMO);
  }

  function newPending(props) {
    var d = Object.assign({}, props || {});
    return {
      id: genId(),
      createdAt: new Date().toISOString(),
      adoptedAt: "",
      adoptedId: "",
      status: "pending", // pending | adopted | dismissed
      objectId: d.objectId || "",
      objectKind: d.objectKind || "",
      objectName: d.objectName || "",
      archiveId: d.archiveId || "",
      archiveStatus: d.archiveStatus || "",
      category: d.category || "society",
      titleSuggest: String(d.titleSuggest || "").trim().slice(0, 120),
      memo: normalizeMemo(d.memo),
      anchors: Array.isArray(d.anchors) ? d.anchors.slice(0, 30) : []
    };
  }

  function list() {
    return loadRaw().items.slice().sort(function (a, b) {
      return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
    });
  }

  function pending() {
    return list().filter(function (it) { return it.status === "pending"; }).length;
  }

  // 같은 객체 + 같은 메모의 pending이 이미 있으면 중복으로 본다.
  function findDuplicate(data, item) {
    var oid = item.objectId || "";
    var memo = item.memo || "";
    for (var i = 0; i < data.items.length; i++) {
      var it = data.items[i];
      if (it.status !== "pending") continue;
      if ((it.objectId || "") !== oid) continue;
      if (String(it.memo || "").trim() === memo) return it;
    }
    return null;
  }

  function push(item) {
    var data = loadRaw();
    var dup = findDuplicate(data, item);
    if (dup) {
      // 기존 pending의 타임스탬프/제목만 최신으로 갱신(스팸 방지)
      dup.createdAt = new Date().toISOString();
      if (item.titleSuggest) dup.titleSuggest = item.titleSuggest;
      if (item.archiveId) dup.archiveId = item.archiveId;
      if (item.archiveStatus) dup.archiveStatus = item.archiveStatus;
      if (item.category) dup.category = item.category;
      if (Array.isArray(item.anchors) && item.anchors.length) dup.anchors = item.anchors.slice(0, 30);
      var saved = saveRaw(data);
      return { item: dup, ok: saved.ok, deduped: true, error: saved.ok ? "" : saved.error };
    }
    data.items.unshift(item);
    if (data.items.length > MAX_ITEMS) data.items = data.items.slice(0, MAX_ITEMS);
    var saved2 = saveRaw(data);
    return { item: item, ok: saved2.ok, deduped: false, error: saved2.ok ? "" : saved2.error };
  }

  // 반환: { item, ok, deduped, error }
  function send(props) {
    var item = newPending(props);
    var res = push(item);
    if (res.ok) notifyChange();
    return res;
  }

  function updateStatus(id, status, adoptedId) {
    var data = loadRaw();
    var changed = false;
    data.items.forEach(function (it) {
      if (it.id === id) {
        it.status = status;
        if (adoptedId) it.adoptedId = adoptedId;
        if (status === "adopted") it.adoptedAt = new Date().toISOString();
        changed = true;
      }
    });
    if (changed) {
      var saved = saveRaw(data);
      if (saved.ok) notifyChange();
      return { ok: saved.ok, changed: true, error: saved.ok ? "" : saved.error };
    }
    return { ok: true, changed: false, error: "" };
  }

  var channels = [];
  var storageBound = false;
  function ensureStorageListener() {
    if (storageBound) return;
    storageBound = true;
    try {
      global.addEventListener("storage", function (e) {
        if (!e || e.key === KEY) notifyChange();
      });
    } catch (e) { /* no window? */ }
  }

  function onChange(cb) {
    if (typeof cb !== "function") return function () {};
    channels.push(cb);
    ensureStorageListener();
    return function () {
      channels = channels.filter(function (c) { return c !== cb; });
    };
  }

  function notifyChange() {
    // 복사본 순회 (콜백 중 해제 안전)
    channels.slice().forEach(function (cb) {
      try { cb(); } catch (e) { /* ignore */ }
    });
  }

  function clear() {
    var saved = saveRaw({ v: 1, items: [] });
    if (saved.ok) notifyChange();
    return saved;
  }

  var api = {
    KEY: KEY,
    MAX_MEMO: MAX_MEMO,
    list: list,
    pending: pending,
    send: send,
    updateStatus: updateStatus,
    clear: clear,
    onChange: onChange,
    _loadRaw: loadRaw
  };
  global.NyekoraProposalInbox = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
