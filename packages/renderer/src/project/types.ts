/** Entrada y resultado de un vídeo. */
import type { Anchor } from "../puppet/anchors.js";
import type {
  ChartSeries,
  CrestsScene,
  FactScene,
  IndicatorScene,
  LocalScene,
  MapScene,
  MovesScene,
  PersonScene,
  PreviewScene,
  QuakeScene,
  RankScene,
  RecapScene,
  RoundScene,
  ScoreData,
  TableScene,
  VenueScene
} from "../scenes.js";
import type { Cue } from "../speech.js";
import type { Cat, TemplateId } from "./templates.js";
import type { CodeScene } from "../code.js";
import type { ConceptSteps, RealCandles } from "../concepts.js";
import type { DossierIn } from "../dossier-plan.js";

export interface ChartPoint {
  label: string;
  value: number;
  unit?: string;
  period?: string;
}

export interface VisualInput {
  path: string;
  credit?: string;
  /** Mapa de profundidad (PNG gris, blanco = cerca) para el efecto «parallax». Solo lo dibuja el motor nativo; con HyperFrames la foto va plana. */
  depthPath?: string;
  /**
   * Texto del guion que esta imagen ilustra (p. ej. el nombre de un país): el motor nativo la enseña cuando la voz lo dice, en vez de en su
   * turno por orden. Sin él, o si no aparece en el guion, la imagen va en su turno.
   */
  mention?: string;
}

/** Escena tal como la entrega la IA (ya verificada en @cms/ai); aquí se vuelve a normalizar por seguridad. */
export interface SceneInput {
  anchor?: string | null;
  layout: string;
  /** SVG dibujado por el LLM para esta escena (solo HyperFrames). Se sanea; si no vale, la escena sigue con su plantilla. */
  art?: string | null;
  icons?: string[];
  keyword?: string | null;
  text?: string | null;
  by?: string | null;
  value?: number | null;
  unit?: string | null;
  label?: string | null;
  context?: string | null;
  items?: { label: string; icon?: string | null; value?: string | null; unit?: string | null }[] | null;
}

export interface DirectionInput {
  palette?: string;
  mood?: string;
  background?: string;
  transition?: string;
}

/** Una empresa del panel: datos reales y cómo se la nombra en la voz. */
export interface CompanyCard {
  /** Nombre como se dice en el guion (p. ej. «Banco Sabadell»); `aliases` admite otras formas («Sabadell»). */
  name: string;
  aliases?: string[];
  /** Chip de variación (p. ej. «▼ −4,21 %») y nota bajo él (p. ej. «viernes 11 dic»). */
  label: string;
  note?: string;
  /** Cierres reales (el último a la derecha) para el minigráfico. */
  points: number[];
  /** Logotipo vectorial saneado de su web oficial (con crédito); sin él, `glyph` (≤ 4 letras) en una placa. */
  logo?: { svg: string; aspect: number; source: string };
  glyph?: string;
  /** País (nombre en español o código ISO): su bandera oficial en lugar de la placa. Sin él, si `name` es un país, se usa solo. */
  flag?: string;
  /** Fuente de la serie (p. ej. «Yahoo Finance»): sale una vez al pie del panel. */
  source?: string;
}

