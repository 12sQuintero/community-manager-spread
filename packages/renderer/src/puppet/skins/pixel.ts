/**
 * Piel «pixel»: el «?» del canal tal cual (la cuadrícula 9×14 del narrador: X = blanco, E = ojo, M = boca) convertido en
 * marioneta. Cada pieza se dibuja en píxeles nítidos (crispEdges); el volumen lo da un sombreado pixel en el borde derecho y
 * un reflejo de 3 píxeles que se desplaza al girar. Ojos, cejas y bocas usan sub-píxeles (½ y ¼ de celda) para expresar.
 */
import { svg, type MouthShape, type Part, type Skin } from "../skin.js";

/** Celda del pixel-art y esquina de la cuadrícula dentro de la caja (9 × 52 = 468 de ancho; 14 × 52 = 728 de alto). */
const C = 52;
const X0 = 66;
const Y0 = 32;
const INK = "#0b1220";
const COLORS: Record<string, string> = {
  X: "#f3f5fa", // cuerpo
  S: "#c3ccdd", // sombra pixel (borde derecho)
  K: INK,
  W: "#ffffff",
  P: "#ff8fa3",
  B: "#000000"
};

/** Rectángulos de una cuadrícula de caracteres (une las tiradas horizontales del mismo color). */
function pixels(rows: string[], cw: number, ch = cw, colors = COLORS): string {
  const out: string[] = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      const c = row[x]!;
      let n = 1;
      while (row[x + n] === c) n++;
      if (colors[c])
        out.push(`<rect x="${x * cw}" y="${y * ch}" width="${n * cw}" height="${ch}" fill="${colors[c]}"/>`);
      x += n;
    }
  });
  return out.join("");
}
const part = (
  rows: string[],
  at: { x: number; y: number; cw: number; ch?: number; ox?: number; oy?: number }
): Part => {
  const ch = at.ch ?? at.cw;
  const w = rows[0]!.length * at.cw;
  const h = rows.length * ch;
  return { x: at.x, y: at.y, w, h, ox: at.ox ?? 0.5, oy: at.oy ?? 0.5, svg: svg(w, h, pixels(rows, at.cw, ch), true) };
};

/** El «?» sin ojos ni boca (van encima como piezas): cabeza y tallo, con la última celda de cada fila en sombra. */
const BODY_ROWS = [
  "..XXXXS..",
  ".XXXXXXS.",
  "XXXXXXXXS",
  "XXXXXXXXS",
  "XXXXXXXXS",
  "XXXXXXXXS",
  "XXXXXXXXS",
  "......XXS",
  ".....XXS.",
  "....XXS..",
  "....XXS.."
];

const eyeAt = (col: number) => ({ x: X0 + col * C, y: Y0 + 3 * C });
const eye = (col: number): Part => ({ ...part(["K"], { ...eyeAt(col), cw: 2 * C, oy: 0.55 }) });
const pupil = (col: number): Part => part(["W"], { x: eyeAt(col).x + 1.25 * C, y: eyeAt(col).y + 0.25 * C, cw: C / 2 });
const happy = (col: number): Part => part([".KK.", "K..K"], { x: eyeAt(col).x, y: eyeAt(col).y + 0.5 * C, cw: C / 2 });
const brow = (col: number, rows = ["KKKK"]): Part =>
  part(rows, { x: eyeAt(col).x, y: Y0 + 2.3 * C - (rows.length - 1) * C * 0.18, cw: C / 2, ch: C * 0.36 });
/** Cejas en escalón (el extremo interior es el que mira al centro de la cara): así no hace falta girar píxeles. */
const BROWS = {
  L: { up: brow(2, ["..KK", "KK.."]), down: brow(2, ["KK..", "..KK"]) },
  R: { up: brow(5, ["KK..", "..KK"]), down: brow(5, ["..KK", "KK.."]) }
};
const cheek = (col: number): Part => part(["PP"], { x: X0 + col * C, y: Y0 + 5.15 * C, cw: C / 2 });
const arm = (side: -1 | 1): Part =>
  part(["XS", "XS", "XS", "XS", "XS", "XS"], {
    x: side < 0 ? X0 - 0.8 * C : X0 + 8.8 * C,
    y: Y0 + 3.4 * C,
    cw: C / 2,
    ox: side < 0 ? 0.75 : 0.25,
    oy: 0.1
  });

/** Bocas en sub-píxeles de ¼ de celda (12 × 4 dentro de las 3 celdas M de la cuadrícula). */
// subida ¼ de celda: la boca es la última fila de la cabeza y así queda SIEMPRE un píxel blanco entre ella y el borde
const M = (rows: string[]): Part => part(rows, { x: X0 + 3 * C, y: Y0 + 6 * C - C / 4, cw: C / 4, oy: 0.3 });
const MOUTHS: Record<MouthShape, Part> = {
  smile: M(["K..........K", ".KK......KK.", "...KKKKKK...", "............"]),
  open: M(["KKKKKKKKKKKK", ".KKKKKKKKKK.", "..KKPPPPKK..", "....KKKK...."]),
  o: M(["....KKKK....", "...KKKKKK...", "...KKKKKK...", "....KKKK...."]),
  worried: M(["............", "..KK....KK..", "KK..KKKK..KK", "............"]),
  frown: M(["............", "...KKKKKK...", ".KK......KK.", "K..........K"]),
  tight: M(["............", "..KKKKKKKK..", "..KKKKKKKK..", "............"]),
  grimace: M(["KKKKKKKKKKKK", "KWWWWWWWWWWK", "KKKKKKKKKKKK", "............"]),
  sneer: M(["..........KK", "KK.....KKK..", "..KKKKK.....", "............"]),
  smirk: M(["..........KK", "........KK..", "KKKKKKKK....", "............"])
};

const SHADOW: Part = {
  // bajo el punto del «?» (columnas 4–6 de la cuadrícula: centro en la columna 5,5)
  ...part(["..BBBBBB..", "BBBBBBBBBB", "..BBBBBB.."], { x: X0 + 5.5 * C - 130, y: 742, cw: C / 2, ch: 12 }),
  svg: svg(260, 36, `<g fill-opacity="0.35">${pixels(["..BBBBBB..", "BBBBBBBBBB", "..BBBBBB.."], 26, 12)}</g>`, true)
};

export const PIXEL: Skin = {
  parts: {
    shadow: SHADOW,
    armL: arm(-1),
    armR: arm(1),
    dot: part(["XXS", "XXS"], { x: X0 + 4 * C, y: Y0 + 12 * C, cw: C, oy: 1 }),
    body: part(BODY_ROWS, { x: X0, y: Y0, cw: C, oy: 1 }),
    shine: part(["WWW", "W.."], { x: X0 + 1.4 * C, y: Y0 + 0.75 * C, cw: C / 4 }),
    cheekL: cheek(1),
    cheekR: cheek(7),
    eyeL: eye(2),
    eyeR: eye(5),
    pupilL: pupil(2),
    pupilR: pupil(5),
    happyL: happy(2),
    happyR: happy(5),
    browL: brow(2),
    browR: brow(5)
  },
  mouths: MOUTHS,
  pixel: true,
  brows: BROWS
};
