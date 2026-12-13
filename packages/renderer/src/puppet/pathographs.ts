/**
 * Patógrafos: movimientos INVOLUNTARIOS que acompañan a la palabra y delatan la emoción (ansiedad, tensión, dolor, triunfo,
 * alegría) sin que nadie los pida. El guion solo pone la emoción; esta capa añade, palabra a palabra:
 *  - ansiedad (miedo, preocupación): temblor fino, parpadeos de más y miradas que huyen en las pausas;
 *  - tensión (ira, asco): sacudidas secas de cabeza en las palabras largas (enfatiza) y cuerpo rígido;
 *  - tristeza: balanceo lento y pesado en las pausas;
 *  - alegría (y sorpresa): botecitos al hablar, cada dos palabras.
 * Van en el grupo «tics» (y en las pupilas): no se pisan con la postura, los gestos ni el giro.
 */
import { gazeOf, stateAt, tilt, to } from "./face.js";
import type { Rig } from "./rig.js";
import type { Mood, Performance } from "./types.js";

type Kind = "anxiety" | "tension" | "sadness" | "joy";
const KIND: Partial<Record<Mood, Kind>> = {
  afraid: "anxiety",
  worried: "anxiety",
  angry: "tension",
  disgusted: "tension",
  sad: "sadness",
  happy: "joy",
  surprised: "joy"
};

/** Temblor fino (≈ 10 Hz, ±2,2°) durante una palabra. */
function tremble(r: Rig, from: number, to_: number) {
  for (let t = from, i = 0; t < to_; t += 0.05, i++)
    tilt(r, r.tic, i % 2 ? -2.2 : 2.2, t, { d: 0.05, ease: "sine.inOut" });
  tilt(r, r.tic, 0, to_, { d: 0.08 });
}

/** Pausas entre palabras (huecos de más de 0,25 s): ahí la ansiedad mira a otro lado y la tristeza se mece. */
const pauses = (words: Performance["speech"]) =>
  words
    .slice(1)
    .flatMap((w, i) => (w.start - words[i]!.end > 0.25 ? [{ at: words[i]!.end, len: w.start - words[i]!.end }] : []));

/** Añade los patógrafos de toda la actuación; devuelve los parpadeos extra de la ansiedad (los integra el parpadeo normal). */
export function pathographs(r: Rig, perf: Performance): number[] {
  const kindAt = (t: number) => KIND[stateAt(perf.beats, t).mood];
  const blinks: number[] = [];
  perf.speech.forEach((w, i) => {
    const k = kindAt(w.start);
    const len = w.end - w.start;
    if (k === "anxiety") tremble(r, w.start, w.end);
    else if (k === "tension" && len > 0.28) {
      to(r.tic, { y: 7 }, w.start, 0.06, "power3.out");
      to(r.tic, { y: 0 }, w.start + 0.06, 0.14, "power2.out");
    } else if (k === "joy" && i % 2 === 0) {
      to(r.tic, { y: -9 }, w.start, Math.min(0.14, len / 2), "power2.out");
      to(r.tic, { y: 0 }, w.start + Math.min(0.14, len / 2), 0.16, "power2.in");
    }
  });
  for (const p of pauses(perf.speech)) {
    const k = kindAt(p.at);
    if (k === "anxiety") {
      blinks.push(p.at + 0.02);
      const [gx] = gazeOf(stateAt(perf.beats, p.at));
      for (const pu of [r.part.pupilL!, r.part.pupilR!]) {
        to(pu, { x: gx - 16 }, p.at, 0.08, "power2.out");
        to(pu, { x: gx }, p.at + Math.min(0.35, p.len), 0.12);
      }
    } else if (k === "sadness") {
      tilt(r, r.tic, -2.5, p.at, { d: p.len / 2, ease: "sine.inOut" });
      tilt(r, r.tic, 0, p.at + p.len / 2, { d: p.len / 2, ease: "sine.inOut" });
    }
  }
  return blinks;
}
