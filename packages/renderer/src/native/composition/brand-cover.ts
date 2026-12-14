/**
 * La portada con la marca del canal (feed uniforme): cabecera fija, diagonales de la firma y el «?» grande que habla. Ver docs/MARKET.md.
 */
import type { Pal } from "../../design.js";
import { BRAND_COLORS } from "../../brand/colors.js";
import { r3 } from "../domain/plan.js";
import type { N } from "../domain/plan.js";
import { anim } from "../../motion.js";
import { diagonals, diagonalSvg } from "../../brand/sting.js";
import { performPuppet } from "../../puppet/perform.js";
import { BOX } from "../../puppet/skin.js";

/**
 * Cabecera de marca de la portada: el nombre del canal con los colores del banner («¿Por Qué» en blanco, «Cae?» en rojo), centrado
 * arriba y quieto desde el fotograma 0. Sin el «?» al lado: ya está el «?» grande abajo. Es lo que hace reconocible el feed: todos
 * los vídeos abren con la marca en el mismo sitio, con la misma letra y color.
 */
export function brandHeader(brand: string, width: number, height: number): N[] {
  const words = brand.split(/\s+/).filter(Boolean);
  const fs = Math.round(height / 22); // 87 px en 1920
  const y = Math.round(height * 0.04);
  return [
    {
      k: "flow",
      x: 0,
      y,
      w: width,
      st: {
        words,
        fs,
        fw: 900,
        lh: 1.05,
        ls: 0.01,
        align: "center",
        color: BRAND_COLORS.ink,
        tw: width,
        // la última palabra en rojo (con una sola, todo en blanco)
        accentIdx: words.length > 1 ? words.length - 1 : -1,
        accent: BRAND_COLORS.punch,
        tsh: { dx: 0, dy: 4, b: 18, c: "rgba(0,0,0,.6)" }
      },
      kids: words.map((_, k) => ({ k: "flowword", st: { i: k } }))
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
  const { width, height, t0 } = f;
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
    // la cabecera lleva el nombre del canal: sin nombre configurado, la portada es la misma pero sin ella
    ...(brand ? brandHeader(brand, width, height) : [])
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
      // la boca en reposo es la sonrisa: así se ve abrirse con cada palabra. Con relevo, el truco del giro: se vuelve hacia donde
      // vuela (la cara se desplaza y el cuerpo se estrecha, como el pájaro que da la vuelta) y, al bajar desde arriba, mira de frente
      beats: f.handoff
        ? [
            { t: 0, mood: "neutral" },
            { t: r3(intro - FLY_S - 0.1), turn: -0.9, look: "left" },
            { t: r3(intro - FLY_S * 0.35), turn: 0, look: "down" }
          ]
        : [{ t: 0, mood: "neutral" }],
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
    vis: [t0 ? 0.44 : 0, r3(intro + 0.05)],
    kids: [puppet]
  };
  anim(g, { y: Math.round(visible * 0.3) }, { y: 0, duration: 0.6, ease: "back.out(1.6)" }, r3(t0 + 0.08));
  const h = f.handoff;
  if (h) {
    // RELEVO sin cruzar por encima del titular: arco por la IZQUIERDA (casi fuera de pantalla), sube por fuera y BAJA desde arriba
    // hasta el narrador pequeño; coincide con él (mismo dibujo, mismo sitio) y desaparece: queda el narrador, que ya estaba debajo
    flyArc(g, { foot, big, s, to: h, width, at: r3(intro - FLY_S - 0.05) });
    // cambio de golpe (sin fundido) en el instante del relevo: el narrador aparece a la vez en el mismo sitio y tamaño
    anim(g, undefined, { opacity: 0, duration: 0, ease: "none" }, intro);
  }
  // sin narrador pequeño: se despide bajando mientras la portada se funde
  else anim(g, undefined, { y: Math.round(visible * 0.45), duration: EXIT_S, ease: "sine.in" }, r3(intro - EXIT_S));
  return g;
}

/**
 * Remate de la portada, IGUAL EN TODOS LOS FORMATOS (noticias, bolsa, tutorial, guion propio): diagonales de la firma, «?» grande que
 * habla bajo el titular, relevo en arco hasta el narrador y salida en cortina. El nombre del canal (`brand`) solo añade la cabecera:
 * antes, sin nombre configurado, la portada era otra (sin mascota ni diagonales) y cada formato abría a su manera.
 */
export function finishCover(g: N, brand: string | undefined, f: Parameters<typeof brandCover>[2]) {
  brandCover(g, brand?.trim() ?? "", f);
  coverExit(g, { intro: f.intro, height: f.height });
}

/** Duración de la salida de la portada (s). */
export const EXIT_S = 0.45;

/**
 * Salida de la portada. Con marca, como una CORTINA que sube, opaca: un fundido destapaba al narrador pequeño mientras el «?» grande
 * aún volaba y rompía el relevo. Sin marca, un fundido suave (la miniatura es el fotograma 0, limpio).
 */
export function coverExit(g: N, o: { intro: number; height: number }) {
  anim(g, { y: 0 }, { y: -o.height, duration: EXIT_S, ease: "power2.in" }, r3(o.intro - EXIT_S));
}
/** Duración del vuelo del «?» hasta el narrador (s). */
export const FLY_S = 1.4;

/** Curva suave que pasa por los puntos (Catmull-Rom); `u` de 0 a 1 recorre todos los tramos. */
function through(pts: number[][], u: number): number[] {
  const n = pts.length - 1;
  const k = Math.min(n - 1, Math.floor(u * n));
  const t = u * n - k;
  const [p0, p1, p2, p3] = [pts[Math.max(0, k - 1)]!, pts[k]!, pts[k + 1]!, pts[Math.min(n, k + 2)]!];
  return p1.map((_, j) => {
    const [a, b, c, d] = [p0[j]!, p1[j]!, p2[j]!, p3[j]!];
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  });
}

// arranque y frenada suaves, pero sin pararse en medio (mitad lineal, mitad entrada/salida)
const flyEase = (u: number) => 0.5 * u + 0.5 * (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u));

