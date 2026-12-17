import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const clientPath = path.join(here, "..", "village", "meeting-ai-client.js");

function loadFresh() {
  delete require.cache[require.resolve(clientPath)];
  return require(clientPath);
}

function setConfig(overrides) {
  globalThis.NYEKORA_CLOUD = Object.assign({
    url: "https://example.supabase.co",
    anonKey: "anon-public-key"
  }, overrides || {});
}

function mockSupabase(session) {
  globalThis.supabase = {
    createClient() {
      return {
        auth: {
          async getSession() {
            return { data: { session: session || null } };
          }
        }
      };
    }
  };
}

function restoreGlobals() {
  delete globalThis.NYEKORA_CLOUD;
  delete globalThis.supabase;
}

test("client reports not configured without cloud config", () => {
  restoreGlobals();
  const ai = loadFresh();
  assert.equal(ai.configured(), false);
  assert.equal(ai.endpoint(), "");
});

test("ping sends authenticated request and returns AI payload", async () => {
  setConfig({ url: "https://example.supabase.co/" });
  mockSupabase({ access_token: "user-access-token" });

  let captured = null;
  globalThis.fetch = async (url, init) => {
    captured = { url, init };
    return {
      ok: true,
      status: 200,
      async json() {
        return { ok: true, action: "ping", model: "glm-5.3-flash", reply: "연결 확인 완료" };
      }
    };
  };

  const ai = loadFresh();
  const result = await ai.ping();

  assert.equal(result.reply, "연결 확인 완료");
  assert.equal(captured.url, "https://example.supabase.co/functions/v1/meeting-ai");
  assert.equal(captured.init.method, "POST");
  assert.equal(captured.init.headers.Authorization, "Bearer user-access-token");
  assert.equal(captured.init.headers.apikey, "anon-public-key");
  assert.equal(JSON.parse(captured.init.body).action, "ping");
  restoreGlobals();
});

test("ping without a login session rejects before calling the network", async () => {
  setConfig();
  mockSupabase(null);

  let called = false;
  globalThis.fetch = async () => {
    called = true;
    throw new Error("should not be called");
  };

  const ai = loadFresh();
  await assert.rejects(() => ai.ping(), (err) => {
    assert.equal(err.code, "not_authenticated");
    assert.equal(err.status, 401);
    return true;
  });
  assert.equal(called, false);
  restoreGlobals();
});

test("http errors are surfaced with status and type", async () => {
  setConfig();
  mockSupabase({ access_token: "t" });
  globalThis.fetch = async () => ({
    ok: false,
    status: 401,
    async json() {
      return { error: "로그인이 필요합니다.", type: "unauthorized" };
    }
  });

  const ai = loadFresh();
  await assert.rejects(() => ai.ping(), (err) => {
    assert.equal(err.status, 401);
    assert.equal(err.type, "unauthorized");
    assert.equal(err.message, "로그인이 필요합니다.");
    return true;
  });
  restoreGlobals();
});

test("complete always forces the complete action", async () => {
  setConfig();
  mockSupabase({ access_token: "t" });

  let body = null;
  globalThis.fetch = async (url, init) => {
    body = JSON.parse(init.body);
    return {
      ok: true,
      status: 200,
      async json() {
        return { ok: true, action: "complete", reply: "테스트 응답" };
      }
    };
  };

  const ai = loadFresh();
  const result = await ai.complete({
    action: "ping",
    messages: [{ role: "user", content: "안녕" }]
  });

  assert.equal(result.reply, "테스트 응답");
  assert.equal(body.action, "complete");
  assert.deepEqual(body.messages, [{ role: "user", content: "안녕" }]);
  restoreGlobals();
});

test("test() reports authentication and ping success", async () => {
  setConfig();
  mockSupabase({ access_token: "t" });
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    async json() {
      return { ok: true, model: "glm-5.3-flash", reply: "연결 확인 완료" };
    }
  });

  const ai = loadFresh();
  const report = await ai.test();
  assert.equal(report.configured, true);
  assert.equal(report.authenticated, true);
  assert.equal(report.ok, true);
  assert.equal(report.reply, "연결 확인 완료");
  restoreGlobals();
});

