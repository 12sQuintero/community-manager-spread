/**
 * La portada con la marca del canal (feed uniforme): cabecera fija, diagonales de la firma y el «?» grande que habla. Ver docs/MARKET.md.
 */
import type { Pal } from "../../design.js";
import { r3 } from "../domain/plan.js";
import type { N } from "../domain/plan.js";
import { anim } from "../../motion.js";
import { mascotSvg } from "../../brand/mascot.js";
import { diagonals, diagonalSvg } from "../../brand/sting.js";
import { performPuppet } from "../../puppet/perform.js";
import { BOX } from "../../puppet/skin.js";

/**
 * Cabecera de marca de la portada: el «?» del canal y su nombre, centrados arriba (entre el 3,5 % y el 12 % del alto), quietos desde el fotograma 0.
 * Es lo que hace reconocible el feed: todos los vídeos abren con la marca en el mismo sitio, con la misma letra y color.
 */
export function brandHeader(brand: string, width: number, height: number, pal: Pal): N[] {
  const cell = Math.round(height / 175); // 11 px en 1920: se lee en la cuadrícula del perfil
  const mw = 9 * cell,
    mh = 14 * cell;
  const fs = Math.round(height / 26); // 74 px en 1920
  const tw = Math.round(brand.length * fs * 0.58);
  const x0 = Math.round(width / 2 - (mw + 20 + tw) / 2);
  const y = Math.round(height * 0.035);
  return [
    { k: "svg", x: x0, y, w: mw, h: mh, st: { svg: mascotSvg(cell, pal.bg0, false) } },
    {
      k: "text",
      x: x0 + mw + 20,
      y: Math.round(y + mh * 0.32),
      w: 0,
      st: { text: brand, fs, fw: 900, lh: 1, color: pal.a, ha: "left", va: "middle", ls: 0.01 }
    }
  ];
}

/** Tween del plan: [propiedad, desde, hasta, instante, duración, curva]. */
const tw = (...[p, f, to, at, d, e = "power2.out"]: [string, number, number, number, number, string?]) => ({
  p,
  f,
  t: to,
  at: r3(at),
  d,
  e
});

/**
 * Fondo de marca de la portada, la misma firma visual que el cierre: las diagonales de la marca quietas desde el fotograma 0
 * (feed uniforme), los dos barridos en sentidos opuestos del cierre, la cabecera con el «?» y el nombre y el «?» grande abajo.
 */
export function brandCover(
  g: N,
  brand: string,
  f: {
    width: number;
    height: number;
    pal: Pal;
    t0: number;
    under: number;
    titleEnd: number;
    intro: number;
    speech?: { start: number; end: number }[];
    handoff?: Handoff;
  }
) {
  const { width, height, pal, t0 } = f;
  const lines: N = {
    k: "svg",
    x: -width * 0.55,
    y: 0,
    w: width * 2,
    h: height,
    st: { svg: diagonalSvg(width * 2, height), stretch: true }
  };
  anim(lines, { opacity: 0.22 }, { opacity: 0.22, duration: 0 }, 0);
  // barridos y cabecera por debajo del titular (tras el destello); las líneas quietas, justo encima del fondo
  g.kids!.splice(
    f.under,
    0,
    diagonals(width, height, t0 + 0.06, 1, tw),
    diagonals(width, height, t0 + 0.46, -1, tw),
    ...brandHeader(brand, width, height, pal)
  );
  g.kids!.splice(1, 0, lines);
  // el «?» grande va FUERA de la portada (si no, se fundiría con ella en lugar de volar): quien monta la portada lo coloca encima
  const big = bigMascot(f.titleEnd, f);
  if (big) MASCOT.set(g, big);
}

const MASCOT = new WeakMap<N, N>();
/** El «?» grande de una portada ya montada (va encima de ella, como capa aparte); undefined si no lleva marca o no cabe. */
export const coverMascot = (cover: N): N | undefined => MASCOT.get(cover);

/** Dónde está el narrador pequeño (pies y alto, como `performPuppet`): ahí vuela el «?» grande para darle el relevo. */
export interface Handoff {
  x: number;
  y: number;
  height: number;
}

