/**
 * Graba una página de la sección «WebGL» a MP4, AISLADA: navegador sin cabeza en el que se bloquea TODA petición de red
 * (solo se permite la propia página en memoria), sin almacenamiento persistente y con tiempo máximo. La página no se reproduce:
 * se congela su bucle (`__frozen`) y se le pide cada fotograma con `__render(t)`; se lee el canvas (más la capa de texto) como
 * PNG y FFmpeg monta el vídeo. Si la página no cumple el contrato (`__render`, `__duration`), falla con un mensaje claro.
 */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { chromeFromImage } from "./hyperframes.js";

export interface CaptureOptions {
  ffmpeg?: string;
  fps?: number;
  /** Navegador (Chrome/Chromium). Por defecto: el de la imagen Docker (`HYPERFRAMES=true`) o `CHROME_PATH`. */
  chrome?: string;
  maxSeconds?: number;
}

export const webglChrome = (): string | undefined => chromeFromImage()?.exe ?? process.env.CHROME_PATH;

type Win = { __frozen?: boolean; __render: (t: number) => void; __duration?: unknown };

/** Lanza el navegador sin red: solo se sirve la propia página en memoria; cualquier petición se bloquea. */
async function isolatedPage(exe: string, dir: string) {
  const { default: puppeteer } = await import("puppeteer-core");
  const browser = await puppeteer.launch({
    executablePath: exe,
    headless: true,
    userDataDir: path.join(dir, "profile"),
    args: [
      "--no-sandbox",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--disable-extensions",
      "--mute-audio"
    ]
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 540, height: 960 });
  await page.setRequestInterception(true);
  page.on("request", (r) => void (r.url().startsWith("data:") ? r.continue() : r.abort("blockedbyclient")));
  return { browser, page };
}

/** FFmpeg que recibe PNG por la entrada estándar y escribe el MP4 vertical. */
function encoder(ffmpeg: string, fps: number, out: string) {
  const ff = spawn(
    ffmpeg,
    [
      "-v",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-framerate",
      String(fps),
      "-i",
      "-",
      "-vf",
      "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=0x0b0e14",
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
  const done = new Promise<void>((res, rej) =>
    ff.on("close", (code) => (code === 0 ? res() : rej(new Error(`ffmpeg: ${err.slice(0, 300)}`))))
  );
  return { ff, done };
}

/** Dibuja el instante t en la página y devuelve las capas de canvas fundidas en un PNG (base64). Se ejecuta DENTRO del navegador. */
function frameAt(t: number): string {
  const w = window as unknown as Win;
  w.__frozen = true;
  w.__render(t);
  const layers = [...document.querySelectorAll("canvas")].filter((c) => c.width >= 200 && c.height >= 200);
  const base = (document.getElementById("stage") as HTMLCanvasElement | null) ?? layers[0];
  if (!base) return "";
  const o = document.createElement("canvas");
  o.width = base.width;
  o.height = base.height;
  const g = o.getContext("2d")!;
  g.fillStyle = "#0b0e14";
  g.fillRect(0, 0, o.width, o.height);
  for (const c of layers) g.drawImage(c, 0, 0, o.width, o.height);
  return o.toDataURL("image/png").split(",")[1] ?? "";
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
  const dir = await mkdtemp(path.join(os.tmpdir(), "webgl-"));
  const { browser, page } = await isolatedPage(exe, dir);
  try {
    await page.setContent(html, { waitUntil: "load", timeout: 20_000 });
    const dur = await page
      .waitForFunction(
        () =>
          typeof (window as unknown as Win).__render === "function" &&
          Number((window as unknown as Win).__duration) > 0,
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
    const seconds = Math.min(o.maxSeconds ?? 20, Math.max(1, dur));
    const frames = Math.round(seconds * fps);
    const { ff, done } = encoder(o.ffmpeg ?? "ffmpeg", fps, out);
    for (let f = 0; f < frames; f++) {
      const b64 = await page.evaluate(frameAt, f / fps);
      if (!b64) throw new Error("La página no tiene un canvas que grabar");
      if (!ff.stdin.write(Buffer.from(b64, "base64"))) await new Promise((r) => ff.stdin.once("drain", r));
    }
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
  } finally {
    await browser.close().catch(() => undefined);
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Guarda el HTML junto al vídeo (para descargarlo o depurarlo). */
export const saveHtml = (file: string, html: string) => writeFile(file, html, "utf8");

/**
 * Prueba la página sin grabar: la carga aislada, comprueba el contrato y dibuja 3 instantes (inicio, mitad, final). Devuelve los
 * errores de JavaScript encontrados (vacío = válida). Sirve para que el modelo corrija su propio código antes de enseñarlo.
 */
export async function probeWebgl(html: string, o: { chrome?: string } = {}): Promise<string[]> {
  const exe = o.chrome ?? webglChrome();
  if (!exe) return [];
  const dir = await mkdtemp(path.join(os.tmpdir(), "webgl-probe-"));
  const { browser, page } = await isolatedPage(exe, dir);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e instanceof Error ? e.message : String(e)));
  try {
    await page.setContent(html, { waitUntil: "load", timeout: 20_000 });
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
  } finally {
    await browser.close().catch(() => undefined);
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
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
