/**
 * De la actuación (JSON) a la marioneta animada: monta el rig y le pone los movimientos de cada momento, más la vida de fondo
 * (respirar y parpadear) y la boca al ritmo de la voz. Devuelve el nodo listo para meter en cualquier plan del motor nativo.
 */
import type { N } from "../native/domain/plan.js";
import { anim } from "../motion.js";
import { ARM_REST, act } from "./actions.js";
import { blinks, moodBrowY, mouthTrack, poseMood, poseTurn, stateAt } from "./face.js";
import { buildRig, setAt0 } from "./rig.js";
import type { Performance } from "./types.js";

export interface PuppetPlacement {
  /** Pies del personaje en el lienzo. */
  x: number;
  y: number;
  /** Altura del personaje en píxeles. */
  height: number;
}

export function performPuppet(perf: Performance, at: PuppetPlacement): N {
  const r = buildRig(at.x, at.y, at.height);
  const beats = [...perf.beats].sort((a, b) => a.t - b.t);
  setAt0(r.part.armL!, { rotation: ARM_REST.L });
  setAt0(r.part.armR!, { rotation: ARM_REST.R });
  // vida de fondo: respira (se estira un poco desde los pies) y parpadea
  anim(
    r.breath,
    { scaleY: 1, scaleX: 1 },
    {
      scaleY: 1.025,
      scaleX: 0.985,
      duration: 1.4,
      ease: "sine.inOut",
      yoyo: true,
      repeat: Math.ceil(perf.duration / 1.4)
    },
    0
  );
  blinks(r, perf.duration);
  // entrada: aparece con un pequeño bote
  anim(r.root, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: "power2.out" }, 0);
  for (const b of beats) {
    const s = stateAt(beats, b.t);
    if (b.mood) poseMood(r, b.mood, b.t);
    if (b.turn !== undefined || b.look) poseTurn(r, s.turn, s.look, b.t);
    if (b.action) act(r, b.action, b.t, { turn: s.turn, browY: moodBrowY(s.mood) });
  }
  mouthTrack(r, { ...perf, beats });
  return r.root;
}