test("opinion always forces the opinion action", async () => {
  setConfig();
  mockSupabase({ access_token: "t" });

  let body = null;
  globalThis.fetch = async (url, init) => {
    body = JSON.parse(init.body);
    return {
      ok: true,
      status: 200,
      async json() {
        return { ok: true, action: "opinion", opinion: { npcId: "ruwata", stance: "찬성" } };
      }
    };
  };

  const ai = loadFresh();
  const result = await ai.opinion({
    action: "ping",
    topic: "무기",
    memo: "메모",
    npc: { id: "ruwata" }
  });

  assert.equal(result.opinion.npcId, "ruwata");
  assert.equal(body.action, "opinion");
  assert.equal(body.topic, "무기");
  restoreGlobals();
});

test("client source does not contain server-side API secrets", () => {
  const source = fs.readFileSync(clientPath, "utf8");
  assert.doesNotMatch(source, /OLLAMA_API_KEY/);
  assert.doesNotMatch(source, /ollama\.com/);
  assert.doesNotMatch(source, /Bearer\s+[A-Za-z0-9_-]{20,}/);
});

test("synthesis forces the synthesis action and returns Proposal metadata", async () => {
  setConfig();
  mockSupabase({ access_token: "t" });

  let captured = null;
  globalThis.fetch = async (url, init) => {
    captured = { url, init };
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          ok: true,
          action: "synthesis",
          status: "Proposal",
          official: false,
          model: "glm-5.3-flash",
          synthesis: { proposal: { title: "유력 제안", summary: "요약" } },
          repaired: false,
          latency_ms: 1200
        };
      }
    };
  };

  const ai = loadFresh();
  const result = await ai.synthesis({ action: "ping", topic: "주제", opinions: [] });

  const body = JSON.parse(captured.init.body);
  assert.equal(body.action, "synthesis"); // 위조된 action을 강제로 덮어쓴다
  assert.equal(body.topic, "주제");
  assert.equal(result.action, "synthesis");
  assert.equal(result.status, "Proposal");
  assert.equal(result.official, false);
  assert.equal(result.synthesis.proposal.title, "유력 제안");
  restoreGlobals();
});

test("parse errors expose safe retry metadata without leaking the raw reply", async () => {
  setConfig();
  mockSupabase({ access_token: "t" });
  globalThis.fetch = async () => ({
    ok: false,
    status: 502,
    async json() {
      return {
        error: "AI 종합 응답이 잘렸거나 형식이 맞지 않습니다. 다시 시도해 주세요.",
        type: "parse_error",
        status: 502,
        reason: "json_parse",
        finish_reason: "length",
        repair_attempted: true,
        raw_reply: "모델 원문 전체 (클라이언트로 오면 안 됨)"
      };
    }
  });

  const ai = loadFresh();
  await assert.rejects(() => ai.synthesis({ topic: "주제" }), (err) => {
    assert.equal(err.type, "parse_error");
    assert.equal(err.reason, "json_parse");
    assert.equal(err.finishReason, "length");
    assert.equal(err.repairAttempted, true);
    assert.equal(err.retryable, true);
    assert.doesNotMatch(JSON.stringify({ m: err.message }), /원문/);
    return true;
  });
  restoreGlobals();
});

test("bad requests are marked as not retryable", async () => {
  setConfig();
  mockSupabase({ access_token: "t" });
  globalThis.fetch = async () => ({
    ok: false,
    status: 400,
    async json() {
      return { error: "종합할 의견이 없습니다.", type: "bad_request", status: 400 };
    }
  });

  const ai = loadFresh();
  await assert.rejects(() => ai.synthesis({ topic: "주제" }), (err) => {
    assert.equal(err.retryable, false);
    return true;
  });
  restoreGlobals();
});
