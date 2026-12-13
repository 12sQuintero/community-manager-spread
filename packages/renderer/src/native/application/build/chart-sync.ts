/**
 * Gráfico AL RITMO DE LA VOZ: en lugar de dibujar la serie entera de golpe, la línea se va completando según la explicación y cada
 * cifra que se dice se señala donde de verdad está:
 *  - si ES un cierre de la serie (redondeado como lo dice la voz), ese punto pulsa al decirla y la línea llega hasta él;
 *  - si es un nivel dentro del rango del gráfico («salvar los 19.000», «se hundió hasta los 18.810»), se traza una línea de nivel
 *    rotulada con la cifra TAL COMO SE DICE;
 *  - lo que no está en el gráfico (otra escala, años, porcentajes) no se señala: nunca se apunta a un punto que no es.
 * Solo calcula tiempos y posiciones con los datos reales; el dibujo lo hace la escena «chart».
 */
import { r3 } from "../../domain/plan.js";
import type { ChartSeries } from "../../../scenes.js";
import type { ChartSync } from "../../domain/chart-reveal.js";
export { revealAt, type ChartSync } from "../../domain/chart-reveal.js";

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

/**
 * Dónde va una cifra dicha: el ÚLTIMO cierre que, redondeado como lo dice la voz, ES esa cifra (19.042,4 → «19.042» sí; 18.807,2 no
 * es «18.810»: un parecido no basta, señalaría otro día); si no, un nivel dentro del rango; si no, nada.
 */
function place(
  f: { raw: string; value: number },
  points: number[],
  lo: number,
  hi: number
): Omit<ChartSync["marks"][number], "t"> | undefined {
  const dec = f.raw.includes(",") ? f.raw.split(",")[1]!.length : 0;
  let idx = -1;
  points.forEach((p, k) => {
    if (Number(p.toFixed(dec)) === f.value) idx = k;
  });
  if (idx >= 0) return { kind: "point", value: points[idx]!, idx, label: f.raw };
  if (f.value >= lo && f.value <= hi) return { kind: "level", value: f.value, label: f.raw };
  return undefined;
}

/**
 * Sincroniza la escena de gráfico [start, end) con las cláusulas habladas (inicio de cada una y su texto). Las que suenan bajo la portada
 * (antes de que entre el gráfico) se señalan nada más entrar. Sin cifras que señalar, la línea se completa en los primeros segundos.
 */
export function chartSync(
  scene: { start: number; end: number },
  m: Pick<ChartSeries, "points">,
  spoken: { t: number; text: string; pos?: number }[],
  /** Instante en que se dice una cifra (su texto literal) a partir de la posición de su cláusula; sin él, el inicio de la cláusula. */
  wordAt?: (raw: string, pos: number) => number | undefined
): ChartSync {
  const { start, end } = scene;
  const n = m.points.length;
  const lo = Math.min(...m.points),
    hi = Math.max(...m.points);
  const marks: ChartSync["marks"] = [];
  for (const s of spoken) {
    if (s.t >= end - 0.5 || s.t < start - 4) continue;
    for (const f of figures(s.text)) {
      if (f.pct) continue;
      // al DECIR la cifra (no al empezar la frase); lo que suena bajo la portada, nada más entrar el gráfico
      const said = (s.pos !== undefined && wordAt?.(f.raw, s.pos)) || s.t;
      const t = r3(Math.max(start + 0.6, said));
      const mk = place(f, m.points, lo, hi);
      if (mk) marks.push({ t, ...mk });
    }
  }
  // revelado: de 0 al entrar hasta cada cierre nombrado, al ritmo de la voz; como mínimo 3 s y como mucho 12 s hasta el final
  const t0 = r3(start + 0.4);
  const reveal: ChartSync["reveal"] = [{ t: t0, upto: 0 }];
  for (const mk of marks.filter((x) => x.kind === "point").sort((a, b) => a.t - b.t)) {
    const upto = mk.idx! / Math.max(1, n - 1);
    const t = r3(Math.max(mk.t, reveal.at(-1)!.t + 0.6));
    if (upto > reveal.at(-1)!.upto && t - t0 <= 12) reveal.push({ t, upto });
  }
  if (reveal.at(-1)!.upto < 1) {
    const last = reveal.at(-1)!;
    const tEnd = r3(Math.min(end - 0.5, Math.max(last.t + 1.5, t0 + 3, Math.min(t0 + 8, (start + end) / 2))));
    reveal.push({ t: Math.max(tEnd, r3(last.t + 0.6)), upto: 1 });
  }
  // el primer tramo nunca dura menos de 3 s (si la cifra se dice al entrar, la línea no aparece de golpe)
  if (reveal[1] && reveal[1].t - t0 < 3) reveal[1] = { ...reveal[1], t: r3(t0 + 3) };
  for (let k = 2; k < reveal.length; k++)
    if (reveal[k]!.t <= reveal[k - 1]!.t) reveal[k] = { ...reveal[k]!, t: r3(reveal[k - 1]!.t + 0.6) };
  return { reveal, marks };
}
