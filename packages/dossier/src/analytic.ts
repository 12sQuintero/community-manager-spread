/**
 * AUTOCORRECCIÓN ANALÍTICA del guion: comprobaciones que se resuelven con una cuenta, no con una opinión.
 *  - «el 17 de enero de 1995 cerró en 19.300» → el cierre real de ese día en la serie (19.241);
 *  - «un 70 por ciento menos» entre dos cierres ya dichos → el porcentaje que sale de dividirlos;
 *  - «un millón de veces el PIB mundial» con las dos magnitudes en el propio guion → las veces que salen de dividirlas.
 * Lo que tiene una única respuesta se corrige en el texto y se deja constancia; lo dudoso solo se avisa. Nunca añade datos nuevos:
 * solo usa cifras del propio guion y de la serie real.
 */
import { splitSentences } from "./text.js";

export interface AnalyticFix {
  kind: "serie" | "porcentaje" | "veces";
  /** Fragmento original y el corregido. */
  before: string;
  after: string;
  /** La cuenta, para quien revisa. */
  why: string;
}
export interface AnalyticResult {
  script: string;
  fixes: AnalyticFix[];
  warnings: string[];
}
export interface AnalyticSeries {
  name: string;
  dates: string[];
  closes: number[];
}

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
const flat = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
/** Cifra en formato español («19.241», «39,72», «1,2»): valor y decimales dichos. */
const NUM = String.raw`\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?`;
const toNum = (raw: string) => Number(raw.replace(/\./g, "").replace(",", "."));
const decimalsOf = (raw: string) => (raw.includes(",") ? raw.split(",")[1]!.length : 0);
/** Número como se dice en español: miles con punto desde 1.000 y coma decimal. */
export function esNumber(v: number, dec: number): string {
  const [i, d] = Math.abs(v).toFixed(dec).split(".");
  const int = i!.length > 3 ? i!.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : i!;
  return `${v < 0 ? "−" : ""}${int}${d ? `,${d}` : ""}`;
}

const DATE = new RegExp(String.raw`(\d{1,2})\s+de\s+(${MONTHS.join("|")}|setiembre)(?:\s+del?\s+(\d{4}))?`, "g");

/** Cierre de la serie en un día (o en la sesión siguiente, a ≤ 4 días). */
function closeOn(s: AnalyticSeries, day: string): { date: string; close: number } | undefined {
  const k = s.dates.findIndex((d) => d >= day);
  if (k < 0 || (Date.parse(s.dates[k]!) - Date.parse(day)) / 86_400_000 > 4) return undefined;
  return { date: s.dates[k]!, close: s.closes[k]! };
}

/** Las fechas con día de una frase (ISO), heredando el año de lo ya dicho. */
function datesIn(sentence: string, ctx: { year?: number }): { day: string; end: number }[] {
  const f = flat(sentence);
  const out: { day: string; end: number }[] = [];
  const y0 = /(?<![\d.,])((?:19|20)\d{2})(?!\d|[.,]\d)/.exec(f);
  for (const m of f.matchAll(DATE)) {
    const y = Number(m[3]) || ctx.year || (y0 ? Number(y0[1]) : undefined);
    if (!y) continue;
    ctx.year = y;
    const mo = m[2] === "setiembre" ? 9 : MONTHS.indexOf(m[2]!) + 1;
    out.push({ day: `${y}-${String(mo).padStart(2, "0")}-${m[1]!.padStart(2, "0")}`, end: m.index + m[0].length });
  }
  if (!out.length && y0) ctx.year = Number(y0[1]);
  return out;
}

/** Margen en el que una cifra claramente quería ser el cierre de ese día y está mal (más lejos es otra magnitud). */
const MEANT = 0.25;

/** Comprueba contra la serie los cierres que el guion da con su fecha; corrige los que no coinciden. */
function checkSeries(
  sentence: string,
  s: AnalyticSeries,
  ctx: { year?: number },
  seen: number[],
  fixes: AnalyticFix[]
): string {
  let out = sentence;
  for (const d of datesIn(sentence, ctx)) {
    const real = closeOn(s, d.day);
    if (!real) continue;
    // la primera cifra después de la fecha que no sea un porcentaje ni un año
    const rest = sentence.slice(d.end);
    const m = new RegExp(String.raw`(?<![\d.,])(${NUM})(?!\d|[.,]\d)(?!\s*(?:%|por\s*ciento))`).exec(rest);
    if (!m || /^(?:19|20)\d{2}$/.test(m[1]!)) continue;
    const said = toNum(m[1]!);
    const off = Math.abs(said - real.close) / real.close;
    // es el cierre si coincide al redondearlo como se dice (19.241,32 → «19.241»); un parecido no basta
    if (Number(real.close.toFixed(decimalsOf(m[1]!))) === said) {
      seen.push(real.close);
      continue;
    }
    if (off > MEANT) continue; // otra magnitud (el precio de otra cosa): no se toca
    const fixed = esNumber(real.close, decimalsOf(m[1]!));
    out = out.replace(m[1]!, fixed);
    seen.push(real.close);
    fixes.push({
      kind: "serie",
      before: m[1]!,
      after: fixed,
      why: `${s.name} cerró en ${fixed} el ${real.date} (serie real)`
    });
  }
  return out;
}

const DOWN = /menos|caida|cayo|perdi|baj|desplom|hundi|recort/;
const UP = /mas\b|subi|gano|ganad|dispar|revaloriz/;
const pct = (a: number, b: number) => ((b - a) / a) * 100;

