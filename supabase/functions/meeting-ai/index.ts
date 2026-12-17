/*
  니에코라 마을 - NPC 회의 AI 호출용 Edge Function (meeting-ai)

  목적:
  - 1단계: AI 연결 인프라(ping / complete)
  - 2단계: NPC별 의견 생성(opinion)
  - 3단계: 유력 제안 종합(synthesis) — 호출 정확히 1회, 실패 시 재요청 없음

  - 이번 단계에서 NPC 간 토론, 사용자 반응은 아직 구현하지 않는다.
  - 의견/종합 결과는 항상 Proposal이며 공식 설정(Canon)을 자동 변경하지 않는다.
  - 창작자의 결정(채택/수정/보류/거부)은 브라우저에서만 이루어지며 서버가 대신 내리지 않는다.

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

import { chatCompletion, OllamaError, type OllamaMessage } from "../_shared/ollama.ts";
import {
  buildOpinionMessages,
  buildRepairMessages,
  buildSynthesisMessages,
  buildSynthesisRepairMessages,
  MAX_CREATOR_NOTE_CHARS,
  MAX_SYNTHESIS_OPINIONS,
  needsSynthesisRepair,
  normalizeLore,
  normalizeNpc,
  normalizePrevious,
  parseOpinion,
  parseSynthesis,
} from "../_shared/meeting-core.mjs";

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
const OPINION_TIMEOUT_MS = 45_000;
const MAX_OPINION_TOKENS = 1600;
const MAX_OPINION_REPAIR_TOKENS = 2400;
const MAX_MEMO_CHARS = 12000;
const MAX_LORE_ITEMS = 12;
const MAX_PREVIOUS_ITEMS = 3;
const SYNTHESIS_TIMEOUT_MS = 60_000;
const SYNTHESIS_REPAIR_TIMEOUT_MS = 45_000;
const MAX_SYNTHESIS_TOKENS = 4096;
const MAX_SYNTHESIS_REPAIR_TOKENS = 4096;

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
  extra?: Record<string, unknown>,
): Response {
  const headers: Record<string, string> = { "x-error-type": type };
  if (retryAfterSeconds != null) {
    headers["x-retry-after"] = String(retryAfterSeconds);
  }
  console.error("meeting-ai error", {
    status,
    type,
    message: error,
    ...(extra || {}),
  });
  return jsonResponse(
    { error, type, status, ...(extra || {}) },
    status,
    headers,
  );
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

/**
 * NPC별 의견 생성.
 * - 사용자 메모 원문, 주제, NPC 프로필, 관련 기록관 자료(상태 포함), 이전 NPC 요약을 받는다.
 * - 서버에서 JSON 형식을 검증하고, 실패하면 최대 2회 복구 요청 후 안전하게 오류를 반환한다.
 *   (응답이 잘렸으면 finish_reason=length를 보고 결과를 줄여 달라고 요청한다)
 * - 실패 원인(reason, finish_reason, 응답 길이)은 로그와 응답에 남긴다.
 *   사용자 메모·API 키 등 민감한 정보는 로그에 출력하지 않는다.
 * - 결과는 항상 Proposal 성격의 의견이며 Canon을 변경하지 않는다.
 */
