import { describe, expect, it } from "vitest";
import { analyticReview, esNumber } from "../src/index.js";

const nikkei = {
  name: "Nikkei 225",
  dates: ["1995-01-13", "1995-01-17", "1995-01-20", "1995-01-23", "1995-02-27"],
  closes: [19331.17, 19241.32, 18840.22, 17785.49, 16808.7]
};

describe("autocorrección analítica del guion", () => {
  it("formatea como se dice en español", () => {
    expect(esNumber(19241.32, 0)).toBe("19.241");
    expect(esNumber(39.72, 2)).toBe("39,72");
    expect(esNumber(12000, 0)).toBe("12.000");
  });
  it("un cierre con fecha que no coincide con la serie se corrige; el que coincide (redondeado) se deja", () => {
    const ok = "El 17 de enero de 1995 el Nikkei estaba en 19.241 puntos. El 23 de enero ya había bajado a 17.785.";
    expect(analyticReview(ok, { series: nikkei })).toMatchObject({ script: ok, fixes: [] });
    const bad = "El 17 de enero de 1995 el Nikkei estaba en 19.300 puntos. El 27 de febrero cerró en 16.900.";
    const r = analyticReview(bad, { series: nikkei });
    expect(r.script).toBe(
      "El 17 de enero de 1995 el Nikkei estaba en 19.241 puntos. El 27 de febrero cerró en 16.809."
    );
    expect(r.fixes.map((f) => [f.kind, f.before, f.after])).toEqual([
      ["serie", "19.300", "19.241"],
      ["serie", "16.900", "16.809"]
    ]);
  });
  it("otra magnitud en la misma frase (el precio de otra cosa) no se toca", () => {
    const t = "El 17 de enero de 1995 la empresa debutó a 28 dólares.";
    expect(analyticReview(t, { series: nikkei }).script).toBe(t);
  });
  it("el porcentaje entre dos cierres dichos sale de dividirlos: se corrige si está mal y se respeta si cuadra", () => {
    const base = "El 17 de enero de 1995 el Nikkei estaba en 19.241. El 27 de febrero cerró en 16.809:";
    expect(analyticReview(`${base} un 12,6 por ciento menos.`, { series: nikkei }).fixes).toEqual([]);
    const r = analyticReview(`${base} un 15 por ciento menos.`, { series: nikkei });
    expect(r.script).toContain("un 13 por ciento menos");
    expect(r.fixes[0]).toMatchObject({ kind: "porcentaje", before: "15", after: "13" });
    // demasiado lejos para saber a qué se refería: solo aviso
    const far = analyticReview(`${base} un 60 por ciento menos.`, { series: nikkei });
    expect(far.fixes).toEqual([]);
    expect(far.warnings[0]).toMatch(/no sale de las cifras del guion/);
  });
  it("«un millón de veces» con las dos magnitudes en el guion se sustituye por su cociente", () => {
    const t =
      "Rusia reclama 1,2 trillones de dólares. La economía mundial ronda los 100 billones de dólares: la multa es un millón de veces mayor.";
    const r = analyticReview(t);
    expect(r.script).toContain("la multa es unas 12.000 veces mayor");
    expect(r.fixes[0]).toMatchObject({ kind: "veces", after: "unas 12.000 veces" });
    // si la cuenta cuadra (redondeada), no se toca
    const ok = t.replace("un millón de veces", "unas 12.000 veces");
    expect(analyticReview(ok).fixes).toEqual([]);
    // sin dos magnitudes en la misma moneda no hay con qué comprobarlo
    expect(analyticReview("Es mil veces mayor que 3 millones de euros.").fixes).toEqual([]);
  });
});
