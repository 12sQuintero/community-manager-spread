import { R } from "../../../domain/plan.js";
import { anim } from "../../../../motion.js";
import { SEP } from "../../../domain/format.js";
import { alpha } from "../../paint.js";
import type { SceneLayout } from "../context.js";

const TICKS = 50;

/**
 * Escena «percent»: el porcentaje que dice la voz. Un contador que sube hasta la cifra (con sus decimales, tal como se dice) dentro
 * de un anillo de 50 marcas que se encienden en cascada hasta la proporción real (cada marca = 2 %; siempre al menos una), con un
 * «%» grande detrás que gira despacio. Nada calculado: la cifra es la del guion.
 */
export const scenePercent: SceneLayout = (x) => {
  const { pal, mood, lang, W, H, S, sc, c } = x;
  if (!sc.percent) return;
  const { value, dec } = sc.percent;
  const cx = W / 2,
    cy = H * 0.45,
    r = S * 0.33;
  const [dsep, gsep] = SEP[lang] ?? SEP.es!;
  // el «%» gigante de fondo
  const ghost = c.add({
    k: "text",
    x: cx,
    y: cy,
    w: 0,
    st: { text: "%", fs: R(r * 2.1), fw: 900, lh: 1, color: alpha(pal.a, "1f"), ha: "center", va: "middle" }
  });
  c.from(ghost, { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: c.du(0.6), ease: mood.ease }, 0);
  anim(
    ghost,
    { rotation: -8 },
    { rotation: 8, duration: 2.4, ease: "sine.inOut", yoyo: true, repeat: Math.max(1, Math.floor(c.d / 2.4)) },
    c.at(0.2)
  );
  // anillo de marcas: las encendidas (proporción real) en acento; el resto, tenues
  const lit = Math.max(1, Math.min(TICKS, Math.round((Math.min(100, Math.abs(value)) / 100) * TICKS)));
  const tw = r * 0.05,
    th = r * 0.16;
  for (let k = 0; k < TICKS; k++) {
    const a = (k / TICKS) * Math.PI * 2 - Math.PI / 2;
    const on = k < lit;
    const tick = c.add({
      k: "rect",
      x: cx + Math.cos(a) * r - tw / 2,
      y: cy + Math.sin(a) * r - th / 2,
      w: tw,
      h: th,
      ox: 0.5,
      oy: 0.5,
      st: { fill: on ? pal.a : alpha("#ffffff", "30"), radp: 40 }
    });
    anim(tick, { rotation: (a * 180) / Math.PI + 90 }, { rotation: (a * 180) / Math.PI + 90, duration: 0 }, 0);
    anim(
      tick,
      { opacity: 0, scale: 0.3 },
      { opacity: 1, scale: on ? 1.25 : 1, duration: 0.18, ease: "power2.out" },
      c.at(0.15 + k * 0.014)
    );
  }
  // la cifra: cuenta desde 0 hasta lo que dice la voz y golpea al llegar
  const fs = R(r * (String(Math.round(value)).length + dec > 3 ? 0.5 : 0.62));
  const num = c.add({
    k: "counter",
    x: cx,
    y: cy,
    w: 0,
    h: fs,
    st: {
      fs,
      fw: 900,
      lh: 1,
      ls: -0.02,
      color: "#ffffff",
      dec,
      dsep,
      gsep,
      suf: " %",
      ha: "center",
      va: "middle",
      tsh: { dx: 0, dy: 0, b: 36, c: alpha(pal.a, "88") }
    }
  });
  anim(num, { val: 0 }, { val: value, duration: c.du(1.1), ease: "power2.out" }, c.at(0.25));
  c.from(num, { opacity: 0 }, { opacity: 1, duration: c.du(0.25), ease: "none" }, 0.2);
  anim(num, { scale: 1 }, { scale: 1.14, duration: 0.14, ease: "power2.out", yoyo: true, repeat: 1 }, c.at(1.4));
};
