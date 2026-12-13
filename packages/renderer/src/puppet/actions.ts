/**
 * Gestos puntuales con los principios clásicos de animación: anticipación (se encoge antes de saltar), aplastar y estirar,
 * exageración y asentamiento elástico. Cada gesto vuelve a la pose de reposo para que el siguiente empiece limpio.
 */
import { tilt, to } from "./face.js";
import type { Rig } from "./rig.js";
import type { Action } from "./types.js";

/** Rotación de reposo de los brazos: hacia fuera, colgando; rectos en pixel-art (girar píxeles los rompe). */
export const armRest = (r: Rig) => (r.pixel ? { L: 0, R: 0 } : { L: 12, R: -12 });

function hop(r: Rig, t: number, height: number, k = 1) {
  to(r.squash, { scaleX: 1 + 0.15 * k, scaleY: 1 - 0.15 * k }, t, 0.12, "power2.out"); // anticipación
  to(r.squash, { scaleX: 1 - 0.1 * k, scaleY: 1 + 0.12 * k }, t + 0.12, 0.16, "power2.out"); // estirar al despegar
  to(r.jump, { y: -height }, t + 0.12, 0.28, "power2.out");
  to(r.shadow, { scale: 0.6, opacity: 0.5 }, t + 0.12, 0.28, "power2.out");
  to(r.squash, { scaleX: 0.96, scaleY: 1.05 }, t + 0.4, 0.2, "sine.inOut");
  to(r.jump, { y: 0 }, t + 0.4, 0.24, "power2.in");
  to(r.shadow, { scale: 1, opacity: 1 }, t + 0.4, 0.24, "power2.in");
  to(r.squash, { scaleX: 1 + 0.2 * k, scaleY: 1 - 0.2 * k }, t + 0.64, 0.07, "power2.out"); // aplastar al caer
  to(r.squash, { scaleX: 1, scaleY: 1 }, t + 0.71, 0.45, "elastic.out(1,0.45)");
}

function wave(r: Rig, t: number) {
  const a = r.part.armR!;
  to(a, { rotation: -150 }, t, 0.2, "back.out(1.6)");
  for (let i = 0; i < 4; i++) to(a, { rotation: i % 2 ? -158 : -118 }, t + 0.2 + i * 0.16, 0.16, "sine.inOut");
  to(a, { rotation: armRest(r).R }, t + 0.9, 0.3, "back.out(1.4)");
  tilt(r, r.torso, -4, t, { d: 0.2 });
  tilt(r, r.torso, 0, t + 0.9, { d: 0.3 });
}

function point(r: Rig, t: number) {
  to(r.part.armR!, { rotation: -100 }, t, 0.18, "back.out(2.2)");
  tilt(r, r.torso, -6, t, { d: 0.18, ease: "back.out(2)" });
  to(r.part.armR!, { rotation: armRest(r).R }, t + 1.2, 0.3, "power2.inOut");
  tilt(r, r.torso, 0, t + 1.2, { d: 0.3 });
}

/** Todas las cejas de un lado (la recta y, en pixel, sus variantes en escalón), para moverlas juntas. */
const browsOf = (r: Rig, side: "L" | "R") =>
  [`brow${side}`, `brow${side}_up`, `brow${side}_down`].map((k) => r.part[k]).filter((n) => !!n);

function shrug(r: Rig, t: number, browY: [number, number]) {
  to(r.part.armL!, { rotation: 70 }, t, 0.18, "back.out(2)");
  to(r.part.armR!, { rotation: -70 }, t, 0.18, "back.out(2)");
  to(r.squash, { scaleY: 0.95, scaleX: 1.03 }, t, 0.18);
  (["L", "R"] as const).forEach((side, i) => {
    for (const b of browsOf(r, side)) to(b!, { y: browY[i]! - 16 }, t, 0.15, "back.out(2)");
  });
  to(r.part.armL!, { rotation: armRest(r).L }, t + 0.8, 0.3);
  to(r.part.armR!, { rotation: armRest(r).R }, t + 0.8, 0.3);
  to(r.squash, { scaleY: 1, scaleX: 1 }, t + 0.8, 0.3, "back.out(2)");
  (["L", "R"] as const).forEach((side, i) => {
    for (const b of browsOf(r, side)) to(b!, { y: browY[i]! }, t + 0.8, 0.25);
  });
}

/** Triunfo: brazos arriba en «V», se yergue y da un bote. */
function cheer(r: Rig, t: number) {
  to(r.part.armL!, { rotation: 155 }, t, 0.2, "back.out(2)");
  to(r.part.armR!, { rotation: -155 }, t, 0.2, "back.out(2)");
  hop(r, t + 0.05, 80, 0.7);
  to(r.part.armL!, { rotation: armRest(r).L }, t + 1.2, 0.3);
  to(r.part.armR!, { rotation: armRest(r).R }, t + 1.2, 0.3);
}

/** Dolor: se encoge de golpe, aprieta los ojos y tiembla; luego se recompone (la boca la pone mouthTrack). */
function wince(r: Rig, t: number) {
  to(r.squash, { scaleY: 0.9, scaleX: 1.06 }, t, 0.07, "power3.out");
  for (const l of [r.lidL, r.lidR]) to(l, { scaleY: 0.25 }, t, 0.07, "power3.out");
  for (let i = 0; i < 6; i++) tilt(r, r.tic, i % 2 ? -3 : 3, t + 0.07 + i * 0.045, { d: 0.045 });
  tilt(r, r.tic, 0, t + 0.34, { d: 0.1 });
  to(r.squash, { scaleY: 1, scaleX: 1 }, t + 0.6, 0.35, "elastic.out(1,0.5)");
}

function nod(r: Rig, t: number) {
  for (let i = 0; i < 2; i++) {
    to(r.gesture, { y: 14 }, t + i * 0.3, 0.14, "power2.out");
    to(r.gesture, { y: 0 }, t + i * 0.3 + 0.14, 0.16, "power2.inOut");
  }
}

function shake(r: Rig, t: number) {
  for (let i = 0; i < 4; i++) to(r.gesture, { x: i % 2 ? -18 : 18 }, t + i * 0.12, 0.12, "sine.inOut");
  to(r.gesture, { x: 0 }, t + 0.48, 0.15);
}

/** Aplica un gesto en el segundo t; `ctx` trae lo que el gesto necesita conservar (giro y cejas de la expresión vigente). */
export function act(r: Rig, action: Action, t: number, ctx: { browY: [number, number]; lid: number }) {
  if (action === "jump") hop(r, t, 170);
  else if (action === "bounce") {
    hop(r, t, 55, 0.6);
    hop(r, t + 1.2, 45, 0.5); // tras el asentamiento del primero (si se solapan, el motor deja ganar al que empezó antes)
  } else if (action === "wave") wave(r, t);
  else if (action === "point") point(r, t);
  else if (action === "shrug") shrug(r, t, ctx.browY);
  else if (action === "nod") nod(r, t);
  else if (action === "cheer") cheer(r, t);
  else if (action === "wince") {
    wince(r, t);
    for (const l of [r.lidL, r.lidR]) to(l, { scaleY: ctx.lid }, t + 0.6, 0.25);
  } else shake(r, t);
}
