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
      return true;
    } catch (e) {
      return false;
    }
  }

  function genId() {
    return "vp-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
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
      titleSuggest: d.titleSuggest || "",
      memo: String(d.memo || ""),
      anchors: Array.isArray(d.anchors) ? d.anchors.slice() : []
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

  function push(item) {
    var data = loadRaw();
    data.items.unshift(item);
    if (data.items.length > 200) data.items = data.items.slice(0, 200);
    saveRaw(data);
    return item;
  }

  function send(props) {
    var item = newPending(props);
    push(item);
    notifyChange();
    return item;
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
    if (changed) { saveRaw(data); notifyChange(); }
    return changed;
  }

  var channels = [];
  function onChange(cb) {
    if (typeof cb !== "function") return function () {};
    channels.push(cb);
    function handler() {
      cb();
    }
    try { global.addEventListener("storage", handler); } catch (e) { /* no window? */ }
    return function () {
      channels = channels.filter(function (c) { return c !== cb; });
    };
  }

  function notifyChange() {
    channels.forEach(function (cb) {
      try { cb(); } catch (e) { /* ignore */ }
    });
    // storage 이벤트는 자동 발생하지 않으므로 수동 발생
    try {
      var ev = global.document ? new Event("nyekora-proposal-inbox") : null;
      if (ev) global.dispatchEvent(ev);
    } catch (e) { /* ignore */ }
  }

  function clear() {
    saveRaw({ v: 1, items: [] });
    notifyChange();
  }

  var api = {
    KEY: KEY,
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
