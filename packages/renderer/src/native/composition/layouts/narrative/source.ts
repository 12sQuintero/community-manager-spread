import { R } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { anim } from "../../../../motion.js";
import { alpha } from "../../paint.js";
import type { SceneLayout } from "../context.js";

const PAPER = "#f3efe4",
  INK = "#1b1b1b",
  GREY = "#b9b3a4";

/** Barra redondeada (texto simulado, filetes). */
const bar = (bx: number, by: number, bw: number, bh: number, fill = GREY): N => ({
  k: "rect",
  x: bx,
  y: by,
  w: bw,
  h: bh,
  st: { fill, radp: 30 }
});

/**
 * Escena «source»: la publicación que cita la voz, modelada. Un periódico (cabecera con su nombre LITERAL, filetes, columnas de
 * texto simuladas con barras y un hueco de foto) o, si la fuente no es prensa, un informe. Ningún texto inventado: solo el nombre.
 * Entra deslizándose y se asienta algo girada; un rotulador de acento subraya una línea (la cita) y la hoja flota.
 */
export const sceneSource: SceneLayout = (x) => {
  const { pal, mood, W, H, sc, c } = x;
  if (!sc.source) return;
  const press = sc.source.kind === "press";
  const w = W * 0.66,
    h = H * 0.74,
    head = h * (press ? 0.17 : 0.13),
    pad = w * 0.07;
  const name = sc.source.name;
  const kids: N[] = [
    // sombra y hoja
    { k: "rect", x: 14, y: 18, w, h, st: { fill: alpha("#000000", "66"), radp: 2 } },
    { k: "rect", x: 0, y: 0, w, h, st: { fill: PAPER, radp: 2 } },
    {
      k: "text",
      x: press ? w / 2 : pad,
      y: head * 0.55,
      w: 0,
      st: {
        text: press ? name : name.toUpperCase(),
        fs: R(Math.min(head * 0.58, (w - 2 * pad) / (name.length * 0.56))),
        fw: 900,
        lh: 1,
        ls: press ? -0.01 : 0.04,
        color: press ? INK : pal.bg1,
        ha: press ? "center" : "left",
        va: "middle"
      }
    },
    // filetes bajo la cabecera (doble en el periódico)
    bar(pad, head, w - 2 * pad, press ? 6 : 8, press ? INK : pal.a),
    ...(press ? [bar(pad, head + 12, w - 2 * pad, 2, INK)] : [])
  ];
  const top = head + h * 0.07,
    lh = h * 0.045,
    colW = press ? (w - 3 * pad) / 2 : w - 2 * pad;
  // titular simulado (dos barras gruesas) y columnas de texto; en el periódico, la segunda columna empieza con una foto
  kids.push(
    bar(pad, top, colW * (press ? 2 : 0.8) + (press ? pad : 0), lh * 0.9, INK),
    bar(pad, top + lh * 1.5, colW * 1.3, lh * 0.9, INK)
  );
  const y0 = top + lh * 3.6;
  const lines = Math.floor((h - y0 - pad) / lh);
  for (let k = 0; k < lines; k++) kids.push(bar(pad, y0 + k * lh, colW * (k % 4 === 3 ? 0.6 : 1), lh * 0.42));
  if (press) {
    const px = pad * 2 + colW;
    kids.push({ k: "rect", x: px, y: y0, w: colW, h: lh * 5.4, st: { fill: alpha(INK, "33"), radp: 2 } });
    for (let k = 6; k < lines; k++) kids.push(bar(px, y0 + k * lh, colW * (k % 3 === 2 ? 0.7 : 1), lh * 0.42));
  }
  // rotulador: subraya la tercera línea de la primera columna (la cita) de izquierda a derecha
  const mark: N = {
    k: "rect",
    x: pad - 6,
    y: y0 + 2 * lh - lh * 0.18,
    w: colW + 12,
    h: lh * 0.8,
    ox: 0,
    oy: 0.5,
    st: { fill: alpha(pal.a, "aa"), radp: 20 }
  };
  anim(mark, { scaleX: 0 }, { scaleX: 1, duration: c.du(0.5), ease: "power2.out" }, c.at(0.9));
  kids.push(mark);
  const sheet = c.add({ k: "group", x: (W - w) / 2, y: H * 0.1, w, h, ox: 0.5, oy: 0.5, kids });
  c.from(
    sheet,
    { y: H * 0.5, rotation: 9, opacity: 0 },
    { y: 0, rotation: -3, opacity: 1, duration: c.du(0.55), ease: mood.pop },
    0
  );
  anim(
    sheet,
    undefined,
    { rotation: -1.5, duration: 1.6, ease: "sine.inOut", yoyo: true, repeat: Math.max(1, Math.floor((c.d - 1) / 1.6)) },
    c.at(0.7)
  );
};
