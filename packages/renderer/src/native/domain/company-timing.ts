/**
 * Panel de EMPRESAS (o países): CUÁNDO entra cada fila. Regla de viralidad: nada desaparece antes de poder verse. Las filas se
 * acumulan, cada una tiene al menos `ROW_GAP` s para ella sola y, tras la última, el panel completo aguanta `HOLD` s como comparación.
 */
import { r3 } from "./plan.js";
import type { CompanyCard } from "../../project.js";

/** Separación mínima entre la entrada de dos filas (s) y tiempo que se queda el panel completo tras la última. */
export const ROW_GAP = 1.6;
export const HOLD = 3.5;
const MAX_ROWS = 4;

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

export interface CompanyTiming {
  card: CompanyCard;
  /** Cuándo la nombra la voz y cuándo entra su fila. */
  said: number;
  at: number;
}

/**
 * Cuándo entra cada fila y cuándo se va el panel. Se buscan las menciones en orden (nombre o alias, también de varias palabras);
 * las que no se dicen no salen. `limit`: no pasar de aquí (el cierre del vídeo).
 */
export function companyTimes(
  cards: CompanyCard[],
  words: { text: string; start: number; end: number }[],
  limit: number
): { rows: CompanyTiming[]; from: number; to: number } | undefined {
  const w = words.map((x) => norm(x.text));
  const rows: CompanyTiming[] = [];
  let from = 0;
  for (const card of cards.slice(0, MAX_ROWS)) {
    const forms = [card.name, ...(card.aliases ?? [])].map((f) => f.split(/\s+/).map(norm).filter(Boolean));
    let hit = -1;
    for (let k = from; k < w.length && hit < 0; k++)
      if (forms.some((f) => f.length && f.every((p, j) => w[k + j] === p))) hit = k;
    if (hit < 0) continue;
    from = hit + 1;
    const said = words[hit]!.start;
    const prev = rows.at(-1);
    rows.push({ card, said, at: r3(Math.max(said - 0.15, prev ? prev.at + ROW_GAP : 0)) });
  }
  // una fila que no tendría 1,5 s a la vista antes del límite (el cierre) no entra; sin ninguna, no hay panel
  const shown = rows.filter((r) => r.at <= limit - 1.5);
  const last = shown.at(-1);
  if (!last) return undefined;
  return { rows: shown, from: r3(Math.max(0, shown[0]!.at - 0.25)), to: r3(Math.min(limit, last.at + HOLD)) };
}
