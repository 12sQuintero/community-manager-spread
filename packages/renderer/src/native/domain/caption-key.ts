/** Palabra clave de los subtítulos (la que «golpea» al decirse) y palabras de tesis compartidas con la portada. */
import { r3 } from "./plan.js";

/** Palabras que concentran una tesis contraria o de alerta (negación, contraste, caída). Las usan la portada y los subtítulos. */
export const THESIS_WORDS = new Set([
  "no",
  "nunca",
  "ni",
  "sin",
  "mito",
  "falso",
  "falsa",
  "error",
  "riesgo",
  "cae",
  "caída",
  "caida",
  "ojo"
]);

/**
 * Palabra clave de un subtítulo: la primera cifra; si no hay, la primera palabra de tesis. Como mucho UNA por subtítulo para no
 * saturar. Devuelve -1 si no hay ninguna.
 */
export function captionKeyIndex(words: string[]): number {
  const clean = words.map((w) => w.toLowerCase().replace(/^[¿¡("“«]+|[.,;:!?)"”»]+$/g, ""));
  const num = clean.findIndex((w) => /\d/.test(w));
  return num >= 0 ? num : clean.findIndex((w) => THESIS_WORDS.has(w));
}

const bare = (w: string) =>
  w
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

/** Colores del nombre del canal (los del banner): blanco y, en la última palabra, el rojo de marca. */
export const BRAND_CAPTION = { ink: "#ffffff", punch: "#ef5350" };

/** Dónde aparece el nombre del canal (≥ 2 palabras) dentro de un subtítulo: [primera, última] palabra; undefined si no está. */
export function brandSpan(words: string[], brand?: string): [number, number] | undefined {
  const b = (brand ?? "").split(/\s+/).map(bare).filter(Boolean);
  if (b.length < 2) return undefined;
  const w = words.map(bare);
  for (let k = 0; k + b.length <= w.length; k++) if (b.every((x, j) => w[k + j] === x)) return [k, k + b.length - 1];
  return undefined;
}

/**
 * Palabras de un subtítulo para el motor, con la palabra clave marcada (`k: 1`). Si el subtítulo dice el NOMBRE DEL CANAL
 * («¿Por qué baja?»), va con sus colores: en blanco y la última palabra en el rojo de marca, con golpe, y el color se queda (`h`).
 */
export function keyed(
  ws: { text: string; start: number; end: number }[],
  brand?: string
): { t: string; s: number; e: number; k?: 1; c?: string; h?: 1 }[] {
  const span = brandSpan(
    ws.map((w) => w.text),
    brand
  );
  const key = span ? span[1] : captionKeyIndex(ws.map((w) => w.text));
  return ws.map((w, j) => ({
    t: w.text,
    s: r3(w.start),
    e: r3(w.end),
    ...(j === key ? { k: 1 as const } : {}),
    ...(span && j >= span[0] && j <= span[1]
      ? { c: j === span[1] ? BRAND_CAPTION.punch : BRAND_CAPTION.ink, h: 1 as const }
      : {})
  }));
}
