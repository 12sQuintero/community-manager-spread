import { R } from "../../../domain/plan.js";
import { anim } from "../../../../motion.js";
import { alpha } from "../../paint.js";
import type { SceneLayout } from "../context.js";

/**
 * Escena «date»: la hoja del calendario del mes de la fecha que dice la voz, con ese día MARCADO con impacto (un círculo que
 * cae como un sello y late). Cabecera con el mes y el año, los días de la semana y la cuadrícula del mes (semana que empieza en lunes).
 */
export const sceneDate: SceneLayout = (x) => {
  const { pal, mood, lang, W, H, sc, c } = x;
  if (!sc.date) return;
  const d = new Date(`${sc.date}T00:00:00Z`);
  const y = d.getUTCFullYear(),
    mo = d.getUTCMonth(),
    day = d.getUTCDate();
  const fmt = (o: Intl.DateTimeFormatOptions, at: Date) =>
    new Intl.DateTimeFormat(lang, { ...o, timeZone: "UTC" }).format(at);
  const days = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(y, mo, 1)).getUTCDay() + 6) % 7; // huecos antes del día 1 (lunes = 0)
  const rows = Math.ceil((lead + days) / 7);
  const cw = W * 0.8,
    cx = (W - cw) / 2,
    top = H * 0.08,
    head = H * 0.14,
    cell = cw / 7,
    ch = Math.min(cell, (H * 0.66) / (rows + 1));
  // la hoja entera entra con un pequeño golpe
  const card = c.add({
    k: "rect",
    x: cx,
    y: top,
    w: cw,
    h: head + ch * (rows + 1) + ch * 0.3,
    st: { fill: alpha("#ffffff", "12"), bw: 3, bc: alpha("#ffffff", "33"), radp: 5 }
  });
  c.from(card, { opacity: 0, scale: 0.92 }, { opacity: 1, scale: 1, duration: c.du(0.35), ease: mood.pop }, 0);
  const band = c.add({ k: "rect", x: cx, y: top, w: cw, h: head, st: { fill: pal.bad, radp: 5 } });
  c.from(band, { opacity: 0 }, { opacity: 1, duration: c.du(0.3), ease: "none" }, 0.05);
  const title = c.add({
    k: "text",
    x: W / 2,
    y: top + head / 2,
    w: 0,
    st: {
      text: fmt({ month: "long", year: "numeric" }, d).toUpperCase(),
      fs: R(head * 0.44),
      fw: 900,
      lh: 1,
      ls: 0.04,
      color: "#ffffff",
      ha: "center",
      va: "middle"
    }
  });
  c.from(title, { opacity: 0, y: -10 }, { opacity: 1, y: 0, duration: c.du(0.3), ease: mood.ease }, 0.1);
  const gy = top + head + ch * 0.15;
  // lunes 5 de enero de 2026 es lunes: de ahí salen las iniciales de los días en el idioma del vídeo
  for (let k = 0; k < 7; k++) {
    const wd = c.add({
      k: "text",
      x: cx + cell * (k + 0.5),
      y: gy + ch / 2,
      w: 0,
      st: {
        text: fmt({ weekday: "narrow" }, new Date(Date.UTC(2026, 0, 5 + k))).toUpperCase(),
        fs: R(ch * 0.36),
        fw: 800,
        lh: 1,
        color: pal.dim,
        ha: "center",
        va: "middle"
      }
    });
    c.from(wd, { opacity: 0 }, { opacity: 1, duration: c.du(0.3), ease: "none" }, 0.2);
  }
  const at = (n: number) => {
    const k = lead + n - 1;
    return { x: cx + cell * ((k % 7) + 0.5), y: gy + ch * (Math.floor(k / 7) + 1.5) };
  };
  markDay(x, { day, days, at, r: Math.min(cell, ch) * 0.46, ch });
};

/** El día marcado (un círculo que cae como un sello y late) y los números del mes, en cascada; los demás se atenúan al caer el sello. */
function markDay(
  x: Parameters<SceneLayout>[0],
  g: { day: number; days: number; at: (n: number) => { x: number; y: number }; r: number; ch: number }
) {
  const { pal, c } = x;
  const { day, days, at, r, ch } = g;
  // el día marcado: un círculo que cae como un sello (de grande a su sitio) y late; va debajo de su número
  const p = at(day);
  const mark = c.add({ k: "rect", x: p.x - r, y: p.y - r, w: r * 2, h: r * 2, st: { fill: pal.a, radp: 50 } });
  c.from(mark, { scale: 3, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.32), ease: "power3.in" }, 0.75);
  const ring = c.add({
    k: "rect",
    x: p.x - r,
    y: p.y - r,
    w: r * 2,
    h: r * 2,
    st: { fill: "#00000000", bw: 5, bc: pal.a, radp: 50 }
  });
  anim(ring, { opacity: 0 }, { opacity: 0, duration: 0 }, 0);
  anim(
    ring,
    { scale: 1, opacity: 0.9 },
    {
      scale: 2.1,
      opacity: 0,
      duration: 0.9,
      ease: "power2.out",
      repeat: Math.max(0, Math.floor((c.d - 1.6) / 0.9) - 1)
    },
    c.at(1.07)
  );
  for (let n = 1; n <= days; n++) {
    const q = at(n);
    const num = c.add({
      k: "text",
      x: q.x,
      y: q.y,
      w: 0,
      st: {
        text: String(n),
        fs: R(ch * (n === day ? 0.5 : 0.4)),
        fw: n === day ? 900 : 600,
        lh: 1,
        color: n === day ? pal.bg0 : pal.ink,
        ha: "center",
        va: "middle"
      }
    });
    // los días aparecen en cascada rápida; los demás se atenúan cuando cae el sello
    c.from(num, { opacity: 0 }, { opacity: 1, duration: c.du(0.2), ease: "none" }, 0.25 + n * 0.012);
    if (n !== day) c.to(num, { opacity: 0.45, duration: c.du(0.3), ease: "none" }, 1.07);
  }
}
