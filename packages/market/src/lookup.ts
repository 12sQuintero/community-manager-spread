import { tracked } from "@cms/netwatch";
import type { Instrument } from "./catalog.js";
import { squash as titleCase } from "@cms/domain/text";

/**
 * Búsqueda de instrumentos FUERA del catálogo (Yahoo Finance, sin clave). Es estricta a propósito: solo se acepta una acción cuyo nombre
 * EMPIEZA por el nombre que cita la noticia (palabra completa), para no graficar el valor equivocado. Si hay dudas, no hay gráfico.
 */
export interface YahooQuote {
  symbol?: string;
  shortname?: string;
  longname?: string;
  quoteType?: string;
  exchDisp?: string;
}

const SUFFIX =
  /\b(s\.?a\.?|s\.?a\.?u\.?|s\.?l\.?|n\.?v\.?|plc|inc\.?|corp\.?|corporation|co\.?|ltd\.?|ag|se|holding[s]?|group|grupo|the)\b/g;
/** Minúsculas, sin tildes, sin signos ni formas societarias. */
export const normName = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " y ")
    .replace(SUFFIX, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const SYMBOL = /^[A-Z0-9][A-Z0-9.-]{0,11}$/;

/** El resultado de la búsqueda que corresponde EXACTAMENTE al nombre citado, o undefined. Prefiere la Bolsa de Madrid si hay varios. */
export function matchQuote(name: string, quotes: YahooQuote[]): YahooQuote | undefined {
  const want = normName(name);
  if (want.length < 4) return undefined;
  const ok = quotes.filter((q) => {
    if (q.quoteType !== "EQUITY" || !q.symbol || !SYMBOL.test(q.symbol)) return false;
    const full = normName(q.longname ?? q.shortname ?? "");
    const short = normName(q.shortname ?? "");
    const starts = (n: string) => n === want || n.startsWith(`${want} `);
    return starts(full) || starts(short);
  });
  return ok.find((q) => q.symbol!.endsWith(".MC")) ?? ok[0];
}

export async function lookupInstrument(
  name: string,
  o: { fetch?: typeof fetch; log?: (m: string) => void } = {}
): Promise<Instrument | undefined> {
  const f = o.fetch ?? fetch;
  try {
    const surl = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(name)}&quotesCount=6&newsCount=0&lang=es-ES&region=ES`;
    const res = await tracked(surl, () =>
      f(surl, {
        headers: { accept: "application/json", "user-agent": "Mozilla/5.0 (compatible; media-factory)" },
        signal: AbortSignal.timeout(10_000)
      })
    );
    if (!res.ok) throw new Error(`Yahoo Finance respondió HTTP ${res.status}`);
    const j = (await res.json()) as { quotes?: YahooQuote[] };
    const q = matchQuote(name, Array.isArray(j.quotes) ? j.quotes : []);
    if (!q) return undefined;
    const symbol = q.symbol!;
    const ticker = symbol.split(".")[0]!.slice(0, 12);
    return {
      id: symbol,
      ticker,
      name: titleCase(name).slice(0, 40),
      kind: "stock",
      provider: "yahoo",
      symbol,
      currency: symbol.endsWith(".MC") ? "EUR" : "USD", // se corrige con la moneda real de la serie
      aliases: [normName(name)],
      mark: { glyph: ticker }
    };
  } catch (e) {
    o.log?.(`búsqueda de «${name}» omitida: ${(e as Error).message}`);
    return undefined;
  }
}

/** Tipos de activo de Yahoo que se pueden graficar y cómo los llamamos. */
const KIND: Record<string, Instrument["kind"]> = {
  FUTURE: "commodity",
  INDEX: "index",
  CURRENCY: "fx",
  CRYPTOCURRENCY: "crypto",
  ETF: "commodity",
  EQUITY: "stock"
};
/** Símbolos de Yahoo de cualquier tipo: futuros («ZW=F»), índices («^GDAXI»), divisas («EURUSD=X»), cripto («BTC-USD»). */
const ANY_SYMBOL = /^[\^A-Z0-9][A-Z0-9.=^-]{0,14}$/;

/** Orden de preferencia: contrato o índice de referencia (0), fondos y divisas (1), acciones (2). */
function rank(q: YahooQuote): number {
  if (/=F$|^\^/.test(q.symbol!) || q.quoteType === "CRYPTOCURRENCY") return 0;
  return q.quoteType === "EQUITY" ? 2 : 1;
}

/**
 * El activo que corresponde a un nombre de mercado («wheat», «copper», «DAX», «bitcoin»): el primer resultado graficable cuyo nombre
 * contiene TODAS las palabras buscadas como palabras completas. Prefiere el contrato o índice de referencia (futuro continuo «=F», índice
 * «^», cripto) a una acción que solo lleve la palabra en su razón social («Southern Copper»). Si hay dudas, undefined.
 */
export function matchAsset(market: string, quotes: YahooQuote[]): YahooQuote | undefined {
  const want = normName(market)
    .split(" ")
    .filter((w) => w.length >= 3);
  if (!want.length) return undefined;
  const ok = quotes.filter((q) => {
    if (!q.symbol || !ANY_SYMBOL.test(q.symbol) || !KIND[q.quoteType ?? ""]) return false;
    const words = new Set(normName(`${q.longname ?? ""} ${q.shortname ?? ""}`).split(" "));
    return want.every((w) => words.has(w));
  });
  return ok.sort((a, b) => rank(a) - rank(b))[0];
}

/**
 * Busca CUALQUIER activo (materia prima, índice, divisa, cripto, fondo o acción) por su nombre de mercado en inglés y lo devuelve con el
 * nombre con el que lo citan las noticias (`name`, que pasa a ser su alias: solo se graficará si las noticias lo nombran). Lo usa el plan
 * del modelo local para temas fuera del catálogo; la serie y sus cifras salen siempre de la API.
 */
export async function lookupAsset(
  a: { name: string; market: string },
  o: { fetch?: typeof fetch; log?: (m: string) => void } = {}
): Promise<Instrument | undefined> {
  const f = o.fetch ?? fetch;
  try {
    const surl = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(a.market)}&quotesCount=8&newsCount=0`;
    const res = await tracked(surl, () =>
      f(surl, {
        headers: { accept: "application/json", "user-agent": "Mozilla/5.0 (compatible; media-factory)" },
        signal: AbortSignal.timeout(10_000)
      })
    );
    if (!res.ok) throw new Error(`Yahoo Finance respondió HTTP ${res.status}`);
    const j = (await res.json()) as { quotes?: YahooQuote[] };
    const q = matchAsset(a.market, Array.isArray(j.quotes) ? j.quotes : []);
    if (!q) return undefined;
    const symbol = q.symbol!;
    const ticker = symbol
      .replace(/=[FX]$|^\^/g, "")
      .split(".")[0]!
      .slice(0, 12);
    const where = (q.exchDisp ?? "").trim();
    return {
      id: symbol,
      ticker,
      name: `${titleCase(a.name)}${where ? ` (${where})` : ""}`.slice(0, 60),
      kind: KIND[q.quoteType!]!,
      provider: "yahoo",
      symbol,
      currency: "USD", // se corrige con la moneda real de la serie
      aliases: [normName(a.name)],
      ...(q.quoteType === "ETF" ? { proxy: `ETF ${ticker}` } : {}),
      mark: { glyph: ticker.slice(0, 4) }
    };
  } catch (e) {
    o.log?.(`búsqueda de «${a.market}» omitida: ${(e as Error).message}`);
    return undefined;
  }
}

