/**
 * Patógrafos: movimientos INVOLUNTARIOS que delatan la emoción (ansiedad, tensión, tristeza, alegría) sin que nadie los pida.
 * El guion solo pone la emoción; esta capa añade, con mesura (si se repiten en cada palabra parece un fallo, no una emoción):
 *  - ansiedad (miedo, preocupación): un temblor fino en las palabras de CONCEPTO (las resaltadas), nunca dos a menos de 3 s;
 *    parpadeos de más y la mirada que huye en las pausas largas;
 *  - tensión (ira, asco): una sacudida seca de cabeza en las palabras de concepto (cada 2 s como mucho);
 *  - tristeza: balanceo lento y pesado en las pausas;
 *  - alegría (y sorpresa): un botecito cada tres palabras, al ritmo de la frase.
 * Palabras de concepto: las resaltadas del subtítulo (`stress`); si no las hay, las largas (≥ 0,45 s).
 * Van en el grupo «tics» (y en las pupilas): no se pisan con la postura, los gestos, el énfasis ni el giro.
 */
import { stressWords } from "./accents.js";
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
/** Separación mínima (s) entre dos temblores, dos sacudidas y dos miradas que huyen. */
export const TREMBLE_GAP = 3;
const JOLT_GAP = 2;
const GLANCE_GAP = 3;

/** Temblor fino (≈ 10 Hz, ±2,2°) durante una palabra, como mucho 0,4 s. */
function tremble(r: Rig, from: number, to_: number) {
  const end = Math.min(to_, from + 0.4);
  for (let t = from, i = 0; t < end; t += 0.05, i++)
    tilt(r, r.tic, i % 2 ? -2.2 : 2.2, t, { d: 0.05, ease: "sine.inOut" });
  tilt(r, r.tic, 0, end, { d: 0.08 });
}

/** Pausas entre palabras (huecos de más de 0,25 s): ahí la ansiedad mira a otro lado y la tristeza se mece. */
const pauses = (words: Performance["speech"]) =>
  words
    .slice(1)
    .flatMap((w, i) => (w.start - words[i]!.end > 0.25 ? [{ at: words[i]!.end, len: w.start - words[i]!.end }] : []));

/** Palabras de concepto: las resaltadas o, si la actuación no trae ninguna, las largas. */
const conceptWords = (perf: Performance) =>
  perf.stress?.length ? stressWords(perf) : perf.speech.filter((w) => w.end - w.start >= 0.45);

/** Deja pasar un momento solo si el anterior aceptado del mismo tipo queda a `gap` s o más. */
const spacer = (gap: number) => {
  let last = -Infinity;
  return (t: number) => (t - last >= gap ? ((last = t), true) : false);
};

/** Añade los patógrafos de toda la actuación; devuelve los parpadeos extra de la ansiedad (los integra el parpadeo normal). */
export function pathographs(r: Rig, perf: Performance): number[] {
  const kindAt = (t: number) => KIND[stateAt(perf.beats, t).mood];
  const blinks: number[] = [];
  const trembleOk = spacer(TREMBLE_GAP),
    joltOk = spacer(JOLT_GAP),
    glanceOk = spacer(GLANCE_GAP);
  for (const w of conceptWords(perf)) {
    const k = kindAt(w.start);
    if (k === "anxiety" && trembleOk(w.start)) tremble(r, w.start, w.end);
    else if (k === "tension" && joltOk(w.start)) {
      to(r.tic, { y: 7 }, w.start, 0.06, "power3.out");
      to(r.tic, { y: 0 }, w.start + 0.06, 0.14, "power2.out");
    }
  }
  perf.speech.forEach((w, i) => {
    if (kindAt(w.start) !== "joy" || i % 3 !== 0) return;
    const half = Math.min(0.14, (w.end - w.start) / 2);
    to(r.tic, { y: -6 }, w.start, half, "power2.out");
    to(r.tic, { y: 0 }, w.start + half, 0.16, "power2.in");
  });
  for (const p of pauses(perf.speech)) {
    const k = kindAt(p.at);
    if (k === "anxiety") {
      blinks.push(p.at + 0.02);
      if (p.len < 0.4 || !glanceOk(p.at)) continue;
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