async function handleOpinion(payload: Record<string, unknown>): Promise<Response> {
  const topic = clampText(payload.topic, 200);
  if (!topic) {
    return errorResponse(400, "회의 주제가 필요합니다.", "bad_request");
  }

  const memo = typeof payload.memo === "string" ? payload.memo.trim() : "";
  if (!memo) {
    return errorResponse(400, "사용자 메모가 필요합니다.", "bad_request");
  }
  if (memo.length > MAX_MEMO_CHARS) {
    return errorResponse(
      400,
      `메모가 너무 깁니다. 최대 ${MAX_MEMO_CHARS}자까지 지원합니다.`,
      "bad_request",
    );
  }

  const npc = normalizeNpc(payload.npc);
  if (!npc) {
    return errorResponse(400, "NPC 정보가 올바르지 않습니다.", "bad_request");
  }

  const lore = normalizeLore(payload.lore, MAX_LORE_ITEMS);
  const previous = normalizePrevious(payload.previous, MAX_PREVIOUS_ITEMS);
  const messages = buildOpinionMessages({ topic, memo, npc, lore, previous }) as OllamaMessage[];
  const allowedSourceIds = lore.map((entry) => entry.id);
  const started = Date.now();

  let result;
  try {
    result = await chatCompletion({
      messages,
      temperature: 0.6,
      maxTokens: MAX_OPINION_TOKENS,
      timeoutMs: OPINION_TIMEOUT_MS,
    });
  } catch (err) {
    return mapOllamaError(err, "opinion");
  }

  // 내부 추론(reasoning)만 온 응답은 공개 응답으로 사용하지 않는다. (복구 요청 유도)
  let parsed = parseOpinion(result.usedFallback ? "" : result.reply, {
    npcId: npc.id,
    memo,
    allowedSourceIds,
  });
  let repaired = false;

  if (!parsed.ok) {
    console.error("meeting-ai opinion parse failed", {
      attempt: 0,
      reason: parsed.reason || "",
      reply_length: result.reply.length,
      finish_reason: result.finishReason,
      model: result.model,
    });

    // 형식이 어긋난 경우 최대 2회까지 복구를 시도한다.
    // 잘림(finish_reason=length)이면 결과를 줄여 달라고 요청한다.
    const attempts = [
      { compact: result.finishReason === "length", maxTokens: 2000 },
      { compact: true, maxTokens: MAX_OPINION_REPAIR_TOKENS },
    ];

    for (let attempt = 0; attempt < attempts.length; attempt += 1) {
      const option = attempts[attempt];
      const repairMessages = buildRepairMessages(messages, result.usedFallback ? "" : result.reply, {
        compact: option.compact,
      }) as OllamaMessage[];
      try {
        const retry = await chatCompletion({
          messages: repairMessages,
          temperature: 0.2,
          maxTokens: option.maxTokens,
          timeoutMs: OPINION_TIMEOUT_MS,
        });
        repaired = true;
        result = retry;
        parsed = parseOpinion(retry.usedFallback ? "" : retry.reply, {
          npcId: npc.id,
          memo,
          allowedSourceIds,
        });
        if (parsed.ok) break;

        console.error("meeting-ai opinion parse failed", {
          attempt: attempt + 1,
          reason: parsed.reason || "",
          reply_length: retry.reply.length,
          finish_reason: retry.finishReason,
          model: retry.model,
        });
      } catch (err) {
        return mapOllamaError(err, "opinion-repair");
      }
    }
  }

  if (!parsed.ok) {
    return errorResponse(
      502,
      "AI 의견 형식이 올바르지 않습니다. 다시 시도해 주세요.",
      "parse_error",
      undefined,
      {
        // 사용자 데이터·API 키는 로그와 응답에 포함하지 않는다.
        reason: parsed.reason || "",
        finish_reason: result.finishReason,
        repair_attempted: repaired,
      },
    );
  }

  return jsonResponse({
    ok: true,
    action: "opinion",
    status: "Proposal",
    official: false,
    model: result.model,
    opinion: parsed.opinion,
    repaired,
    used_fallback: result.usedFallback,
    latency_ms: Date.now() - started,
  });
}

/**
 * 유력 제안 종합.
 * - 정상 경로는 AI 호출 1회. 파싱 실패/잘림(finish_reason=length)이면 복구 요청을 1회만 추가한다.
 * - content가 비고 reasoning만 온 응답은 공개 응답으로 쓰지 않고 복구를 시도한다.
 * - 부분 회의(의견 1~3건)도 허용한다. 0건은 거부한다.
 * - 허용되지 않은 npcId/loreId 인용은 parseSynthesis에서 제거한다.
 * - 결과는 Proposal이며 official:false. Canon 승격/창작자 결정을 서버가 하지 않는다.
 */