/** Rejilla de la piel pixel de la marioneta (ver puppet/skins/pixel.ts): celda de 52 y arriba del «?» a 32 en su caja de 780 de alto. */
const SKIN_CELL = 52,
  SKIN_TOP = 32;

/**
 * El «?» grande de la portada: es la MISMA marioneta del narrador (piel pixel), así que habla con la voz (boca palabra a palabra),
 * respira y parpadea mientras dura la portada. Centrado, con la cabeza a 60 px bajo el titular y el resto saliéndose por abajo: en
 * el fotograma 0 ya asoma (la miniatura lo lleva), termina de emerger con un rebote y, al irse la portada, vuelve a bajar.
 * Sin sitio para enseñar al menos ojos y boca, no se pone.
 */
export function bigMascot(
  titleBottom: number,
  f: {
    width: number;
    height: number;
    t0?: number;
    /** Fin de la portada (s) y palabras de la voz (s) que suenan mientras se ve. */
    intro?: number;
    speech?: { start: number; end: number }[];
    /** El narrador pequeño: el «?» vuela hasta él al acabar la portada (sin él, baja y se va). */
    handoff?: Handoff;
  }
): N | undefined {
  const { width, height, t0 = 0 } = f;
  const cell = Math.round(width * 0.075); // 81 px en 1080: 729 × 1134
  const top = Math.round(titleBottom + 60);
  const visible = height - top;
  if (visible < 7 * cell) return undefined;
  const intro = f.intro ?? 3;
  const s = cell / SKIN_CELL;
  const puppet = performPuppet(
    {
      duration: intro,
      beats: [{ t: 0, mood: "neutral" }], // la boca en reposo es la sonrisa: así se ve abrirse con cada palabra
      speech: (f.speech ?? []).filter((w) => w.start < intro - 0.3)
    },
    // pies del personaje donde caen para que la cabeza quede en `top` (la caja mide 780 y el suelo está a 760)
    { x: width / 2, y: Math.round(top + (BOX.ground - SKIN_TOP) * s), height: Math.round(BOX.h * s), appear: false }
  );
  const foot = { x: width / 2, y: Math.round(top + (BOX.ground - SKIN_TOP) * s) };
  const big = Math.round(BOX.h * s);
  // el grupo escala desde los pies del «?»: así se encoge sin moverse y luego se traslada
  const g: N = {
    k: "group",
    x: 0,
    y: 0,
    w: width,
    h: height,
    ox: foot.x / width,
    oy: foot.y / height,
    vis: [t0 ? 0.44 : 0, r3(intro + 0.12)],
    kids: [puppet]
  };
  anim(g, { y: Math.round(visible * 0.3) }, { y: 0, duration: 0.6, ease: "back.out(1.6)" }, r3(t0 + 0.08));
  const h = f.handoff;
  if (h) {
    // RELEVO: se encoge y vuela hasta el narrador pequeño (arriba a la derecha) mientras la portada se funde; al llegar, coincide
    // con él (mismo dibujo, mismo sitio) y desaparece: queda el narrador, que ya estaba debajo
    const at = r3(intro - FLY_S - 0.05);
    anim(
      g,
      { x: 0, y: 0, scale: 1 },
      {
        x: Math.round(h.x - foot.x),
        y: Math.round(h.y - foot.y),
        scale: r3(h.height / big),
        duration: FLY_S,
        ease: "power2.inOut"
      },
      at
    );
    anim(g, undefined, { opacity: 0, duration: 0.12, ease: "none" }, r3(intro - 0.05));
  }
  // sin narrador pequeño: se despide bajando mientras la portada se funde
  else anim(g, undefined, { y: Math.round(visible * 0.45), duration: EXIT_S, ease: "sine.in" }, r3(intro - EXIT_S));
  return g;
}

/** Duración de la salida de la portada (s): fundido suave hacia la primera escena. */
export const EXIT_S = 0.45;
/** Duración del vuelo del «?» hasta el narrador (s). */
export const FLY_S = 0.6;
