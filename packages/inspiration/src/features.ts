/** Rasgos de una publicación que explican (o no) que funcione: tipo de gancho, duración, reacción del público… Sin E/S. */
import type { RefPost } from "./types.js";

/** Primera frase (el gancho escrito): hasta el primer . ! ? o salto, sin hashtags, ≤ 140 caracteres. */
export function firstSentence(text: string): string {
  const clean = text
    .replace(/#[\p{L}\p{N}_]+/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  const m = /^(.{3,140}?[.!?…])(\s|$)/u.exec(clean);
  return (m ? m[1]! : clean.slice(0, 140)).trim();
}

/** Palabra completa con letras de cualquier idioma (`\b` no entiende «qué» ni «cómo»). */
const HOOKS: [string, RegExp][] = [
  ["pregunta", /[?¿]/u],
  ["cifra", /\d/u],
  [
    "contraste o negación",
    new RegExp(
      String.raw`(?<![\p{L}\p{N}])(no|nunca|nadie|deja de|stop|don'?t|never|nobody|but|pero|en realidad|actually)(?![\p{L}\p{N}])`,
      "iu"
    )
  ],
  [
    "cómo / por qué",
    new RegExp(String.raw`(?<![\p{L}\p{N}])(c[oó]mo|por qu[eé]|qu[eé] pasa|how|why|what happens)(?![\p{L}\p{N}])`, "iu")
  ],
  [
    "lista",
    new RegExp(
      String.raw`(?<![\p{L}\p{N}])(\d+|tres|cinco|three|five)\s+(cosas|formas|errores|claves|razones|things|ways|mistakes|reasons)(?![\p{L}\p{N}])`,
      "iu"
    )
  ],
  ["primera persona", new RegExp(String.raw`(?<![\p{L}\p{N}])(yo|mi|me|i|my|i'm|we)(?![\p{L}\p{N}])`, "iu")],
  ["pov / situación", new RegExp(String.raw`(?<![\p{L}\p{N}])(pov|cuando|when|imagina|imagine)(?![\p{L}\p{N}])`, "iu")]
];

/** Tipos de gancho que tiene una frase (puede tener varios); «afirmación» si ninguno. */
export function hookTypes(sentence: string): string[] {
  const t = HOOKS.filter(([, re]) => re.test(sentence)).map(([k]) => k);
  return t.length ? t : ["afirmación"];
}

export function durationBucket(sec: number | undefined): string | undefined {
  if (sec === undefined) return undefined;
  if (sec < 15) return "< 15 s";
  if (sec < 30) return "15-30 s";
  if (sec < 60) return "30-60 s";
  if (sec < 90) return "60-90 s";
  return "> 90 s";
}

/** Qué hace sobre todo el público con el vídeo, por vista: guardar (utilidad), compartir (identidad), comentar (debate) o solo «me gusta». */
export function reaction(p: RefPost): string | undefined {
  if (!p.views) return undefined;
  // pesos: guardar y compartir valen más que un «me gusta» (son las señales que más empujan el alcance)
  const r: [string, number][] = [
    ["guardar (le sirve)", ((p.saves ?? 0) / p.views) * 4],
    ["compartir (se identifica)", ((p.shares ?? 0) / p.views) * 4],
    ["comentar (debate)", ((p.comments ?? 0) / p.views) * 3],
    ["me gusta", (p.likes ?? 0) / p.views]
  ];
  const best = r.sort((a, b) => b[1] - a[1])[0]!;
  return best[1] > 0 ? best[0] : undefined;
}

const textLength = (words: number) => {
  if (words <= 8) return "muy corto";
  return words <= 25 ? "corto" : "largo";
};

const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** Rasgos categóricos de una publicación, como «grupo: valor» (para comparar las que funcionan con el resto). */
export function traits(p: RefPost): string[] {
  const out = hookTypes(firstSentence(p.text)).map((h) => `gancho: ${h}`);
  const d = durationBucket(p.durationSec);
  if (d) out.push(`duración: ${d}`);
  const r = reaction(p);
  if (r) out.push(`reacción: ${r}`);
  if (p.sound) out.push(`sonido: ${p.sound.original ? "propio" : "de otros (tendencia o biblioteca)"}`);
  const words = p.text.split(/\s+/).filter(Boolean).length;
  out.push(`texto: ${textLength(words)}`);
  if (p.date) {
    const dt = new Date(p.date);
    out.push(`día: ${WEEKDAYS[dt.getUTCDay()]}`);
    out.push(
      `franja (UTC): ${String(Math.floor(dt.getUTCHours() / 3) * 3).padStart(2, "0")}-${String(Math.floor(dt.getUTCHours() / 3) * 3 + 3).padStart(2, "0")} h`
    );
  }
  for (const t of p.topics) out.push(`tema: ${t}`);
  return out;
}
