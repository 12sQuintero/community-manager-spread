/** Una publicación de una cuenta de referencia: SOLO sus datos públicos (nunca el vídeo ni la imagen). */
export interface RefPost {
  platform: string;
  /** Cuenta (nombre público) a la que pertenece. */
  account: string;
  id: string;
  url?: string;
  /** Texto de la publicación (descripción, título…). Dato de terceros: solo se analiza, nunca se publica. */
  text: string;
  /** Lo que se dice en el vídeo, si la plataforma publica subtítulos. */
  spoken?: string;
  hashtags: string[];
  /** ISO 8601 (UTC). */
  date?: string;
  durationSec?: number;
  views?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
  /** Seguidores de la cuenta cuando se publicó la consulta. */
  followers?: number;
  /** Sonido: título y si es original de la cuenta. */
  sound?: { title: string; original: boolean };
  /** Temas que la plataforma le asigna y búsquedas relacionadas que sugiere. */
  topics: string[];
  searches: string[];
  /** Miniatura pública (solo para sacar sus colores; no se guarda). */
  cover?: string;
}
