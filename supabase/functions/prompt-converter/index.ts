/*
  니에코라 기록관 - 프롬프트 변환기 Edge Function (prompt-converter)

  목적:
  - 사용자의 장면/프롬프트(+선택 이미지)를 니에코라 설정 근거와 함께 모델 중립적인 프롬프트로 각색한다.
  - 브라우저에는 Ollama API 키를 노출하지 않는다. (키는 OLLAMA_API_KEY 시크릿)

  보안/안전:
  - 로그인한 Supabase 사용자(access token)만 호출 가능.
  - 사용자 입력/이미지/프롬프트 내용을 로그에 남기지 않는다.
  - 이미지는 저장하지 않고 모델 호출에만 사용한다.
  - 응답은 JSON만 반환한다.

  시크릿:
    OLLAMA_API_KEY  (필수)
    OLLAMA_MODEL    (선택) 기본값 glm-5.3-flash
    ALLOWED_ORIGIN  (선택) 기본값 "*"
    SUPABASE_URL / SUPABASE_ANON_KEY 는 런타임이 자동 제공한다.
*/

import { chatCompletion, OllamaError, type OllamaMessage } from "../_shared/ollama.ts";

const ALLOWED_ORIGIN = Deno.env.get("ALLOWED_ORIGIN") || "*";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "";
const OLLAMA_MODEL = Deno.env.get("OLLAMA_MODEL") || "glm-5.3-flash";

const RATE_LIMIT = 10;
const RATE_WINDOW_MS = 60_000;
const MAX_SYSTEM_CHARS = 12000;
const MAX_USER_CHARS = 20000;
const MAX_IMAGE_BASE64_CHARS = 8_000_000; // ~6MB binary
const TIMEOUT_MS = 60_000;
const MAX_TOKENS = 2200;

type ErrorType = "unauthorized" | "missing_key" | "rate_limit" | "bad_request" | "upstream_error" | "upstream_rate_limit" | "parse_error" | "timeout";
type AuthUser = { id: string; email: string };

const hits = new Map<string, { count: number; reset: number }>();

function rateLimitInfo(key: string): { limited: boolean; retryAfter: number } {
  const now = Date.now();
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (now > v.reset) hits.delete(k);
  }
  const rec = hits.get(key);
  if (!rec || now > rec.reset) {
    hits.set(key, { count: 1, reset: now + RATE_WINDOW_MS });
    return { limited: false, retryAfter: 0 };
  }
  rec.count += 1;
  if (rec.count <= RATE_LIMIT) return { limited: false, retryAfter: 0 };
  return { limited: true, retryAfter: Math.max(1, Math.ceil((rec.reset - now) / 1000)) };
}

function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders(), ...extra },
  });
}

function err(status: number, message: string, type: ErrorType, retryAfter?: number): Response {
  const headers: Record<string, string> = { "x-error-type": type };
  if (retryAfter != null) headers["x-retry-after"] = String(retryAfter);
  // Log only safe metadata (no prompt/image)
  console.error("prompt-converter error", { status, type });
  return json({ error: message, type, status }, status, headers);
}

async function verifyUser(req: Request): Promise<AuthUser | null> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  const header = req.headers.get("authorization") || "";
  const m = header.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  const token = m[1].trim();
  if (!token) return null;
  try {
    const res = await fetch(`${SUPABASE_URL.replace(/\/$/, "")}/auth/v1/user`, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: "Bearer " + token },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const user = await res.json() as { id?: unknown; email?: unknown };
    if (!user || typeof user.id !== "string" || !user.id) return null;
    return { id: user.id, email: typeof user.email === "string" ? user.email : "" };
  } catch {
    return null;
  }
}

function clampText(v: unknown, max: number): string {
  return typeof v === "string" ? v.slice(0, max).trim() : "";
}

function parseImage(raw: unknown): { mime: string; data: string } | null {
  if (!raw || typeof raw !== "object") return null;
  const mime = clampText((raw as any).mime, 100).toLowerCase();
  const data = typeof (raw as any).data === "string" ? (raw as any).data : "";
  if (!mime.startsWith("image/")) return null;
  if (!data || data.length > MAX_IMAGE_BASE64_CHARS) return null;
  // basic base64 sanity check (do not log data)
  if (!/^[a-z0-9+/=\r\n]+$/i.test(data)) return null;
  return { mime, data };
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders() });
  if (req.method !== "POST") return err(405, "POST only", "bad_request");

  const user = await verifyUser(req);
  if (!user) return err(401, "로그인이 필요합니다.", "unauthorized");

  const rl = rateLimitInfo(user.id);
  if (rl.limited) return err(429, "요청이 많습니다. 잠시 후 다시 시도해 주세요.", "rate_limit", rl.retryAfter);

  let payload: Record<string, unknown>;
  try {
    payload = await req.json() as Record<string, unknown>;
  } catch {
    return err(400, "잘못된 JSON 요청입니다.", "bad_request");
  }

  const system = clampText(payload.system, MAX_SYSTEM_CHARS);
  const userText = clampText(payload.user, MAX_USER_CHARS);
  if (!system || !userText) return err(400, "system/user 입력이 필요합니다.", "bad_request");

  const image = parseImage(payload.image);
  if (payload.image && !image) {
    return err(400, "이미지 형식이 올바르지 않거나 너무 큽니다. (지원: image/*, 크기 제한 있음)", "bad_request");
  }

  const messages: OllamaMessage[] = [{ role: "system", content: system }];
  if (image) {
    messages.push({
      role: "user",
      content: [
        { type: "text", text: userText },
        { type: "image_url", image_url: { url: `data:${image.mime};base64,${image.data}` } },
      ],
    });
  } else {
    messages.push({ role: "user", content: userText });
  }

  try {
    const result = await chatCompletion({
      messages,
      temperature: 0.4,
      maxTokens: MAX_TOKENS,
      timeoutMs: TIMEOUT_MS,
      model: OLLAMA_MODEL,
    });
    const reply = typeof result.reply === "string" ? result.reply.trim() : "";
    if (!reply) return err(502, "AI가 빈 응답을 반환했습니다.", "parse_error");
    return json({
      ok: true,
      action: "convert",
      model: result.model,
      reply,
      finish_reason: result.finishReason,
    });
  } catch (e) {
    if (e instanceof OllamaError) {
      if (e.kind === "missing_key") return err(500, "서버에 AI 키가 설정되지 않았습니다.", "missing_key");
      if (e.kind === "parse") return err(502, "AI 응답 형식이 올바르지 않습니다.", "parse_error");
      if (e.kind === "network") {
        const timeout = /timeout|abort/i.test(e.detail || "");
        return err(timeout ? 504 : 502, timeout ? "AI 응답이 지연되고 있습니다." : "AI 서버에 연결하지 못했습니다.", timeout ? "timeout" : "upstream_error");
      }
      if (e.status === 429) return err(429, "AI 요청이 많습니다. 잠시 후 다시 시도해 주세요.", "upstream_rate_limit");
      return err(502, "AI 응답을 받지 못했습니다.", "upstream_error");
    }
    return err(502, "AI 호출 중 오류가 발생했습니다.", "upstream_error");
  }
});
