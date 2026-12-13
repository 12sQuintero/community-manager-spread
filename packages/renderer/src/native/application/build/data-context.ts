/**
 * DATOS ↔ CONTEXTO en los vídeos con gráfico de bolsa: mientras la voz habla de datos (cifras, el índice, las empresas) se ve el
 * GRÁFICO; cuando deja los datos y da CONTEXTO (la causa, lo que dice un analista…) entran escenas de iconos sacadas de sus palabras, y
 * al volver a los datos vuelve el gráfico. Antes el gráfico se quedaba quieto todo el vídeo (Shorts de bolsa) o caía justo en la frase
 * de contexto (noticias). Solo reparte escenas: nada nuevo se escribe en pantalla.
 */
import { r3 } from "../../domain/plan.js";
import { clauses } from "../../domain/editorial.js";
import { figures } from "./chart-sync.js";
import type { PlannedScene } from "../../../scenes.js";

/** Escenas del cierre (no se tocan). */
const CLOSING = new Set(["summary", "compare", "databars", "cta", "change"]);
/** Un tramo de contexto necesita al menos esto para merecer escena propia (si no, se queda el gráfico). */
export const MIN_CONTEXT = 3;
/** Cada escena de iconos dura al menos esto (las ideas se agrupan hasta llegar): una idea, una escena. */
const MIN_ICON_SCENE = 2.2;
/** Con dos menciones en un tramo, cada una tiene al menos esto. */
const MIN_SPLIT = 1.7;

/** Conectores donde se puede partir una cláusula larga de contexto (cada trozo, una idea: «la Fed sube los tipos» | «justo cuando…»). */
const JOINT = /^(?:justo|cuando|mientras|porque|pero|aunque|que|y|e)$/i;

/** Palabras de unión (artículos, preposiciones…): nunca se corta junto a ellas. */
const GLUE = /^(?:el|la|los|las|un|una|unos|unas|de|del|a|al|en|con|por|para|que|se|lo|su|sus|y|e|o|u)$/i;
/** Verbo en tercera persona (empiezan, sube, cayó…): buen sitio para empezar una idea nueva. */
const VERB = /(?:an|en|aron|ieron|ó)$/i;
const bare = (w: string) => w.replace(/[^\p{L}]/gu, "");

/** Dónde partir una lista de palabras larga: en un conector o, si no, delante de un verbo; -1 si no hay buen sitio. */
function cutAt(ws: string[]): number {
  const ok = (k: number) => k >= 5 && ws.length - k >= 5 && !GLUE.test(bare(ws[k - 1]!));
  const joint = ws.findIndex((w, k) => JOINT.test(bare(w)) && ok(k) && !JOINT.test(bare(ws[k - 1]!)));
  if (joint >= 0) return joint;
  return ws.findIndex((w, k) => ok(k) && VERB.test(bare(w)) && !GLUE.test(bare(w)) && !JOINT.test(bare(ws[k - 1]!)));
}

/** Parte una cláusula larga (> 12 palabras) en ideas de ≥ 5 palabras (por conectores y verbos); las cortas, enteras. */
export function ideas(clause: string): string[] {
  const split = (ws: string[]): string[][] => {
    if (ws.length <= 12) return [ws];
    const k = cutAt(ws);
    return k < 0 ? [ws] : [...split(ws.slice(0, k)), ...split(ws.slice(k))];
  };
  return split(clause.split(/\s+/).filter(Boolean)).map((x) => x.join(" "));
}

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Cifras dichas con letras («cuarenta por ciento», «dos mil puntos»); «uno/una» no (son artículos). */
const NUMBER_WORDS =
  /(?<![a-z])(?:por ciento|porcentaje|puntos?|cero|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieci[a-z]+|veinte|veinti[a-z]+|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento|doscient[a-z]+|trescient[a-z]+|cuatrocient[a-z]+|quinient[a-z]+|seiscient[a-z]+|setecient[a-z]+|ochocient[a-z]+|novecient[a-z]+|mil|millon[a-z]*)(?![a-z])/;

/** Lo que se grafica, para saber si una cifra dicha es suya: rango de valores y variación del periodo (%). */
export interface ChartFacts {
  lo: number;
  hi: number;
  changePct: number;
}

/**
 * ¿La frase habla de DATOS? Nombra algo graficado (índice, empresas) o da una cifra DEL gráfico: dentro de su rango, o un porcentaje
 * cercano a su variación. Una cifra ajena («el bono al 5,092 %», «1.000 puntos básicos», «el 3 de diciembre») es contexto. Sin
 * gráfico (`chart` ausente), cualquier cifra cuenta.
 */
export function isDataSentence(text: string, names: string[], chart?: ChartFacts): boolean {
  const t = fold(text);
  if (chart) {
    const own = figures(text).some((f) =>
      f.pct
        ? Math.abs(f.value - Math.abs(chart.changePct)) <= Math.max(1, Math.abs(chart.changePct) * 0.15)
        : f.value >= chart.lo * 0.995 && f.value <= chart.hi * 1.005
    );
    if (own) return true;
  } else if (/\d/.test(t) || NUMBER_WORDS.test(t)) return true;
  return names.some((n) => {
    const f = fold(n).trim();
    return f.length >= 3 && new RegExp(`(?<![a-z0-9])${f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`).test(t);
  });
}

type Timeline = { startOf(fragment: string, from?: number): { t: number; pos: number } | undefined };

/**
 * Cuándo empieza cada cláusula hablada (s) con su texto. `per` (opcional) clasifica cada frase y dice cómo partir sus cláusulas.
 */
