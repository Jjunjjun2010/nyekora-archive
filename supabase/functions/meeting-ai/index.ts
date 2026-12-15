/*
  니에코라 마을 - NPC 회의 AI 호출용 Edge Function (meeting-ai)

  목적(1단계: AI 연결 인프라):
  - 브라우저(GitHub Pages) → 이 함수 → Ollama Cloud(GLM-5.3-Flash)
  - 기존 Ruwata 대화(chat)와 같은 제공자/엔드포인트/모델/시크릿을 공유한다.
  - 이번 단계에서는 연결 확인(ping)과 범용 완성(complete)만 제공한다.
    NPC별 의견·토론·사용자 반응·보고서 생성은 이후 단계에서 action으로 확장한다.

  보안:
  - OLLAMA_API_KEY는 이 함수의 시크릿에만 존재한다. 브라우저로 전달되지 않는다.
  - 로그인한 사용자의 Supabase 액세스 토큰(Authorization: Bearer)을 검증해
    인증되지 않은 호출을 차단한다. (anon 키만으로는 통과 불가)
  - 사용자별 분당 요청 수, 메시지 길이/개수, 출력 토큰을 제한한다.

  시크릿:
    OLLAMA_API_KEY  (필수) Ollama Cloud API 키
    OLLAMA_MODEL    (선택) 기본값 glm-5.3-flash
    ALLOWED_ORIGIN  (선택) 허용할 Origin. 기본값 "*"
    SUPABASE_URL / SUPABASE_ANON_KEY 는 Edge Function 런타임이 자동 제공한다.
*/

import { chatCompletion, OllamaError } from "../_shared/ollama.ts";

const ALLOWED_ORIGIN = Deno.env.get("ALLOWED_ORIGIN") || "*";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "";
const OLLAMA_MODEL = Deno.env.get("OLLAMA_MODEL") || "glm-5.3-flash";

const RATE_LIMIT = 12; // 사용자당 분당 최대 요청 수
const RATE_WINDOW_MS = 60_000;
const MAX_MESSAGES = 24;
const MAX_MESSAGE_CHARS = 4000;
const MAX_TOTAL_CHARS = 16000;
const MAX_OUTPUT_TOKENS = 1600;
const MIN_OUTPUT_TOKENS = 64;
const MAX_OUTPUT_TOKENS_LIMIT = 4096;
const PING_TIMEOUT_MS = 25_000;
const COMPLETE_TIMEOUT_MS = 45_000;

type ErrorType =
  | "unauthorized"
  | "missing_key"
  | "rate_limit"
  | "bad_request"
  | "upstream_error"
  | "upstream_rate_limit"
  | "parse_error"
  | "timeout";

type AuthUser = { id: string; email: string };

type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

const hits = new Map<string, { count: number; reset: number }>();

function rateLimitInfo(key: string): { limited: boolean; retryAfter: number } {
  const now = Date.now();
  if (hits.size > 5000) {
    for (const [mapKey, value] of hits) {
      if (now > value.reset) hits.delete(mapKey);
    }
  }
  const rec = hits.get(key);
  if (!rec || now > rec.reset) {
    hits.set(key, { count: 1, reset: now + RATE_WINDOW_MS });
    return { limited: false, retryAfter: 0 };
  }
  rec.count += 1;
  if (rec.count <= RATE_LIMIT) {
    return { limited: false, retryAfter: 0 };
  }
  const retryAfter = Math.max(1, Math.ceil((rec.reset - now) / 1000));
  return { limited: true, retryAfter };
}

function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Expose-Headers": "x-error-type, x-retry-after",
  };
}

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(),
      ...extraHeaders,
    },
  });
}

function errorResponse(
  status: number,
  error: string,
  type: ErrorType,
  retryAfterSeconds?: number,
): Response {
  const headers: Record<string, string> = { "x-error-type": type };
  if (retryAfterSeconds != null) {
    headers["x-retry-after"] = String(retryAfterSeconds);
  }
  console.error("meeting-ai error", { status, type, message: error });
  return jsonResponse({ error, type, status }, status, headers);
}

function clampText(value: unknown, maxChars: number): string {
  return typeof value === "string" ? value.slice(0, maxChars).trim() : "";
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Authorization: Bearer <access_token> 을 Supabase Auth로 검증한다.
 * anon/publishable 키만으로는 user.id가 없으므로 통과하지 못한다.
 */
async function verifyUser(req: Request): Promise<AuthUser | null> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;

  const header = req.headers.get("authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  if (!token) return null;

  try {
    const res = await fetch(
      `${SUPABASE_URL.replace(/\/$/, "")}/auth/v1/user`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: "Bearer " + token,
        },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) return null;
    const user = await res.json() as { id?: unknown; email?: unknown };
    if (!user || typeof user.id !== "string" || !user.id) return null;
    return {
      id: user.id,
      email: typeof user.email === "string" ? user.email : "",
    };
  } catch {
    return null;
  }
}

