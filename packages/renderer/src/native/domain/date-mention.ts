/**
 * Fechas DICHAS en el guion («el 3 de diciembre», «3 de diciembre de 2026»): se enseñan en un calendario con el día marcado.
 * Si no se dice el año, es el de la fecha de referencia (la de los datos o la de hoy) o, si eso cae en el futuro, el anterior:
 * una noticia habla de lo que ya pasó. Fechas imposibles («31 de febrero») no cuentan.
 */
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
const RX = new RegExp(
  `(?<![\\d.,])(\\d{1,2})\\s+de\\s+(${MONTHS.join("|")}|setiembre)(?:\\s+(?:de|del)\\s+(\\d{4}))?(?![\\d])`,
  "i"
);

/** Primera fecha dicha en el texto, en ISO (AAAA-MM-DD); undefined si no hay ninguna válida. `ref`: fecha de referencia (ISO). */
export function dateMention(text: string, ref: string): string | undefined {
  const m = RX.exec(text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""));
  if (!m) return undefined;
  const day = Number(m[1]);
  const month = m[2] === "setiembre" ? 8 : MONTHS.indexOf(m[2]!);
  const iso = (y: number) => `${y}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const valid = (y: number) => {
    const d = new Date(Date.UTC(y, month, day));
    return d.getUTCMonth() === month && d.getUTCDate() === day;
  };
  let year = m[3] ? Number(m[3]) : Number(ref.slice(0, 4));
  if (!m[3] && iso(year) > ref) year -= 1;
  return valid(year) ? iso(year) : undefined;
}
