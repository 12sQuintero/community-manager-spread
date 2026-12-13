/**
 * FIRMA FINAL (la «guinda»): 1,2 s después de la voz, el «?» del canal entra con la mueca, se endereza y deja el nombre del canal.
 * Siempre igual en todos los vídeos para que se recuerde (motion graphics: el logo animado que se queda en la memoria).
 * Se añade AL FINAL del plan, sin tocar nada de lo anterior: el vídeo dura `STING_SEC` más.
 */
import type { N, NativePlan, Tw } from "../native/domain/plan.js";
import { r3 } from "../native/domain/plan.js";
import { mascotSvg } from "./mascot.js";

export const STING_SEC = 1.2;

interface StingPal {
  bg0: string;
  bad: string;
}

/** Trazos de la firma (dorados y blancos, inclinados): los comparten el cierre y la apertura del canal. */
const LINES = [
  [0.12, 10, "#ffb000", 0.9],
  [0.3, 3, "#ffffff", 0.35],
  [0.46, 18, "#ffb000", 0.55],
  [0.62, 4, "#ffffff", 0.5],
  [0.8, 8, "#ffb000", 0.35]
] as const;

/** SVG de `sw` × `H` con las líneas diagonales de la marca. */
export function diagonalSvg(sw: number, H: number): string {
  const body = LINES.map(([f, w, c, o]) => {
    const x = f * sw;
    return `<line x1="${x}" y1="${H}" x2="${x + H * 0.58}" y2="0" stroke="${c}" stroke-width="${w}" stroke-opacity="${o}" stroke-linecap="round"/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sw} ${H}" width="${sw}" height="${H}">${body}</svg>`;
}

/**
 * Líneas diagonales de transición sobre el fondo de la firma: trazos dorados y blancos que barren en diagonal (dos tandas en
 * sentidos opuestos), por detrás del «?». Dan movimiento al fondo negro sin quitarle protagonismo al logo.
 */
export function diagonals(
  W: number,
  H: number,
  at: number,
  dir: 1 | -1,
  t: (...a: [string, number, number, number, number, string?]) => Tw
): N {
  const sw = W * 2;
  const svg = diagonalSvg(sw, H);
  return {
    k: "svg",
    x: dir > 0 ? -sw : W,
    y: 0,
    w: sw,
    h: H,
    st: { svg, stretch: true },
    tw: [
      t("x", 0, dir * (W + sw * 0.55), at, 0.75, "power3.out"),
      t("op", 0, 1, at, 0.12),
      t("op", 1, 0, at + 0.55, 0.4, "power1.in")
    ]
  };
}

/** Devuelve el plan con la firma añadida al final (no modifica el original). `brand` vacío = solo el «?». */
export function withSting(plan: NativePlan, pal: StingPal, brand = "", sound = true): NativePlan {
  const a = r3(plan.duration),
    b = r3(a + STING_SEC);
  const W = plan.width,
    H = plan.height;
  const cell = Math.round(Math.min(W, H) / 40);
  const mw = 9 * cell,
    mh = 14 * cell;
  const mx = W / 2 - mw / 2,
    my = H / 2 - mh / 2 - (brand ? cell * 3 : 0);
  // [propiedad, desde, hasta, instante, duración, curva]
  const t = (...[p, f, to, at, d, e = "power2.out"]: [string, number, number, number, number, string?]): Tw => ({
    p,
    f,
    t: to,
    at: r3(at),
    d,
    e
  });
  const face = (grimace: boolean, tw: Tw[]): N => ({
    k: "svg",
    x: mx,
    y: my,
    w: mw,
    h: mh,
    ox: 0.5,
    oy: 0.5,
    st: { svg: mascotSvg(cell, pal.bg0, grimace) },
    tw
  });
  const kids: N[] = [
    { k: "rect", x: 0, y: 0, w: W, h: H, st: { fill: pal.bg0, opaque: true }, tw: [t("op", 0, 1, a, 0.15)] },
    diagonals(W, H, a + 0.02, 1, t),
    diagonals(W, H, a + 0.42, -1, t),
    // entra con la mueca (golpe) …
    face(true, [t("s", 0.2, 1, a + 0.05, 0.35, "back.out(2.2)"), t("op", 1, 0, a + 0.5, 0.08)]),
    // … y se endereza: la cara normal toma el relevo con un pequeño rebote
    face(false, [t("op", 0, 1, a + 0.5, 0.08), t("s", 1.12, 1, a + 0.5, 0.3, "back.out(2)")])
  ];
  if (brand) {
    const fs = Math.round(Math.min(W, H) / 13);
    kids.push({
      k: "text",
      x: W / 2,
      y: my + mh + cell * 2,
      w: 0,
      st: { text: brand, fs, fw: 900, color: "#ffffff", ha: "center" },
      tw: [t("op", 0, 1, a + 0.6, 0.25), t("y", 24, 0, a + 0.6, 0.35, "power3.out")]
    });
  }
  const sting: N = { k: "group", x: 0, y: 0, w: W, h: H, vis: [a, b], kids };
  // la barra de progreso sigue encima de todo: la firma entra justo debajo de ella
  const top = [...(plan.root.kids ?? [])];
  let at = top.length;
  while (at > 0 && isProgress(top[at - 1]!)) at--;
  top.splice(at, 0, sting);
  // y llega al final de verdad: el relleno se alarga hasta el último fotograma de la firma
  for (let k = at + 1; k < top.length; k++) {
    const n = top[k]!;
    if (n.tw?.some((w) => w.p === "sx" && w.d === plan.duration))
      top[k] = { ...n, tw: n.tw.map((w) => (w.p === "sx" && w.d === plan.duration ? { ...w, d: b } : w)) };
  }
  return {
    ...plan,
    duration: b,
    sfx: sound ? [...(plan.sfx ?? []), { t: r3(a + 0.05), k: "pop" }] : plan.sfx,
    root: { ...plan.root, kids: top }
  };
}

/** Pista o relleno de la barra de progreso (rectángulo de 12 px pegado arriba a lo ancho). */
const isProgress = (n: N) => n.k === "rect" && n.y === 0 && n.h === 12;
