/**
 * De la actuación (JSON) a la marioneta animada: monta el rig y le pone los movimientos de cada momento, más la vida de fondo
 * (respirar y parpadear) y la boca al ritmo de la voz. Devuelve el nodo listo para meter en cualquier plan del motor nativo.
 */
import type { N } from "../native/domain/plan.js";
import { anim } from "../motion.js";
import { accents } from "./accents.js";
import { act, armRest } from "./actions.js";
import { EXPRESSIONS } from "./expressions.js";
import { actionAt, blinks, microAt, microFlash, mouthTrack, poseMood, poseTurn, stateAt } from "./face.js";
import { pathographs } from "./pathographs.js";
import { buildRig, setAt0 } from "./rig.js";
import { SKINS, type SkinName } from "./skins/index.js";
import type { Performance } from "./types.js";

export interface PuppetPlacement {
  /** Pies del personaje en el lienzo. */
  x: number;
  y: number;
  /** Altura del personaje en píxeles. */
  height: number;
  /** Dibujo: «pixel» (el del canal, por defecto) o «gummy». */
  skin?: SkinName;
  /** false: sin la entrada con fundido (ya está en pantalla desde el fotograma 0, p. ej. en la portada). */
  appear?: boolean;
}

export function performPuppet(perf: Performance, at: PuppetPlacement): N {
  const r = buildRig(SKINS[at.skin ?? "pixel"], at);
  const beats = [...perf.beats].sort((a, b) => a.t - b.t);
  setAt0(r.part.armL!, { rotation: armRest(r).L });
  setAt0(r.part.armR!, { rotation: armRest(r).R });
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
  const sorted = { ...perf, beats };
  // lo involuntario: patógrafos palabra a palabra (y sus parpadeos nerviosos, que se suman al parpadeo normal)
  blinks(r, perf.duration, pathographs(r, sorted));
  // entrada: aparece con un pequeño bote
  if (at.appear !== false) anim(r.root, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: "power2.out" }, 0);
  for (const b of beats) {
    const s = stateAt(beats, b.t);
    if (b.mood) poseMood(r, b.mood, b.t);
    // la emoción también tira de la mirada (la tristeza mira abajo, el asco aparta la vista)
    if (b.turn !== undefined || b.look || b.mood) poseTurn(r, s, b.t);
    if (b.action) act(r, b.action, actionAt(b), { browY: EXPRESSIONS[s.mood].browY, lid: EXPRESSIONS[s.mood].lid });
    if (b.micro) microFlash(r, b.micro, s.mood, microAt(b));
  }
  // el ritmo de lo que se dice: una mueca en cada palabra resaltada del subtítulo
  accents(r, sorted);
  mouthTrack(r, sorted);
  return r.root;
}
