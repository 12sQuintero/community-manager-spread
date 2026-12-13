/**
 * Graba una página de la sección «WebGL» a MP4, AISLADA: navegador sin cabeza en el que se bloquea TODA petición de red
 * (solo se permite la propia página en memoria), sin almacenamiento persistente y con tiempo máximo. La página no se reproduce:
 * se congela su bucle (`__frozen`) y se le pide cada fotograma con `__render(t)`; se lee el canvas (más la capa de texto) como
 * PNG y FFmpeg monta el vídeo. Si la página no cumple el contrato (`__render`, `__duration`), falla con un mensaje claro.
 */
import type { BrowserContext } from "puppeteer-core";
import { writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import { chromeFromImage } from "./hyperframes.js";
import { withThree } from "./three-engine.js";
import { withIsolatedContext } from "./webgl-browser.js";

export interface CaptureOptions {
  ffmpeg?: string;
  fps?: number;
  /** Navegador (Chrome/Chromium). Por defecto: el de la imagen Docker (`HYPERFRAMES=true`) o `CHROME_PATH`. */
  chrome?: string;
  maxSeconds?: number;
  /** Ancho al que dibuja el 3D al grabar (360–1080; FFmpeg escala a 1080×1920). Medido de punta a punta: 720 → 540 = −6 % (la CPU ya va saturada). */
  captureWidth?: number;
  /** Usar la GPU del equipo en vez de SwiftShader (CPU); si no hay WebGL por GPU, se vuelve a CPU sola. */
  gpu?: boolean;
}

export const webglChrome = (): string | undefined => chromeFromImage()?.exe ?? process.env.CHROME_PATH;

type Win = { __frozen?: boolean; __render: (t: number) => void; __duration?: unknown };

/**
 * Pestaña aislada: TODA petición de red se bloquea (solo la propia página en memoria). `capture` marca la grabación antes de que corra la
 * escena: la plantilla 3D dibuja entonces a `captureWidth` (por defecto 720) y sin antialias; FFmpeg escala a 1080×1920.
 */
async function isolatedTab(ctx: BrowserContext, captureWidth = 0) {
  const page = await ctx.newPage();
  await page.setViewport({ width: 540, height: 960 });
  await page.setRequestInterception(true);
  page.on("request", (r) => void (r.url().startsWith("data:") ? r.continue() : r.abort("blockedbyclient")));
  if (captureWidth)
    await page.evaluateOnNewDocument((w: number) => {
      const win = window as unknown as { __cmsCapture: boolean; __cmsCaptureW: number };
      win.__cmsCapture = true;
      win.__cmsCaptureW = w;
    }, captureWidth);
  return page;
}

/**
 * Pestañas que graban a la vez (cada fotograma depende solo de t: se reparten sin coordinación). Medido con 4 núcleos: 2 → −23 %,
 * 4 → −29 %. Con más núcleos se usan más (la mitad, entre 2 y 6).
 */
const TABS = Math.min(6, Math.max(2, Math.floor(os.availableParallelism() / 2)));

/** FFmpeg que recibe JPEG por la entrada estándar y escribe el MP4 vertical. */
function encoder(ffmpeg: string, fps: number, out: string) {
  const ff = spawn(
    ffmpeg,
    [
      "-v",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-c:v",
      "mjpeg",
      "-framerate",
      String(fps),
      "-i",
      "-",
      "-vf",
      "scale=1080:1920:force_original_aspect_ratio=decrease:flags=lanczos,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=0x0b0e14",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "20",
      "-preset",
      "veryfast",
      "-movflags",
      "+faststart",
      out
    ],
    { stdio: ["pipe", "ignore", "pipe"] }
  );
  let err = "";
  ff.stderr.on("data", (d) => (err += String(d)));
  // sin estos manejadores, un FFMPEG_PATH erróneo (ENOENT) o un EPIPE si FFmpeg se cae tumbarían la API entera
  ff.stdin.on("error", () => undefined);
  const done = new Promise<void>((res, rej) => {
    ff.on("error", (e) => rej(new Error(`ffmpeg: ${e.message}`)));
    ff.on("close", (code) => (code === 0 ? res() : rej(new Error(`ffmpeg: ${err.slice(0, 300) || `código ${code}`}`))));
  });
  done.catch(() => undefined); // se espera más abajo; evita «unhandled rejection» si la grabación falla antes
  return { ff, done };
}

/** Dibuja el instante t en la página y devuelve las capas de canvas fundidas en un JPEG (base64). Se ejecuta DENTRO del navegador. */
function frameAt(t: number): string {
  const w = window as unknown as Win & { __cmsOut?: HTMLCanvasElement; __cmsLayers?: HTMLCanvasElement[] };
  w.__frozen = true;
  w.__render(t);

  // el lienzo de salida y la lista de capas se crean UNA vez: crear un lienzo de 1080×1920 por fotograma multiplicaba el tiempo
  w.__cmsLayers ??= [...document.querySelectorAll("canvas")].filter((c) => c.width >= 200 && c.height >= 200);
  const base = (document.getElementById("stage") as HTMLCanvasElement | null) ?? w.__cmsLayers[0];
  if (!base) return "";
  if (!w.__cmsOut) {
    w.__cmsOut = document.createElement("canvas");
    w.__cmsOut.width = base.width;
    w.__cmsOut.height = base.height;
  }
  const o = w.__cmsOut;
  const g = o.getContext("2d")!;
  g.fillStyle = "#0b0e14";
  g.fillRect(0, 0, o.width, o.height);
  for (const c of w.__cmsLayers) g.drawImage(c, 0, 0, o.width, o.height);
  // JPEG de alta calidad: el vídeo final ya es H.264 con pérdida, y pesa ≈ 5× menos que PNG (menos transferencia y decodificación)
  return o.toDataURL("image/jpeg", 0.95).split(",")[1] ?? "";
}

/** Guion de sonido que declara la página (`window.__audio`) y datos para publicar (`window.__meta`); se validan en la API. */
export interface CaptureResult {
  seconds: number;
  frames: number;
  audio?: unknown;
  meta?: unknown;
}

export async function captureWebgl(html: string, out: string, o: CaptureOptions = {}): Promise<CaptureResult> {
  const exe = o.chrome ?? webglChrome();
  if (!exe)
    throw new Error("No hay navegador para grabar: construye la imagen con HYPERFRAMES=true o define CHROME_PATH");
  return withIsolatedContext(exe, !!o.gpu, (ctx) => captureIn(ctx, html, out, o));
}

async function captureIn(ctx: BrowserContext, html: string, out: string, o: CaptureOptions): Promise<CaptureResult> {
  const page = await isolatedTab(ctx);
  const src = await withThree(html);
  await page.setContent(src, { waitUntil: "load", timeout: 20_000 });
  const dur = await page
    .waitForFunction(
      () =>
        typeof (window as unknown as Win).__render === "function" && Number((window as unknown as Win).__duration) > 0,
      { timeout: 15_000 }
    )
    .then(
      () => page.evaluate(() => Number((window as unknown as Win).__duration)),
      () => {
        throw new Error(
          "La página no define window.__render(t) y window.__duration: pide al modelo que respete el contrato"
        );
      }
    );
  const fps = o.fps ?? 24;
  const seconds = Math.min(o.maxSeconds ?? 40, Math.max(1, dur));
  const frames = Math.round(seconds * fps);
  // pestañas de grabación (modo rápido) con la misma página; la primera solo sirvió para validar y leer el guion
  const tabs = await Promise.all(
    Array.from({ length: TABS }, async () => {
      const t = await isolatedTab(ctx, Math.min(1080, Math.max(360, Math.round(o.captureWidth ?? 720))));
      await t.setContent(src, { waitUntil: "load", timeout: 20_000 });
      await t.waitForFunction(() => typeof (window as unknown as Win).__render === "function", { timeout: 15_000 });
      return t;
    })
  );
  const { ff, done } = encoder(o.ffmpeg ?? "ffmpeg", fps, out);
  const ready = new Map<number, Buffer>();
  let next = 0;
  const flush = async () => {
    while (ready.has(next)) {
      const buf = ready.get(next)!;
      ready.delete(next++);
      // si FFmpeg muere mientras se espera «drain», `done` falla y corta la espera (antes se quedaba colgada)
      if (!ff.stdin.write(buf)) await Promise.race([new Promise((r) => ff.stdin.once("drain", r)), done]);
    }
  };
  const t0 = Date.now();
  try {
    await Promise.all(
      tabs.map(async (tab, k) => {
        for (let f = k; f < frames; f += TABS) {
          const b64 = await tab.evaluate(frameAt, f / fps);
          if (!b64) throw new Error("La página no tiene un canvas que grabar");
          ready.set(f, Buffer.from(b64, "base64"));
          await flush();
        }
      })
    );
    await flush();
  } catch (e) {
    ff.kill("SIGKILL"); // nada de FFmpeg vivo con un MP4 a medias
    throw e;
  }
  if (process.env.CMS_PROF) console.log("PROF ms/fotograma", Math.round((Date.now() - t0) / frames));
  ff.stdin.end();
  await done;
  const extra = await page.evaluate(() => {
    const w = window as unknown as { __audio?: unknown; __meta?: unknown };
    return JSON.parse(JSON.stringify({ audio: w.__audio ?? null, meta: w.__meta ?? null })) as {
      audio: unknown;
      meta: unknown;
    };
  });
  return { seconds, frames, audio: extra.audio ?? undefined, meta: extra.meta ?? undefined };
}

/** Guarda el HTML junto al vídeo (para descargarlo o depurarlo). */
export const saveHtml = (file: string, html: string) => writeFile(file, html, "utf8");

/**
 * Prueba la página sin grabar: la carga aislada, comprueba el contrato y dibuja 3 instantes (inicio, mitad, final). Devuelve los
 * errores de JavaScript encontrados (vacío = válida). Sirve para que el modelo corrija su propio código antes de enseñarlo.
 */
export async function probeWebgl(html: string, o: { chrome?: string; gpu?: boolean } = {}): Promise<string[]> {
  const exe = o.chrome ?? webglChrome();
  if (!exe) return [];
  return withIsolatedContext(exe, !!o.gpu, (ctx) => probeIn(ctx, html));
}

async function probeIn(ctx: BrowserContext, html: string): Promise<string[]> {
  const page = await isolatedTab(ctx);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e instanceof Error ? e.message : String(e)));
  try {
    await page.setContent(await withThree(html), { waitUntil: "load", timeout: 20_000 });
    const ok = await page
      .waitForFunction(
        () =>
          typeof (window as unknown as Win).__render === "function" &&
          Number((window as unknown as Win).__duration) > 0,
        { timeout: 8000 }
      )
      .then(
        () => true,
        () => false
      );
    if (!ok)
      errors.push(
        "La página no define window.__render(t) y window.__duration (número de segundos) como pide el contrato."
      );
    else
      for (const k of [0, 0.5, 0.95]) {
        const msg = await page.evaluate((f: number) => {
          try {
            const w = window as unknown as Win;
            w.__frozen = true;
            w.__render(Number(w.__duration) * f);
            return "";
          } catch (e) {
            return e instanceof Error ? `${e.name}: ${e.message}` : String(e);
          }
        }, k);
        if (msg) errors.push(msg);
      }
  } catch (e) {
    errors.push(e instanceof Error ? e.message : String(e));
  }
  return [...new Set(errors)].slice(0, 5);
}

