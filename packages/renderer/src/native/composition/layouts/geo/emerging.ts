import { R } from "../../../domain/plan.js";
import { anim } from "../../../../motion.js";
import { alpha } from "../../paint.js";
import type { SceneLayout } from "../context.js";

/** Dónde brotan los mercados sobre el globo (fracción del radio desde el centro): repartidos por el «sur» y los lados. */
const SPROUTS: [number, number][] = [
  [-0.52, 0.18],
  [-0.16, 0.5],
  [0.3, 0.3],
  [0.56, -0.12],
  [-0.34, -0.3],
  [0.08, -0.05]
];

/**
 * Escena «emerging»: los mercados emergentes. Un globo de líneas (paralelos fijos y meridianos que se estrechan y ensanchan: el
 * truco del giro) del que van BROTANDO barras: en cada punto salta un destello y crece una barrita, una tras otra, con un anillo
 * que late. Ilustra el concepto: no señala países ni da cifras.
 */
export const sceneEmerging: SceneLayout = (x) => {
  const { pal, mood, W, H, S, c } = x;
  const cx = W / 2,
    cy = H * 0.47,
    r = S * 0.36,
    box = R(r * 2 + 12);
  const line = alpha("#ffffff", "55");
  const svg = (inner: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box} ${box}"><g fill="none" stroke="${line}" stroke-width="3">${inner}</g></svg>`;
  const o = box / 2;
  // esfera con sus paralelos (quietos)
  const parallels = [-0.6, -0.3, 0, 0.3, 0.6]
    .map((f) => `<ellipse cx="${o}" cy="${R(o + f * r)}" rx="${R(Math.sqrt(1 - f * f) * r)}" ry="${R(r * 0.1)}"/>`)
    .join("");
  const base = c.add({
    k: "svg",
    x: cx - o,
    y: cy - o,
    w: box,
    h: box,
    st: {
      svg: svg(
        `<circle cx="${o}" cy="${o}" r="${R(r)}" stroke="${pal.a}" stroke-width="5" fill="${alpha(pal.a, "14")}"/>${parallels}`
      )
    }
  });
  c.from(base, { opacity: 0, scale: 0.7 }, { opacity: 1, scale: 1, duration: c.du(0.5), ease: mood.pop }, 0);
  // meridianos: dos elipses que se estrechan y ensanchan desfasadas (parece que el globo gira)
  for (const [k, from] of [1, 0.35].entries()) {
    const m = c.add({
      k: "svg",
      x: cx - o,
      y: cy - o,
      w: box,
      h: box,
      ox: 0.5,
      oy: 0.5,
      st: { svg: svg(`<ellipse cx="${o}" cy="${o}" rx="${R(r * 0.98)}" ry="${R(r)}"/>`) }
    });
    anim(m, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "none" }, c.at(0.2));
    anim(
      m,
      { scaleX: from },
      {
        scaleX: k ? 1 : 0.05,
        duration: 1.6,
        ease: "sine.inOut",
        yoyo: true,
        repeat: Math.max(1, Math.floor(c.d / 1.6))
      },
      c.at(0.2)
    );
  }
  sprouts(x, { cx, cy, r });
};

/** Los brotes: en cada punto, un destello, una barrita que crece desde su base y un anillo que late, uno tras otro. */
function sprouts(x: Parameters<SceneLayout>[0], g: { cx: number; cy: number; r: number }) {
  const { pal, mood, c } = x;
  const { cx, cy, r } = g;
  // brotes: destello, barrita que crece desde su base y anillo que late
  const bw = r * 0.11;
  SPROUTS.forEach(([fx, fy], k) => {
    const px = cx + fx * r,
      py = cy + fy * r,
      bh = r * (0.26 + (k % 3) * 0.11),
      at = 0.55 + k * 0.28;
    const ring = c.add({
      k: "rect",
      x: px - bw,
      y: py - bw,
      w: bw * 2,
      h: bw * 2,
      st: { fill: "#00000000", bw: 4, bc: pal.good, radp: 50 }
    });
    anim(ring, { opacity: 0 }, { opacity: 0, duration: 0 }, 0);
    anim(
      ring,
      { scale: 0.4, opacity: 0.9 },
      {
        scale: 2.4,
        opacity: 0,
        duration: 1,
        ease: "power2.out",
        repeat: Math.max(0, Math.floor((c.d - at - 0.2) / 1) - 1)
      },
      c.at(at)
    );
    const bar = c.add({
      k: "rect",
      x: px - bw / 2,
      y: py - bh,
      w: bw,
      h: bh,
      ox: 0.5,
      oy: 1,
      st: { fill: pal.good, radp: 30 }
    });
    anim(bar, { opacity: 0 }, { opacity: 0, duration: 0 }, 0);
    anim(bar, { scaleY: 0, opacity: 1 }, { scaleY: 1, opacity: 1, duration: 0.45, ease: "back.out(2)" }, c.at(at));
    const dot = c.add({
      k: "rect",
      x: px - bw * 0.6,
      y: py - bw * 0.6,
      w: bw * 1.2,
      h: bw * 1.2,
      st: { fill: "#ffffff", radp: 50 }
    });
    c.from(dot, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.2), ease: mood.pop }, at - 0.05);
  });
}
