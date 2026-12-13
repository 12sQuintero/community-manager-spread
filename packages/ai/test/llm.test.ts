import { describe, expect, it } from "vitest";
import { AiError, chat, fixScriptWithOllama, llmApi, planTopic } from "../src/index.js";

/** Dialecto de llama-server (llama.cpp): POST /v1/chat/completions, compatible con OpenAI. */
describe("dos dialectos del modelo local: Ollama y llama-server", () => {
  it("LLM_API: openai solo si se pide; por defecto ollama", () => {
    expect(llmApi({})).toBe("ollama");
    expect(llmApi({ LLM_API: "OpenAI" })).toBe("openai");
    expect(llmApi({ LLM_API: "otra-cosa" })).toBe("ollama");
  });
  it("ollama: /api/chat con format json, num_predict y num_ctx", async () => {
    let url = "";
    let body: Record<string, any> = {};
    const f = (async (u: URL, init: RequestInit) => {
      url = String(u);
      body = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ message: { content: "{}" }, eval_count: 10, eval_duration: 1e9 }));
    }) as unknown as typeof fetch;
    const r = await chat({
      api: "ollama",
      baseUrl: "http://127.0.0.1:11434",
      model: "m",
      messages: [{ role: "user", content: "x" }],
      json: true,
      maxTokens: 50,
      temperature: 0.2,
      numCtx: 8192,
      fetch: f
    });
    expect(url).toBe("http://127.0.0.1:11434/api/chat");
    expect(body).toMatchObject({ format: "json", options: { num_predict: 50, num_ctx: 8192, temperature: 0.2 } });
    expect(r.stats?.tokensPerSec).toBe(10);
  });
  it("openai: /v1/chat/completions con response_format json y max_tokens; lee el texto y las tasas de llama.cpp", async () => {
    let url = "";
    let body: Record<string, any> = {};
    const f = (async (u: URL, init: RequestInit) => {
      url = String(u);
      body = JSON.parse(String(init.body));
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"a":1}' } }],
          timings: { prompt_n: 900, prompt_ms: 1100, predicted_n: 120, predicted_ms: 2700, predicted_per_second: 44.4 }
        })
      );
    }) as unknown as typeof fetch;
    const r = await chat({
      api: "openai",
      baseUrl: "http://127.0.0.1:8080",
      model: "qwen4",
      messages: [{ role: "user", content: "x" }],
      json: true,
      maxTokens: 700,
      temperature: 0.2,
      fetch: f
    });
    expect(url).toBe("http://127.0.0.1:8080/v1/chat/completions");
    expect(body).toMatchObject({
      model: "qwen4",
      max_tokens: 700,
      temperature: 0.2,
      stream: false,
      response_format: { type: "json_object" }
    });
    expect(body.options).toBeUndefined();
    expect(r.content).toBe('{"a":1}');
    expect(r.stats).toMatchObject({ outputTokens: 120, promptTokens: 900, tokensPerSec: 44.4 });
  });
  it("openai: OLLAMA_THINK=off desactiva el razonamiento por la plantilla de chat; un 503 (cargando el modelo) es reintentable", async () => {
    let body: Record<string, any> = {};
    const ok = (async (_u: URL, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ choices: [{ message: { content: "hola" } }] }));
    }) as unknown as typeof fetch;
    process.env.OLLAMA_THINK = "off";
    try {
      await chat({
        api: "openai",
        baseUrl: "http://127.0.0.1:8080",
        model: "m",
        messages: [],
        maxTokens: 10,
        temperature: 0.3,
        fetch: ok
      });
      expect(body.chat_template_kwargs).toEqual({ enable_thinking: false });
    } finally {
      delete process.env.OLLAMA_THINK;
    }
    const loading = (async () => new Response("Loading model", { status: 503 })) as unknown as typeof fetch;
    const e = await chat({
      api: "openai",
      baseUrl: "http://127.0.0.1:8080",
      model: "m",
      messages: [],
      maxTokens: 10,
      temperature: 0.3,
      fetch: loading
    }).catch((x) => x);
    expect(e).toBeInstanceOf(AiError);
    expect(e.retryable).toBe(true);
    expect(e.message).toMatch(/llama-server respondió 503/);
  });
  it("el plan de búsqueda y la revisión del guion funcionan igual con llama-server (LLM_API=openai)", async () => {
    const plan = {
      title: "Bolsa y elecciones",
      queries: ["ibex 35 elecciones"],
      instruments: ["IBEX 35"],
      events: [],
      compare: false
    };
    const GOOD =
      "Tras las elecciones de 2023 el IBEX 35 cayó un 0,3 % en la sesión. En 2026 apenas se movió en la primera sesión posterior. Indra cotiza a 65,96 euros y sube.";
    const f = (async (u: URL, init: RequestInit) => {
      expect(String(u)).toContain("/v1/chat/completions");
      const b = JSON.parse(String(init.body)) as { messages: { content: string }[] };
      const content = /documentación financiera/.test(b.messages[0]!.content) ? JSON.stringify(plan) : GOOD;
      return new Response(JSON.stringify({ choices: [{ message: { content } }] }));
    }) as unknown as typeof fetch;
    process.env.LLM_API = "openai";
    try {
      const p = await planTopic("bolsa y elecciones", { baseUrl: "http://127.0.0.1:8080", model: "m", fetch: f });
      expect(p.plan?.title).toBe("Bolsa y elecciones");
      const r = await fixScriptWithOllama(
        { title: "t", content: "informe " + "x ".repeat(200), url: "u", language: "es" },
        "guion malo",
        ["quita lo inventado"],
        { baseUrl: "http://127.0.0.1:8080", model: "m", fetch: f }
      );
      expect(r.script).toBe(GOOD);
    } finally {
      delete process.env.LLM_API;
    }
  });
});