async function handleSynthesis(payload: Record<string, unknown>): Promise<Response> {
  const topic = clampText(payload.topic, 200);
  if (!topic) {
    return errorResponse(400, "회의 주제가 필요합니다.", "bad_request");
  }

  const memo = typeof payload.memo === "string" ? payload.memo : "";
  if (memo.length > MAX_MEMO_CHARS) {
    return errorResponse(
      400,
      `메모가 너무 깁니다. 최대 ${MAX_MEMO_CHARS}자까지 지원합니다.`,
      "bad_request",
    );
  }

  const creatorNote = typeof payload.creatorNote === "string"
    ? payload.creatorNote.slice(0, MAX_CREATOR_NOTE_CHARS)
    : "";
  const rawOpinions = Array.isArray(payload.opinions) ? payload.opinions : [];
  if (rawOpinions.length === 0) {
    return errorResponse(400, "종합할 의견이 없습니다.", "bad_request");
  }
  if (rawOpinions.length > MAX_SYNTHESIS_OPINIONS) {
    return errorResponse(
      400,
      `의견은 최대 ${MAX_SYNTHESIS_OPINIONS}건까지 종합할 수 있습니다.`,
      "bad_request",
    );
  }

  const opinions = rawOpinions
    .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
    .map((item) => ({
      npcId: clampText(item.npcId, 40),
      stance: clampText(item.stance, 20),
      opinion: clampText(item.opinion, 1600),
      focusElement: clampText(item.focusElement, 200),
      reasoning: clampText(item.reasoning, 1000),
      questions: Array.isArray(item.questions) ? item.questions : [],
      sourceRefs: Array.isArray(item.sourceRefs) ? item.sourceRefs : [],
      uncertainties: Array.isArray(item.uncertainties) ? item.uncertainties : [],
    }))
    .filter((item) => item.npcId && item.opinion);

  if (!opinions.length) {
    return errorResponse(400, "종합할 의견이 없습니다.", "bad_request");
  }

  const lore = normalizeLore(payload.lore, MAX_LORE_ITEMS);
  const allowedNpcIds = opinions.map((item) => item.npcId);
  const allowedLoreIds = lore.map((entry) => entry.id);
  const messages = buildSynthesisMessages({
    topic, memo, creatorNote, opinions, lore,
  }) as OllamaMessage[];
  const started = Date.now();

  let result;
  try {
    result = await chatCompletion({
      messages,
      temperature: 0.4,
      maxTokens: MAX_SYNTHESIS_TOKENS,
      timeoutMs: SYNTHESIS_TIMEOUT_MS,
      reasoningEffort: "none", // 추론 토큰이 JSON 출력을 잘라먹지 않게 한다
    });
  } catch (err) {
    return mapOllamaError(err, "synthesis");
  }

  // 내부 추론(reasoning)만 온 응답은 공개 응답이 아니므로 파서에 넘기지 않는다.
  const firstReply = result.usedFallback ? "" : result.reply;
  let parsed = parseSynthesis(firstReply, { allowedNpcIds, allowedLoreIds });
  let repaired = false;

  if (!parsed.ok) {
    console.error("meeting-ai synthesis parse failed", {
      attempt: 0,
      repair_attempted: false,
      reason: parsed.reason || "",
      reply_length: firstReply.length,
      finish_reason: result.finishReason,
      used_fallback: result.usedFallback,
      needs_repair: needsSynthesisRepair(result.reply, result.finishReason, result.usedFallback),
      model: result.model,
    });

    // 잘림/형식 불일치 시 복구 요청 1회 (짧은 출력 + 낮은 temperature)
    try {
      const retry = await chatCompletion({
        messages: buildSynthesisRepairMessages(messages, firstReply, { compact: true }) as OllamaMessage[],
        temperature: 0.2,
        maxTokens: MAX_SYNTHESIS_REPAIR_TOKENS,
        timeoutMs: SYNTHESIS_REPAIR_TIMEOUT_MS,
        reasoningEffort: "none",
      });
      repaired = true;
      result = retry;
      const retryReply = retry.usedFallback ? "" : retry.reply;
      parsed = parseSynthesis(retryReply, { allowedNpcIds, allowedLoreIds });
      if (!parsed.ok) {
        console.error("meeting-ai synthesis parse failed", {
          attempt: 1,
          repair_attempted: true,
          reason: parsed.reason || "",
          reply_length: retryReply.length,
          finish_reason: retry.finishReason,
          used_fallback: retry.usedFallback,
          model: retry.model,
        });
      }
    } catch (err) {
      return mapOllamaError(err, "synthesis-repair");
    }
  }

  if (!parsed.ok) {
    return errorResponse(
      502,
      "AI 종합 응답이 잘렸거나 형식이 맞지 않습니다. 다시 시도해 주세요.",
      "parse_error",
      undefined,
      {
        reason: parsed.reason || "",
        finish_reason: result.finishReason,
        repair_attempted: repaired,
      },
    );
  }

  if (parsed.salvaged) {
    console.log("meeting-ai synthesis salvaged truncated reply", {
      attempt: repaired ? 1 : 0,
      finish_reason: result.finishReason,
      model: result.model,
    });
  }

  return jsonResponse({
    ok: true,
    action: "synthesis",
    status: "Proposal",
    official: false,
    model: result.model,
    synthesis: parsed.synthesis,
    repaired,
    salvaged: !!parsed.salvaged,
    used_fallback: result.usedFallback,
    latency_ms: Date.now() - started,
  });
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

  // 확장 지점: debate / reaction / report 는 이후 단계에서 추가한다.
  if (action === "ping") return await handlePing();
  if (action === "complete") return await handleComplete(payload);
  if (action === "opinion") return await handleOpinion(payload);
  if (action === "synthesis") return await handleSynthesis(payload);

  return errorResponse(
    400,
    "지원하지 않는 action입니다: " + clampText(action, 40),
    "bad_request",
  );
});
