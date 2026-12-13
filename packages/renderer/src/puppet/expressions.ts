/**
 * Expresiones faciales: las 7 emociones básicas de Paul Ekman (alegría, tristeza, ira, miedo, sorpresa, asco y desprecio),
 * reconocibles en cualquier cultura, más neutral, pensativo y preocupado. Cada una se construye con los rasgos que el
 * sistema de codificación facial de Ekman (FACS) asocia a esa emoción, traducidos a las piezas de la marioneta:
 *  - alegría (sonrisa de Duchenne): ojos achinados «^» y mofletes que SUBEN (la que no se puede fingir);
 *  - tristeza: interior de las cejas arriba, párpados caídos, comisuras abajo, mirada baja y cuerpo hundido;
 *  - ira: cejas bajas y juntas, ojos entornados, labios apretados y mofletes encendidos;
 *  - miedo: cejas altas y juntas, ojos muy abiertos, labios estirados (dientes) y cuerpo que se encoge hacia atrás;
 *  - sorpresa: cejas muy altas, ojos muy abiertos y boca en «o»;
 *  - asco: ceja baja de un lado, ojos entornados, labio superior levantado y cuerpo que se aparta;
 *  - desprecio: la ÚNICA asimétrica: una comisura arriba, una ceja alzada y párpados a media asta.
 * Convención de cejas: rotación negativa en la izquierda (y positiva en la derecha) levanta el extremo INTERIOR.
 */
import type { MouthShape } from "./skin.js";
import type { Mood } from "./types.js";

export interface Expression {
  /** 1 = ojos achinados «^» (alegría). */
  happy: number;
  /** Altura de cada ceja (negativo = arriba) y su giro [izquierda, derecha]. */
  browY: [number, number];
  brow: [number, number];
  /** Apertura de los párpados (1 normal, < 1 entornados o caídos, > 1 muy abiertos) y tamaño del ojo. */
  lid: number;
  wide: number;
  /** Mofletes: intensidad y desplazamiento vertical (suben en la alegría verdadera). */
  cheek: number;
  cheekY: number;
  /** Boca en reposo de la emoción. */
  rest: MouthShape;
  /** Postura: hundirse (y > 0) o erguirse, e inclinación en grados. */
  sink: number;
  lean: number;
  /** Mirada que tira la emoción (se suma a la que pida el guion). */
  gaze: [number, number];
}

const E = (e: Partial<Expression>): Expression => ({
  happy: 0,
  browY: [0, 0],
  brow: [0, 0],
  lid: 1,
  wide: 1,
  cheek: 0.75,
  cheekY: 0,
  rest: "smile",
  sink: 0,
  lean: 0,
  gaze: [0, 0],
  ...e
});

export const EXPRESSIONS: Record<Mood, Expression> = {
  neutral: E({}),
  happy: E({ happy: 1, browY: [-8, -8], brow: [-4, 4], cheek: 1, cheekY: -8, rest: "open", sink: -6 }),
  sad: E({
    browY: [-6, -6],
    brow: [-20, 20],
    lid: 0.7,
    cheek: 0.35,
    rest: "frown",
    sink: 16,
    gaze: [0, 9]
  }),
  angry: E({ browY: [12, 12], brow: [22, -22], lid: 0.6, wide: 0.95, cheek: 1, rest: "tight", sink: -4 }),
  afraid: E({
    browY: [-22, -22],
    brow: [-14, 14],
    lid: 1.15,
    wide: 1.2,
    cheek: 0.3,
    rest: "grimace",
    sink: 8,
    lean: -3
  }),
  surprised: E({ browY: [-28, -28], lid: 1.12, wide: 1.2, cheek: 0.5, rest: "o", sink: -10 }),
  disgusted: E({ browY: [8, 0], brow: [16, -4], lid: 0.7, cheek: 0.6, rest: "sneer", lean: 4, gaze: [-8, 2] }),
  contempt: E({ browY: [0, -12], brow: [4, -8], lid: 0.8, cheek: 0.6, rest: "smirk", lean: -4 }),
  thinking: E({ browY: [-2, -10], brow: [-16, 8], lid: 0.9, cheek: 0.5, rest: "tight", gaze: [4, -6] }),
  worried: E({ browY: [-8, -8], brow: [-16, 16], lid: 1.05, wide: 1.05, cheek: 0.45, rest: "worried", sink: 4 })
};