/** Un porcentaje de variación dicho tras dos cierres conocidos: debe salir de dividirlos. */
function checkPercent(
  sentence: string,
  s: AnalyticSeries | undefined,
  seen: number[],
  o: Pick<AnalyticResult, "fixes" | "warnings">
): string {
  const m = new RegExp(String.raw`(?<![\d.,])(${NUM})\s*(?:%|por\s*ciento)`).exec(sentence);
  const f = flat(sentence);
  const down = DOWN.test(f);
  if (!m || !(down || UP.test(f)) || seen.length < 2) return sentence;
  const said = toNum(m[1]!);
  // variaciones posibles en el sentido que dice la frase: entre cierres ya dichos (en su orden) y entre el máximo y el mínimo de la serie
  const pairs: [number, number][] = [];
  seen.forEach((a, i) => seen.slice(i + 1).forEach((b) => pairs.push([a, b])));
  if (s) {
    const hi = Math.max(...s.closes),
      lo = Math.min(...s.closes);
    pairs.push(down ? [hi, lo] : [lo, hi]);
  }
  const cands = pairs.filter(([a, b]) => (down ? b < a : b > a)).map(([a, b]) => Math.abs(pct(a, b)));
  if (cands.some((c) => Math.abs(c - said) <= Math.max(1.5, said * 0.04))) return sentence;
  const last = { a: seen.at(-2)!, b: seen.at(-1)!, p: Math.abs(pct(seen.at(-2)!, seen.at(-1)!)) };
  // solo se corrige si la frase habla de los dos últimos cierres dichos y el error es moderado; si no, se avisa
  if (Math.abs(last.p - said) > said * 0.6) {
    o.warnings.push(
      `«${m[0]}» no sale de las cifras del guion (entre los dos últimos cierres dichos hay un ${esNumber(last.p, 1)} %): revísalo.`
    );
    return sentence;
  }
  const fixed = esNumber(last.p, decimalsOf(m[1]!));
  o.fixes.push({
    kind: "porcentaje",
    before: m[1]!,
    after: fixed,
    why: `de ${esNumber(last.a, 2)} a ${esNumber(last.b, 2)} hay un ${esNumber(last.p, 1)} %`
  });
  return sentence.replace(m[1]!, fixed);
}

const SCALE: [RegExp, number][] = [
  [/^mil millones/, 1e9],
  [/^millones/, 1e6],
  [/^billones/, 1e12],
  [/^trillones/, 1e18],
  [/^mil\b/, 1e3]
];
const CURRENCY = "dolares|euros|libras|rublos|yenes|pesos";
const MAGNITUDE = new RegExp(
  String.raw`(?<![\d.,])(${NUM})\s*(mil millones|millones|billones|trillones|mil)?\s*(?:de\s+)?(${CURRENCY})`,
  "g"
);
const WORD_TIMES: Record<string, number> = { "un millon": 1e6, mil: 1e3, "cien mil": 1e5, "diez mil": 1e4, cien: 100 };
const TIMES = new RegExp(
  String.raw`(?:(?:a\s+)?(?:unas?\s+)?)?(${NUM}|${Object.keys(WORD_TIMES).join("|")})(?:\s+de)?\s+veces`
);

/** Magnitudes con moneda del texto («1,2 trillones de dólares»): valor absoluto y moneda. */
function magnitudes(text: string): { value: number; cur: string }[] {
  return [...flat(text).matchAll(MAGNITUDE)].map((m) => ({
    value: toNum(m[1]!) * (SCALE.find(([rx]) => rx.test(m[2] ?? ""))?.[1] ?? 1),
    cur: m[3]!
  }));
}

/** «N veces» cuando el guion da las dos magnitudes: debe ser su cociente (con margen: se dice redondeado). */
function checkTimes(sentence: string, all: { value: number; cur: string }[], fixes: AnalyticFix[]): string {
  const f = flat(sentence);
  const m = TIMES.exec(f);
  if (!m) return sentence;
  const said = WORD_TIMES[m[1]!] ?? toNum(m[1]!);
  const byCur = new Map<string, number[]>();
  for (const x of all) byCur.set(x.cur, [...(byCur.get(x.cur) ?? []), x.value]);
  const vals = [...byCur.values()].filter((v) => new Set(v).size >= 2).sort((a, b) => b.length - a.length)[0];
  if (!vals) return sentence;
  const ratio = Math.max(...vals) / Math.min(...vals);
  if (!(ratio > 1.5) || (said / ratio < 1.5 && ratio / said < 1.5)) return sentence;
  const round = Number(ratio.toPrecision(2));
  const fixed = `unas ${esNumber(round, 0)} veces`;
  // se sustituye el fragmento tal como está escrito (mismas posiciones: `flat` no cambia la longitud)
  const before = sentence.slice(m.index, m.index + m[0].length).trim();
  fixes.push({
    kind: "veces",
    before,
    after: fixed,
    why: `${esNumber(Math.max(...vals), 0)} ÷ ${esNumber(Math.min(...vals), 0)} ≈ ${esNumber(round, 0)}`
  });
  return sentence.replace(before, fixed);
}

/** Revisa y corrige el guion. `series`: la serie real del valor del que habla (si la hay). */
export function analyticReview(script: string, o: { series?: AnalyticSeries } = {}): AnalyticResult {
  const res: AnalyticResult = { script, fixes: [], warnings: [] };
  const all = magnitudes(script);
  const ctx: { year?: number } = {};
  const seen: number[] = [];
  let out = script;
  for (const sentence of splitSentences(script)) {
    let s = sentence;
    if (o.series) s = checkSeries(s, o.series, ctx, seen, res.fixes);
    s = checkPercent(s, o.series, seen, res);
    s = checkTimes(s, all, res.fixes);
    if (s !== sentence) out = out.replace(sentence, s);
  }
  res.script = out;
  return res;
}
