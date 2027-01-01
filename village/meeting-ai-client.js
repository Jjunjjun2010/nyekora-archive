/*
  니에코라 마을 - 회의 AI 클라이언트 (meeting-ai-client.js)

  - 브라우저에서 Supabase Edge Function(meeting-ai)을 호출하는 얇은 래퍼다.
  - 서버 측 AI API 키는 절대 브라우저에 두지 않는다.
    여기서는 공개용 anon/publishable 키와 로그인 세션 토큰만 사용한다.
  - 로그인 세션이 없으면 호출하지 않고 not_authenticated 오류를 돌려준다.
  - opinion(NPC 의견)과 synthesis(유력 제안 종합)을 노출한다.
    종합은 호출 시 정확히 한 번만 요청하며, 재시도는 호출부가 결정한다.

  사용 예:
    NyekoraMeetingAI.ping().then(console.log)
    NyekoraMeetingAI.complete({ messages: [{ role: "user", content: "..." }] })
    NyekoraMeetingAI.test().then(console.log)   // 콘솔 진단용
*/
(function (global) {
  "use strict";

  var VERSION = "ai-infra-v1";
  var FUNCTION_NAME = "meeting-ai";
  var DEFAULT_TIMEOUT_MS = 40000;
  var clientCache = null;

  function cfg() {
    return global.NYEKORA_CLOUD || {};
  }

  function hasCloudConfig() {
    var c = cfg();
    return !!(c.url && c.anonKey);
  }

  function hasSupabaseLib() {
    return !!(global.supabase && typeof global.supabase.createClient === "function");
  }

  function configured() {
    return hasCloudConfig() && hasSupabaseLib();
  }

  function saveMode() {
    return global.NyekoraSaveMode || null;
  }

  // L0: 회의 요청의 프롬프트/참고자료 길이를 상한으로 잘라 토큰을 절감한다.
  function compactBody(body) {
    var sm = saveMode();
    if (!sm || !body || typeof body !== "object") return body || {};
    var out = Object.assign({}, body);
    if (typeof out.memo === "string" && out.memo.length > 1200) {
      out.memo = out.memo.slice(0, 1200);
    }
    if (Array.isArray(out.lore) && out.lore.length > 6) {
      out.lore = out.lore.slice(0, 6);
    }
    if (Array.isArray(out.previous) && out.previous.length > 2) {
      out.previous = out.previous.slice(0, 2);
    }
    return out;
  }

  function endpoint() {
    var c = cfg();
    if (!c.url) return "";
    return String(c.url).replace(/\/+$/, "") + "/functions/v1/" + FUNCTION_NAME;
  }

  function getClient() {
    if (clientCache) return clientCache;
    if (!configured()) return null;
    try {
      clientCache = global.supabase.createClient(cfg().url, cfg().anonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
      });
    } catch (error) {
      clientCache = null;
    }
    return clientCache;
  }

  function makeError(message, code, status, type) {
    var err = new Error(message || "AI 호출에 실패했습니다.");
    err.code = code || "";
    err.status = status || 0;
    err.type = type || "";
    return err;
  }

  async function getSession() {
    var client = getClient();
    if (!client || !client.auth) return null;
    try {
      var result = await client.auth.getSession();
      return result && result.data ? result.data.session : null;
    } catch (error) {
      return null;
    }
  }

  async function callAI(body, options) {
    var opts = options || {};
    if (!configured()) {
      throw makeError("클라우드 AI 설정이 없습니다.", "not_configured", 0, "config");
    }

    var session = await getSession();
    if (!session || !session.access_token) {
      throw makeError("AI 회의를 사용하려면 로그인이 필요합니다.", "not_authenticated", 401, "unauthorized");
    }

    var controller = null;
    var timer = null;
    var fetchOptions = {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + session.access_token,
        "apikey": cfg().anonKey
      },
      body: JSON.stringify(compactBody(body))
    };

    if (typeof global.AbortController === "function") {
      controller = new global.AbortController();
      fetchOptions.signal = controller.signal;
      timer = global.setTimeout(function () {
        try { controller.abort(); } catch (error) { /* ignore */ }
      }, typeof opts.timeoutMs === "number" ? opts.timeoutMs : DEFAULT_TIMEOUT_MS);
    }

    var response;
    try {
      response = await global.fetch(endpoint(), fetchOptions);
    } catch (error) {
      if (timer && global.clearTimeout) global.clearTimeout(timer);
      var aborted = error && (error.name === "AbortError" || error.code === 20);
      throw makeError(
        aborted ? "AI 응답이 지연되고 있습니다." : "AI 서버에 연결하지 못했습니다.",
        aborted ? "timeout" : "network",
        0,
        aborted ? "timeout" : "upstream_error"
      );
    }
    if (timer && global.clearTimeout) global.clearTimeout(timer);

    var data = null;
    try {
      data = await response.json();
    } catch (error) {
      data = null;
    }

    if (!response.ok) {
      var message = data && data.error ? data.error : "AI 서버 오류 (" + response.status + ")";
      var err = makeError(message, "request_failed", response.status, data && data.type ? data.type : "");
      // 사용자에게 다음 조치를 안내할 수 있는 안전한 메타데이터만 전달한다.
      // (모델 원문 응답·프롬프트·키는 절대 포함하지 않는다)
      if (data && typeof data === "object") {
        err.reason = typeof data.reason === "string" ? data.reason : "";
        err.finishReason = typeof data.finish_reason === "string" ? data.finish_reason : "";
        err.repairAttempted = data.repair_attempted === true;
        err.retryable = data.type === "parse_error" ||
          data.type === "timeout" ||
          data.type === "rate_limit" ||
          data.type === "upstream_error" ||
          response.status >= 500;
        if (typeof data.retry_after === "number") err.retryAfter = data.retry_after;
      }
      throw err;
    }

    if (!data || data.ok === false) {
      throw makeError("AI 응답이 올바르지 않습니다.", "bad_response", response.status, "parse_error");
    }

    var sm = saveMode();
    if (sm && typeof sm.recordUsage === "function") {
      sm.recordUsage(sm.estimateTokens(fetchOptions.body) + sm.estimateTokens(data));
    }

    return data;
  }

  function ping(options) {
    return callAI({ action: "ping" }, options);
  }

  function complete(payload, options) {
    var body = Object.assign({}, payload || {});
    body.action = "complete";
    return callAI(body, options);
  }

  function request(payload, options) {
    return callAI(Object.assign({}, payload || {}), options);
  }

  function opinion(payload, options) {
    var body = Object.assign({}, payload || {});
    body.action = "opinion";
    return callAI(body, Object.assign({ timeoutMs: 60000 }, options || {}));
  }

  function synthesis(payload, options) {
    var body = Object.assign({}, payload || {});
    body.action = "synthesis";
    return callAI(body, Object.assign({ timeoutMs: 60000 }, options || {}));
  }

  /**
   * 콘솔/개발용 진단. 실제 AI 호출(ping)까지 수행하고 결과를 구조화해 돌려준다.
   */
  async function test() {
    var out = {
      version: VERSION,
      configured: configured(),
      authenticated: false,
      endpoint: endpoint(),
      ok: false,
      model: "",
      reply: "",
      latencyMs: 0,
      error: null,
      type: ""
    };

    if (!out.configured) {
      out.error = "클라우드 설정 또는 Supabase 라이브러리가 없습니다.";
      return out;
    }

    var session = await getSession();
    out.authenticated = !!(session && session.access_token);
    if (!out.authenticated) {
      out.error = "로그인이 필요합니다.";
      out.type = "unauthorized";
      return out;
    }

    var started = Date.now();
    try {
      var result = await ping();
      out.ok = true;
      out.model = result.model || "";
      out.reply = result.reply || "";
    } catch (error) {
      out.error = error && error.message ? error.message : String(error);
      out.type = error && error.type ? error.type : "";
      out.status = error && error.status ? error.status : 0;
    }
    out.latencyMs = Date.now() - started;
    return out;
  }

  var api = {
    VERSION: VERSION,
    FUNCTION_NAME: FUNCTION_NAME,
    configured: configured,
    endpoint: endpoint,
    getClient: getClient,
    getSession: getSession,
    ping: ping,
    complete: complete,
    request: request,
    opinion: opinion,
    synthesis: synthesis,
    test: test
  };

  global.NyekoraMeetingAI = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
