import { R } from "../../../domain/plan.js";
import { anim } from "../../../../motion.js";
import { alpha } from "../../paint.js";
import type { SceneLayout } from "../context.js";

/**
 * Escena «risk»: un medidor de riesgo. Media esfera en tres zonas (verde, ámbar, rojo) y una aguja que barre desde el verde, entra
 * en la zona roja y se queda temblando; debajo, la señal de aviso late. Es una ilustración del concepto (sin cifras ni niveles).
 */
export const sceneRisk: SceneLayout = (x) => {
  const { pal, mood, W, H, S, c } = x;
  const cx = W / 2,
    cy = H * 0.56,
    r = S * 0.36,
    sw = r * 0.2;
  // arco en tres zonas (un solo SVG): de 180° (izquierda) a 0° (derecha) por arriba
  const p = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${R(r + sw + Math.cos(a) * r)} ${R(r + sw - Math.sin(a) * r)}`;
  };
  const arc = (from: number, to: number, color: string) =>
    `<path d="M${p(from)} A${R(r)} ${R(r)} 0 0 1 ${p(to)}" fill="none" stroke="${color}" stroke-width="${R(sw)}" stroke-linecap="butt"/>`;
  const box = R((r + sw) * 2);
  const dial = c.add({
    k: "svg",
    x: cx - r - sw,
    y: cy - r - sw,
    w: box,
    h: box,
    st: {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box} ${box}">${arc(180, 122, pal.good)}${arc(118, 62, pal.a)}${arc(58, 0, pal.bad)}</svg>`
    }
  });
  c.from(dial, { opacity: 0, scale: 0.85 }, { opacity: 1, scale: 1, duration: c.du(0.4), ease: mood.pop }, 0);
  // aguja: gira desde su base (centro del dial); −80° = verde, +62° = dentro del rojo
  const nw = r * 0.07,
    nl = r * 0.86;
  const needle = c.add({
    k: "rect",
    x: cx - nw / 2,
    y: cy - nl,
    w: nw,
    h: nl,
    ox: 0.5,
    oy: 1,
    st: { fill: "#ffffff", radp: 50 }
  });
  anim(needle, { rotation: -80 }, { rotation: -80, duration: 0 }, 0);
  anim(needle, { rotation: -80 }, { rotation: 66, duration: c.du(0.9), ease: "back.out(1.6)" }, c.at(0.35));
  // temblor en la zona roja (el truco de la aguja que no se está quieta)
  anim(
    needle,
    { rotation: 66 },
    {
      rotation: 58,
      duration: 0.16,
      ease: "sine.inOut",
      yoyo: true,
      repeat: Math.max(1, Math.floor((c.d - 1.5) / 0.16))
    },
    c.at(1.3)
  );
  const hub = r * 0.11;
  c.add({
    k: "rect",
    x: cx - hub,
    y: cy - hub,
    w: hub * 2,
    h: hub * 2,
    st: { fill: "#ffffff", bw: 6, bc: pal.bg0, radp: 50 }
  });
  riskAlarm(x, { cx, cy, r });
};

/** Destello rojo al entrar la aguja en la zona roja y la señal de aviso que late debajo. */
function riskAlarm(x: Parameters<SceneLayout>[0], g: { cx: number; cy: number; r: number }) {
  const { pal, S, c } = x;
  const { cx, cy, r } = g;
  // destello rojo cuando la aguja entra en la zona roja y señal de aviso que late debajo
  const glow = c.add({
    k: "rect",
    x: cx - r * 1.3,
    y: cy - r * 1.3,
    w: r * 2.6,
    h: r * 2.6,
    st: { fill: alpha(pal.bad, "33"), radp: 50, blur: 60 }
  });
  anim(glow, { opacity: 0 }, { opacity: 0, duration: 0 }, 0);
  anim(
    glow,
    { opacity: 0 },
    { opacity: 1, duration: 0.5, ease: "sine.inOut", yoyo: true, repeat: Math.max(1, Math.floor((c.d - 1.2) / 0.5)) },
    c.at(1.1)
  );
  const warn = c.plate(cx, cy + r * 0.62, S * 0.2, c.plateIcon("warning", "cbad"), "bad", 0.9);
  anim(
    warn,
    undefined,
    { scale: 1.08, duration: 0.4, ease: "sine.inOut", yoyo: true, repeat: Math.max(1, Math.floor((c.d - 1.4) / 0.4)) },
    c.at(1.3)
  );
}
