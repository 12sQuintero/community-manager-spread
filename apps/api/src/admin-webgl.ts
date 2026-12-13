import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { rm, stat } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import type { z } from "zod";
import { generateWebglScene } from "@cms/ai";
import { getSetting, setSetting } from "@cms/database";
import { closeWebglBrowser, probeWebgl, webglChrome, withThree } from "@cms/renderer";
import { produceActs } from "./admin-webgl-acts.js";
import { publishRoute, renderRoute } from "./admin-webgl-record.js";
import {
  Body,
  type Ctx,
  FRAME_CSP,
  HISTORY,
  history,
  htmlKey,
  ID,
  type Item,
  KEEP,
  mp4,
  okSig,
  REPAIRS,
  samePrompt,
  signed,
  withRelay
} from "./admin-webgl-store.js";

/**
 * Sección «WebGL» (libertad creativa): idea visual → el modelo escribe una página HTML con su motor gráfico → vista previa aislada
 * en el panel → grabación a MP4 en un navegador sin red. Historial de prompts (los últimos 40) para reutilizarlos.
 * Excepción deliberada y acotada a esta sección de la regla «la IA no escribe código que se ejecute» (ver docs/WEBGL.md).
 */
export function registerAdminWebgl(
  app: FastifyInstance,
  config: Config,
  pool: Pool,
  sign: (id: string, exp: number) => string
) {
  const c: Ctx = { app, config, pool, sign, jobs: new Map() };
  historyRoutes(c);
  generateRoute(c);
  renderRoute(c);
  publishRoute(c);
  signedRoutes(c);
  // el navegador compartido de pruebas y grabaciones se cierra con el servidor
  app.addHook("onClose", async () => closeWebglBrowser());
}

function historyRoutes(c: Ctx) {
  c.app.get("/v1/admin/webgl/history", async () => ({
    // el MP4 puede haberse borrado al eliminar el vídeo rechazado en «Vídeos»: solo se enlaza si sigue en disco
    items: await Promise.all(
      (await history(c)).map(async (x) => ({
        ...x,
        videoUrl: x.video && (await stat(mp4(c, x.id)).catch(() => undefined)) ? signed(c, "media", x.id) : null
      }))
    ),
    canRender: !!webglChrome()
  }));
  // estado de la grabación SOLO (unos bytes): el panel lo consulta cada pocos segundos sin descargar la escena entera
  c.app.get<{ Params: { id: string } }>("/v1/admin/webgl/:id/job", async (req, reply) => {
    if (!ID.test(req.params.id)) return reply.code(400).send({ error: "bad_id" });
    return c.jobs.get(req.params.id) ?? { state: "none" };
  });
  c.app.get<{ Params: { id: string } }>("/v1/admin/webgl/:id", async (req, reply) => {
    const { id } = req.params;
    if (!ID.test(id)) return reply.code(400).send({ error: "bad_id" });
    const item = (await history(c)).find((x) => x.id === id);
    const html = await getSetting<string>(c.pool, htmlKey(id));
    if (!item || !html) return reply.code(404).send({ error: "not_found" });
    const hasVideo = !!(await stat(mp4(c, id)).catch(() => undefined));
    return {
      ...item,
      html,
      job: c.jobs.get(id) ?? null,
      frameUrl: signed(c, "frame", id),
      videoUrl: hasVideo ? signed(c, "media", id) : null
    };
  });
  c.app.delete<{ Params: { id: string } }>("/v1/admin/webgl/:id", async (req, reply) => {
    const { id } = req.params;
    if (!ID.test(id)) return reply.code(400).send({ error: "bad_id" });
    const all = await history(c);
    await setSetting(
      c.pool,
      HISTORY,
      all.filter((x) => x.id !== id)
    );
    await setSetting(c.pool, htmlKey(id), null);
    // si se pasó a «Vídeos» (articleId), ese MP4 es el vídeo publicable: no se borra aquí (se borra desde «Vídeos»)
    if (!all.find((x) => x.id === id)?.articleId) await rm(mp4(c, id), { force: true });
    return { ok: true };
  });
}

