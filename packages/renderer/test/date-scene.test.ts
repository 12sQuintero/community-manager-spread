import { describe, expect, it } from "vitest";
import { dateMention } from "../src/native/domain/date-mention.js";
import { buildNativePlan } from "../src/index.js";
import type { N } from "../src/native/domain/plan.js";

const all = (n: N, out: N[] = []): N[] => {
  out.push(n);
  for (const k of n.kids ?? []) all(k, out);
  return out;
};

describe("fecha dicha → calendario con el día marcado", () => {
  it("lee «3 de diciembre» (con o sin año); sin año, el de referencia o el anterior si caería en el futuro", () => {
    expect(dateMention("Según la fuente, el 3 de diciembre la causa estaba fuera", "2026-12-11")).toBe("2026-12-03");
    expect(dateMention("El 20 de diciembre pasó algo", "2026-12-11")).toBe("2025-12-20"); // aún no ha llegado: fue el año pasado
    expect(dateMention("El 1 de setiembre de 2024 subió", "2026-12-11")).toBe("2024-09-01");
    expect(dateMention("El 31 de febrero no existe", "2026-12-11")).toBeUndefined();
    expect(dateMention("Subió un 3 por ciento de golpe", "2026-12-11")).toBeUndefined();
  });

  it("en un vídeo de bolsa, la frase de contexto con fecha lleva la hoja del mes con ese día marcado (sello + latido)", () => {
    const script =
      "El peso pierde un 12 por ciento. Dicen los analistas que el 3 de diciembre la causa estaba casi toda fuera de Argentina y nadie lo esperaba. El peso cerró en 1.628.";
    const words = script.split(" ");
    const cues = words.map((text, k) => ({ text, start: k * 0.4, end: k * 0.4 + 0.3 }));
    const points = Array.from({ length: 30 }, (_, k) => 1438 + k * 6.55);
    points[29] = 1628;
    const { plan, result } = buildNativePlan({
      template: "news-vertical",
      projectDir: "/tmp/x",
      title: "El peso pierde un 12 %",
      script,
      audioPath: "/tmp/a.mp3",
      audioDurationSec: words.length * 0.4 + 0.5,
      category: "economy",
      cues,
      sting: false,
      viral: { hook: false },
      market: {
        ticker: "USD/ARS",
        name: "Dólar en pesos",
        currency: "ARS",
        source: "Yahoo Finance",
        points,
        dates: points.map((_, k) => `2026-11-${String(k + 1).padStart(2, "0")}`),
        first: 1438,
        last: 1628,
        changePct: 13.2,
        high: 1628,
        low: 1438,
        asOf: "2026-12-11"
      }
    });
    expect((result as unknown as { sceneLayouts: string[] }).sceneLayouts).toContain("date");
    const texts = all(plan.root).map((n) => n.st?.text);
    expect(texts).toContain("DICIEMBRE DE 2026");
    const three = all(plan.root).find((n) => n.st?.text === "3" && n.st?.fw === 900)!;
    expect(three).toBeDefined(); // el día marcado, en negrita
    expect(all(plan.root).some((n) => n.k === "rect" && n.tw?.some((t) => t.p === "s" && t.f === 3 && t.t === 1))).toBe(
      true
    ); // el sello cae
    expect(texts.filter((t) => t === "31")).toHaveLength(1); // el mes entero
  });

  it("fuente citada y moneda en el contexto: publicación con el nombre literal y moneda con su símbolo", () => {
    const script =
      "El peso pierde un 12 por ciento. Según The Rio Times, la causa estaba casi toda fuera de Argentina y nadie lo esperaba. Un dólar más fuerte resta atractivo a los mercados emergentes este año. El peso cerró en 1.628.";
    const words = script.split(" ");
    const cues = words.map((text, k) => ({ text, start: k * 0.4, end: k * 0.4 + 0.3 }));
    const points = Array.from({ length: 30 }, (_, k) => 1438 + k * 6.55);
    points[29] = 1628;
    const { plan, result } = buildNativePlan({
      template: "news-vertical",
      projectDir: "/tmp/x",
      title: "El peso pierde un 12 %",
      script,
      audioPath: "/tmp/a.mp3",
      audioDurationSec: words.length * 0.4 + 0.5,
      category: "economy",
      cues,
      sting: false,
      viral: { hook: false },
      market: {
        ticker: "USD/ARS",
        name: "Dólar en pesos",
        currency: "ARS",
        source: "Yahoo Finance",
        points,
        dates: points.map((_, k) => `2026-11-${String(k + 1).padStart(2, "0")}`),
        first: 1438,
        last: 1628,
        changePct: 13.2,
        high: 1628,
        low: 1438,
        asOf: "2026-12-11"
      }
    });
    const layouts = (result as unknown as { sceneLayouts: string[] }).sceneLayouts;
    expect(layouts).toEqual(expect.arrayContaining(["source", "money"]));
    const texts = all(plan.root).map((n) => n.st?.text);
    expect(texts).toContain("The Rio Times"); // la cabecera del periódico, literal
    expect(texts.filter((t) => t === "$").length).toBeGreaterThanOrEqual(10); // la moneda y sus billetes
  });
});
