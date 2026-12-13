import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { generateWebglScene } from "@cms/ai";
import { getSetting, setSetting } from "@cms/database";
import { captureWebgl, probeWebgl, webglChrome } from "@cms/renderer";
import { safeEq } from "./safe-eq.js";

/**
 * Sección «WebGL» (libertad creativa): idea visual → el modelo escribe una página HTML con su motor gráfico → vista previa aislada
 * en el panel → grabación a MP4 en un navegador sin red. Historial de prompts (los últimos 40) para reutilizarlos.
 * Excepción deliberada y acotada a esta sección de la regla «la IA no escribe código que se ejecute» (ver docs/WEBGL.md).
 */
interface Item {
  id: string;
  prompt: string;
  at: string;
  parent?: string;
  video?: boolean;
}
type Job = { state: "running" | "done" | "error"; message?: string };
interface Ctx {
  app: FastifyInstance;
  config: Config;
  pool: Pool;
  sign: (id: string, exp: number) => string;
  jobs: Map<string, Job>;
}
const HISTORY = "webgl:history";
const KEEP = 40;
const htmlKey = (id: string) => `webgl:html:${id}`;
const ID = /^[0-9a-f-]{36}$/;
const Body = z.object({
  prompt: z.string().trim().min(3, "describe la idea (mín. 3 caracteres)").max(4000),
  from: z.string().regex(ID).optional()
});
/** CSP de la vista previa: la página del modelo corre en un origen opaco (sandbox), sin red ni acceso al panel. */
const FRAME_CSP =
  "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";

/** Avisa al panel de los errores de JavaScript de la escena (el iframe aislado no se puede leer desde fuera: se lo cuenta él). */
const RELAY =
  '<script>addEventListener("error",function(e){parent.postMessage({webglError:String(e.message||e)},"*")});</script>';
const withRelay = (html: string) =>
  /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + RELAY) : RELAY + html;
/** Rondas de autocorrección: si la escena falla al probarla, el modelo recibe el error y la corrige (con navegador disponible). */
const REPAIRS = 2;

const mp4 = (c: Ctx, id: string) => path.join(c.config.DATA_ROOT, "webgl", `${id}.mp4`);
const history = async (c: Ctx) => (await getSetting<Item[]>(c.pool, HISTORY)) ?? [];
const signed = (c: Ctx, kind: "frame" | "media", id: string) => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `/webgl-${kind}/${id}${kind === "media" ? ".mp4" : ""}?exp=${exp}&sig=${c.sign(id, exp)}`;
};
const okSig = (c: Ctx, id: string, q: { exp?: string; sig?: string }) => {
  const exp = Number(q.exp);
  return (
    ID.test(id) &&
    Number.isInteger(exp) &&
    exp >= Date.now() / 1000 &&
    typeof q.sig === "string" &&
    safeEq(q.sig, c.sign(id, exp))
  );
};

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
  signedRoutes(c);
}

function historyRoutes(c: Ctx) {
  c.app.get("/v1/admin/webgl/history", async () => ({ items: await history(c), canRender: !!webglChrome() }));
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
    await setSetting(
      c.pool,
      HISTORY,
      (await history(c)).filter((x) => x.id !== id)
    );
    await setSetting(c.pool, htmlKey(id), null);
    await rm(mp4(c, id), { force: true });
    return { ok: true };
  });
}

/** Lo que se va contando al panel mientras se genera: fase (modelo, prueba, corrección) y métricas del streaming. */
type Emit = (e: Record<string, unknown>) => void;

/** Genera (con autocorrección) y guarda en el historial. `emit` recibe el progreso si la petición es en streaming. */
async function produce(c: Ctx, body: z.infer<typeof Body>, emit: Emit = () => undefined) {
  const previous = body.from ? await getSetting<string>(c.pool, htmlKey(body.from)) : undefined;
  const { config } = c;
  const opts = {
    baseUrl: config.OLLAMA_BASE_URL,
    model: config.OLLAMA_MODEL,
    numCtx: config.OLLAMA_NUM_CTX,
    allowRemote: config.ALLOW_REMOTE_OLLAMA
  };
  const first = await generateWebglScene(body.prompt, opts, previous, (p) => emit({ step: "model", round: 0, ...p }));
  const r = await selfRepair(first, opts, emit);
  const item: Item = {
    id: randomUUID(),
    prompt: body.prompt,
    at: new Date().toISOString(),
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
    const now = Date.now();
    calls = calls.filter((t) => now - t < 60_000);
    if (calls.length >= 6)
      return reply
        .code(429)
        .send({ error: "too_many_requests", message: "Demasiadas generaciones: espera un minuto." });
    calls.push(now);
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

/** Grabación a MP4 en segundo plano (una a la vez); el panel consulta el estado en GET /v1/admin/webgl/:id. */
function renderRoute(c: Ctx) {
  let busy = false;
  const run = async (id: string, html: string) => {
    try {
      await mkdir(path.dirname(mp4(c, id)), { recursive: true });
      await captureWebgl(html, mp4(c, id), { ffmpeg: c.config.FFMPEG_PATH });
      c.jobs.set(id, { state: "done" });
      await setSetting(
        c.pool,
        HISTORY,
        (await history(c)).map((x) => (x.id === id ? { ...x, video: true } : x))
      );
    } catch (e) {
      c.jobs.set(id, { state: "error", message: e instanceof Error ? e.message : String(e) });
    } finally {
      busy = false;
    }
  };
  c.app.post<{ Params: { id: string } }>("/v1/admin/webgl/:id/render", async (req, reply) => {
    const { id } = req.params;
    if (!ID.test(id)) return reply.code(400).send({ error: "bad_id" });
    const html = await getSetting<string>(c.pool, htmlKey(id));
    if (!html) return reply.code(404).send({ error: "not_found" });
    if (!webglChrome())
      return reply.code(409).send({
        error: "no_browser",
        message: "Para grabar hace falta la imagen con HYPERFRAMES=true (o CHROME_PATH)."
      });
    if (busy) return reply.code(409).send({ error: "busy", message: "Ya se está grabando otra escena." });
    busy = true;
    c.jobs.set(id, { state: "running" });
    void run(id, html);
    return reply.code(202).send({ state: "running" });
  });
}

/** Vista previa y vídeo con enlace firmado y caducable (un iframe o un <video> no pueden enviar la cabecera x-api-key). */
function signedRoutes(c: Ctx) {
  type Q = { exp?: string; sig?: string };
  c.app.get<{ Params: { id: string }; Querystring: Q }>("/webgl-frame/:id", async (req, reply) => {
    if (!okSig(c, req.params.id, req.query)) return reply.code(403).send({ error: "forbidden" });
    const html = await getSetting<string>(c.pool, htmlKey(req.params.id));
    if (!html) return reply.code(404).send({ error: "not_found" });
    return reply
      .type("text/html; charset=utf-8")
      .header("content-security-policy", FRAME_CSP)
      .header("cache-control", "private, no-store")
      .header("x-content-type-options", "nosniff")
      .send(withRelay(html));
  });
  c.app.get<{ Params: { name: string }; Querystring: Q }>("/webgl-media/:name", async (req, reply) => {
    const id = req.params.name.replace(/\.mp4$/i, "");
    if (!/\.mp4$/i.test(req.params.name) || !okSig(c, id, req.query))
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
  emit: Emit = () => undefined
) {
  let cur = first;
  const probe = async (round: number) => {
    emit({ step: "probe", round });
    return probeWebgl(cur.html);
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
