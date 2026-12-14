/**
 * Reglas de lenguaje de DATOS ↔ CONTEXTO: si una frase habla de lo graficado (cifras del gráfico, nombres) y cómo partir una
 * cláusula larga en ideas. Puro texto: el reparto de escenas está en `data-context`.
 */
import { escapeRegExp, fold } from "@cms/domain/text";
import { figures } from "./figures.js";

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

/** Cifras dichas con letras («cuarenta por ciento», «dos mil puntos»); «uno/una» no (son artículos). */
const NUMBER_WORDS =
  /(?<![a-z])(?:por ciento|porcentaje|puntos?|cero|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieci[a-z]+|veinte|veinti[a-z]+|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento|doscient[a-z]+|trescient[a-z]+|cuatrocient[a-z]+|quinient[a-z]+|seiscient[a-z]+|setecient[a-z]+|ochocient[a-z]+|novecient[a-z]+|mil|millon[a-z]*)(?![a-z])/;

/** Día y mes de una fecha dicha («29 de junio», «2 de septiembre de 2013»). */
const DAY_OF_MONTH =
  /\b\d{1,2}\s+de\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?:\s+de\s+\d{4})?/gi;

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
    // el día de una fecha («el 29 de junio de 2007») no es una cifra del gráfico aunque caiga en su rango (una acción de 2 a 40 $)
    const own = figures(text.replace(DAY_OF_MONTH, " ")).some((f) =>
      f.pct
        ? Math.abs(f.value - Math.abs(chart.changePct)) <= Math.max(1, Math.abs(chart.changePct) * 0.15)
        : f.value >= chart.lo * 0.995 && f.value <= chart.hi * 1.005
    );
    if (own) return true;
  } else if (/\d/.test(t) || NUMBER_WORDS.test(t)) return true;
  return names.some((n) => {
    const f = fold(n).trim();
    return f.length >= 3 && new RegExp(`(?<![a-z0-9])${escapeRegExp(f)}(?![a-z0-9])`).test(t);
  });
}