export interface MixInput {
  video: string;
  out: string;
  duration: number;
  /** Locuciones ya sintetizadas, cada una en su instante. */
  voices: { t: number; file: string }[];
  /** Efectos sintetizados por FFmpeg (sin ficheros ni licencias, como en el motor nativo). */
  sfx: { t: number; k: "whoosh" | "pop" | "hit" }[];
  ffmpeg?: string;
}

const SFX_SRC: Record<MixInput["sfx"][number]["k"], string> = {
  pop: "sine=f=880:d=0.14,afade=t=out:st=0.04:d=0.1,volume=0.5",
  hit: "sine=f=96:d=0.3,afade=t=out:st=0.04:d=0.26,volume=0.9",
  whoosh:
    "anoisesrc=d=0.45:c=pink:a=0.6,highpass=f=350,lowpass=f=5500,afade=t=in:d=0.18,afade=t=out:st=0.18:d=0.27,volume=0.7"
};

/** Pone voz en off / voces de personajes y efectos de sonido (sin música) sobre el vídeo grabado. Sin nada que mezclar, copia el vídeo. */
export async function mixWebglAudio(m: MixInput): Promise<void> {
  const args = ["-v", "error", "-y", "-i", m.video];
  for (const v of m.voices) args.push("-i", v.file);
  for (const s of m.sfx) args.push("-f", "lavfi", "-i", SFX_SRC[s.k]);
  const n = m.voices.length + m.sfx.length;
  if (!n) args.push("-c", "copy", m.out);
  else {
    const parts: string[] = [];
    const labels: string[] = [];
    [...m.voices.map((v) => ({ t: v.t, vol: 1 })), ...m.sfx.map((s) => ({ t: s.t, vol: 0.35 }))].forEach((x, i) => {
      const ms = Math.max(0, Math.round(x.t * 1000));
      parts.push(`[${i + 1}:a]adelay=${ms}|${ms},volume=${x.vol}[a${i}]`);
      labels.push(`[a${i}]`);
    });
    const graph = `${parts.join(";")};anullsrc=r=48000:cl=stereo,atrim=0:${m.duration}[base];[base]${labels.join("")}amix=inputs=${n + 1}:duration=first:normalize=0[aout]`;
    args.push(
      "-filter_complex",
      graph,
      "-map",
      "0:v",
      "-map",
      "[aout]",
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-b:a",
      "160k",
      "-t",
      m.duration.toFixed(3),
      "-movflags",
      "+faststart",
      m.out
    );
  }
  await new Promise<void>((res, rej) => {
    const p = spawn(m.ffmpeg ?? "ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err += String(d)));
    p.on("close", (code) => (code === 0 ? res() : rej(new Error(`ffmpeg (audio): ${err.slice(0, 300)}`))));
  });
}
