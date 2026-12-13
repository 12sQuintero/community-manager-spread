/** El narrador pequeño del canal: un «?» en pixel-art con ojos que parpadean y una boca que habla todo el vídeo. Solo dibujo. */
import { r3 } from "../domain/plan.js";
import type { N } from "../domain/plan.js";
import { anim } from "../../motion.js";
import { GRID } from "../../brand/mascot.js";

const cell = 6;
const gw = GRID[0]!.length * cell,
  gh = GRID.length * cell;

/**
 * `right`: borde derecho; `rowTop`/`rowH`: la fila que comparte con la etiqueta de categoría (se centra en ella); `winks`: instantes
 * en que hace la mueca de «ojo» (se agranda, se ladea, entorna los ojos y frunce el ceño).
 */
export function narratorMark(o: { duration: number; right: number; rowTop: number; rowH: number; winks: number[] }): N {
  const body: string[] = [];
  const eyes: N[] = [];
  let mouthRow = -1,
    mouthFrom = 99,
    mouthTo = -1;
  GRID.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === ".") return;
      if (ch === "M") {
        mouthRow = y;
        mouthFrom = Math.min(mouthFrom, x);
        mouthTo = Math.max(mouthTo, x);
      }
      body.push(`<rect x="${x * cell}" y="${y * cell}" width="${cell}" height="${cell}" fill="#ffffff"/>`);
    })
  );
  const mascotSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${gw} ${gh}" shape-rendering="crispEdges">${body.join("")}</svg>`;
  // ojos: dos bloques 2×2 oscuros que parpadean (se aplastan un instante) cada ~3,2 s
  for (const ex of [2, 5]) {
    const eye: N = {
      k: "rect",
      x: ex * cell,
      y: 3 * cell,
      w: 2 * cell,
      h: 2 * cell,
      ox: 0.5,
      oy: 0.5,
      st: { fill: "#0b1220" }
    };
    for (let t = 2.4; t < o.duration - 0.5; t += 3.2) {
      anim(eye, undefined, { scaleY: 0.12, duration: 0.07, ease: "none" }, r3(t));
      anim(eye, undefined, { scaleY: 1, duration: 0.09, ease: "none" }, r3(t + 0.07));
    }
    eyes.push(eye);
  }
  // boca (oscura sobre la cara blanca): se abre y se cierra mientras habla
  const mouth: N = {
    k: "rect",
    x: mouthFrom * cell,
    y: mouthRow * cell,
    w: (mouthTo - mouthFrom + 1) * cell,
    h: cell,
    ox: 0.5,
    oy: 0,
    st: { fill: "#0b1220" }
  };
  anim(
    mouth,
    { scaleY: 0.35 },
    {
      scaleY: 1,
      duration: 0.16,
      ease: "none",
      yoyo: true,
      repeat: Math.max(1, Math.floor((o.duration - 0.4) / 0.16) - 1)
    },
    0.4
  );
  const mascot: N = {
    k: "group",
    x: o.right - gw,
    y: o.rowTop + Math.round((o.rowH - gh) / 2),
    w: gw,
    h: gh,
    kids: [{ k: "svg", x: 0, y: 0, w: gw, h: gh, st: { svg: mascotSvg } }, ...eyes, mouth]
  };
  anim(mascot, { opacity: 0 }, { opacity: 1, duration: 0.45, ease: "power2.out" }, 0);
  // el flotado es un OFFSET relativo (pr.y se suma a la base, no la sustituye)
  anim(
    mascot,
    { y: 0 },
    { y: 3, duration: 1.8, ease: "sine.inOut", yoyo: true, repeat: Math.max(1, Math.floor(o.duration / 1.8) - 1) },
    1.1
  );
  // «Ojo»: en un tutorial, cuando la voz dice «ojo» el narrador hace una mueca (se agranda, se ladea, entorna los ojos y frunce el ceño)
  if (o.winks.length) {
    mascot.ox = 0.5;
    mascot.oy = 0.5;
    const brows = [-1, 1].map((side): N => ({
      k: "rect",
      x: (side < 0 ? 1.6 : 5.4) * cell,
      y: 2.3 * cell,
      w: 2 * cell,
      h: 0.7 * cell,
      ox: 0.5,
      oy: 0.5,
      st: { fill: "#0b1220", opacity: 0 }
    }));
    mascot.kids!.push(...brows);
    brows.forEach((b, k) => anim(b, undefined, { rotation: k ? -22 : 22, duration: 0.001, ease: "none" }, 0));
    for (const t of o.winks) {
      anim(mascot, undefined, { scale: 1.3, rotation: -9, duration: 0.14, ease: "back.out(2)" }, r3(t));
      anim(mascot, undefined, { rotation: 7, duration: 0.14, ease: "sine.inOut" }, r3(t + 0.14));
      anim(mascot, undefined, { scale: 1, rotation: 0, duration: 0.25, ease: "power2.out" }, r3(t + 1.1));
      for (const e of eyes) {
        anim(e, undefined, { scaleY: 0.4, duration: 0.08, ease: "none" }, r3(t));
        anim(e, undefined, { scaleY: 1, duration: 0.1, ease: "none" }, r3(t + 1.1));
      }
      for (const b of brows) {
        anim(b, undefined, { opacity: 1, duration: 0.08, ease: "none" }, r3(t));
        anim(b, undefined, { opacity: 0, duration: 0.1, ease: "none" }, r3(t + 1.1));
      }
    }
  }
  return mascot;
}