export interface BuildProjectInput {
  template: TemplateId;
  projectDir: string;
  title: string;
  script: string;
  language?: string | null;
  audioPath: string;
  audioDurationSec: number;
  cues?: Cue[];
  category?: Cat;
  urgency?: number;
  location?: string;
  dataPoints?: ChartPoint[];
  sourceLabel?: string;
  images?: VisualInput[];
  /** El camarógrafo (plano, ángulo y movimiento por escena). Por defecto sí; `false` lo quita. */
  camera?: boolean;
  /** Transiciones especiales entre escenas que elige el camarógrafo (necesita la cámara). Por defecto sí; `false` las quita. */
  transitions?: boolean;
  /** Grano fino sobre el fondo y las escenas (por defecto sí; `false` lo quita). */
  grain?: boolean;
  /**
   * Apertura «épica»: la MINIATURA es el primer fotograma y la primera escena (irrumpe y la cámara la atraviesa hacia el titular).
   * `image`: la portada elegida en el panel (JPEG); `plan`: una portada compuesta al vuelo (IR de `buildCoverPlan`) si aún no hay elegida.
   * Solo motor nativo y formato vertical; sin ella, la apertura es la de siempre.
   */
  opener?: { image?: { path: string; width: number; height: number }; plan?: unknown };
  /** Tutorial: velas diarias REALES de un valor para el «ejemplo real» de los indicadores (ver `REAL_KINDS`). */
  realExample?: RealCandles;
  /** Texto de la noticia: de ahí sale la unidad de las cifras (€, puntos…) cuando el guion no la dice. */
  sourceText?: string;
  /** false: sin esquemas genéricos de tecnología («Cómo viaja una petición», «login con token»…); se quedan los iconos. */
  flows?: boolean;
  /** Escenas y dirección de arte propuestas por la IA. Si faltan o no son válidas, las escenas se infieren del guion. */
  scenes?: SceneInput[];
  direction?: DirectionInput;
  /** Serie de precios real (instrumento inferido de la noticia): añade una escena de gráfico animado. Solo motor nativo. */
  market?: ChartSeries;
  /**
   * Empresas que nombra la noticia, con su serie REAL: cada una entra (logotipo o marca + minigráfico + variación) cuando la voz la nombra,
   * en un panel sobre la escena; las anteriores se quedan en pantalla (nunca se van antes de poder verse). Ver docs/MARKET.md.
   */
  companies?: CompanyCard[];
  /** Marcador real de un partido (clubes inferidos de la noticia): añade una escena de marcador. Solo motor nativo. */
  score?: ScoreData;
  /** Indicador real (paro, inflación, PIB) del país de la noticia frente a referencias: añade una escena de barras. Solo motor nativo. */
  indicator?: IndicatorScene;
  /** Terremoto real (USGS) inferido de la noticia: añade una escena con mapa. Solo motor nativo. */
  quake?: QuakeScene;
  /** Conceptos de bolsa a explicar (ids del registro de conceptos); si no se dan, se detectan en el guion (hasta 3). */
  concepts?: string[];
  /** Plan de clase del guionista: papel de cada frase (se_ve, se_lee…); solo se usa si sus frases son el guion. */
  lesson?: {
    parts: {
      kind: "hook" | "block" | "outro";
      concept?: string;
      label?: string;
      sentences: { role: string; text: string }[];
    }[];
  };
  /** Vídeo tutorial (tema libre sin contraste): no se crean escenas de cifras ni de ubicación a partir del texto. */
  tutorial?: boolean;
  /** Mapa de localización del lugar que nombra la noticia (la escena de datos de menor prioridad). */
  map?: MapScene;
  /** Tiempo o calidad del aire real de la ciudad de la noticia: añade una tarjeta. Solo motor nativo. */
  local?: LocalScene;
  /** Persona pública de la noticia (cargo y partido, de Wikidata): añade una ficha sin foto. Solo motor nativo. */
  person?: PersonScene;
  /** Portada de Hacker News con la historia de la noticia resaltada. Solo motor nativo. */
  rank?: RankScene;
  /** Clasificación real de la liga con el club de la noticia resaltado (con escudos). Solo motor nativo. */
  table?: TableScene;
  round?: RoundScene;
  moves?: MovesScene;
  crests?: CrestsScene;
  venue?: VenueScene;
  recap?: RecapScene;
  preview?: PreviewScene;
  /** Dato contrastado (resumen de Wikipedia con su fuente). Solo motor nativo. */
  fact?: FactScene;
  /** Código literal de la documentación oficial de una herramienta (ver @cms/docs), con su atribución. Solo motor nativo. */
  code?: CodeScene;
  /** Logotipo pequeño como marca de propiedad (esquina inferior derecha). Solo motor nativo. */
  watermark?: { path: string; width: number; height: number };
  /** Barra de progreso arriba (color principal): por defecto sí. */
  progressBar?: boolean;
  /** Formato de bolsa (dossier): escenas con datos verificados (gancho, gráfico con hechos, balance, ranking, veredicto). Solo motor nativo vertical. */
  dossier?: DossierIn;
  /** Nombre del canal para el aviso del cierre del dossier. */
  brand?: string;
  /** Firma final del canal (el «?» animado, 1,2 s tras la voz). Por defecto activa; `false` la quita. Solo motor nativo. */
  sting?: boolean;
  /**
   * Narrador como MARIONETA (docs/PUPPET.md): en lugar del «?» pequeño de la esquina, el «?» completo actúa con emociones,
   * gestos y boca sincronizada. `anchors` ata cada momento a una palabra del guion (necesita `cues` por palabra). Solo motor nativo.
   */
  puppet?: {
    anchors: Anchor[];
    skin?: "pixel" | "gummy";
    /** Tamaño: «s» 180 px, «m» 250 px (por defecto), «l» 340 px de alto; `height` lo fija a mano. */
    size?: "s" | "m" | "l";
    height?: number;
    /** «tr» arriba a la derecha, donde vive el «?» del canal (por defecto); «br» abajo a la derecha, bajo los subtítulos. */
    position?: "tr" | "br";
  };
  /** Línea de datos del pie (p. ej. «Datos: Twelve Data · No es asesoramiento financiero»). */
  dataLine?: string;
  /** Sticker/GIF animado opcional (solo lo dibuja el motor nativo). `credit` aparece en el pie del vídeo. */
  sticker?: { path: string; width: number; height: number; credit?: string };
  /** Clip de vídeo ilustrativo ya convertido a GIF (solo motor nativo): sustituye al icono de la escena «hero» más larga. */
  clip?: { path: string; width: number; height: number; credit?: string };
  /** Varios clips (se alternan entre las escenas de solo icono). Sustituye a `clip` si ambos vienen. */
  clips?: {
    path: string;
    width: number;
    height: number;
    credit?: string;
    at?: number;
    concept?: string;
    terms?: string[];
  }[];
  /** Imagen propia superpuesta (logotipo/marca). Solo la dibuja el motor nativo; `path` es un PNG ya normalizado. */
  overlay?: {
    path: string;
    width: number;
    height: number;
    position: "tl" | "tr" | "center";
    size: "s" | "m" | "l";
    opacity?: number;
  };
  /** Recursos de retención (solo motor nativo): gancho cinético inicial, zoom punch, efectos de sonido y tarjeta final con pregunta. Por defecto todos activos. */
  viral?: {
    hook?: boolean;
    punch?: boolean;
    sfx?: boolean;
    cta?: boolean;
    /**
     * Cierre propio («Envíaselo a quien…»): sustituye a la pregunta genérica del CTA. Solo si figura LITERALMENTE en el guion.
     * Un cierre que invita a compartir con alguien concreto cierra el bucle viral (ver docs/VIRALIDAD.md).
     */
    ask?: string;
    /** Siguiente capítulo de la serie: sustituye a «Guárdalo · Compártelo» por «Siguiente: …». Solo si figura literalmente en el guion. */
    next?: string;
  };
}

