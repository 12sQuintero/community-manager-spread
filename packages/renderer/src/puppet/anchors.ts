/**
 * Momentos anclados a PALABRAS del guion en vez de a segundos: «en "rojo", miedo; en "sabía", triunfo». Así la actuación se
 * ajusta sola a la voz (cambie la velocidad o la voz) y es lo más fácil de escribir para un guionista o para un modelo local.
 */
import type { Beat } from "./types.js";

export type Anchor = [word: string, beat: Omit<Beat, "t">];

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9ñ]/g, "");

/**
 * Convierte anclas en momentos usando los tiempos por palabra de la voz. Cada ancla busca su palabra A PARTIR de la anterior
 * (el orden del guion manda) y se adelanta `lead` s (el gesto anticipa la palabra, como en la animación clásica). Las que no
 * aparecen se descartan.
 */
export function anchorBeats(words: { text: string; start: number }[], anchors: Anchor[], lead = 0.12): Beat[] {
  const beats: Beat[] = [];
  let from = 0;
  for (const [word, beat] of anchors) {
    const target = norm(word);
    const i = words.findIndex((w, k) => k >= from && norm(w.text) === target);
    if (i < 0) continue;
    from = i + 1;
    beats.push({ t: Math.round(Math.max(0, words[i]!.start - lead) * 1000) / 1000, ...beat });
  }
  return beats;
}
