import { describe, expect, it } from "vitest";
import { buildNativePlan } from "../src/index.js";
import type { N } from "../src/native/domain/plan.js";
import { companyTimes, HOLD, ROW_GAP } from "../src/native/application/build/companies.js";
import type { CompanyCard } from "../src/project.js";

const words = (s: string, t0 = 0, step = 0.3) =>
  s.split(" ").map((text, k) => ({ text, start: t0 + k * step, end: t0 + k * step + 0.25 }));
const card = (name: string, label: string, o: Partial<CompanyCard> = {}): CompanyCard => ({
  name,
  label,
  points: [10, 11, 9, 12, 11.5],
  ...o
});
const all = (n: N, out: N[] = []) => {
  out.push(n);
  for (const k of n.kids ?? []) all(k, out);
  return out;
};

describe("panel de empresas: logotipo + gráfico cuando la voz nombra cada una", () => {
  const voice = words(
    "El Ibex cae. Repsol se dejó un 4,21 por ciento y Banco Sabadell un 3,14. IAG voló por encima del resto: subió un 3,04. Te leo en comentarios y hasta mañana con más bolsa"
  );
  const cards = [
    card("Repsol", "▼ −4,21 %"),
    card("Banco Sabadell", "▼ −3,14 %", { aliases: ["Sabadell"] }),
    card("IAG", "▲ +3,04 %"),
    card("Telefónica", "▲ +1 %")
  ];

  it("cada fila entra al nombrarla (nombres de varias palabras), con un mínimo entre filas; la no nombrada no sale", () => {
    const p = companyTimes(cards, voice, 60)!;
    expect(p.rows.map((r) => r.card.name)).toEqual(["Repsol", "Banco Sabadell", "IAG"]);
    expect(p.rows[0]!.said).toBeCloseTo(0.9, 5); // «Repsol» es la 4.ª palabra
    // «Banco Sabadell» llega a 1,2 s de Repsol: espera a cumplir su hueco para que Repsol se lea
    expect(p.rows[1]!.at - p.rows[0]!.at).toBeGreaterThanOrEqual(ROW_GAP - 1e-9);
    expect(p.to).toBeCloseTo(p.rows.at(-1)!.at + HOLD, 3); // el panel completo aguanta tras la última
    expect(p.from).toBeLessThan(p.rows[0]!.at);
  });

  it("no pisa el cierre: si no da tiempo a leer la última fila, se queda fuera (y sin ninguna, no hay panel)", () => {
    const p = companyTimes(cards, voice, 5)!;
    expect(p.to).toBe(5);
    expect(p.rows.every((r) => r.at <= 5 - 1.5)).toBe(true);
    expect(companyTimes(cards, voice, 1.5)).toBeUndefined();
    expect(companyTimes([card("Inditex", "▲ +1 %")], voice, 60)).toBeUndefined();
  });

  it("en el plan: panel que tapa la escena mientras dura, filas que se acumulan (la anterior se atenúa, no se va) y crédito del logotipo", () => {
    const script = voice.map((w) => w.text).join(" ");
    const logo = {
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 10"><path d="M0 0h40v10H0z"/></svg>',
      aspect: 4,
      source: "repsol.com"
    };
    const { plan } = buildNativePlan({
      template: "news-vertical",
      projectDir: "/tmp/x",
      title: "El Ibex cae",
      script,
      audioPath: "/tmp/a.mp3",
      audioDurationSec: 12,
      category: "economy",
      cues: voice,
      sting: false,
      companies: [{ ...cards[0]!, logo, source: "Yahoo Finance" }, cards[1]!, cards[2]!]
    });
    const panel = plan.root.kids!.find((n) =>
      n.kids?.some((k) => k.k === "group" && all(k).some((x) => x.st?.text === "Repsol"))
    )!;
    expect(panel.vis).toBeDefined();
    // sin fondo propio: el panel no cambia el fondo del vídeo; las escenas de debajo (el gráfico) se apartan mientras dura
    expect(panel.kids!.some((k) => k.k === "rect" && k.w === plan.width)).toBe(false);
    const stage = plan.root.kids!.find((n) => n.tw?.some((t) => t.p === "op" && t.t === 0 && t.at === panel.vis![0]));
    expect(stage).toBeDefined();
    const rows = panel.kids!.filter((k) => k.k === "group");
    expect(rows).toHaveLength(3);
    // escalonadas: entran alternando por la izquierda y por la derecha
    const fromX = rows.map((r) => r.tw!.find((t) => t.p === "x")!.f!);
    expect(fromX[0]).toBeLessThan(0);
    expect(fromX[1]).toBeGreaterThan(0);
    expect(fromX[2]).toBeLessThan(0);
    // ninguna fila llega a opacidad 0 después de entrar
    for (const r of rows) expect(r.tw!.filter((t) => t.p === "op").every((t, k) => k === 0 || t.t > 0.5)).toBe(true);
    const texts = all(panel).map((n) => n.st?.text);
    expect(texts).toEqual(
      expect.arrayContaining(["Logotipo: repsol.com", "BS", "IAG", "Datos: Yahoo Finance", "▲ +3,04 %"])
    );
    expect(all(rows[2]!).some((n) => String(n.st?.svg).includes("#34d399"))).toBe(true); // subida en verde
  });
});
