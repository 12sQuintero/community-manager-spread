import { AiError, ollamaHttpError, readStats, type OllamaStats } from "./index.js";
import { llmApi, llmApiKey, type ChatRequest, type ChatResponse } from "./llm.js";
import { thinkField } from "./think.js";
import { observeTokensPerSec } from "./profile.js";

/**
 * Igual que `chat`, pero en STREAMING: va contando lo que llega para que el panel enseñe el progreso real de la petición
 * (espera hasta el primer token = TTFT, tokens generados, velocidad y duración). Ollama manda NDJSON; llama-server, SSE.
 */
export interface StreamProgress {
  /** «waiting» hasta el primer token; «writing» mientras genera; «done» al terminar. */
  phase: "waiting" | "writing" | "done";
  elapsedMs: number;
  ttftMs?: number;
  tokens: number;
  tokensPerSec?: number;
  /** Tiempo que el modelo se queda cargado en memoria tras la petición (Ollama `keep_alive`). */
  keepAliveSec?: number;
  stats?: OllamaStats;
}
type Line = (json: Record<string, unknown>) => void;

/** Lee el cuerpo por líneas (NDJSON o SSE `data: …`) y llama a `onLine` con cada objeto JSON. */
async function readLines(body: ReadableStream<Uint8Array>, onLine: Line) {
  const dec = new TextDecoder();
  let buf = "";
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    buf += dec.decode(chunk, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) {
      const raw = buf
        .slice(0, i)
        .trim()
        .replace(/^data:\s*/, "");
      buf = buf.slice(i + 1);
      if (!raw || raw === "[DONE]") continue;
      try {
        onLine(JSON.parse(raw) as Record<string, unknown>);
      } catch {
        /* línea incompleta o comentario */
      }
    }
  }
}

const KEEP_ALIVE_SEC = 30 * 60;

export async function chatStream(r: ChatRequest, onProgress: (p: StreamProgress) => void): Promise<ChatResponse> {
  const f = r.fetch ?? fetch;
  const api = r.api ?? llmApi();
  const think = thinkField();
  const t0 = Date.now();
  let content = "",
    tokens = 0,
    ttft: number | undefined,
    stats: OllamaStats | undefined;
  const tick = (phase: StreamProgress["phase"]) => {
    const el = Date.now() - t0;
    const gen = ttft === undefined ? 0 : el - ttft;
    onProgress({
      phase,
      elapsedMs: el,
      ttftMs: ttft,
      tokens,
      tokensPerSec: gen > 300 ? Math.round((tokens / gen) * 10000) / 10 : undefined,
      keepAliveSec: api === "ollama" ? KEEP_ALIVE_SEC : undefined,
      stats
    });
  };
  const piece = (s: string | undefined) => {
    if (!s) return;
    if (ttft === undefined) ttft = Date.now() - t0;
    content += s;
    tokens++;
    if (tokens % 8 === 0) tick("writing");
  };
  tick("waiting");
  const res =
    api === "openai"
      ? await f(new URL("/v1/chat/completions", r.baseUrl), {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(llmApiKey() ? { authorization: `Bearer ${llmApiKey()}` } : {})
          },
          body: JSON.stringify({
            model: r.model || "local",
            messages: r.messages,
            stream: true,
            temperature: r.temperature,
            max_tokens: r.maxTokens,
            ...(think.think === false ? { chat_template_kwargs: { enable_thinking: false } } : {})
          }),
          signal: AbortSignal.timeout(r.timeoutMs ?? 300_000)
        })
      : await f(new URL("/api/chat", r.baseUrl), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            model: r.model,
            messages: r.messages,
            stream: true,
            ...think,
            keep_alive: "30m",
            options: { temperature: r.temperature, num_ctx: r.numCtx ?? 12288, num_predict: r.maxTokens }
          }),
          signal: AbortSignal.timeout(r.timeoutMs ?? 300_000)
        });
  if (!res.ok) {
    if (api === "ollama") throw await ollamaHttpError(res, r.model);
    const detail = (await res.text().catch(() => "")).slice(0, 200);
    throw new AiError(`llama-server respondió ${res.status}${detail ? `: ${detail}` : ""}`, res.status >= 500);
  }
  if (!res.body) throw new AiError("El modelo no devolvió cuerpo en streaming", true);
  await readLines(res.body, (j) => {
    if (api === "openai") {
      const ch = (j.choices as { delta?: { content?: string } }[] | undefined)?.[0];
      piece(ch?.delta?.content);
    } else {
      piece((j.message as { content?: string } | undefined)?.content);
      if (j.done) stats = readStats(j as Record<string, number | undefined>);
    }
  });
  observeTokensPerSec(stats?.tokensPerSec, stats?.outputTokens ?? tokens);
  tick("done");
  return { content, stats };
}
