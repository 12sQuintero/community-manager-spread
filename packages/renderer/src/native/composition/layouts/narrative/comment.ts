import type { N } from "../../../domain/plan.js";
import { anim } from "../../../../motion.js";
import { alpha } from "../../paint.js";
import type { SceneLayout } from "../context.js";

/** Bocadillo de chat: caja redondeada con su pico (a la izquierda o a la derecha) y lo que lleve dentro. */
function bubble(o: { x: number; y: number; w: number; h: number; fill: string; right: boolean; kids: N[] }): N {
  const t = o.h * 0.26;
  // el pico: un cuadrado girado 45° que asoma por debajo (el giro va como animación instantánea: el motor lo toma de ahí)
  const tail: N = {
    k: "rect",
    x: o.right ? o.w - t * 1.6 : t * 0.6,
    y: o.h - t * 0.75,
    w: t,
    h: t,
    ox: 0.5,
    oy: 0.5,
    st: { fill: o.fill }
  };
  anim(tail, { rotation: 45 }, { rotation: 45, duration: 0 }, 0);
  return {
    k: "group",
    x: o.x,
    y: o.y,
    w: o.w,
    h: o.h,
    ox: o.right ? 1 : 0,
    oy: 1,
    kids: [tail, { k: "rect", x: 0, y: 0, w: o.w, h: o.h, st: { fill: o.fill, radp: 28 } }, ...o.kids]
  };
}

/** Dos barras de texto simulado dentro de un bocadillo. */
const bars = (w: number, h: number, color: string): N[] =>
  [0.26, 0.56].map((f, k) => ({
    k: "rect",
    x: w * 0.1,
    y: h * f,
    w: w * (k ? 0.5 : 0.8),
    h: h * 0.16,
    st: { fill: color, radp: 40 }
  }));

/**
 * Escena «comment»: «déjame un comentario», «te leo en comentarios». Una conversación que se llena: bocadillos que saltan
 * alternando lados (el texto son barras: no se inventa ningún comentario) y, el último, en el color del canal, con los tres
 * puntos de «escribiendo…» botando: el que falta es el del espectador.
 */
export const sceneComment: SceneLayout = (x) => {
  const { pal, mood, W, H, c } = x;
  const bw = W * 0.68,
    bh = H * 0.17,
    gap = H * 0.04,
    top = H * 0.06;
  // tres comentarios de otros (gris claro), alternando izquierda y derecha
  for (let k = 0; k < 3; k++) {
    const right = k % 2 === 1;
    const b = c.add(
      bubble({
        x: right ? W * 0.94 - bw : W * 0.06,
        y: top + k * (bh + gap),
        w: bw,
        h: bh,
        fill: alpha("#ffffff", "26"),
        right,
        kids: bars(bw, bh, alpha("#ffffff", "66"))
      })
    );
    c.from(b, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.35), ease: mood.pop }, 0.1 + k * 0.32);
  }
  // el del espectador: en el color del canal, con los puntos de «escribiendo…»
  const mw = W * 0.5,
    my = top + 3 * (bh + gap);
  const dot = bh * 0.17;
  const dots: N[] = [0, 1, 2].map((k) => {
    const d: N = {
      k: "rect",
      x: mw * (0.3 + k * 0.2) - dot / 2,
      y: bh / 2 - dot / 2,
      w: dot,
      h: dot,
      st: { fill: pal.bg0, radp: 50 }
    };
    anim(
      d,
      { y: 0 },
      {
        y: -bh * 0.16,
        duration: 0.28,
        ease: "sine.inOut",
        yoyo: true,
        repeat: Math.max(1, Math.floor((c.d - 1.3) / 0.28))
      },
      c.at(1.35 + k * 0.14)
    );
    return d;
  });
  const mine = c.add(bubble({ x: W * 0.94 - mw, y: my, w: mw, h: bh, fill: pal.a, right: true, kids: dots }));
  c.from(mine, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.4), ease: mood.pop }, 1.1);
  anim(
    mine,
    undefined,
    { scale: 1.06, duration: 0.5, ease: "sine.inOut", yoyo: true, repeat: Math.max(1, Math.floor((c.d - 1.7) / 0.5)) },
    c.at(1.6)
  );
};
