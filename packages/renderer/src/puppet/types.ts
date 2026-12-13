/**
 * Actuación de la marioneta: lo ÚNICO que decide el guionista (o el modelo) es esta lista de momentos. Nada de código: nuestro
 * motor traduce cada momento a movimientos con los trucos de la animación 2D (girar la cara dentro de la silueta, brillo que se
 * desplaza, aplastar y estirar, anticipación, parpadeo y boca sincronizada con la voz). El esquema que valida lo que llega de
 * fuera está en @cms/contracts (`PuppetPerformance`); un test comprueba que ambos vocabularios coinciden.
 */
/** Las 7 emociones básicas de Ekman (alegría, tristeza, ira, miedo, sorpresa, asco, desprecio) + neutral, pensativo y preocupado. */
export const MOODS = [
  "neutral",
  "happy",
  "sad",
  "angry",
  "afraid",
  "surprised",
  "disgusted",
  "contempt",
  "thinking",
  "worried"
] as const;
/** Gestos: los de antes + «cheer» (triunfo: brazos arriba) y «wince» (dolor: se encoge y aprieta los ojos). */
export const ACTIONS = ["jump", "wave", "point", "shrug", "nod", "shake", "bounce", "cheer", "wince"] as const;
export const LOOKS = ["center", "left", "right", "up", "down"] as const;
export type Mood = (typeof MOODS)[number];
export type Action = (typeof ACTIONS)[number];
export type Look = (typeof LOOKS)[number];

export interface Beat {
  /** Segundo en que empieza. */
  t: number;
  /** Expresión que se queda hasta el siguiente cambio. */
  mood?: Mood;
  /** Giro de la cabeza: −1 (hacia la izquierda de la pantalla) … 0 (de frente) … 1 (hacia la derecha). */
  turn?: number;
  /** Hacia dónde miran las pupilas. */
  look?: Look;
  /** Gesto puntual (menos de 1,5 s). */
  action?: Action;
  /** Microexpresión: un destello involuntario (≈ 1/20 s) de otra emoción que delata lo que siente de verdad. */
  micro?: Mood;
}

export interface Performance {
  duration: number;
  beats: Beat[];
  /** Palabras habladas (de la voz): la boca se abre en cada una. */
  speech: { start: number; end: number }[];
  /** Momentos (s) en que empieza una palabra RESALTADA (la clave del subtítulo: cifra o palabra de tesis): ahí la marioneta
   * hace la mueca de énfasis y, si la emoción lo pide, el patógrafo (temblor, sacudida). Sin ellos, solo en palabras largas y espaciadas. */
  stress?: number[];
}
