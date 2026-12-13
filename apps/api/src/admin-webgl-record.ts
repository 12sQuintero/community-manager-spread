/** Sección WebGL: grabación a MP4 con sonido y paso al sistema de publicación. */
import { createHash } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { getSetting, importExternalVideo } from "@cms/database";
import { captureWebgl, webglChrome } from "@cms/renderer";
import { defaultVoice } from "@cms/tts";
import { AudioOptions, AudioScript, Meta, addSound } from "./admin-webgl-audio.js";
import { type Ctx, history, htmlKey, ID, mp4, patchItem } from "./admin-webgl-store.js";

/** Graba en mudo, añade voz y efectos (según las opciones) y deja el MP4 final. */
async function recordScene(c: Ctx, id: string, html: string, opts: AudioOptions) {
  const dir = path.dirname(mp4(c, id));
  await mkdir(dir, { recursive: true });
  const silent = path.join(dir, `${id}.silent.mp4`);
  const cap = await captureWebgl(html, silent, {
    ffmpeg: c.config.FFMPEG_PATH,
    gpu: c.config.WEBGL_GPU,
    captureWidth: c.config.WEBGL_CAPTURE_WIDTH
  });
  const script = AudioScript.safeParse(cap.audio ?? {});
  const meta = Meta.safeParse(cap.meta ?? {});
  const work = path.join(dir, `${id}-audio`);
  await mkdir(work, { recursive: true });
  try {
    const { narration, warning } = await addSound({
      video: silent,
      out: mp4(c, id),
      dir: work,
      duration: cap.seconds,
      script: script.success ? script.data : { lines: [], sfx: [] },
      opts,
      narratorVoice: c.config.TTS_VOICE || defaultVoice(c.config.CONTENT_LANGUAGE),
      ffmpeg: c.config.FFMPEG_PATH,
      tts: {
        command: c.config.TTS_COMMAND,
        python: c.config.TTS_PYTHON || undefined,
        rate: c.config.TTS_RATE,
        pitch: c.config.TTS_PITCH
      }
    });
    await patchItem(c, id, {
      video: true,
      seconds: cap.seconds,
      narration,
      audio: { voice: opts.voice, sfx: opts.sfx },
      ...(meta.success
        ? { title: meta.data.title, description: meta.data.description, hashtags: meta.data.hashtags }
        : {})
    });
    return warning;
  } finally {
    await rm(silent, { force: true });
    await rm(work, { recursive: true, force: true });
  }
}

/** Grabación a MP4 en segundo plano (una a la vez); el panel consulta el estado en GET /v1/admin/webgl/:id. */
export function renderRoute(c: Ctx) {
  let busy = false;
  c.app.post<{ Params: { id: string }; Body: unknown }>("/v1/admin/webgl/:id/render", async (req, reply) => {
    const { id } = req.params;
    if (!ID.test(id)) return reply.code(400).send({ error: "bad_id" });
    const opts = AudioOptions.safeParse(req.body ?? {});
    if (!opts.success) return reply.code(400).send({ error: "invalid_body" });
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
    void recordScene(c, id, html, opts.data)
      .then((warning) => c.jobs.set(id, { state: "done", ...(warning ? { message: warning } : {}) }))
      .catch((e: unknown) => c.jobs.set(id, { state: "error", message: e instanceof Error ? e.message : String(e) }))
      .finally(() => (busy = false));
    return reply.code(202).send({ state: "running" });
  });
}

/** «Publicar en redes»: el vídeo pasa a «Vídeos» como vídeo aprobado y se publica con las cuentas de siempre. */
export function publishRoute(c: Ctx) {
  c.app.post<{ Params: { id: string } }>("/v1/admin/webgl/:id/to-videos", async (req, reply) => {
    const { id } = req.params;
    if (!ID.test(id)) return reply.code(400).send({ error: "bad_id" });
    const item = (await history(c)).find((x) => x.id === id);
    const file = mp4(c, id);
    const data = await readFile(file).catch(() => undefined);
    if (!item || !data) return reply.code(404).send({ error: "not_found", message: "Graba primero el vídeo." });
    const r = await importExternalVideo(c.pool, {
      externalId: id,
      origin: "webgl",
      title: item.title || item.prompt.slice(0, 90),
      description: item.description || item.prompt.slice(0, 300),
      hashtags: item.hashtags ?? [],
      script: item.narration || item.prompt,
      videoPath: file,
      sha256: createHash("sha256").update(data).digest("hex"),
      durationMs: Math.round((item.seconds ?? 0) * 1000),
      language: c.config.CONTENT_LANGUAGE
    });
    await patchItem(c, id, { articleId: r.id });
    return { articleId: r.id, created: r.created };
  });
}
