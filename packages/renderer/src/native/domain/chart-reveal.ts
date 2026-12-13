/** Gráfico al ritmo de la voz: lo que calcula la aplicación (chart-sync.ts) y dibuja la escena (chart-voice.ts). */
import { r3 } from "./plan.js";

export interface ChartSync {
  /** Fracción de la serie a la vista (0..1) en cada instante (s, absolutos). */
  reveal: { t: number; upto: number }[];
  /** Cifras dichas y dónde están: un cierre (`idx`) o un nivel. `label`: la cifra tal como la dice el guion. */
  marks: { t: number; kind: "point" | "level"; value: number; idx?: number; label: string }[];
}

/** Instante en que la línea llega a la fracción `f` (interpolando los fotogramas clave del revelado). */
export function revealAt(sync: ChartSync, f: number): number {
  const r = sync.reveal;
  for (let k = 1; k < r.length; k++)
    if (r[k]!.upto >= f) {
      const a = r[k - 1]!,
        b = r[k]!;
      return r3(b.upto === a.upto ? b.t : a.t + ((f - a.upto) / (b.upto - a.upto)) * (b.t - a.t));
    }
  return r.at(-1)!.t;
}