export interface BuildResult {
  durationSec: number;
  width: number;
  height: number;
  captions: number;
  images: number;
  chart:
    | "bars"
    | "stat"
    | "line"
    | "score"
    | "indic"
    | "quake"
    | "map"
    | "concept"
    | "local"
    | "person"
    | "rank"
    | "table"
    | "round"
    | "moves"
    | "crests"
    | "venue"
    | "recap"
    | "preview"
    | "fact"
    | null;
  breaking: boolean;
  cuesUsed: boolean;
  scenes: number;
  sceneLayouts: string[];
  /** Fracción (0-1) del tiempo de escenas que es solo un icono (sin esquema, código ni datos). Solo motor nativo. */
  iconShare?: number;
  /** Línea de tiempo de todas las escenas (motor nativo, formato de noticias). */
  timeline?: { layout: string; start: number; end: number; clip?: boolean }[];
  /** Subtítulos: inicio, duración y caracteres (para medir la velocidad de lectura). */
  captionTimes?: { start: number; duration: number; chars: number; text?: string }[];
  /** Fin de la portada del titular (s). */
  introEnd?: number;
  /** Guion visual de las escenas de concepto (tutoriales): ventana de cada escena e instante en que la voz pide cada elemento. */
  visual?: {
    label: string;
    kind: string;
    start: number;
    end: number;
    steps?: ConceptSteps;
  }[];
  /** Plano de cada escena según el camarógrafo («PG · normal · pull-out»); ausente si no hay cámara. */
  shots?: string[];
  /** Transición especial con la que entra cada escena (undefined = la de siempre). */
  transitions?: (string | undefined)[];
  wordLevel: boolean;
  scenesInferred: boolean;
  palette: string;
  mood: string;
  backdrop: string;
  transition: string;
  icons: number;
}