/**
 * Vuelo en arco del «?» grande al narrador: sale hacia la izquierda encogiéndose (medio fuera de pantalla), sube por fuera del
 * lienzo y entra por ARRIBA, bajando hasta los pies del narrador. Tramos cortos lineales sobre una curva suave, con
 * aceleración y frenada (el ritmo lo da el reparto del tiempo, no cada tramo).
 */
function flyArc(
  g: N,
  o: { foot: { x: number; y: number }; big: number; s: number; to: Handoff; width: number; at: number }
) {
  const { foot, big, s, to, width, at } = o;
  const k = to.height / big; // escala final
  const head = (sc: number) => (BOX.ground - SKIN_TOP) * s * sc; // de los pies a lo alto de la cabeza
  // puntos de paso (pies en pantalla y escala): abajo-centro → izquierda (medio fuera) → arriba-izquierda (fuera) → encima del
  // narrador (fuera) → el narrador
  const pts = [
    [foot.x, foot.y, 1],
    // sube pegado al borde izquierdo (medio fuera de pantalla, por fuera del titular) mientras se encoge…
    [-width * 0.03, foot.y * 0.62, 0.38],
    [-width * 0.05, foot.y * 0.22, 0.3],
    // …da la vuelta por arriba (los pies rozan el borde superior: el giro casi no se ve, como el pájaro)…
    [width * 0.45, head(0.2) * 0.35, 0.2],
    // …y baja desde arriba hasta el narrador
    [to.x, to.y - to.height * 0.55, k],
    [to.x, to.y, k]
  ];
  const N_SEG = 24;
  let prev = { t: 0, x: 0, y: 0, sc: 1 };
  for (let i = 1; i <= N_SEG; i++) {
    const [x, y, sc] = through(pts, i / N_SEG);
    const t = flyEase(i / N_SEG) * FLY_S;
    anim(
      g,
      i === 1 ? { x: 0, y: 0, scale: 1 } : undefined,
      {
        x: Math.round(x! - foot.x),
        y: Math.round(y! - foot.y),
        scale: r3(sc!),
        duration: r3(t - prev.t),
        ease: "none"
      },
      r3(at + prev.t)
    );
    prev = { t, x: x!, y: y!, sc: sc! };
  }
}
