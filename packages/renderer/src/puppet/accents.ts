/**
 * Énfasis: la mueca que acompaña a la palabra RESALTADA del subtítulo (la cifra o la palabra de tesis que «golpea» en pantalla).
 * Así la marioneta sigue el ritmo de lo que se dice en vez de moverse sin parar: un gesto corto y coordinado por palabra clave,
 * del signo de la emoción vigente:
 *  - emociones negativas (tristeza, miedo, preocupación, ira, asco, desprecio): se hunde un poco y entorna los ojos;
 *  - el resto (neutral, alegría, sorpresa, pensativo): botecito con estirón y ojos que se abren.
 * Nunca dos a menos de 0,9 s ni encima de un cambio de expresión o de un gesto (el motor deja ganar a lo que empezó antes).
 */
import { EXPRESSIONS } from "./expressions.js";
import { actionAt, stateAt, to } from "./face.js";
import type { Rig } from "./rig.js";
import type { Mood, Performance } from "./types.js";

const NEGATIVE = new Set<Mood>(["sad", "afraid", "worried", "angry", "disgusted", "contempt"]);
/** Separación mínima entre dos énfasis (s). */
export const ACCENT_GAP = 0.9;

/** Las palabras habladas que empiezan en cada momento resaltado (como mucho una por momento, en orden). */
export function stressWords(perf: Performance): Performance["speech"] {
  const out: Performance["speech"] = [];
  for (const t of [...(perf.stress ?? [])].sort((a, b) => a - b)) {
    let best: Performance["speech"][number] | undefined;
    for (const w of perf.speech)
      if (Math.abs(w.start - t) < 0.1 && (!best || Math.abs(w.start - t) < Math.abs(best.start - t))) best = w;
    if (best && out.at(-1) !== best) out.push(best);
  }
  return out;
}

/** ¿Hay un cambio de expresión o un gesto en marcha cerca de `at`? Entonces el énfasis se lo come el motor: mejor no ponerlo. */
function busy(perf: Performance, at: number): boolean {
  return perf.beats.some(
    (b) =>
      (b.mood && at > b.t - 0.15 && at < b.t + 0.3) || (b.action && at > actionAt(b) - 0.15 && at < actionAt(b) + 1.3)
  );
}

/** Pone la mueca de énfasis en cada palabra resaltada; devuelve los momentos en que la puso. */
export function accents(r: Rig, perf: Performance): number[] {
  const done: number[] = [];
  for (const w of stressWords(perf)) {
    const at = Math.max(0, w.start - 0.04); // un pelín antes: el gesto anticipa la palabra
    if (at - (done.at(-1) ?? -9) < ACCENT_GAP || busy(perf, at)) continue;
    done.push(at);
    const e = EXPRESSIONS[stateAt(perf.beats, at).mood];
    const hold = Math.min(0.3, Math.max(0.16, w.end - w.start));
    if (NEGATIVE.has(stateAt(perf.beats, at).mood)) {
      to(r.accent, { y: 6, scaleY: 0.95 }, at, 0.08, "power2.out");
      to(r.accent, { y: 0, scaleY: 1 }, at + 0.08, hold, "power2.inOut");
      for (const l of [r.lidL, r.lidR]) {
        to(l, { scaleY: e.lid * 0.78 }, at, 0.06, "power2.out");
        to(l, { scaleY: e.lid }, at + 0.06 + hold, 0.16);
      }
    } else {
      to(r.accent, { y: -8, scaleY: 1.05, scaleX: 0.97 }, at, 0.09, "power2.out");
      to(r.accent, { y: 0, scaleY: 1, scaleX: 1 }, at + 0.09, hold, "back.out(2)");
      if (e.happy < 1)
        for (const eye of [r.eyeL, r.eyeR]) {
          to(eye, { scale: e.wide * 1.14 }, at, 0.07, "power2.out");
          to(eye, { scale: e.wide }, at + 0.07 + hold, 0.16);
        }
    }
  }
  return done;
}
