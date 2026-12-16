/*
  니에코라 마을 - AI 회의 기록 저장소 (meeting-ai-store.js)

  - AI NPC 의견 회의 기록을 localStorage에 즉시 저장하고,
    로그인한 경우 기존 Supabase 연결(meeting-ai-client)을 재사용해
    public.meeting_ai_records 표에 동기화한다.
  - 의견이 하나 생성될 때마다 같은 회의 기록을 갱신한다.
  - 회의 결과는 항상 Proposal이며 official:false로만 저장한다.
    기록관 Canon/공식 설정 데이터는 읽지도 쓰지도 않는다.
  - Supabase 저장에 실패해도 로컬 사본은 유지하며, 다시 시도할 수 있다.
  - Node 테스트를 위해 createStore()에 storage/cloud를 주입할 수 있다.
*/
(function (global) {
  "use strict";

  var VERSION = "ai-meeting-store-v2";
  var KEY = "nyekora-village:ai-meetings:v1";
  var TABLE = "meeting_ai_records";
  var MAX_RECORDS = 30;
  var MAX_CLOUD_RECORDS = 30;
  var MAX_LORE_ITEMS = 20;
  var LORE_STATUSES = ["Canon", "Proposal", "Unknown", "Conflict"];

  function safeText(value) {
    return value == null ? "" : String(value);
  }

  function clone(value) {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (error) {
      return null;
    }
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function toIso(value) {
    if (!value) return "";
    var date = new Date(value);
    return isNaN(date.getTime()) ? "" : date.toISOString();
  }

  function timeValue(value) {
    var time = Date.parse(value);
    return isNaN(time) ? 0 : time;
  }

  function defaultMakeId() {
    return "ai-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  function getLocalStorage() {
    try {
      return global.localStorage || null;
    } catch (error) {
      return null;
    }
  }

  function normalizeNpc(npc) {
    if (!npc || typeof npc !== "object") return null;
    var id = safeText(npc.id).trim();
    if (!id) return null;
    return {
      id: id,
      name: safeText(npc.name).slice(0, 60),
      koName: safeText(npc.koName).slice(0, 60),
      displayName: safeText(npc.displayName).slice(0, 80),
      job: safeText(npc.job).slice(0, 100),
      lens: safeText(npc.lens).slice(0, 100),
      color: safeText(npc.color).slice(0, 30)
    };
  }

  function toTextArray(value, maxItems, maxChars) {
    var out = [];
    (Array.isArray(value) ? value : []).forEach(function (item) {
      var text = safeText(item).trim().slice(0, maxChars);
      if (text && out.length < maxItems) out.push(text);
    });
    return out;
  }

  function normalizeOpinion(opinion) {
    if (!opinion || typeof opinion !== "object") return null;
    return {
      npcId: safeText(opinion.npcId).slice(0, 60),
      stance: safeText(opinion.stance).slice(0, 20),
      opinion: safeText(opinion.opinion).slice(0, 4000),
      focusElement: safeText(opinion.focusElement).slice(0, 400),
      reasoning: safeText(opinion.reasoning).slice(0, 1200),
      questions: toTextArray(opinion.questions, 4, 300),
      sourceRefs: toTextArray(opinion.sourceRefs, 8, 80),
      uncertainties: toTextArray(opinion.uncertainties, 4, 300)
    };
  }

  function normalizeErrors(errors) {
    var out = {};
    if (!errors || typeof errors !== "object") return out;
    Object.keys(errors).forEach(function (id) {
      var error = errors[id];
      if (!error) return;
      if (typeof error === "string") {
        out[id] = { message: error.slice(0, 300), code: "", status: 0 };
        return;
      }
      out[id] = {
        message: safeText(error.message || error.error).slice(0, 300),
        code: safeText(error.code).slice(0, 60),
        status: typeof error.status === "number" ? error.status : 0
      };
    });
    return out;
  }

  function normalizeNpcList(list) {
    var seen = {};
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (npc) {
      var safe = normalizeNpc(npc);
      if (!safe || seen[safe.id] || out.length >= 20) return;
      seen[safe.id] = true;
      out.push(safe);
    });
    return out;
  }

  function normalizeLoreEntry(entry) {
    if (!entry || typeof entry !== "object") return null;
    var id = safeText(entry.id).trim().slice(0, 80);
    if (!id) return null;
    var status = safeText(entry.s).slice(0, 20);
    if (LORE_STATUSES.indexOf(status) === -1) status = "Unknown";
    return {
      id: id,
      t: safeText(entry.t).slice(0, 200),
      c: safeText(entry.c).slice(0, 40),
      cName: safeText(entry.cName || entry.categoryName).slice(0, 60),
      s: status,
      claim: safeText(entry.claim).slice(0, 600),
      reason: safeText(entry.reason).slice(0, 300)
    };
  }

  function normalizeLoreList(list, maxItems) {
    var limit = typeof maxItems === "number" ? maxItems : MAX_LORE_ITEMS;
    var seen = {};
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (item) {
      var safe = normalizeLoreEntry(item);
      if (!safe || seen[safe.id] || out.length >= limit) return;
      seen[safe.id] = true;
      out.push(safe);
    });
    return out;
  }

  function normalizeLoreUsage(raw, validIds) {
    var out = {};
    if (!raw || typeof raw !== "object") return out;
    Object.keys(raw).forEach(function (id) {
      if (validIds && !validIds[id]) return;
      var npcs = toTextArray(raw[id], 20, 40);
      if (npcs.length) out[id] = npcs;
    });
    return out;
  }

  function normalizeSearchResult(value, foundCount) {
    var text = safeText(value);
    if (text === "found" || text === "insufficient" || text === "none") return text;
    return foundCount > 0 ? "found" : "none";
  }

  function computeLoreUsage(lore, opinions) {
    var valid = {};
    (Array.isArray(lore) ? lore : []).forEach(function (item) {
      if (item && item.id) valid[item.id] = true;
    });
    var out = {};
    Object.keys(opinions || {}).forEach(function (npcId) {
      var refs = opinions[npcId] && opinions[npcId].sourceRefs;
      (Array.isArray(refs) ? refs : []).forEach(function (id) {
        if (!valid[id]) return;
        if (!out[id]) out[id] = [];
        if (out[id].indexOf(npcId) === -1) out[id].push(npcId);
      });
    });
    return out;
  }

  function deriveGeneration(record, statuses, opinions, errors) {
    var order = (record.order && record.order.length ? record.order : record.npcs.map(function (npc) {
      return npc.id;
    })).slice();
    var total = order.length;
    var done = 0;
    var failed = 0;
    var running = "";
    order.forEach(function (id) {
      if (statuses[id] === "done" || opinions[id]) done += 1;
      else if (statuses[id] === "error" || errors[id]) failed += 1;
      else if (statuses[id] === "running") running = id;
    });
    return { total: total, done: done, failed: failed, running: running };
  }

  /**
   * 저장/불러오기 공통 회의 기록 형식. 항상 Proposal이며 official:false다.
   */
  function normalizeRecord(raw) {
    if (!raw || typeof raw !== "object") return null;
    var id = safeText(raw.id).trim();
    var topic = safeText(raw.topic).trim().slice(0, 200);
    if (!id || !topic) return null;

    var record = clone(raw) || {};
    record.id = id;
    record.kind = "ai-opinion";
    record.schemaVersion = 1;
    record.status = "Proposal";
    record.official = false;
    record.topic = topic;
    record.memo = safeText(raw.memo).slice(0, 12000);
    record.createdAt = toIso(raw.createdAt) || nowIso();
    record.updatedAt = toIso(raw.updatedAt) || record.createdAt;

    record.npcs = normalizeNpcList(raw.npcs);
    var order = [];
    (Array.isArray(raw.order) ? raw.order : []).forEach(function (idValue) {
      var npcId = safeText(idValue).trim();
      if (npcId && order.indexOf(npcId) === -1 && order.length < 20) order.push(npcId);
    });
    record.npcs.forEach(function (npc) {
      if (order.indexOf(npc.id) === -1 && order.length < 20) order.push(npc.id);
    });
    record.order = order;
    var allowed = {};
    order.forEach(function (npcId) { allowed[npcId] = true; });

    record.opinions = {};
    if (raw.opinions && typeof raw.opinions === "object") {
      Object.keys(raw.opinions).forEach(function (npcId) {
        if (!allowed[npcId]) return;
        var opinion = normalizeOpinion(raw.opinions[npcId]);
        if (opinion) record.opinions[npcId] = opinion;
      });
    }

    record.statuses = {};
    var sourceStatuses = raw.statuses && typeof raw.statuses === "object" ? raw.statuses : {};
    record.order.forEach(function (npcId) {
      var status = sourceStatuses[npcId];
      if (status !== "done" && status !== "error" && status !== "running") status = "pending";
      if (record.opinions[npcId]) status = "done";
      record.statuses[npcId] = status;
    });

    record.errors = normalizeErrors(raw.errors);
    record.order.forEach(function (npcId) {
      if (record.errors[npcId] && !record.opinions[npcId]) record.statuses[npcId] = "error";
    });

    var sourceGeneration = raw.generation && typeof raw.generation === "object" ? raw.generation : {};
    var derived = deriveGeneration(record, record.statuses, record.opinions, record.errors);
    var state = safeText(sourceGeneration.state);
    if (state !== "draft" && state !== "running" && state !== "partial" && state !== "complete") {
      state = derived.done + derived.failed >= derived.total && derived.total > 0
        ? (derived.failed ? "partial" : "complete")
        : (derived.done || derived.failed ? "partial" : "draft");
    }
    if (state !== "running") {
      record.order.forEach(function (npcId) {
        if (record.statuses[npcId] === "running") record.statuses[npcId] = "pending";
      });
    }
    record.generation = {
      state: state,
      total: derived.total,
      done: derived.done,
      failed: derived.failed,
      currentNpcId: state === "running" ? safeText(sourceGeneration.currentNpcId) : "",
      startedAt: toIso(sourceGeneration.startedAt) || "",
      completedAt: toIso(sourceGeneration.completedAt) || ""
    };

    record.cloudVersion = typeof raw.cloudVersion === "number" && isFinite(raw.cloudVersion)
      ? Math.max(0, Math.floor(raw.cloudVersion))
      : 0;
    record.cloudSyncedAt = toIso(raw.cloudSyncedAt) || "";
    record.cloudDirty = raw.cloudDirty === undefined ? !record.cloudSyncedAt : !!raw.cloudDirty;
    record.note = safeText(raw.note).slice(0, 500);
    record.importedFromDom = !!raw.importedFromDom;

    record.lore = normalizeLoreList(raw.lore, MAX_LORE_ITEMS);
    var loreIds = {};
    record.lore.forEach(function (item) { loreIds[item.id] = true; });
    record.loreUsage = normalizeLoreUsage(raw.loreUsage, loreIds);
    record.searchResult = normalizeSearchResult(raw.searchResult, record.lore.length);

    return record;
  }

  function createRecord(options) {
    var opts = options || {};
    var now = typeof opts.now === "function" ? opts.now() : nowIso();
    var npcs = normalizeNpcList(opts.npcs);
    var record = {
      id: safeText(opts.id) || defaultMakeId(),
      kind: "ai-opinion",
      schemaVersion: 1,
      status: "Proposal",
      official: false,
      topic: safeText(opts.topic).trim().slice(0, 200),
      memo: safeText(opts.memo).slice(0, 12000),
      createdAt: now,
      updatedAt: now,
      npcs: npcs,
      order: npcs.map(function (npc) { return npc.id; }),
      statuses: {},
      opinions: {},
      errors: {},
      generation: {
        state: "draft",
        total: npcs.length,
        done: 0,
        failed: 0,
        currentNpcId: "",
        startedAt: "",
        completedAt: ""
      },
      cloudVersion: 0,
      cloudSyncedAt: "",
      cloudDirty: true,
      note: "",
      importedFromDom: false,
      lore: normalizeLoreList(opts.lore, MAX_LORE_ITEMS),
      loreUsage: {},
      searchResult: normalizeSearchResult(opts.searchResult, Array.isArray(opts.lore) ? opts.lore.length : 0)
    };
    npcs.forEach(function (npc) {
      record.statuses[npc.id] = "pending";
    });
    return normalizeRecord(record);
  }

  /**
   * 실행 중인 runner 상태를 기존 회의 기록에 반영한다. (ID/생성일 유지)
   */
  function applyRunnerState(record, snapshot, options) {
    var opts = options || {};
    var now = typeof opts.now === "function" ? opts.now() : nowIso();
    var base = normalizeRecord(record);
    if (!base || !snapshot || !Array.isArray(snapshot.npcs)) return base;

    var npcs = normalizeNpcList(snapshot.npcs);
    var order = npcs.map(function (npc) { return npc.id; });
    var statuses = {};
    var runningId = "";
    order.forEach(function (npcId) {
      var value = snapshot.statuses ? snapshot.statuses[npcId] : "pending";
      if (value !== "done" && value !== "error" && value !== "running") value = "pending";
      if (snapshot.opinions && snapshot.opinions[npcId]) value = "done";
      else if (snapshot.errors && snapshot.errors[npcId]) value = "error";
      if (value === "running") runningId = npcId;
      statuses[npcId] = value;
    });

    var next = clone(base) || base;
    next.topic = safeText(snapshot.topic).trim().slice(0, 200) || base.topic;
    next.memo = safeText(snapshot.memo).slice(0, 12000);
    next.npcs = npcs;
    next.order = order;
    next.statuses = statuses;
    next.opinions = {};
    if (snapshot.opinions && typeof snapshot.opinions === "object") {
      Object.keys(snapshot.opinions).forEach(function (npcId) {
        var opinion = normalizeOpinion(snapshot.opinions[npcId]);
        if (opinion) next.opinions[npcId] = opinion;
      });
    }
    next.errors = normalizeErrors(snapshot.errors);

    next.lore = Array.isArray(snapshot.lore)
      ? normalizeLoreList(snapshot.lore, MAX_LORE_ITEMS)
      : (base.lore || []);
    next.loreUsage = computeLoreUsage(next.lore, next.opinions);
    next.searchResult = normalizeSearchResult(
      snapshot.searchResult !== undefined ? snapshot.searchResult : base.searchResult,
      next.lore.length
    );

    var counts = deriveGeneration(next, statuses, next.opinions, next.errors);
    var finished = !snapshot.running && counts.done + counts.failed >= counts.total;
    var state = snapshot.running
      ? "running"
      : (finished
        ? (counts.failed ? "partial" : "complete")
        : ((counts.done || counts.failed) ? "partial" : "draft"));
    next.generation = {
      state: state,
      total: counts.total,
      done: counts.done,
      failed: counts.failed,
      currentNpcId: runningId,
      startedAt: base.generation.startedAt || (counts.done || counts.failed || runningId ? now : ""),
      completedAt: finished ? (base.generation.completedAt || now) : ""
    };
    next.updatedAt = now;
    next.cloudDirty = true;
    return normalizeRecord(next);
  }

  function createStore(options) {
    var opts = options || {};
    var storage = opts.storage !== undefined ? opts.storage : getLocalStorage();
    var cloud = opts.cloud || null;
    var now = typeof opts.now === "function" ? opts.now : nowIso;
    var makeId = typeof opts.makeId === "function" ? opts.makeId : defaultMakeId;
    var limit = typeof opts.limit === "number" ? opts.limit : MAX_RECORDS;

    var memory = {};
    var statuses = {};
    var listeners = [];
    var chains = {};
    var seqs = {};
    var initialized = false;
    var globalStatus = { state: "idle", message: "", at: "" };

    function emit() {
      var snapshot = api.snapshot();
      listeners.forEach(function (listener) {
        try {
          listener(snapshot);
        } catch (error) {
          // 개별 리스너 오류는 저장 흐름을 막지 않는다.
        }
      });
    }

    function setGlobal(state, message) {
      globalStatus = { state: state, message: message || "", at: now() };
      emit();
    }

    function setStatus(id, state, message, extra) {
      statuses[id] = Object.assign({
        state: state,
        message: message || "",
        at: now()
      }, extra || {});
      emit();
    }

    function readStore() {
      if (!storage) {
        return { ok: false, error: "브라우저 저장소를 사용할 수 없습니다.", records: {}, updatedAt: "" };
      }
      var raw;
      try {
        raw = storage.getItem(KEY);
      } catch (error) {
        return { ok: false, error: "저장된 AI 회의 기록을 읽지 못했습니다.", records: {}, updatedAt: "" };
      }
      if (!raw) return { ok: true, error: "", records: {}, updatedAt: "" };
      try {
        var parsed = JSON.parse(raw);
        return {
          ok: true,
          error: "",
          records: parsed && parsed.records && typeof parsed.records === "object" ? parsed.records : {},
          updatedAt: safeText(parsed && parsed.updatedAt)
        };
      } catch (error) {
        try {
          if (!storage.getItem(KEY + ":corrupt")) storage.setItem(KEY + ":corrupt", raw);
        } catch (ignore) {
          // 원문 보존 실패는 무시한다.
        }
        return { ok: false, error: "저장된 AI 회의 기록 형식이 올바르지 않아 원문을 보존했습니다.", records: {}, updatedAt: "" };
      }
    }

    function allRecords() {
      var source = readStore();
      var records = {};
      Object.keys(memory).forEach(function (id) { records[id] = memory[id]; });
      Object.keys(source.records).forEach(function (id) {
        var normalized = normalizeRecord(source.records[id]);
        if (normalized) records[id] = normalized;
      });
      return { ok: source.ok, error: source.error, records: records };
    }

    function writeAll(records) {
      if (!storage) return { ok: false, error: "브라우저 저장소를 사용할 수 없습니다." };
      var list = Object.keys(records).map(function (id) { return records[id]; }).filter(Boolean);
      list.sort(function (a, b) {
        return timeValue(b.updatedAt) - timeValue(a.updatedAt);
      });
      var trimmed = {};
      list.slice(0, limit).forEach(function (record) { trimmed[record.id] = record; });
      try {
        storage.setItem(KEY, JSON.stringify({
          version: 1,
          records: trimmed,
          updatedAt: now()
        }));
        return { ok: true, error: "" };
      } catch (error) {
        return { ok: false, error: "회의 기록 저장 공간이 부족합니다." };
      }
    }

    function saveLocal(record, options) {
      var optsLocal = options || {};
      var normalized = normalizeRecord(record);
      if (!normalized) {
        return { ok: false, record: null, error: "저장할 회의 기록이 올바르지 않습니다." };
      }
      if (optsLocal.touch !== false) normalized.updatedAt = now();
      memory[normalized.id] = normalized;
      var current = allRecords();
      current.records[normalized.id] = normalized;
      var written = writeAll(current.records);
      if (!written.ok) {
        setStatus(normalized.id, "error", "로컬 저장 실패: " + written.error);
      }
      return { ok: written.ok, record: normalized, error: written.error };
    }

    function list() {
      var all = allRecords();
      return Object.keys(all.records).map(function (id) {
        return all.records[id];
      }).filter(Boolean).sort(function (a, b) {
        return timeValue(b.updatedAt) - timeValue(a.updatedAt);
      });
    }

    function get(id) {
      var all = allRecords();
      return all.records[id] || null;
    }

    function removeLocal(id) {
      var target = safeText(id).trim();
      if (!target) return { ok: false, error: "삭제할 회의 기록 id가 없습니다." };
      var current = allRecords();
      if (!current.records[target]) return { ok: false, error: "회의 기록을 찾지 못했습니다." };

      delete memory[target];
      delete current.records[target];
      delete statuses[target];

      var written = writeAll(current.records);
      return { ok: written.ok, error: written.error || "" };
    }

    /**
     * 회의록 삭제. 로컬을 먼저 지우고, 로그인 상태면 클라우드 사본도 지운다.
     * (클라우드 사본이 남으면 pull() 때 되살아나므로 함께 지워야 한다.)
     */
    async function remove(id, options) {
      var optsRemove = options || {};
      var target = safeText(id).trim();
      var record = target ? get(target) : null;
      if (!record) {
        return { ok: false, localOk: false, cloudOk: false, state: "error", error: "회의 기록을 찾지 못했습니다." };
      }

      var local = removeLocal(target);
      if (!local.ok) {
        return { ok: false, localOk: false, cloudOk: false, state: "error", error: local.error };
      }

      if (optsRemove.cloud === false || !cloud) {
        return { ok: true, localOk: true, cloudOk: false, state: "local", error: "" };
      }

      var result;
      try {
        if (typeof cloud.remove !== "function") {
          result = { ok: false, code: "no_cloud", error: "클라우드 삭제를 지원하지 않습니다." };
        } else {
          result = await cloud.remove(target);
        }
      } catch (error) {
        result = { ok: false, error: error && error.message ? error.message : String(error) };
      }

      if (result && result.ok) {
        setStatus(target, "deleted", "로컬 + 클라우드에서 삭제됨");
        return { ok: true, localOk: true, cloudOk: true, state: "deleted", error: "" };
      }

      var kind = classifyError(result || {});
      var message;
      if (kind === "not_authenticated") {
        message = "로컬에서만 삭제했습니다. 로그인하면 클라우드 사본도 지워집니다.";
      } else if (kind === "missing_table") {
        message = "로컬에서만 삭제했습니다. 클라우드 회의록 표가 없습니다.";
      } else {
        message = "로컬에서는 삭제했지만 클라우드 삭제에 실패했습니다. 다시 시도해 주세요.";
      }
      setStatus(target, kind === "not_authenticated" ? "local" : "error", message);
      return { ok: true, localOk: true, cloudOk: false, state: kind, error: message };
    }

    /**
     * 회의록 제목(topic) 변경. 기록관 Canon/공식 데이터는 건드리지 않는다.
     */
    async function rename(id, title, options) {
      var optsRename = options || {};
      var target = safeText(id).trim();
      var record = target ? get(target) : null;
      if (!record) {
        return { ok: false, state: "error", error: "회의 기록을 찾지 못했습니다.", record: null };
      }

      var next = safeText(title).replace(/\s+/g, " ").trim().slice(0, 200);
      if (!next) {
        return { ok: false, state: "error", error: "새 제목을 입력해 주세요.", record: record };
      }
      if (next === record.topic) {
        return { ok: true, state: "same", error: "", record: record };
      }

      var updated = clone(record) || record;
      if (!updated.previousTopic) updated.previousTopic = record.topic;
      updated.topic = next;
      updated.renamedAt = now();

      return save(updated, {
        reason: optsRename.reason || "rename",
        touch: optsRename.touch,
        cloud: optsRename.cloud
      });
    }

    async function pushCloud(record) {
      if (!cloud) return { ok: false, code: "no_cloud" };
      if (typeof cloud.available === "function") {
        var available = false;
        try {
          available = await cloud.available();
        } catch (error) {
          available = false;
        }
        if (!available) return { ok: false, code: "not_authenticated" };
      }
      var id = record.id;
      var seq = (seqs[id] || 0) + 1;
      seqs[id] = seq;
      var snapshot = clone(record);
      var previous = chains[id] || Promise.resolve();
      var task = previous.then(function () {
        return cloud.save(snapshot);
      }, function () {
        return cloud.save(snapshot);
      });
      chains[id] = task.then(function () {}, function () {});
      var result;
      try {
        result = await task;
      } catch (error) {
        result = { ok: false, error: error && error.message ? error.message : String(error) };
      }
      result.stale = seq !== seqs[id];
      return result;
    }

    function classifyError(result) {
      var code = safeText(result && result.code);
      var message = safeText(result && result.error);
      if (result && result.code === "not_authenticated") return "not_authenticated";
      if (code === "42P01" || code === "PGRST205" || /could not find the table|relation .* does not exist/i.test(message)) {
        return "missing_table";
      }
      if (code === "401" || code === "403" || /jwt|not authenticated/i.test(message)) return "not_authenticated";
      if (code === "42501" || /row-level security|permission denied/i.test(message)) return "forbidden";
      return "error";
    }

    function applyCloudSuccess(record, result) {
      var next = clone(record) || record;
      next.cloudVersion = typeof result.version === "number" ? result.version : (next.cloudVersion || 0) + 1;
      next.cloudSyncedAt = now();
      next.cloudDirty = false;
      var saved = saveLocal(next, { touch: false });
      setStatus(next.id, "synced", "로컬 + 클라우드에 저장됨");
      return saved.record || next;
    }

    function applyCloudFailure(record, result) {
      var kind = classifyError(result);
      var next = clone(record) || record;
      next.cloudDirty = true;
      saveLocal(next, { touch: false });

      var message;
      if (kind === "not_authenticated") {
        message = "로컬에 저장됨 · 로그인하면 클라우드에 동기화됩니다.";
        setStatus(next.id, "local", message);
      } else if (kind === "missing_table") {
        message = "클라우드 회의록 표가 없어 로컬에만 저장했습니다.";
        setStatus(next.id, "missing", message);
      } else if (kind === "forbidden") {
        message = "클라우드 저장 권한이 없습니다. 로컬 사본은 유지됩니다.";
        setStatus(next.id, "error", message);
      } else {
        message = "클라우드 저장 실패: " + (safeText(result && result.error) || "알 수 없는 오류");
        setStatus(next.id, "error", message);
      }
      return { state: kind, message: message, record: next, error: result && result.error ? result.error : "" };
    }

    async function save(record, options) {
      var optsSave = options || {};
      var normalized = normalizeRecord(record);
      if (!normalized) {
        return { ok: false, localOk: false, cloudOk: false, state: "error", error: "저장할 회의 기록이 올바르지 않습니다.", record: null };
      }

      var local = saveLocal(normalized, { touch: optsSave.touch !== false });
      var saved = local.record || normalized;

      if (optsSave.cloud === false || !cloud) {
        if (local.ok) setStatus(saved.id, "local", "로컬에 저장됨");
        return { ok: local.ok, localOk: local.ok, cloudOk: false, state: "local", error: local.error || "", record: saved };
      }

      setStatus(saved.id, "saving", "저장 중…");
      var result = await pushCloud(saved);
      if (result.stale) {
        return { ok: true, localOk: true, cloudOk: !!result.ok, state: "saving", error: "", record: saved };
      }
      if (result.ok) {
        var synced = applyCloudSuccess(saved, result);
        if (!local.ok) {
          setStatus(saved.id, "error", "클라우드에는 저장됐지만 로컬 저장에 실패했습니다.");
          return {
            ok: true, localOk: false, cloudOk: true, state: "error",
            error: local.error || "로컬 저장에 실패했습니다.", record: synced
          };
        }
        return { ok: true, localOk: true, cloudOk: true, state: "synced", error: "", record: synced };
      }
      var failed = applyCloudFailure(saved, result);
      if (failed.state === "not_authenticated") {
        return { ok: true, localOk: true, cloudOk: false, state: "local", error: "", record: failed.record };
      }
      return { ok: true, localOk: true, cloudOk: false, state: failed.state, error: failed.error, record: failed.record };
    }

    async function sync(id) {
      var record = get(id);
      if (!record) {
        return { ok: false, state: "error", error: "회의 기록을 찾지 못했습니다." };
      }
      setStatus(id, "saving", "클라우드에 저장 중…");
      var result = await pushCloud(record);
      if (result.ok) {
        applyCloudSuccess(record, result);
        return { ok: true, state: "synced", error: "" };
      }
      var failed = applyCloudFailure(record, result);
      return { ok: false, state: failed.state, error: failed.error || failed.message };
    }

    async function pull() {
      if (!cloud) {
        setGlobal("local", "로컬 전용 모드입니다.");
        return { ok: false, code: "no_cloud", count: 0 };
      }
      var available = false;
      try {
        available = typeof cloud.available === "function" ? await cloud.available() : true;
      } catch (error) {
        available = false;
      }
      if (!available) {
        setGlobal("local", "로그인하면 클라우드 회의록을 불러옵니다.");
        return { ok: false, code: "not_authenticated", count: 0 };
      }
      setGlobal("pulling", "클라우드 회의록을 불러오는 중…");
      var result;
      try {
        result = await cloud.list();
      } catch (error) {
        result = { ok: false, error: error && error.message ? error.message : String(error) };
      }
      if (!result || !result.ok) {
        var kind = classifyError(result || {});
        setGlobal(kind === "missing_table" ? "missing" : "error",
          kind === "missing_table"
            ? "클라우드 회의록 표가 아직 없습니다. 로컬 기록만 표시합니다."
            : "클라우드 회의록을 불러오지 못했습니다.");
        return { ok: false, code: kind, error: result && result.error ? result.error : "" };
      }

      var merged = 0;
      (result.records || []).forEach(function (remote) {
        var normalized = normalizeRecord(remote);
        if (!normalized) return;
        var local = get(normalized.id);
        if (!local || timeValue(normalized.updatedAt) > timeValue(local.updatedAt)) {
          normalized.cloudSyncedAt = normalized.cloudSyncedAt || now();
          normalized.cloudDirty = false;
          saveLocal(normalized, { touch: false });
          merged += 1;
        }
      });
      setGlobal("idle", merged ? merged + "개의 회의록을 불러왔습니다." : "불러온 회의록이 없습니다.");
      return { ok: true, count: merged };
    }

    async function syncAll() {
      var pending = list().filter(function (record) {
        return record.cloudDirty || !record.cloudSyncedAt;
      }).slice(0, 20);
      var synced = 0;
      for (var i = 0; i < pending.length; i += 1) {
        var result = await sync(pending[i].id);
        if (result.ok) synced += 1;
      }
      return { ok: true, synced: synced, total: pending.length };
    }

    function init() {
      if (initialized) return;
      initialized = true;
      if (cloud && typeof cloud.subscribeAuth === "function") {
        try {
          cloud.subscribeAuth(function () {
            pull().then(function () { return syncAll(); });
          });
        } catch (error) {
          // 인증 구독 실패는 로컬 저장을 막지 않는다.
        }
      }
      if (global.addEventListener) {
        global.addEventListener("online", function () {
          pull().then(function () { return syncAll(); });
        });
      }
    }

    function snapshot() {
      return {
        statuses: clone(statuses) || {},
        global: clone(globalStatus) || { state: "idle", message: "", at: "" }
      };
    }

    function onStatus(listener) {
      if (typeof listener !== "function") return function () {};
      listeners.push(listener);
      return function () {
        listeners = listeners.filter(function (item) { return item !== listener; });
      };
    }

    var api = {
      KEY: KEY,
      TABLE: TABLE,
      createRecord: function (optionsRecord) {
        var record = createRecord(Object.assign({ now: now, makeId: makeId }, optionsRecord || {}));
        return record;
      },
      applyRunnerState: applyRunnerState,
      save: save,
      saveLocal: saveLocal,
      remove: remove,
      rename: rename,
      sync: sync,
      syncAll: syncAll,
      pull: pull,
      list: list,
      get: get,
      init: init,
      statusOf: function (id) { return statuses[id] || null; },
      snapshot: snapshot,
      onStatus: onStatus
    };
    return api;
  }

  /**
   * Supabase 어댑터: 이미 만들어진 meeting-ai 클라이언트와 로그인 세션을 재사용한다.
   */
  function createSupabaseCloud() {
    function ai() {
      return global.NyekoraMeetingAI || null;
    }

    function client() {
      var api = ai();
      if (!api || typeof api.getClient !== "function") return null;
      try {
        return api.getClient();
      } catch (error) {
        return null;
      }
    }

    async function session() {
      var api = ai();
      if (!api || typeof api.configured === "function" && !api.configured()) return null;
      if (typeof api.getSession !== "function") return null;
      try {
        var current = await api.getSession();
        return current && current.access_token && current.user ? current : null;
      } catch (error) {
        return null;
      }
    }

    return {
      name: "Supabase",
      available: async function () {
        return !!(client() && await session());
      },
      save: async function (record) {
        var sb = client();
        var current = await session();
        if (!sb || !current) return { ok: false, code: "not_authenticated", error: "로그인이 필요합니다." };
        var version = (record.cloudVersion || 0) + 1;
        // 로컬 동기화 전용 필드는 클라우드 데이터에 남기지 않는다.
        var payload = clone(record) || {};
        delete payload.cloudDirty;
        delete payload.cloudSyncedAt;
        delete payload.cloudVersion;
        var result = await sb.from(TABLE).upsert({
          owner_id: current.user.id,
          meeting_id: record.id,
          data: payload,
          status: record.generation && record.generation.state ? record.generation.state : "draft",
          version: version,
          updated_at: record.updatedAt
        }, { onConflict: "owner_id,meeting_id" });
        if (result.error) {
          return {
            ok: false,
            code: safeText(result.error.code),
            status: result.status || 0,
            error: safeText(result.error.message)
          };
        }
        return { ok: true, version: version };
      },
      remove: async function (meetingId) {
        var sb = client();
        var current = await session();
        if (!sb || !current) return { ok: false, code: "not_authenticated", error: "로그인이 필요합니다." };
        var result = await sb.from(TABLE)
          .delete()
          .eq("owner_id", current.user.id)
          .eq("meeting_id", safeText(meetingId));
        if (result.error) {
          return {
            ok: false,
            code: safeText(result.error.code),
            status: result.status || 0,
            error: safeText(result.error.message)
          };
        }
        return { ok: true };
      },
      list: async function () {
        var sb = client();
        var current = await session();
        if (!sb || !current) return { ok: false, code: "not_authenticated", error: "로그인이 필요합니다." };
        var result = await sb.from(TABLE)
          .select("meeting_id,data,status,version,updated_at")
          .order("updated_at", { ascending: false })
          .limit(MAX_CLOUD_RECORDS);
        if (result.error) {
          return {
            ok: false,
            code: safeText(result.error.code),
            status: result.status || 0,
            error: safeText(result.error.message)
          };
        }
        var records = (result.data || []).map(function (row) {
          return row && row.data ? row.data : null;
        }).filter(Boolean);
        return { ok: true, records: records };
      },
      subscribeAuth: function (callback) {
        var sb = client();
        if (!sb || !sb.auth || typeof sb.auth.onAuthStateChange !== "function") return;
        sb.auth.onAuthStateChange(function () {
          callback();
        });
      }
    };
  }

  var defaultStore = createStore({ cloud: createSupabaseCloud() });
  var api = {
    VERSION: VERSION,
    KEY: KEY,
    TABLE: TABLE,
    createRecord: createRecord,
    applyRunnerState: applyRunnerState,
    normalizeRecord: normalizeRecord,
    createStore: createStore,
    createSupabaseCloud: createSupabaseCloud,
    init: defaultStore.init,
    save: defaultStore.save,
    saveLocal: defaultStore.saveLocal,
    remove: defaultStore.remove,
    rename: defaultStore.rename,
    sync: defaultStore.sync,
    syncAll: defaultStore.syncAll,
    pull: defaultStore.pull,
    list: defaultStore.list,
    get: defaultStore.get,
    statusOf: defaultStore.statusOf,
    snapshot: defaultStore.snapshot,
    onStatus: defaultStore.onStatus
  };

  global.NyekoraMeetingAIStore = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
