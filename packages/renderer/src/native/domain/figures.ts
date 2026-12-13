/** Cifras DICHAS en un texto: la base para saber qué número del guion es del gráfico y dónde señalarlo. */

/** Cifras de un texto en formato español («19.000», «2,18», «18.810», «3,04 %»): valor, texto literal y si es un porcentaje. */
export function figures(text: string): { raw: string; value: number; pct: boolean }[] {
  const out: { raw: string; value: number; pct: boolean }[] = [];
  for (const m of text.matchAll(/(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(?![\d])(\s*(?:%|por\s*ciento))?/g)) {
    const int = m[1]!.replace(/\./g, "");
    const raw = m[2] ? `${m[1]},${m[2]}` : m[1]!;
    const value = Number(`${int}${m[2] ? `.${m[2]}` : ""}`);
    // años sueltos (1900-2100 sin separador ni decimales): no son cifras del gráfico
    if (!m[2] && !m[1]!.includes(".") && value >= 1900 && value <= 2100) continue;
    if (Number.isFinite(value)) out.push({ raw, value, pct: !!m[3] });
  }
  return out;
}