/** Lo que se va contando al panel mientras se genera: fase (modelo, prueba, corrección) y métricas del streaming. */
type Emit = (e: Record<string, unknown>) => void;

/** Genera (con autocorrección) y guarda en el historial. `emit` recibe el progreso si la petición es en streaming. */
/** Escena ya generada con la misma idea (sin iteraciones), si la hay. */
async function cachedScene(c: Ctx, prompt: string, mode?: string) {
  const key = samePrompt(prompt);
  const acts = mode === "acts";
  const item = (await history(c)).find(
    (x) => !x.parent && samePrompt(x.prompt) === key && (x.mode === "acts") === acts
  );
  const html = item ? await getSetting<string>(c.pool, htmlKey(item.id)) : undefined;
  return item && html ? { item, html } : undefined;
}

async function produce(c: Ctx, body: z.infer<typeof Body>, emit: Emit = () => undefined) {
  // AHORRO DE MODELO: la misma idea (sin iterar) reutiliza la escena ya generada en vez de volver a llamar al LLM
  if (!body.from && !body.force) {
    const cached = await cachedScene(c, body.prompt, body.mode);
    if (cached) {
      const { item: hit, html } = cached;
      emit({ step: "cache" });
      return {
        ...hit,
        html,
        cached: true,
        repairs: 0,
        errors: [],
        frameUrl: signed(c, "frame", hit.id),
        videoUrl: null
      };
    }
  }
  const previous = body.from ? await getSetting<string>(c.pool, htmlKey(body.from)) : undefined;
  const { config } = c;
  const opts = {
    baseUrl: config.OLLAMA_BASE_URL,
    model: config.OLLAMA_MODEL,
    numCtx: config.OLLAMA_NUM_CTX,
    allowRemote: config.ALLOW_REMOTE_OLLAMA
  };
  // por actos solo al crear: iterar una versión ya montada se hace sobre la página entera
  const acts = body.mode === "acts" && !previous;
  const r = acts
    ? await produceActs(body.prompt, opts, emit, config.WEBGL_GPU)
    : await selfRepair(
        await generateWebglScene(body.prompt, opts, previous, (p) => emit({ step: "model", round: 0, ...p })),
        opts,
        emit,
        config.WEBGL_GPU
      );
  const item: Item = {
    id: randomUUID(),
    prompt: body.prompt,
    at: new Date().toISOString(),
    ...(acts ? { mode: "acts" as const } : {}),
    ...(body.from ? { parent: body.from } : {})
  };
  await setSetting(c.pool, htmlKey(item.id), r.html);
  const all = [item, ...(await history(c))];
  for (const old of all.slice(KEEP)) await setSetting(c.pool, htmlKey(old.id), null).catch(() => undefined);
  await setSetting(c.pool, HISTORY, all.slice(0, KEEP));
  return {
    ...item,
    html: r.html,
    stats: r.stats,
    repairs: r.repairs,
    errors: r.errors,
    ...("plan" in r ? { plan: r.plan } : {}),
    frameUrl: signed(c, "frame", item.id),
    videoUrl: null
  };
}

