/**
 * Dibujo del personaje «?» como marioneta 2D (estilo gominola): cada pieza es un SVG independiente que el motor rasteriza
 * UNA vez y luego solo mueve, escala, rota o funde. Coordenadas en una caja de 600×780; el suelo está en y = 760.
 */
export const BOX = { w: 600, h: 780, ground: 760 } as const;

const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`;

/** Ámbar del canal con volumen: luz arriba a la izquierda y borde más oscuro (gominola). */
const GUMMY = `<radialGradient id="g" cx="38%" cy="30%" r="75%"><stop offset="0" stop-color="#ffe7a3"/><stop offset="0.45" stop-color="#ffbf2e"/><stop offset="1" stop-color="#e8890b"/></radialGradient>`;
const INK = "#1b1530";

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

/** Cabeza-cuerpo: la curva del «?» muy gruesa, casi cerrada (una alubia con cola que baja al tallo). */
const BODY: Part = {
  x: 90,
  y: 70,
  w: 420,
  h: 560,
  ox: 0.5,
  oy: 1,
  svg: svg(
    420,
    560,
    `<defs>${GUMMY}</defs>
     <path d="M170 470 L170 410 C170 370 190 340 214 318 C196 300 170 286 146 286 C124 286 112 300 92 302 C50 304 22 266 22 205 C22 95 105 18 210 18 C318 18 398 92 398 192 C398 270 340 305 290 335 C262 352 250 375 250 410 L250 470 C250 522 170 522 170 470 Z" fill="url(#g)"/>
     <path d="M60 282 C80 296 104 296 122 290" fill="none" stroke="#c86f00" stroke-opacity="0.3" stroke-width="8" stroke-linecap="round"/>`
  )
};

/** Brillo especular (se desplaza al girar en sentido contrario a la cara: es lo que «vende» el volumen). */
const SHINE: Part = {
  x: 170,
  y: 110,
  w: 150,
  h: 90,
  ox: 0.5,
  oy: 0.5,
  svg: svg(
    150,
    90,
    `<ellipse cx="75" cy="45" rx="62" ry="30" fill="#ffffff" fill-opacity="0.55" transform="rotate(-18 75 45)"/>`
  )
};

/** El punto del «?» hace de pie: una bola que bota. */
const DOT: Part = {
  x: 230,
  y: 625,
  w: 140,
  h: 135,
  ox: 0.5,
  oy: 1,
  svg: svg(
    140,
    135,
    `<defs>${GUMMY}</defs><ellipse cx="70" cy="68" rx="64" ry="62" fill="url(#g)"/><ellipse cx="50" cy="40" rx="22" ry="12" fill="#fff" fill-opacity="0.5"/>`
  )
};

const SHADOW: Part = {
  x: 170,
  y: 735,
  w: 260,
  h: 50,
  ox: 0.5,
  oy: 0.5,
  svg: svg(
    260,
    50,
    `<defs><filter id="b" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="6"/></filter></defs><ellipse cx="130" cy="25" rx="112" ry="15" fill="#000" fill-opacity="0.4" filter="url(#b)"/>`
  )
};

/** Ojo: blanco con iris grande y dos reflejos (los reflejos van en la pupila para que miren juntos). */
const eye = (cx: number): Part => ({
  x: cx - 46,
  y: 150,
  w: 92,
  h: 112,
  ox: 0.5,
  oy: 0.55,
  svg: svg(
    92,
    112,
    `<ellipse cx="46" cy="56" rx="42" ry="52" fill="#fffdf6"/><ellipse cx="46" cy="56" rx="42" ry="52" fill="none" stroke="${INK}" stroke-opacity="0.15" stroke-width="4"/>`
  )
});
const pupil = (cx: number): Part => ({
  x: cx - 30,
  y: 172,
  w: 60,
  h: 72,
  ox: 0.5,
  oy: 0.5,
  svg: svg(
    60,
    72,
    `<ellipse cx="30" cy="38" rx="27" ry="32" fill="${INK}"/><ellipse cx="38" cy="24" rx="10" ry="12" fill="#fff"/><circle cx="20" cy="50" r="5" fill="#fff" fill-opacity="0.8"/>`
  )
});
/** Ojo contento «^»: sustituye al ojo abierto (fundido) en la alegría. */
const happyEye = (cx: number): Part => ({
  x: cx - 44,
  y: 186,
  w: 88,
  h: 50,
  ox: 0.5,
  oy: 0.5,
  svg: svg(
    88,
    50,
    `<path d="M10 40 Q44 0 78 40" fill="none" stroke="${INK}" stroke-width="14" stroke-linecap="round"/>`
  )
});
const brow = (cx: number): Part => ({
  x: cx - 40,
  y: 112,
  w: 80,
  h: 26,
  ox: 0.5,
  oy: 0.5,
  svg: svg(80, 26, `<path d="M8 16 Q40 4 72 16" fill="none" stroke="${INK}" stroke-width="10" stroke-linecap="round"/>`)
});
const cheek = (cx: number): Part => ({
  x: cx - 34,
  y: 262,
  w: 68,
  h: 36,
  ox: 0.5,
  oy: 0.5,
  svg: svg(68, 36, `<ellipse cx="34" cy="18" rx="30" ry="14" fill="#ff6f61" fill-opacity="0.55"/>`)
});

/** Bocas (se cambia de una a otra con fundidos instantáneos): sonrisa, abierta, «o» y preocupada. */
const mouth = (body: string): Part => ({ x: 250, y: 268, w: 100, h: 70, ox: 0.5, oy: 0.3, svg: svg(100, 70, body) });
export const MOUTHS = {
  smile: mouth(`<path d="M22 18 Q50 46 78 18" fill="none" stroke="${INK}" stroke-width="10" stroke-linecap="round"/>`),
  open: mouth(
    `<path d="M14 12 Q50 74 86 12 Z" fill="${INK}"/><path d="M32 40 Q50 58 68 40 Q50 30 32 40 Z" fill="#ff7b8a"/>`
  ),
  o: mouth(`<ellipse cx="50" cy="30" rx="18" ry="22" fill="${INK}"/>`),
  worried: mouth(
    `<path d="M24 34 Q37 22 50 32 Q63 42 76 30" fill="none" stroke="${INK}" stroke-width="9" stroke-linecap="round"/>`
  ),
  // Ekman: tristeza (comisuras abajo), ira (labios apretados), miedo (labios estirados, dientes), asco (labio superior
  // levantado de un lado) y desprecio (UNA comisura arriba: la única expresión básica asimétrica)
  frown: mouth(`<path d="M22 42 Q50 14 78 42" fill="none" stroke="${INK}" stroke-width="10" stroke-linecap="round"/>`),
  tight: mouth(`<path d="M26 32 Q50 27 74 32" fill="none" stroke="${INK}" stroke-width="12" stroke-linecap="round"/>`),
  grimace: mouth(
    `<rect x="12" y="14" width="76" height="32" rx="14" fill="${INK}"/><rect x="20" y="19" width="60" height="11" rx="4" fill="#fffdf6"/>`
  ),
  sneer: mouth(
    `<path d="M18 36 Q34 22 50 30 Q64 36 82 22" fill="none" stroke="${INK}" stroke-width="10" stroke-linecap="round"/><path d="M62 30 L70 24" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>`
  ),
  smirk: mouth(`<path d="M24 34 Q52 40 78 18" fill="none" stroke="${INK}" stroke-width="10" stroke-linecap="round"/>`)
} as const;
export type MouthShape = keyof typeof MOUTHS;

/** Brazos «churro»: cápsulas que giran desde el hombro. */
const arm = (side: -1 | 1): Part => ({
  x: side < 0 ? 84 : 426,
  y: 300,
  w: 90,
  h: 150,
  ox: side < 0 ? 0.78 : 0.22,
  oy: 0.12,
  svg: svg(
    90,
    150,
    `<defs>${GUMMY}</defs><rect x="${side < 0 ? 22 : 18}" y="6" width="50" height="138" rx="25" fill="url(#g)"/>`
  )
});

export const PARTS = {
  shadow: SHADOW,
  armL: arm(-1),
  armR: arm(1),
  dot: DOT,
  body: BODY,
  shine: SHINE,
  cheekL: cheek(222),
  cheekR: cheek(378),
  eyeL: eye(250),
  eyeR: eye(350),
  pupilL: pupil(250),
  pupilR: pupil(350),
  happyL: happyEye(250),
  happyR: happyEye(350),
  browL: brow(250),
  browR: brow(350)
} as const;
export type PartId = keyof typeof PARTS | `mouth_${MouthShape}`;
