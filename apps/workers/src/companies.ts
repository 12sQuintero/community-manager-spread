/**
 * Panel de empresas en el worker: valores del catálogo que nombra el guion (dos o más) → serie real de cada uno → variación que
 * cuadra con lo que dice el guion → logotipo desde su web oficial (opcional). Lo que falla se omite con una nota; si el guion cita un
 * porcentaje que no cuadra con el dato real (ni del día ni de la semana), se pide revisión.
 */
import {
  COMPANY_SITES,
  citedPct,
  companyMove,
  detectCompanies,
  fetchSeries,
  moveLabel,
  type Instrument,
  type SeriesFull
} from "@cms/market";
import { fetchSiteLogo, type CompanyLogo } from "@cms/media-search";
import type { BuildProjectInput } from "@cms/renderer";

type Card = NonNullable<BuildProjectInput["companies"]>[number];
const es = (n: number) => String(n).replace(".", ",");

export interface CompanyDeps {
  fetch?: typeof fetch;
  twelveDataKey?: string;
  cacheDir?: string;
  logos: boolean;
  fetchLogo?: (site: string) => Promise<CompanyLogo | undefined>;
  log: (m: string) => void;
}

export async function resolveCompanies(
  script: string,
  d: CompanyDeps
): Promise<{ companies?: Card[]; reasons: string[]; notes: string[] }> {
  const found = detectCompanies(script);
  const reasons: string[] = [],
    notes: string[] = [];
  if (found.length < 2) return { reasons, notes };
  const all = found.map((f) => f.i);
  const one = async (i: Instrument): Promise<Card | undefined> => {
    let s: SeriesFull;
    try {
      s = await fetchSeries(i, 45, { fetch: d.fetch, twelveDataKey: d.twelveDataKey, cacheDir: d.cacheDir });
    } catch (e) {
      notes.push(`Panel de empresas: ${i.name} omitida (${(e as Error).message}).`);
      return undefined;
    }
    const move = companyMove(s.closes, citedPct(script, i, all));
    if (!move.ok)
      reasons.push(
        `El guion dice ${es(move.cited!)} % para ${i.name}, pero ${s.source} da ${es(move.pct)} % en la última sesión (${s.asOf}).`
      );
    const { label, note } = moveLabel(move, s.asOf);
    let logo: CompanyLogo | undefined;
    const site = COMPANY_SITES[i.id];
    if (d.logos && site)
      logo = await (d.fetchLogo ?? ((u: string) => fetchSiteLogo(u, { fetch: d.fetch })))(site).catch((e: Error) => {
        d.log(`logotipo de ${i.name}: ${e.message}`);
        return undefined;
      });
    return {
      name: i.name,
      aliases: i.aliases,
      label,
      note,
      points: s.closes.slice(-30),
      glyph: i.ticker.slice(0, 4),
      source: `${s.source}, cierres diarios`,
      ...(logo ? { logo } : {})
    };
  };
  const companies = (await Promise.all(all.map(one))).filter((c): c is Card => !!c);
  if (companies.length < 2) return { reasons, notes };
  notes.push(
    `Panel de empresas: ${companies.map((c) => `${c.name} ${c.label} (${c.note}${c.logo ? `, logotipo de ${c.logo.source}` : ""})`).join(" · ")}.`
  );
  return { companies, reasons, notes };
}