function generateRoute(c: Ctx) {
  // cada generación es una llamada larga al modelo: como mucho 6 por minuto
  let calls: number[] = [];
  c.app.post<{ Querystring: { stream?: string } }>("/v1/admin/webgl/generate", async (req, reply) => {
    const b = Body.safeParse(req.body);
    if (!b.success)
      return reply.code(400).send({ error: "invalid_body", message: b.error.issues.map((i) => i.message).join("; ") });
    // el límite solo cuenta las llamadas al modelo: una idea repetida (caché) no lo consume
    const willCallModel = !!b.data.from || !!b.data.force || !(await cachedScene(c, b.data.prompt, b.data.mode));
    const now = Date.now();
    calls = calls.filter((t) => now - t < 60_000);
    if (willCallModel && calls.length >= 6)
      return reply
        .code(429)
        .send({ error: "too_many_requests", message: "Demasiadas generaciones: espera un minuto." });
    if (willCallModel) calls.push(now);
    if (req.query.stream !== "1") {
      try {
        return await produce(c, b.data);
      } catch (e) {
        return reply.code(502).send({ error: "model_failed", message: e instanceof Error ? e.message : String(e) });
      }
    }
    // STREAMING (eventos SSE): el panel enseña la espera hasta el primer token, los tokens, la velocidad y cada fase
    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      connection: "keep-alive"
    });
    const send: Emit = (e) => raw.write(`data: ${JSON.stringify(e)}\n\n`);
    try {
      send({ type: "done", result: await produce(c, b.data, (e) => send({ type: "progress", ...e })) });
    } catch (e) {
      send({ type: "error", message: e instanceof Error ? e.message : String(e) });
    }
    raw.end();
  });
}

/** Vista previa y vídeo con enlace firmado y caducable (un iframe o un <video> no pueden enviar la cabecera x-api-key). */
function signedRoutes(c: Ctx) {
  type Q = { exp?: string; sig?: string };
  c.app.get<{ Params: { id: string }; Querystring: Q }>("/webgl-frame/:id", async (req, reply) => {
    if (!okSig(c, "frame", req.params.id, req.query)) return reply.code(403).send({ error: "forbidden" });
    const html = await getSetting<string>(c.pool, htmlKey(req.params.id));
    if (!html) return reply.code(404).send({ error: "not_found" });
    reply
      .type("text/html; charset=utf-8")
      .header("content-security-policy", FRAME_CSP)
      .header("cache-control", "private, no-store")
      .header("x-content-type-options", "nosniff")
      .header("vary", "accept-encoding");
    const page = withRelay(await withThree(html));
    // la página lleva Three.js dentro (≈ 750 KB): comprimida viaja ≈ 4 veces menos
    if (!/\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""))) return reply.send(page);
    return reply.header("content-encoding", "gzip").send(gzipSync(page, { level: 6 }));
  });
  c.app.get<{ Params: { name: string }; Querystring: Q }>("/webgl-media/:name", async (req, reply) => {
    const id = req.params.name.replace(/\.mp4$/i, "");
    if (!/\.mp4$/i.test(req.params.name) || !okSig(c, "media", id, req.query))
      return reply.code(403).send({ error: "forbidden" });
    const f = mp4(c, id);
    const s = await stat(f).catch(() => undefined);
    if (!s) return reply.code(404).send({ error: "not_found" });
    return reply
      .type("video/mp4")
      .header("content-length", s.size)
      .header("cache-control", "private, no-store")
      .send(createReadStream(f));
  });
}

/** Prueba la escena en el navegador aislado y, si da errores, se la devuelve al modelo para que los corrija (hasta REPAIRS veces). */
async function selfRepair(
  first: { html: string; stats?: unknown },
  opts: Parameters<typeof generateWebglScene>[1],
  emit: Emit = () => undefined,
  gpu = false
) {
  let cur = first;
  const probe = async (round: number) => {
    emit({ step: "probe", round });
    return probeWebgl(cur.html, { gpu });
  };
  let errors = webglChrome() ? await probe(0) : [];
  let repairs = 0;
  while (errors.length && repairs < REPAIRS) {
    repairs++;
    emit({ step: "repair", round: repairs, errors });
    const fix = `La página falla al ejecutarse. Corrige estos errores SIN cambiar la idea ni el estilo, y respeta el contrato técnico y las reglas de programación:\n- ${errors.join("\n- ")}`;
    cur = await generateWebglScene(fix, opts, cur.html, (p) => emit({ step: "model", round: repairs, ...p })).catch(
      () => cur
    );
    errors = await probe(repairs);
  }
  return { ...cur, repairs, errors };
}
