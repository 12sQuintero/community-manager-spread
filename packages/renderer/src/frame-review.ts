/**
 * REVISOR DE FOTOGRAMAS: mira el vídeo YA RENDERIZADO (no el plan) como lo vería una persona pasando fotogramas, y avisa de lo que
 * solo se nota en la imagen: tramos en los que no se mueve nada, pantallas casi vacías, imagen demasiado oscura o quemada y un
 * primer fotograma (la miniatura) sin contenido. Además deja una HOJA DE FOTOGRAMAS para revisarlo de un vistazo en el panel.
 * No usa ningún modelo: ffmpeg reduce cada fotograma a gris 90×160 y se mide con aritmética. Son avisos; nunca bloquea.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const W = 90,
  H = 160;

export interface FrameStats {
  /** Instante del fotograma (s). */
  t: number;
  /** Luminancia media (0-255) y detalle (desviación típica) del fotograma entero. */
  mean: number;
  detail: number;
  /** Detalle de la zona de escena (franja central, sin cabecera ni pie): ahí es donde una pantalla «vacía» se nota. */
  stage: number;
  /** Diferencia media con el fotograma anterior (0 = idéntico). */
  diff: number;
}

/** Mide cada fotograma de un búfer de grises (`W`×`H` por fotograma) tomado cada `step` segundos. */
export function measureFrames(gray: Uint8Array, step: number): FrameStats[] {
  const size = W * H;
  const out: FrameStats[] = [];
  for (let k = 0; (k + 1) * size <= gray.length; k++) {
    const f = gray.subarray(k * size, (k + 1) * size);
    const prev = k ? gray.subarray((k - 1) * size, k * size) : undefined;
    let sum = 0,
      sq = 0,
      sSum = 0,
      sSq = 0,
      sN = 0,
      d = 0;
    for (let p = 0; p < size; p++) {
      const v = f[p]!;
      sum += v;
      sq += v * v;
      const y = Math.floor(p / W);
      if (y >= H * 0.14 && y < H * 0.62) {
        sSum += v;
        sSq += v * v;
        sN++;
      }
      if (prev) d += Math.abs(v - prev[p]!);
    }
    const mean = sum / size;
    out.push({
      t: +(k * step).toFixed(2),
      mean,
      detail: Math.sqrt(Math.max(0, sq / size - mean * mean)),
      stage: Math.sqrt(Math.max(0, sSq / sN - (sSum / sN) ** 2)),
      diff: prev ? d / size : 0
    });
  }
  return out;
}

/** Umbrales (calibrados con vídeos reales del motor: ver docs/VERIFIED.md). */
const FROZEN_DIFF = 0.35; // por debajo, dos fotogramas son «el mismo»
const FROZEN_S = 5; // segundos seguidos sin cambios para avisar
const EMPTY_STAGE = 6; // detalle de la zona de escena por debajo del cual está vacía
const EMPTY_S = 2.5;
const DARK = 14,
  BRIGHT = 238;

const span = (a: number, b: number) => `${a.toFixed(0)}–${b.toFixed(0)} s`;

/** Tramos seguidos (≥ `min` s) en los que se cumple `test`; `tail`: segundos finales que no cuentan (la firma). */
function runs(stats: FrameStats[], step: number, min: number, test: (s: FrameStats) => boolean): [number, number][] {
  const out: [number, number][] = [];
  let from = -1;
  stats.forEach((s, k) => {
    const hit = test(s);
    if (hit && from < 0) from = k;
    if ((!hit || k === stats.length - 1) && from >= 0) {
      const to = hit ? k : k - 1;
      if ((to - from + 1) * step >= min) out.push([stats[from]!.t, stats[to]!.t + step]);
      from = -1;
    }
  });
  return out;
}

/** Avisos a partir de las medidas. `step`: segundos entre fotogramas; los 1,5 s finales (firma) no se juzgan. */
export function frameWarnings(stats: FrameStats[], step: number): string[] {
  const w: string[] = [];
  if (!stats.length) return w;
  const body = stats.filter((s) => s.t <= stats.at(-1)!.t - 1.5);
  if (stats[0]!.detail < 12) w.push("Fotogramas: el primer fotograma (la miniatura) está casi vacío.");
  for (const [a, b] of runs(body.slice(1), step, FROZEN_S, (s) => s.diff < FROZEN_DIFF))
    w.push(`Fotogramas: la imagen no cambia nada entre ${span(a, b)} (ni escena ni subtítulos).`);
  for (const [a, b] of runs(body, step, EMPTY_S, (s) => s.stage < EMPTY_STAGE))
    w.push(`Fotogramas: la zona de escena está casi vacía entre ${span(a, b)}.`);
  for (const [a, b] of runs(body, step, 2, (s) => s.mean < DARK))
    w.push(`Fotogramas: imagen muy oscura entre ${span(a, b)}.`);
  for (const [a, b] of runs(body, step, 2, (s) => s.mean > BRIGHT))
    w.push(`Fotogramas: imagen quemada (casi blanca) entre ${span(a, b)}.`);
  return w.slice(0, 8);
}

export interface FrameReview {
  warnings: string[];
  stats: FrameStats[];
  /** Hoja de fotogramas (JPEG) si se pidió y se pudo escribir. */
  sheet?: string;
}

/**
 * Revisa un vídeo: un fotograma por segundo para las medidas y, si se da `sheet`, una hoja de 12 columnas con un fotograma cada
 * `duration / 24` s. Lanza si ffmpeg falla (quien llama decide; el render no depende de esto).
 */
export async function reviewFrames(
  video: string,
  o: { ffmpeg?: string; sheet?: string; duration?: number } = {}
): Promise<FrameReview> {
  const ff = o.ffmpeg ?? "ffmpeg";
  const step = 1;
  const { stdout } = await run(
    ff,
    ["-v", "error", "-i", video, "-an", "-vf", `fps=1/${step},scale=${W}:${H},format=gray`, "-f", "rawvideo", "-"],
    { encoding: "buffer", maxBuffer: 64 * 1024 * 1024, timeout: 60_000 }
  );
  const stats = measureFrames(new Uint8Array(stdout.buffer, stdout.byteOffset, stdout.byteLength), step);
  let sheet: string | undefined;
  if (o.sheet) {
    const every = Math.max(1, (o.duration ?? stats.length) / 24);
    await run(
      ff,
      [
        "-v",
        "error",
        "-y",
        "-i",
        video,
        "-an",
        "-vf",
        `fps=1/${every.toFixed(3)},scale=180:-1,tile=12x2`,
        "-frames:v",
        "1",
        "-q:v",
        "4",
        o.sheet
      ],
      { timeout: 60_000 }
    );
    sheet = o.sheet;
  }
  return { warnings: frameWarnings(stats, step), stats, sheet };
}
