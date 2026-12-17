import fs from "node:fs";

/**
 * OpenAI-compatible LLM client (works with Ollama `/v1`, 9Router, OpenAI, vLLM, LM Studio...).
 * Only used to phrase answers from already-queried read-only data; it never touches the database.
 */
export interface AiLlmConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
  timeoutMs: number;
  maxTokens: number;
  maxContextChars: number;
  jsonMode: boolean;
}

export interface LlmChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

function readIntEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = Number.parseInt((process.env[name] || "").trim(), 10);
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, raw));
}

export function resolveAiConfig(): AiLlmConfig {
  let rawBase = (process.env.AI_CHAT_BASE_URL || "http://localhost:20128/v1").trim();
  const model = (process.env.AI_CHAT_MODEL || "muse").trim() || "muse";
  const apiKey = (process.env.AI_CHAT_API_KEY || "").trim();

  try {
    if (fs.existsSync("/.dockerenv")) {
      const parsed = new URL(rawBase);
      if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
        parsed.hostname = "host.docker.internal";
        rawBase = parsed.toString();
      }
    }
  } catch {
    // Keep rawBase if it is not a valid URL string
  }

  return {
    baseUrl: rawBase.replace(/\/+$/, ""),
    model,
    apiKey,
    // Must stay below the iOS client timeout (60s) minus DB query time.
    timeoutMs: readIntEnv("AI_CHAT_TIMEOUT_MS", 42_000, 5_000, 50_000),
    maxTokens: readIntEnv("AI_CHAT_MAX_TOKENS", 800, 128, 4096),
    // ~7000 chars keeps small local models (e.g. Ollama default 4096-token context) from silently truncating the prompt.
    maxContextChars: readIntEnv("AI_CHAT_MAX_CONTEXT_CHARS", 7000, 2000, 60_000),
    jsonMode: (process.env.AI_CHAT_JSON_MODE || "true").trim().toLowerCase() !== "false",
  };
}

export function isLlmConfigured(cfg: AiLlmConfig): boolean {
  return Boolean(cfg.apiKey && cfg.baseUrl && cfg.model);
}

// ---------------------------------------------------------------------------
// Reachability cache + circuit breaker
// Avoids making every chat request wait the full timeout when the AI server is offline/unreachable.
// ---------------------------------------------------------------------------
const REACHABLE_TTL_MS = 60_000;
const UNREACHABLE_TTL_MS = 30_000;
const PROBE_TIMEOUT_MS = 3_000;

let reachabilityCache: { baseUrl: string; reachable: boolean; expiresAt: number } | null = null;

function rememberReachability(baseUrl: string, reachable: boolean) {
  reachabilityCache = {
    baseUrl,
    reachable,
    expiresAt: Date.now() + (reachable ? REACHABLE_TTL_MS : UNREACHABLE_TTL_MS),
  };
}

export function markLlmUnreachable(cfg: AiLlmConfig) {
  rememberReachability(cfg.baseUrl, false);
}

export async function checkLlmReachable(cfg: AiLlmConfig): Promise<boolean> {
  if (!isLlmConfigured(cfg)) return false;
  const cached = reachabilityCache;
  if (cached && cached.baseUrl === cfg.baseUrl && cached.expiresAt > Date.now()) {
    return cached.reachable;
  }

  try {
    // Any HTTP answer (even 401/404) proves the server is reachable; only network errors/timeouts mean offline.
    await fetch(`${cfg.baseUrl}/models`, {
      method: "GET",
      headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : undefined,
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    rememberReachability(cfg.baseUrl, true);
    return true;
  } catch {
    rememberReachability(cfg.baseUrl, false);
    return false;
  }
}

export function resetLlmReachabilityCacheForTests() {
  reachabilityCache = null;
}

export function containsCjk(text: string): boolean {
  return /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/.test(text);
}

export async function callChatCompletion(
  cfg: AiLlmConfig,
  messages: LlmChatMessage[],
  temperature = 0.25
): Promise<{ content: string; model: string }> {
  const send = async (useJsonMode: boolean) =>
    fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature,
        max_tokens: cfg.maxTokens,
        stream: false,
        messages,
        ...(useJsonMode ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: AbortSignal.timeout(cfg.timeoutMs),
    });

  let response: Response;
  try {
    response = await send(cfg.jsonMode);
    // Some OpenAI-compatible gateways reject `response_format`; retry once without it.
    if (cfg.jsonMode && (response.status === 400 || response.status === 422)) {
      response = await send(false);
    }
  } catch (error) {
    markLlmUnreachable(cfg);
    throw error;
  }

  if (!response.ok) {
    throw new Error(`AI server returned HTTP ${response.status}`);
  }

  rememberReachability(cfg.baseUrl, true);
  const json = (await response.json()) as {
    model?: string;
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const content = json.choices?.[0]?.message?.content;
  if (typeof content !== "string" || content.trim().length === 0) {
    throw new Error("AI server returned an empty answer");
  }
  return { content, model: json.model || cfg.model };
}