const BOLSA =
  /(?<![a-z])(?:bolsa|bursatil\w*|accion(?:es)?|cotiza\w*|ibex|nasdaq|wall street|dow jones|s&p|mercado de valores|\bibex ?35)/;
const MOVE =
  "(?:cae|caen|se hunde|se desploma|se dispara|se despeña|sube|suben|baja|pierde|cede|rebota|repunta|cotiza|cierra|arranca|se deja|se anota|se dispara)";
const NAME = "([A-ZÁÉÍÓÚÑ][\\wÁÉÍÓÚÑáéíóúñ&.'-]*(?:\\s+(?:de\\s+|del\\s+)?[A-ZÁÉÍÓÚÑ][\\wÁÉÍÓÚÑáéíóúñ&.'-]*){0,2})";
const STOP = new Set(
  "el la los las un una este esta estos estas ayer hoy lunes martes miércoles jueves viernes sábado domingo ibex bolsa mercado mercados wall street españa europa madrid nueva york".split(
    " "
  )
);
const cleanName = (s: string) =>
  s
    .replace(/[.,;:]+$/, "")
    .split(/\s+/)
    .filter((w, k) => !(k === 0 && STOP.has(w.toLowerCase())))
    .join(" ")
    .trim();

/**
 * Empresas cotizadas que la noticia cita como protagonistas de un movimiento en bolsa («Telefónica cae un 5 %», «las acciones de Inditex»), por orden
 * de aparición. Solo si el texto habla de bolsa; si no, nada (para no buscar nombres de personas o de lugares). Después hay que confirmar cada nombre
 * con `lookupInstrument`, que es estricto.
 */
export function companyMentions(title: string, body: string, max = 3): string[] {
  const text = `${title}. ${body}`;
  const flat = text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (!BOLSA.test(flat)) return [];
  const found: string[] = [];
  const push = (raw: string | undefined) => {
    const n = cleanName(raw ?? "");
    if (n.length >= 4 && !STOP.has(n.toLowerCase()) && !found.some((f) => f.toLowerCase() === n.toLowerCase()))
      found.push(n);
  };
  const rx = [
    new RegExp(`(?:acciones|acción|títulos|cotización|valores?)\\s+de(?:l)?\\s+${NAME}`, "g"),
    new RegExp(`${NAME}\\s+${MOVE}\\b`, "g")
  ];
  const hits: { at: number; n: string }[] = [];
  for (const r of rx) for (const m of text.matchAll(r)) hits.push({ at: m.index ?? 0, n: m[1]! });
  hits.sort((a, b) => a.at - b.at).forEach((h) => push(h.n));
  return found.slice(0, max);
}
