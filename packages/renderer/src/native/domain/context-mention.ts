/**
 * Menciones del guion que tienen escena propia en los tramos de contexto:
 *  - FUENTE citada («según The Rio Times», «de acuerdo con el Banco de España»): una publicación modelada con su nombre LITERAL
 *    (periódico si el nombre es de prensa; si no, un informe);
 *  - MONEDA («un dólar más fuerte», «el euro», «el bolívar»): su símbolo en una moneda y billetes cayendo.
 */
export interface SourceMention {
  name: string;
  kind: "press" | "report";
}

const PRESS =
  /\b(times|diario|journal|news|post|reuters|bloomberg|efe|europa press|financiero|expansi[oó]n|economista|pa[ií]s|mundo|vanguardia|peri[oó]dico|gaceta|naci[oó]n|clar[ií]n|cinco d[ií]as|herald|tribune|telegraph|guardian|prensa|revista|magazine|semanario|agencia|cnbc|bbc|forbes|economist)\b/i;
// tras «según» / «de acuerdo con»: artículo opcional y una secuencia de palabras con mayúscula (admite «de», «del», «&», «The»)
const SOURCE = new RegExp(
  "(?:[Ss]eg[uú]n|[Dd]e acuerdo con)\\s+" +
    // «el análisis de», «un informe del», «datos de»…: lo que se cita es de quien viene después
    "(?:(?:(?:el|la|los|las|un|una)\\s+)?(?:an[aá]lisis|informe|estudio|datos|encuesta|nota|cifras)\\s+(?:de|del)\\s+)?" +
    "(?:(?:el|la|los|las)\\s+)?" +
    "((?:(?:[A-ZÁÉÍÓÚÑ][\\p{L}\\d&.'-]*|de|del|of)\\s+)*[A-ZÁÉÍÓÚÑ][\\p{L}\\d&.'-]*)",
  "u"
);

/** Fuente citada en el texto con su nombre literal; undefined si no cita ninguna con nombre propio. */
export function sourceMention(text: string): SourceMention | undefined {
  const m = SOURCE.exec(text);
  const name = m?.[1]?.replace(/[.,;:]+$/, "").trim();
  if (!name || name.length < 2 || name.length > 40) return undefined;
  return { name, kind: PRESS.test(name) ? "press" : "report" };
}

const CURRENCIES: [RegExp, string][] = [
  [/\bd[oó]lar(?:es)?\b/i, "$"],
  [/\beuros?\b/i, "€"],
  [/\blibras?\b/i, "£"],
  [/\byen(?:es)?\b/i, "¥"],
  [/\bbol[ií]var(?:es)?\b/i, "Bs"],
  [/\breal(?:es)? brasile[ñn]os?\b/i, "R$"],
  [/\bpesos?\b/i, "$"]
];

/** Símbolo de la primera moneda nombrada en el texto; undefined si no nombra ninguna. */
export function currencyMention(text: string): string | undefined {
  let best: { at: number; symbol: string } | undefined;
  for (const [rx, symbol] of CURRENCIES) {
    const at = text.search(rx);
    if (at >= 0 && (!best || at < best.at)) best = { at, symbol };
  }
  return best?.symbol;
}
