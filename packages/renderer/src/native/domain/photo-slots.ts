/** Cuándo entra y cuánto dura cada foto de fondo. Sin E/S. */

export interface PhotoSlot {
  /** Índice de la foto en la lista original. */
  index: number;
  start: number;
  dur: number;
}

/** Solape entre una foto y la siguiente (el fundido de entrada). */
const OVERLAP = 0.6;
/** Una foto se ve al menos este tiempo antes de que entre la siguiente. */
const MIN_GAP = 2.5;
/** La foto ligada a una mención entra un instante antes de que se diga. */
const LEAD = 0.4;

/**
 * Reparte `duration` entre las fotos. Por defecto, a partes iguales y por orden. Una foto con instante propio (`at[k]`, el segundo en que la
 * voz nombra lo que ilustra) entra ahí; las demás conservan su turno. Siempre hay una foto desde el segundo 0 y dos fotos no entran con
 * menos de `MIN_GAP` de diferencia (la segunda se retrasa).
 */
export function photoSlots(count: number, duration: number, at: (number | undefined)[] = []): PhotoSlot[] {
  if (count <= 0 || duration <= 0) return [];
  const even = duration / count;
  const order = Array.from({ length: count }, (_, index) => {
    const t = at[index];
    return { index, start: t === undefined ? index * even : Math.max(0, Math.min(t - LEAD, duration - MIN_GAP)) };
  }).sort((a, b) => a.start - b.start || a.index - b.index);
  order[0]!.start = 0;
  for (let k = 1; k < order.length; k++) order[k]!.start = Math.max(order[k]!.start, order[k - 1]!.start + MIN_GAP);
  return order
    .filter((s) => s.start < duration)
    .map((s, k, all) => {
      const next = all[k + 1];
      return { index: s.index, start: s.start, dur: next ? next.start - s.start + OVERLAP : duration - s.start };
    });
}
