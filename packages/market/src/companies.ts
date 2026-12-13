/**
 * Panel de EMPRESAS de una noticia de bolsa: qué valores del catálogo nombra el guion (en orden), su serie real y qué variación
 * enseñar. La variación se elige por lo que DICE el guion: si cita un porcentaje junto al nombre, se compara con la variación de la
 * última sesión y con la de cinco sesiones (la semana) y se usa la que coincide; si no coincide ninguna, se enseña la del día y se
 * pide revisión. Si no cita ninguno, la de la última sesión. Nunca se inventa un dato: todo sale de la serie descargada.
 */
import { fold as strip, escapeRegExp as esc } from "@cms/domain/text";
import { INSTRUMENTS, type Instrument } from "./catalog.js";

/** Web oficial de cada empresa del catálogo (de ahí sale su logotipo el día del render, con crédito; nunca se guarda). */
export const COMPANY_SITES: Record<string, string> = {
  IBE: "https://www.iberdrola.com",
  ELE: "https://www.endesa.com",
  BBVA: "https://www.bbva.com",
  CABK: "https://www.caixabank.com",
  SAN: "https://www.santander.com",
  ITX: "https://www.inditex.com",
  TEF: "https://www.telefonica.com",
  IDR: "https://www.indracompany.com",
  SCYR: "https://www.sacyr.com",
  FER: "https://www.ferrovial.com",
  SLR: "https://www.solariaenergia.com",
  ENG: "https://www.enagas.es",
  REP: "https://www.repsol.com",
  ACS: "https://www.grupoacs.com",
  SAB: "https://www.bancsabadell.com",
  IAG: "https://www.iairgroup.com",
  NVDA: "https://www.nvidia.com",
  AAPL: "https://www.apple.com",
  MSFT: "https://www.microsoft.com",
  AMZN: "https://www.amazon.com",
  GOOGL: "https://abc.xyz",
  META: "https://about.meta.com",
  TSLA: "https://www.tesla.com",
  NFLX: "https://www.netflix.com",
  AMD: "https://www.amd.com",
  INTC: "https://www.intel.com",
  PLTR: "https://www.palantir.com",
  COIN: "https://www.coinbase.com",
  ORCL: "https://www.oracle.com"
};

const aliasRe = (i: Instrument) =>
  new RegExp(`(?<![a-z0-9])(?:${i.aliases.map((a) => esc(strip(a))).join("|")})(?![a-z0-9])`, "g");

/** Empresas (acciones del catálogo) que nombra el guion, por orden de primera mención; como mucho `max`. */
export function detectCompanies(script: string, max = 4): { i: Instrument; at: number }[] {
  const t = strip(script);
  return INSTRUMENTS.filter((i) => i.kind === "stock")
    .flatMap((i) => {
      const m = aliasRe(i).exec(t);
      return m ? [{ i, at: m.index }] : [];
    })
    .sort((a, b) => a.at - b.at)
    .slice(0, max);
}

/**
 * Porcentaje que el guion cita para una empresa: el primer número decimal de la MISMA frase tras su nombre que no sea de otra empresa
 * («Repsol se dejó un 4,21 por ciento y Banco Sabadell un 3,14» → Repsol 4,21 y Sabadell 3,14). undefined si no cita ninguno.
 */
export function citedPct(script: string, i: Instrument, others: Instrument[]): number | undefined {
  const t = strip(script);
  const m = aliasRe(i).exec(t);
  if (!m) return undefined;
  const from = m.index + m[0].length;
  const end = t.slice(from).search(/[.!?](\s|$)/);
  let seg = t.slice(from, end < 0 ? undefined : from + end);
  // corta donde empieza otra empresa: su cifra es suya
  for (const o of others) {
    if (o === i) continue;
    const k = seg.search(aliasRe(o));
    if (k >= 0) seg = seg.slice(0, k);
  }
  // primero una cifra con «%» o «por ciento»; si no, un decimal suelto («y Banco Sabadell un 3,14»); nunca años ni enteros sueltos
  const n = /(\d+(?:,\d+)?)\s*(?:%|por\s*ciento)/.exec(seg) ?? /(\d+,\d+)/.exec(seg);
  return n ? Number(n[1]!.replace(",", ".")) : undefined;
}

export interface CompanyMove {
  /** Variación usada (%), con su signo, y de qué periodo es. */
  pct: number;
  period: "day" | "week";
  /** Lo que dice el guion (en valor absoluto) y si cuadra con el dato real (±0,05 puntos). */
  cited?: number;
  ok: boolean;
}

/** Variación de `a` a `b` en %, con dos decimales. */
const pct = (a: number, b: number) => Math.round((b / a - 1) * 10000) / 100;

/** Elige la variación a enseñar con la serie real: la que coincide con lo citado (día o semana), o la del día. */
export function companyMove(closes: number[], cited?: number): CompanyMove {
  const n = closes.length;
  const day = pct(closes[n - 2]!, closes[n - 1]!);
  const week = n > 5 ? pct(closes[n - 6]!, closes[n - 1]!) : day;
  if (cited === undefined) return { pct: day, period: "day", ok: true };
  if (Math.abs(Math.abs(day) - cited) <= 0.05) return { pct: day, period: "day", cited, ok: true };
  if (Math.abs(Math.abs(week) - cited) <= 0.05) return { pct: week, period: "week", cited, ok: true };
  return { pct: day, period: "day", cited, ok: false };
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** Chip y nota del panel: «▼ −4,21 %» y «viernes 11 dic» (o «semana al 11 dic»). */
export function moveLabel(m: CompanyMove, asOf: string): { label: string; note: string } {
  const v = Math.abs(m.pct).toFixed(2).replace(".", ",");
  const label = m.pct >= 0 ? `▲ +${v} %` : `▼ −${v} %`;
  const d = new Date(`${asOf}T12:00:00Z`);
  const day = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return { label, note: m.period === "week" ? `semana al ${day}` : `${DAYS[d.getUTCDay()]} ${day}` };
}
