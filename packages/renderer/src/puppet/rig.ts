/**
 * Jerarquía de la marioneta (como los «huesos» de Rive, pero con grupos del motor nativo):
 *   personaje → sombra + salto → aplastar/estirar → pie + respiración → postura → tics → torso → brazos, cuerpo, brillo,
 *   cara → ojo (giro, parpadeo, abrir mucho) → párpado (apertura) → blanco + pupila…
 * Devuelve el nodo raíz y las referencias a cada pieza para que la actuación (perform.ts) les ponga movimiento.
 */
import type { N } from "../native/domain/plan.js";
import { anim } from "../motion.js";
import { BOX, MOUTH_SHAPES, PART_IDS, type Part, type Skin } from "./skin.js";

export interface Rig {
  root: N;
  /** Grupos que se animan por separado (así no se pisan): salto (altura), aplastar/estirar, respiración, torso (inclinación), cara (giro), cada ojo (parpadeo) y la sombra. */
  jump: N;
  squash: N;
  breath: N;
  /** Postura de la emoción (hundirse, echarse atrás) y tics involuntarios (patógrafos): grupos propios para no pisarse. */
  posture: N;
  tic: N;
  /** Énfasis de la palabra resaltada (botecito o hundirse con aplastar/estirar): grupo propio, no pisa tics ni postura. */
  accent: N;
  torso: N;
  face: N;
  /** Asentir y negar con la cabeza (aparte del giro). */
  gesture: N;
  eyeL: N;
  eyeR: N;
  /** Apertura de cada ojo (párpados): entornar en la ira, caer en la tristeza; independiente del parpadeo y del giro. */
  lidL: N;
  lidR: N;
  shadow: N;
  /** Piezas sueltas por nombre (pupilas, cejas, bocas, brazos, brillo…). */
  part: Record<string, N>;
  /** Piel pixel: sin giros (ver Skin.pixel) y con cejas por variantes si la piel las trae. */
  pixel: boolean;
  browVariants: boolean;
}

/** Fija valores iniciales (el motor toma escala y opacidad de las animaciones): una animación instantánea en t = 0. */
export const setAt0 = (n: N, props: Record<string, number>) => anim(n, props, { ...props, duration: 0 }, 0);

const node = (p: Part, opacity = 1): N => {
  const n: N = { k: "svg", x: p.x, y: p.y, w: p.w, h: p.h, ox: p.ox ?? 0.5, oy: p.oy ?? 0.5, st: { svg: p.svg } };
  if (opacity < 1) setAt0(n, { opacity });
  return n;
};
/** Grupo del tamaño del personaje (todas las piezas usan sus coordenadas) con su punto de giro (ox, oy en fracción). */
const group = (kids: N[], ox: number, oy: number, x = 0, y = 0): N => ({
  k: "group",
  x,
  y,
  w: BOX.w,
  h: BOX.h,
  ox,
  oy,
  kids
});

/** Ojo con su pupila en un grupo propio: el parpadeo aplasta el grupo; la pupila se mueve dentro para mirar. */
function eyeGroup(eye: Part, pupil: N): { g: N; lid: N } {
  const ox = (eye.x + eye.w / 2) / BOX.w;
  const oy = (eye.y + eye.h * 0.55) / BOX.h;
  const lid = group([node(eye), pupil], ox, oy);
  return { g: group([lid], ox, oy), lid };
}

/** Monta la marioneta con los pies en (x, y) del lienzo y altura `height` px. */
export function buildRig(skin: Skin, at: { x: number; y: number; height: number }): Rig {
  const { x, y, height } = at;
  const part: Record<string, N> = {};
  const add = (id: string, p: Part, opacity = 1) => (part[id] = node(p, opacity));
  for (const id of PART_IDS) if (!id.startsWith("eye")) add(id, skin.parts[id], id.startsWith("happy") ? 0 : 1);
  for (const m of MOUTH_SHAPES) add(`mouth_${m}`, skin.mouths[m], m === "smile" ? 1 : 0);
  const variants = skin.brows
    ? (["L", "R"] as const).flatMap((s) => [
        add(`brow${s}_up`, skin.brows![s].up, 0),
        add(`brow${s}_down`, skin.brows![s].down, 0)
      ])
    : [];
  const L = eyeGroup(skin.parts.eyeL, part.pupilL!);
  const R = eyeGroup(skin.parts.eyeR, part.pupilR!);
  const face = group(
    [
      part.cheekL!,
      part.cheekR!,
      L.g,
      R.g,
      part.happyL!,
      part.happyR!,
      part.browL!,
      part.browR!,
      ...variants,
      ...MOUTH_SHAPES.map((m) => part[`mouth_${m}`]!)
    ],
    0.5,
    0.3
  );
  // el torso se inclina desde la base del cuerpo (donde nace el tallo del «?»); respira y se aplasta desde los pies
  // gestos de cabeza (asentir, negar) en su propio grupo: no compiten con el giro, que mueve la cara
  const gesture = group([face], 0.5, 0.3);
  const torso = group([part.armL!, part.armR!, part.body!, part.shine!, gesture], 0.5, 0.8);
  const accent = group([torso], 0.5, 0.8);
  const tic = group([accent], 0.5, 0.8);
  const posture = group([tic], 0.5, 1);
  const breath = group([posture], 0.5, 0.8);
  const squash = group([part.dot!, breath], 0.5, 1);
  const jump = group([squash], 0.5, 1);
  const shadow = part.shadow!;
  const scale = height / BOX.h;
  const root = group([shadow, jump], 0.5, BOX.ground / BOX.h, x - BOX.w / 2, y - BOX.ground);
  setAt0(root, { scale });
  return {
    root,
    jump,
    squash,
    breath,
    posture,
    tic,
    accent,
    torso,
    face,
    gesture,
    eyeL: L.g,
    eyeR: R.g,
    lidL: L.lid,
    lidR: R.lid,
    shadow,
    part,
    pixel: !!skin.pixel,
    browVariants: !!skin.brows
  };
}