export function spokenClauses(
  sentences: string[],
  timeline: Timeline,
  per?: (sentence: string) => { data: boolean; split: (clause: string) => string[] }
): { t: number; text: string; data: boolean; pos: number }[] {
  const out: { t: number; text: string; data: boolean; pos: number }[] = [];
  let from = 0;
  for (const sentence of sentences) {
    const p = per?.(sentence) ?? { data: false, split: (c: string) => [c] };
    for (const text of clauses(sentence).flatMap((c) => p.split(c))) {
      const h = timeline.startOf(text, from);
      if (!h) continue;
      from = h.pos + 1;
      out.push({ t: h.t, text, data: p.data, pos: h.pos });
    }
  }
  return out;
}

type Infer = (text: string) => Omit<PlannedScene, "start" | "end"> | undefined;

/**
 * Reparte el cuerpo del vídeo (de la primera escena al cierre) entre el gráfico y escenas de contexto. `timeline.startOf` da cuándo
 * empieza cada frase; `infer` propone una escena de iconos para un texto (sin ella, ese tramo se queda con el gráfico).
 */
export function alternateDataContext(
  planned: PlannedScene[],
  o: {
    sentences: string[];
    timeline: Timeline;
    names: string[];
    infer: Infer;
    /** Escenas propias de lo que menciona el texto (fuente, fecha, porcentaje…), por orden; ver mentions.ts. */
    mentions?: (text: string) => { at: number; scene: Omit<PlannedScene, "start" | "end"> }[];
    /** Lo graficado (rango y variación): las cifras ajenas a él son contexto. */
    chart?: ChartFacts;
  }
): PlannedScene[] {
  const chart = planned.find((s) => s.layout === "chart");
  const closeAt = planned.findIndex((s) => CLOSING.has(s.layout));
  const body = closeAt < 0 ? planned : planned.slice(0, closeAt);
  if (!chart || !body.length) return planned;
  const t0 = body[0]!.start,
    t1 = closeAt < 0 ? planned.at(-1)!.end : planned[closeAt]!.start;
  // cuándo empieza cada cláusula (con su frase, para saber si es de datos o de contexto); el contexto, partido en ideas
  const marks = spokenClauses(o.sentences, o.timeline, (sentence) => {
    const data = isDataSentence(sentence, o.names, o.chart);
    return { data, split: data ? (c: string) => [c] : ideas };
  });
  const inBody = marks.filter((m) => m.t < t1 - 0.5);
  // tramos seguidos del mismo tipo
  type Seg = { start: number; end: number; data: boolean; parts: { t: number; text: string }[] };
  const segs: Seg[] = [];
  inBody.forEach((m, k) => {
    const end = Math.min(t1, inBody[k + 1]?.t ?? t1);
    const last = segs.at(-1);
    if (last && last.data === m.data) {
      last.end = end;
      last.parts.push(m);
    } else segs.push({ start: Math.max(t0, m.t), end, data: m.data, parts: [m] });
  });
  if (segs[0]) segs[0].start = t0;
  const out: PlannedScene[] = [];
  const add = (sc: Omit<PlannedScene, "start" | "end">, a: number, b: number) => {
    const prev = out.at(-1);
    // el gráfico que sigue al gráfico se alarga (no se vuelve a dibujar)
    if (prev && prev.layout === "chart" && sc.layout === "chart") prev.end = r3(b);
    else out.push({ ...sc, start: r3(a), end: r3(b) } as PlannedScene);
  };
  for (const s of segs) {
    if (s.end <= s.start) continue;
    if (s.data || s.end - s.start < MIN_CONTEXT) {
      add(chart, s.start, s.end);
      continue;
    }
    // contexto: ideas agrupadas en escenas de ≥ 2,2 s, cada una con los iconos de lo que se dice
    let acc: { start: number; text: string } | undefined;
    s.parts.forEach((p, k) => {
      const a = acc ?? { start: Math.max(s.start, p.t), text: "" };
      acc = { start: a.start, text: `${a.text} ${p.text}`.trim() };
      const next = s.parts[k + 1]?.t ?? s.end;
      const long = next - acc.start >= MIN_ICON_SCENE && s.end - next >= MIN_ICON_SCENE * 0.6;
      if (long || k === s.parts.length - 1) {
        const end = k === s.parts.length - 1 ? s.end : next;
        // lo que se MENCIONA manda (una o dos escenas, repartiendo el tramo por dónde se dice cada cosa); si no, los iconos
        const ms = o.mentions?.(acc.text) ?? [];
        const cut = ms[1]
          ? Math.max(acc.start + MIN_SPLIT, Math.min(end - MIN_SPLIT, acc.start + (end - acc.start) * ms[1].at))
          : 0;
        if (ms[1] && end - acc.start >= 2 * MIN_SPLIT) {
          add(ms[0]!.scene, acc.start, cut);
          add(ms[1].scene, cut, end);
        } else add(ms[0]?.scene ?? o.infer(acc.text) ?? chart, acc.start, end);
        acc = undefined;
      }
    });
  }
  // nada que cambiar, o el reparto se quedaría sin gráfico (la voz no lo nombra ni da cifras): se deja como estaba
  if (!out.some((s) => s.layout !== "chart") || !out.some((s) => s.layout === "chart")) return planned;
  // pequeño solape entre escenas (como el director): la siguiente entra antes de que la anterior se vaya
  out.forEach((s, k) => {
    if (out[k + 1]) s.end = r3(out[k + 1]!.start + 0.25);
  });
  return closeAt < 0 ? out : [...out, ...planned.slice(closeAt)];
}
