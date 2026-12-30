/*
  니에코라 마을 - 공용 Ollama Cloud 연결 유틸리티 (ollama.ts)

  - 기존 Ruwata 대화 Edge Function(supabase/functions/chat)과 동일한 제공자/엔드포인트/모델을 사용한다.
  - API 키는 Edge Function 시크릿(OLLAMA_API_KEY)에만 존재하며 코드·브라우저에 노출되지 않는다.
  - 회의 AI(meeting-ai) 등 새 Edge Function이 이 모듈을 공유해 연결 로직 중복을 줄인다.

  시크릿:
    OLLAMA_API_KEY  (필수) Ollama Cloud API 키
    OLLAMA_MODEL    (선택) 기본값 glm-5.3-flash
*/

export const OLLAMA_URL = "https://ollama.com/v1/chat/completions";
export const DEFAULT_OLLAMA_MODEL = "glm-5.3-flash";

export type OllamaRole = "system" | "user" | "assistant";

export type OllamaContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export type OllamaMessage = {
  role: OllamaRole;
  content: string | OllamaContentPart[];
};

export type OllamaChatOptions = {
  messages: OllamaMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  model?: string;
  /**
   * Ollama OpenAI 호환 엔드포인트의 추론 제어.
   * "none"이면 thinking 모델의 추론을 끈다(지원 모델 한정).
   * 구조화 JSON 과제에서 추론 토큰이 출력 한도를 잠식하는 것을 막는다.
   */
  reasoningEffort?: "none" | "low" | "medium" | "high" | "max";
};

export type OllamaChatResult = {
  reply: string;
  usedFallback: boolean;
  finishReason: string;
  model: string;
  usage: unknown;
};

export type OllamaErrorKind = "missing_key" | "network" | "upstream" | "parse";

export class OllamaError extends Error {
  kind: OllamaErrorKind;
  status: number;
  detail: string;

  constructor(kind: OllamaErrorKind, message: string, status = 0, detail = "") {
    super(message);
    this.name = "OllamaError";
    this.kind = kind;
    this.status = status;
    this.detail = detail;
  }
}

/**
 * Ollama Cloud의 OpenAI 호환 chat completions 엔드포인트를 호출한다.
 * - 키가 없으면 missing_key 오류를 던진다.
 * - 네트워크/타임아웃은 network, 업스트림 오류는 upstream, JSON 파싱 실패는 parse 오류로 구분한다.
 * - 빈 응답은 reply="" 로 반환하고, 호출 측에서 empty_response 로 처리한다.
 */
export async function chatCompletion(
  options: OllamaChatOptions,
): Promise<OllamaChatResult> {
  const apiKey = Deno.env.get("OLLAMA_API_KEY");
  if (!apiKey) {
    throw new OllamaError("missing_key", "OLLAMA_API_KEY is not configured");
  }

  const model = options.model || Deno.env.get("OLLAMA_MODEL") || DEFAULT_OLLAMA_MODEL;
  const temperature = typeof options.temperature === "number" ? options.temperature : 0.8;
  const maxTokens = typeof options.maxTokens === "number" ? options.maxTokens : 1024;
  const timeoutMs = typeof options.timeoutMs === "number" ? options.timeoutMs : 30_000;

  let upstream: Response;
  try {
    upstream = await fetch(OLLAMA_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + apiKey,
      },
      body: JSON.stringify({
        model,
        messages: options.messages,
        stream: false,
        temperature,
        max_tokens: maxTokens,
        ...(options.reasoningEffort ? { reasoning_effort: options.reasoningEffort } : {}),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new OllamaError("network", "Ollama request failed", 0, detail);
  }

  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => "");
    throw new OllamaError(
      "upstream",
      "Ollama upstream error",
      upstream.status,
      detail.slice(0, 500),
    );
  }

  let data: unknown;
  try {
    data = await upstream.json();
  } catch {
    throw new OllamaError("parse", "Ollama response is not valid JSON");
  }

  type Choice = {
    message?: {
      content?: string;
      reasoning_content?: unknown;
      thinking?: unknown;
    };
    finish_reason?: string;
  };

  const firstChoice = (data as { choices?: Choice[] })?.choices?.[0];
  const message = firstChoice?.message ?? {};

  const content = typeof message.content === "string" ? message.content.trim() : "";

  // GLM 계열 모델은 구조화된 과제에서 content가 비고 reasoning 필드만 남는 경우가 있다.
  // content가 비었을 때만 reasoning 텍스트를 fallback으로 사용한다.
  // 주의: 이 fallback은 자유 대화(chat)용이다. JSON 구조 응답을 요구하는 호출부
  // (meeting-ai opinion/synthesis)는 usedFallback=true일 때 이 reply를 답으로 쓰지 말고
  // 빈 응답으로 취급해 복구 요청을 보내야 한다. 내부 추론을 사용자 응답으로 노출하지 않는다.
  const reasoningCandidates: string[] = [];
  if (typeof message.reasoning_content === "string") {
    reasoningCandidates.push(message.reasoning_content);
  }
  if (typeof message.thinking === "string") {
    reasoningCandidates.push(message.thinking);
  }
  const fallbackReply = reasoningCandidates
    .map((item) => item.trim())
    .filter(Boolean)
    .join("\n");

  return {
    reply: content || fallbackReply,
    usedFallback: !content && Boolean(fallbackReply),
    finishReason: firstChoice?.finish_reason ?? "unknown",
    model,
    usage: (data as { usage?: unknown })?.usage ?? null,
  };
}
