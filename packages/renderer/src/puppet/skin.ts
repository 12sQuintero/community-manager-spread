/**
 * «Piel» de la marioneta: el DIBUJO de cada pieza, separado de los huesos (rig) y de la actuación. Cualquier piel con estas
 * piezas hereda todos los trucos (giro, expresiones, microexpresiones, patógrafos). Coordenadas en una caja de 600×780 con
 * el suelo en y = 760; cada pieza es un SVG propio que el motor rasteriza una vez y luego solo mueve.
 */
export const BOX = { w: 600, h: 780, ground: 760 } as const;

export const svg = (w: number, h: number, body: string, crisp = false) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"${crisp ? ' shape-rendering="crispEdges"' : ""}>${body}</svg>`;

/** Una pieza: SVG propio y su caja dentro del personaje (x, y, w, h) con el punto de giro (ox, oy en fracción). */
export interface Part {
  svg: string;
  x: number;
  y: number;
  w: number;
  h: number;
  ox?: number;
  oy?: number;
}

export const MOUTH_SHAPES = ["smile", "open", "o", "worried", "frown", "tight", "grimace", "sneer", "smirk"] as const;
export type MouthShape = (typeof MOUTH_SHAPES)[number];

export const PART_IDS = [
  "shadow",
  "armL",
  "armR",
  "dot",
  "body",
  "shine",
  "cheekL",
  "cheekR",
  "eyeL",
  "eyeR",
  "pupilL",
  "pupilR",
  "happyL",
  "happyR",
  "browL",
  "browR"
] as const;
export type PartName = (typeof PART_IDS)[number];

export interface Skin {
  parts: Record<PartName, Part>;
  mouths: Record<MouthShape, Part>;
  /** Pixel-art: nada se gira (rotar píxeles los rompe): inclinaciones y temblores pasan a desplazamientos. */
  pixel?: boolean;
  /** Cejas dibujadas en escalón (extremo interior arriba o abajo) en vez de girar la ceja recta. */
  brows?: Record<"L" | "R", { up: Part; down: Part }>;
}