function parseMessages(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];

  const out: ChatMessage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const role = (item as { role?: unknown }).role;
    if (role !== "system" && role !== "user" && role !== "assistant") continue;
    const content = clampText((item as { content?: unknown }).content, MAX_MESSAGE_CHARS);
    if (!content) continue;
    out.push({ role, content });
  }

  let trimmed = out.slice(-MAX_MESSAGES);
  let total = trimmed.reduce((sum, message) => sum + message.content.length, 0);
  while (trimmed.length > 1 && total > MAX_TOTAL_CHARS) {
    total -= trimmed[0].content.length;
    trimmed = trimmed.slice(1);
  }
  return trimmed;
}

function mapOllamaError(err: unknown, action: string): Response {
  if (err instanceof OllamaError) {
    if (err.kind === "missing_key") {
      return errorResponse(500, "서버에 AI 키가 설정되지 않았습니다.", "missing_key");
    }
    if (err.kind === "parse") {
      return errorResponse(502, "AI 응답 형식이 올바르지 않습니다.", "parse_error");
    }
    if (err.kind === "network") {
      const timeout = /timeout|abort/i.test(err.detail || "");
      return errorResponse(
        timeout ? 504 : 502,
        timeout
          ? "AI 응답이 지연되고 있습니다. 잠시 후 다시 시도해 주세요."
          : "AI 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.",
        timeout ? "timeout" : "upstream_error",
      );
    }
    if (err.status === 429) {
      return errorResponse(429, "AI 요청이 많습니다. 잠시 후 다시 시도해 주세요.", "upstream_rate_limit");
    }
    if (err.status === 504 || err.status === 408) {
      return errorResponse(504, "AI 응답이 지연되고 있습니다. 잠시 후 다시 시도해 주세요.", "timeout");
    }
    return errorResponse(502, "AI 응답을 받지 못했습니다. 잠시 후 다시 시도해 주세요.", "upstream_error");
  }

  console.error(
    "meeting-ai unexpected error",
    action,
    err instanceof Error ? err.message : String(err),
  );
  return errorResponse(502, "AI 호출 중 오류가 발생했습니다.", "upstream_error");
}

/**
 * 연결 확인: 실제 모델을 아주 짧게 호출해 한국어 응답과 연결 상태를 검증한다.
 */
async function handlePing(): Promise<Response> {
  const started = Date.now();
  try {
    const result = await chatCompletion({
      messages: [
        { role: "system", content: "당신은 연결 상태를 확인하는 도우미입니다." },
        { role: "user", content: "한국어로 '연결 확인 완료'라고만 답해 주세요." },
      ],
      temperature: 0,
      maxTokens: 32,
      timeoutMs: PING_TIMEOUT_MS,
    });
    return jsonResponse({
      ok: true,
      action: "ping",
      model: result.model,
      reply: result.reply,
      finish_reason: result.finishReason,
      latency_ms: Date.now() - started,
      upstream: "ollama",
    });
  } catch (err) {
    return mapOllamaError(err, "ping");
  }
}

/**
 * 범용 완성: 시스템/사용자 메시지를 받아 모델 응답을 돌려준다.
 * 이후 의견·토론·사용자 반응·보고서 생성 action이 이 경로를 재사용한다.
 */
async function handleComplete(payload: Record<string, unknown>): Promise<Response> {
  const messages = parseMessages(payload.messages);
  if (!messages.length) {
    return errorResponse(400, "메시지가 필요합니다.", "bad_request");
  }

  const temperature = clampNumber(payload.temperature, 0, 1.2, 0.7);
  const maxTokens = Math.round(
    clampNumber(payload.max_tokens, MIN_OUTPUT_TOKENS, MAX_OUTPUT_TOKENS_LIMIT, MAX_OUTPUT_TOKENS),
  );

  try {
    const result = await chatCompletion({
      messages,
      temperature,
      maxTokens,
      timeoutMs: COMPLETE_TIMEOUT_MS,
    });
    return jsonResponse({
      ok: true,
      action: "complete",
      model: result.model,
      reply: result.reply,
      finish_reason: result.finishReason,
      usage: result.usage ?? null,
    });
  } catch (err) {
    return mapOllamaError(err, "complete");
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "POST만 지원합니다." }, 405);
  }

  const user = await verifyUser(req);
  if (!user) {
    return errorResponse(401, "로그인이 필요합니다.", "unauthorized");
  }

  const limitInfo = rateLimitInfo(user.id);
  if (limitInfo.limited) {
    return errorResponse(
      429,
      "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
      "rate_limit",
      limitInfo.retryAfter,
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse(400, "요청 형식이 올바르지 않습니다.", "bad_request");
  }

  const payload = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const action = typeof payload.action === "string" ? payload.action : "";
  if (!action) {
    return errorResponse(400, "action 값이 필요합니다.", "bad_request");
  }

  console.log("meeting-ai request", { action, user: user.id.slice(0, 8), model: OLLAMA_MODEL });

  // 확장 지점: opinion / debate / reaction / report 는 이후 단계에서 추가한다.
  if (action === "ping") return await handlePing();
  if (action === "complete") return await handleComplete(payload);

  return errorResponse(
    400,
    "지원하지 않는 action입니다: " + clampText(action, 40),
    "bad_request",
  );
});
