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

/** Palabras de un subtítulo para el motor, con la palabra clave marcada (`k: 1`). */
export function keyed(
  ws: { text: string; start: number; end: number }[]
): { t: string; s: number; e: number; k?: 1 }[] {
  const key = captionKeyIndex(ws.map((w) => w.text));
  return ws.map((w, j) => ({ t: w.text, s: r3(w.start), e: r3(w.end), ...(j === key ? { k: 1 as const } : {}) }));
}
