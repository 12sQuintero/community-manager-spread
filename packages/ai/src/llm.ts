import { AiError, ollamaHttpError, readStats, type OllamaStats } from "./index.js";
import { thinkField } from "./think.js";
import { observeTokensPerSec } from "./profile.js";
import { markSchemaRefused, schemaEnabled, schemaRefused, type LlmSchema } from "./schema.js";

/**
 * Una sola puerta al modelo local para todas las tareas (plan, guion, revisión, análisis). Dos dialectos:
 *  - `ollama` (por defecto): `POST /api/chat` de Ollama.
 *  - `openai`: API compatible con OpenAI de `llama-server` (llama.cpp): `POST /v1/chat/completions`. Hace falta para modelos que solo corren en
 *    llama.cpp reciente (p. ej. Qwen4). `OLLAMA_BASE_URL` apunta entonces al llama-server (p. ej. http://127.0.0.1:8080).
 * `LLM_API=openai` en el entorno lo activa. El resto del código no distingue.
 */
export type LlmApi = "ollama" | "openai";
export const llmApi = (env: Record<string, string | undefined> = process.env): LlmApi =>
  (env.LLM_API ?? "ollama").trim().toLowerCase() === "openai" ? "openai" : "ollama";
/** Clave opcional del endpoint openai (LLM_API_KEY): si está definida se envía como `Authorization: Bearer` (p. ej. la API key de Strata). */
export const llmApiKey = (env: Record<string, string | undefined> = process.env): string =>
  (env.LLM_API_KEY ?? "").trim();

export interface ChatRequest {
  baseUrl: string;
  model: string;
  messages: { role: string; content: string }[];
  /** Pide salida JSON. */
  json?: boolean;
  /**
   * Esquema exacto de la respuesta (implica `json`): el servidor solo deja generar JSON con esa forma. Si el servidor no lo admite (400), se
   * repite la petición en modo «solo JSON» y ya no se le manda más.
   */
  schema?: LlmSchema;
  maxTokens: number;
  temperature: number;
  numCtx?: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
  api?: LlmApi;
}
export interface ChatResponse {
  content: string;
  stats?: OllamaStats;
}

/** El servidor rechazó la petición por su forma (p. ej. un esquema que no entiende): se puede repetir sin esquema. */
class SchemaRefused extends Error {}

export async function chat(r: ChatRequest): Promise<ChatResponse> {
  const useSchema = !!r.schema && schemaEnabled() && !schemaRefused(r.baseUrl);
  const req = useSchema ? r : { ...r, schema: undefined, json: r.json || !!r.schema };
  try {
    return await ((r.api ?? llmApi()) === "openai" ? chatOpenAi(req) : chatOllama(req));
  } catch (e) {
    if (!(e instanceof SchemaRefused)) throw e;
    markSchemaRefused(r.baseUrl);
    return chat({ ...r, schema: undefined, json: true });
  }
}

/** Formato de respuesta en el dialecto OpenAI: esquema exacto, «solo JSON» o libre. */
function openAiFormat(r: ChatRequest) {
  if (r.schema)
    return {
      response_format: {
        type: "json_schema",
        json_schema: { name: r.schema.name, strict: true, schema: r.schema.schema }
      }
    };
  return r.json ? { response_format: { type: "json_object" } } : {};
}

/** Formato de respuesta en Ollama: esquema exacto, «solo JSON» o libre. */
function ollamaFormat(r: ChatRequest) {
  if (r.schema) return { format: r.schema.schema };
  return r.json ? { format: "json" } : {};
}

async function chatOpenAi(r: ChatRequest): Promise<ChatResponse> {
  const f = r.fetch ?? fetch;
  const think = thinkField();
  const key = llmApiKey();
  const res = await f(new URL("/v1/chat/completions", r.baseUrl), {
    method: "POST",
    headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({
      model: r.model || "local",
      messages: r.messages,
      stream: false,
      temperature: r.temperature,
      max_tokens: r.maxTokens,
      ...openAiFormat(r),
      // modelos con razonamiento en llama.cpp: se desactiva por la plantilla de chat (OLLAMA_THINK=off)
      ...(think.think === false ? { chat_template_kwargs: { enable_thinking: false } } : {})
    }),
    signal: AbortSignal.timeout(r.timeoutMs ?? 300_000)
  });
  if (!res.ok) {
    if (r.schema && res.status === 400) throw new SchemaRefused();
    let detail = "";
    try {
      detail = (await res.text()).slice(0, 200);
    } catch {
      /* sin cuerpo */
    }
    // 503 mientras llama-server carga el modelo: se puede reintentar
    throw new AiError(`llama-server respondió ${res.status}${detail ? `: ${detail}` : ""}`, res.status >= 500);
  }
  const b = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
    usage?: { completion_tokens?: number; prompt_tokens?: number };
    timings?: {
      prompt_n?: number;
      prompt_ms?: number;
      predicted_n?: number;
      predicted_ms?: number;
      predicted_per_second?: number;
    };
  };
  const t = b.timings;
  const out = t?.predicted_n ?? b.usage?.completion_tokens;
  observeTokensPerSec(t?.predicted_per_second, out ?? 0);
  return {
    content: b.choices?.[0]?.message?.content ?? "",
    stats: out
      ? {
          totalMs: Math.round((t?.prompt_ms ?? 0) + (t?.predicted_ms ?? 0)),
          loadMs: 0,
          promptTokens: t?.prompt_n ?? b.usage?.prompt_tokens ?? 0,
          promptMs: Math.round(t?.prompt_ms ?? 0),
          outputTokens: out,
          outputMs: Math.round(t?.predicted_ms ?? 0),
          tokensPerSec: Math.round((t?.predicted_per_second ?? 0) * 10) / 10
        }
      : undefined
  };
}

async function chatOllama(r: ChatRequest): Promise<ChatResponse> {
  const f = r.fetch ?? fetch;
  const think = thinkField();
  const res = await f(new URL("/api/chat", r.baseUrl), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: r.model,
      messages: r.messages,
      stream: false,
      ...ollamaFormat(r),
      ...think,
      keep_alive: "30m",
      options: { temperature: r.temperature, num_ctx: r.numCtx ?? 12288, num_predict: r.maxTokens }
    }),
    signal: AbortSignal.timeout(r.timeoutMs ?? 300_000)
  });
  // Ollama anterior a la 0.5 no admite un esquema en `format`: responde 400
  if (!res.ok && r.schema && res.status === 400) throw new SchemaRefused();
  if (!res.ok) throw await ollamaHttpError(res, r.model);
  const body = (await res.json()) as { message?: { content?: string } } & Record<string, number | undefined>;
  const stats = readStats(body);
  observeTokensPerSec(stats?.tokensPerSec, stats?.outputTokens ?? 0);
  return { content: body.message?.content ?? "", stats };
}
