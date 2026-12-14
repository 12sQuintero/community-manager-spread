/**
 * SERIES HISTÓRICAS: cuando un texto cuenta una historia del pasado («el 17 de enero de 1995…», «entre 2007 y 2013»), el gráfico es el
 * de ESE periodo, no el de los últimos días. Aquí se deduce la ventana de fechas del texto, se pide a Yahoo Finance (sin clave) y se
 * aligera la serie conservando los días que el texto nombra, el máximo y el mínimo: así la cifra que dice la voz existe en el gráfico.
 */
import { tracked } from "@cms/netwatch";
import { fold } from "@cms/domain/text";
import type { Instrument } from "./catalog.js";
import { companyMentions, lookupInstrument } from "./lookup.js";
import { detectInstrument, type MarketChart, type MarketOptions } from "./index.js";

export interface HistoricWindow {
  /** Primer y último día pedidos (ISO). */
  from: string;
  to: string;
  interval: "1d" | "1wk";
  /** Días que el texto nombra (ISO): se conservan al aligerar la serie. */
  keep: string[];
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
const MONTH = `(${MONTHS.join("|")}|setiembre)`;
/** «17 de enero de 1995», «17 de enero», «enero de 1995» o un año suelto («en 1995», «de 2007»). */
const DATE_RE = new RegExp(
  `(?:(\\d{1,2})\\s+de\\s+${MONTH}(?:\\s+(?:de|del)\\s+(\\d{4}))?)|(?:${MONTH}\\s+(?:de|del)\\s+(\\d{4}))|(?<![\\d.,])((?:19[7-9]|20[0-9])\\d)(?!\\d|[.,]\\d|\\s*%)`,
  "g"
);
const monthNo = (name: string) => (name === "setiembre" ? 9 : MONTHS.indexOf(name) + 1);
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Fechas del texto en orden: `day` (ISO) si tiene día; si no, el mes o el año entero como intervalo. */
function spokenSpans(text: string): { from: string; to: string; day?: string }[] {
  const out: { from: string; to: string; day?: string }[] = [];
  let year: number | undefined;
  const pending: { m: number; d: number }[] = []; // «17 de enero» dicho antes de saber el año
  for (const m of fold(text).matchAll(DATE_RE)) {
    const y = Number(m[3] ?? m[5] ?? m[6]) || undefined;
    if (y) {
      year = y;
      for (const p of pending.splice(0))
        out.push({ from: iso(y, p.m, p.d), to: iso(y, p.m, p.d), day: iso(y, p.m, p.d) });
    }
    if (m[1] && m[2]) {
      const d = Number(m[1]),
        mo = monthNo(m[2]);
      if (d < 1 || d > 31) continue;
      if (year) out.push({ from: iso(year, mo, d), to: iso(year, mo, d), day: iso(year, mo, d) });
      else pending.push({ m: mo, d });
    } else if (m[4] && m[5]) {
      const mo = monthNo(m[4]);
      out.push({ from: iso(Number(m[5]), mo, 1), to: iso(Number(m[5]), mo, 28) });
    } else if (m[6]) out.push({ from: `${m[6]}-01-01`, to: `${m[6]}-12-31` });
  }
  return out;
}

/** Años de antigüedad a partir de los cuales el texto cuenta historia y no actualidad. */
const HISTORIC_YEARS = 2;

/**
 * Ventana histórica de la que habla el texto; undefined si habla de la actualidad (todo es de los dos últimos años) o no da fechas.
 * Con días concretos, de 20 días antes del primero a 10 después del último; con solo meses o años, esos meses o años enteros.
 */
export function historicWindow(text: string, now: Date = new Date()): HistoricWindow | undefined {
  const today = now.toISOString().slice(0, 10);
  const spans = spokenSpans(text).filter((s) => s.from <= today);
  if (!spans.length) return undefined;
  const first = spans.map((s) => s.from).reduce((a, b) => (a < b ? a : b));
  if (Number(first.slice(0, 4)) > now.getUTCFullYear() - HISTORIC_YEARS) return undefined;
  const dated = spans.filter((s) => s.day);
  // con días concretos mandan ellos (el año suelto del mismo periodo no ensancha la ventana a todo el año)
  const use = dated.length >= 2 ? dated : spans;
  const lo = use.map((s) => s.from).reduce((a, b) => (a < b ? a : b)),
    hi = use.map((s) => s.to).reduce((a, b) => (a > b ? a : b));
  const from = dated.length >= 2 ? addDays(lo, -20) : lo,
    to = [dated.length >= 2 ? addDays(hi, 10) : hi, today].reduce((a, b) => (a < b ? a : b));
  const years = (Date.parse(to) - Date.parse(from)) / (365.25 * 86_400_000);
  return { from, to, interval: years > 12 ? "1wk" : "1d", keep: [...new Set(dated.map((s) => s.day!))].sort() };
}

/**
 * Ventana de una HISTORIA elegida en el panel: los años que abarca (`fromYear`-`toYear`) y, como días a conservar, los que nombra el
 * texto de su fuente dentro de esos años (hasta 8). undefined si los años no tienen sentido.
 */
export function storyWindow(
  fromYear: number,
  toYear: number,
  text: string,
  now: Date = new Date()
): HistoricWindow | undefined {
  const today = now.toISOString().slice(0, 10);
  const lo = Math.min(fromYear, toYear),
    hi = Math.max(fromYear, toYear);
  if (!Number.isInteger(lo) || lo < 1970 || lo > now.getUTCFullYear() || hi - lo > 60) return undefined;
  const from = `${lo}-01-01`,
    to = [`${hi}-12-31`, today].reduce((a, b) => (a < b ? a : b));
  const keep = [
    ...new Set(spokenSpans(text).flatMap((s) => (s.day && s.day >= from && s.day <= to ? [s.day] : [])))
  ].sort();
  return { from, to, interval: hi - lo > 12 ? "1wk" : "1d", keep: keep.slice(0, 8) };
}

/** Índices mundiales con su símbolo real en Yahoo (el catálogo general usa fondos cotizados para algunos: su precio no es el del índice). */
const WORLD_INDEX: { name: string; symbol: string; currency: string; rx: RegExp }[] = [
  { name: "Nikkei 225", symbol: "^N225", currency: "JPY", rx: /\bnikkei\b/ },
  { name: "Nasdaq Composite", symbol: "^IXIC", currency: "USD", rx: /\bnasdaq\b/ },
  { name: "S&P 500", symbol: "^GSPC", currency: "USD", rx: /s&p ?500|standard (and|&) poor/ },
  { name: "Dow Jones", symbol: "^DJI", currency: "USD", rx: /\bdow jones\b/ },
  { name: "DAX", symbol: "^GDAXI", currency: "EUR", rx: /\bdax\b/ },
  { name: "FTSE 100", symbol: "^FTSE", currency: "GBP", rx: /\bftse\b/ },
  { name: "CAC 40", symbol: "^FCHI", currency: "EUR", rx: /\bcac ?40\b/ },
  { name: "Hang Seng", symbol: "^HSI", currency: "HKD", rx: /\bhang seng\b/ }
];

/** Símbolo de Yahoo de un instrumento de otro proveedor (acciones de EE. UU. igual; divisas «EURUSD=X»; cripto «BTC-USD»). */
function yahooSymbol(i: Instrument): string | undefined {
  if (i.provider === "yahoo") return i.symbol;
  if (i.kind === "fx") return `${i.symbol.replace("/", "")}=X`;
  if (i.kind === "crypto") return i.symbol.endsWith("USDT") ? `${i.symbol.slice(0, -4)}-USD` : undefined;
  return i.proxy ? undefined : i.symbol; // un fondo que sustituye a un índice no vale para contar la historia del índice
}

/** El instrumento del que trata el texto para una serie histórica: el índice real si lo nombra; si no, el del catálogo o una empresa citada. */
export async function historicInstrument(
  title: string,
  body: string,
  o: MarketOptions = {}
): Promise<Instrument | undefined> {
  const t = fold(`${title} ${body}`);
  const idx = WORLD_INDEX.map((w) => ({ w, at: t.search(w.rx) }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at)[0]?.w;
  if (idx)
    return {
      id: idx.symbol,
      ticker: idx.name,
      name: idx.name,
      kind: "index",
      provider: "yahoo",
      symbol: idx.symbol,
      currency: idx.currency,
      aliases: [idx.name.toLowerCase()],
      mark: { icon: "chart-line" }
    };
  const cat = detectInstrument(title, body);
  const sym = cat && yahooSymbol(cat);
  if (cat && sym) return { ...cat, provider: "yahoo", symbol: sym };
  if (o.lookupCompanies !== false)
    for (const name of companyMentions(title, body)) {
      const found = await lookupInstrument(name, { fetch: o.fetch, log: o.log });
      if (found) return found;
    }
  return undefined;
}

/** Puntos que quedan al aligerar una serie larga. */
const MAX_POINTS = 200;

/** Aligera la serie a ≈ `MAX_POINTS` conservando el primero, el último, el máximo, el mínimo y los días de `keep` (o su sesión siguiente). */
export function thinSeries(
  dates: string[],
  closes: number[],
  keep: string[]
): { dates: string[]; closes: number[]; kept: string[] } {
  const must = new Set<number>([
    0,
    closes.length - 1,
    closes.indexOf(Math.max(...closes)),
    closes.indexOf(Math.min(...closes))
  ]);
  const kept: string[] = [];
  for (const day of keep) {
    const k = dates.findIndex((d) => d >= day);
    // un día sin sesión (fin de semana, festivo) vale por la sesión siguiente si está a ≤ 4 días
    if (k >= 0 && (Date.parse(dates[k]!) - Date.parse(day)) / 86_400_000 <= 4) {
      must.add(k);
      kept.push(dates[k]!);
    }
  }
  const step = Math.max(1, Math.ceil(closes.length / MAX_POINTS));
  const idx = closes.map((_, k) => k).filter((k) => k % step === 0 || must.has(k));
  return { dates: idx.map((k) => dates[k]!), closes: idx.map((k) => closes[k]!), kept };
}

interface YahooChart {
  chart?: {
    result?: {
      meta?: { currency?: string };
      timestamp?: number[];
      indicators?: { quote?: { close?: (number | null)[] }[] };
    }[];
    error?: { description?: string } | null;
  };
}

/** Serie del instrumento entre dos fechas (Yahoo Finance). Lanza si no hay datos de ese periodo. */
export async function fetchHistoricChart(
  i: Instrument,
  w: HistoricWindow,
  o: MarketOptions = {}
): Promise<MarketChart & { kept: string[] }> {
  const f = o.fetch ?? fetch;
  const p1 = Math.floor(Date.parse(`${w.from}T00:00:00Z`) / 1000),
    p2 = Math.floor(Date.parse(`${w.to}T23:59:59Z`) / 1000);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(i.symbol)}?period1=${p1}&period2=${p2}&interval=${w.interval}&includePrePost=false`;
  const res = await tracked(url, () =>
    f(url, {
      headers: { accept: "application/json", "user-agent": "Mozilla/5.0 (compatible; media-factory)" },
      signal: AbortSignal.timeout(20_000)
    })
  );
  if (!res.ok) throw new Error(`Yahoo Finance respondió HTTP ${res.status}`);
  const r = ((await res.json()) as YahooChart).chart?.result?.[0];
  const ts = r?.timestamp ?? [],
    close = r?.indicators?.quote?.[0]?.close ?? [];
  const dates: string[] = [],
    closes: number[] = [];
  ts.forEach((t, k) => {
    const c = close[k];
    const d = new Date(t * 1000).toISOString().slice(0, 10);
    if (c == null || !Number.isFinite(c) || c <= 0 || (dates.length && d <= dates.at(-1)!)) return;
    dates.push(d);
    closes.push(c);
  });
  if (closes.length < 8) throw new Error(`sin datos de ${i.ticker} entre ${w.from} y ${w.to}`);
  const thin = thinSeries(dates, closes, w.keep);
  const first = closes[0]!,
    last = closes.at(-1)!;
  const cur = r?.meta?.currency;
  return {
    id: i.id,
    ticker: i.ticker,
    name: i.name,
    kind: i.kind,
    currency: typeof cur === "string" && /^[A-Z]{3}$/.test(cur) ? cur : i.currency,
    proxy: i.proxy,
    mark: i.mark,
    source: "Yahoo Finance",
    points: thin.closes.map((c) => +c.toFixed(4)),
    dates: thin.dates,
    first,
    last,
    changePct: +(((last - first) / first) * 100).toFixed(2),
    high: Math.max(...closes),
    low: Math.min(...closes),
    asOf: dates.at(-1)!,
    rangeDays: closes.length - 1,
    crossCheck: "unavailable",
    kept: thin.kept
  };
}

/** Texto histórico → instrumento → serie de ese periodo. `undefined` si el texto no es histórico, no nombra nada graficable o falla. */
export async function resolveHistoricChart(
  title: string,
  body: string,
  o: MarketOptions = {}
): Promise<(MarketChart & { kept: string[] }) | undefined> {
  const w = historicWindow(`${title}. ${body}`, (o.now ?? (() => new Date()))());
  if (!w) return undefined;
  const i = await historicInstrument(title, body, o);
  if (!i) return undefined;
  try {
    return await fetchHistoricChart(i, w, o);
  } catch (e) {
    o.log?.(`serie histórica de ${i.ticker} omitida: ${(e as Error).message}`);
    return undefined;
  }
}

/** Lo que se guarda de una historia elegida en el panel: su activo (ya resuelto) y los años que abarca. */
export interface StoredStory {
  instrument: Instrument;
  fromYear: number;
  toYear: number;
}

/** Serie de una historia guardada; los días a conservar salen de `text` (la fuente al escribir el guion, el guion al renderizar). */
export async function storyChart(
  st: StoredStory,
  text: string,
  o: MarketOptions = {}
): Promise<(MarketChart & { kept: string[] }) | undefined> {
  const w = storyWindow(st.fromYear, st.toYear, text, (o.now ?? (() => new Date()))());
  if (!w) return undefined;
  try {
    return await fetchHistoricChart(st.instrument, w, o);
  } catch (e) {
    o.log?.(`serie de la historia (${st.instrument.ticker}) omitida: ${(e as Error).message}`);
    return undefined;
  }
}