/** Cuerpo de respuesta en streaming a partir de líneas de texto. */
const body = (lines: string[]) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      for (const l of lines) c.enqueue(new TextEncoder().encode(l));
      c.close();
    }
  });

describe("chatStream: progreso real de la petición (TTFT, tokens, velocidad)", () => {
  it("Ollama (NDJSON): junta el texto, avisa de cada fase y lee las estadísticas finales", async () => {
    const { chatStream } = await import("../src/llm-stream.js");
    const lines = [
      ...Array.from({ length: 16 }, (_, i) => `${JSON.stringify({ message: { content: `t${i} ` }, done: false })}\n`),
      `${JSON.stringify({ message: { content: "" }, done: true, eval_count: 16, eval_duration: 8e8, prompt_eval_count: 100, prompt_eval_duration: 2e8, total_duration: 1e9 })}\n`
    ];
    const seen: string[] = [];
    const r = await chatStream(
      {
        baseUrl: "http://127.0.0.1:11434",
        model: "m",
        messages: [],
        maxTokens: 10,
        temperature: 0,
        api: "ollama",
        fetch: (async () => new Response(body(lines))) as typeof fetch
      },
      (p) => seen.push(`${p.phase}:${p.tokens}`)
    );
    expect(r.content).toBe(Array.from({ length: 16 }, (_, i) => `t${i} `).join(""));
    expect(r.stats).toMatchObject({ outputTokens: 16, promptTokens: 100 });
    expect(seen[0]).toBe("waiting:0");
    expect(seen).toContain("writing:8");
    expect(seen.at(-1)).toBe("done:16");
  });
  it("llama-server (SSE): lee los «data: …» con delta y termina en [DONE]", async () => {
    const { chatStream } = await import("../src/llm-stream.js");
    const lines = [
      `data: ${JSON.stringify({ choices: [{ delta: { content: "<!doctype " } }] })}\n\n`,
      `data: ${JSON.stringify({ choices: [{ delta: { content: "html>" } }] })}\n\n`,
      "data: [DONE]\n\n"
    ];
    const r = await chatStream(
      {
        baseUrl: "http://127.0.0.1:8080",
        model: "m",
        messages: [],
        maxTokens: 10,
        temperature: 0,
        api: "openai",
        fetch: (async () => new Response(body(lines))) as typeof fetch
      },
      () => undefined
    );
    expect(r.content).toBe("<!doctype html>");
  });
});
