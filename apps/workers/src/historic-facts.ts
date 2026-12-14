/**
 * DATOS DE UNA HISTORIA DEL PASADO para el guionista: si el texto habla de un periodo histórico («el 17 de enero de 1995…») y nombra
 * un índice o un valor, se descarga la serie real de ese periodo y se le da al modelo un bloque con los cierres de los días citados,
 * el máximo, el mínimo y las variaciones ya calculadas. Así el guion dice cifras que existen en el gráfico (que las señala al decirlas)
 * y nadie calcula de cabeza. La misma serie sirve después para la autocorrección analítica.
 */
import { esNumber } from "@cms/dossier";
import { resolveHistoricChart, storyChart, type MarketOptions, type StoredStory } from "@cms/market";

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre"
];
const longDate = (iso: string) =>
  `${Number(iso.slice(8, 10))} de ${MONTHS[Number(iso.slice(5, 7)) - 1]} de ${iso.slice(0, 4)}`;
/** Cifra como debe decirla el guion: sin decimales desde 1.000, con dos por debajo. */
const say = (v: number) => esNumber(v, v >= 1000 ? 0 : 2);
const pct = (a: number, b: number) => `${b >= a ? "+" : "−"}${esNumber(Math.abs(((b - a) / a) * 100), 1)} %`;

export interface HistoricFacts {
  /** Bloque de texto para el modelo (y texto verificado para la revisión del guion). */
  block: string;
  /** Nombres con los que el guion puede referirse al valor. */
  aliases: string[];
  series: { name: string; dates: string[]; closes: number[] };
}

/** Bloque de datos históricos del texto; undefined si no es una historia del pasado o no hay serie. */
export async function historicFacts(
  title: string,
  content: string,
  o: MarketOptions & { story?: StoredStory }
): Promise<HistoricFacts | undefined> {
  // una historia elegida en el panel ya trae su activo y sus años; si no, se deducen del texto
  const c = o.story ? await storyChart(o.story, content, o) : await resolveHistoricChart(title, content, o);
  if (!c) return undefined;
  const at = (day: string) => c.points[c.dates.indexOf(day)]!;
  const hi = Math.max(...c.points),
    lo = Math.min(...c.points);
  const dHi = c.dates[c.points.indexOf(hi)]!,
    dLo = c.dates[c.points.indexOf(lo)]!;
  const lines = [
    `SERIE HISTÓRICA REAL de ${c.name} (${c.source}, en ${c.currency}), del ${longDate(c.dates[0]!)} al ${longDate(c.asOf)}. Son cierres comprobados: el guion usa ESTAS cifras tal cual y ninguna otra de precio.`,
    ...c.kept.map((d) => `- El ${longDate(d)} cerró en ${say(at(d))}.`),
    `- Máximo del periodo: ${say(hi)}, el ${longDate(dHi)}. Mínimo: ${say(lo)}, el ${longDate(dLo)}.`,
    `- Del máximo al mínimo: ${pct(hi, lo)}.`,
    ...c.kept.slice(1).map((d, k) => `- Del ${longDate(c.kept[k]!)} al ${longDate(d)}: ${pct(at(c.kept[k]!), at(d))}.`)
  ];
  return {
    block: lines.join("\n"),
    aliases: [c.name, c.ticker],
    series: { name: c.name, dates: c.dates, closes: c.points }
  };
}
