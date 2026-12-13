import { describe, expect, it } from "vitest";
import { citedPct, companyMove, COMPANY_SITES, detectCompanies, INSTRUMENTS, moveLabel } from "../src/index.js";

const SCRIPT =
  "El Ibex pierde un 2,18 por ciento en la semana. Repsol se dejó un 4,21 por ciento y Banco Sabadell un 3,14. IAG voló por encima del resto: subió un 3,04. En 2026 la bolsa sigue.";

describe("panel de empresas: qué valores nombra el guion y qué variación enseñar", () => {
  it("detecta las acciones del catálogo en orden de mención (no el índice) y cada una tiene su web oficial", () => {
    const found = detectCompanies(SCRIPT).map((f) => f.i.id);
    expect(found).toEqual(["REP", "SAB", "IAG"]);
    for (const i of INSTRUMENTS.filter((x) => x.kind === "stock")) expect(COMPANY_SITES[i.id]).toMatch(/^https:\/\//);
  });

  it("lee la cifra que el guion da a cada empresa, sin quedarse con la de la siguiente ni con años", () => {
    const all = detectCompanies(SCRIPT).map((f) => f.i);
    expect(all.map((i) => citedPct(SCRIPT, i, all))).toEqual([4.21, 3.14, 3.04]);
    const rep = all[0]!;
    expect(citedPct("Repsol cerró la sesión de 2026 sin cambios.", rep, all)).toBeUndefined();
  });

  it("elige la variación que cuadra con el guion (día o semana); si ninguna cuadra, la del día y no vale", () => {
    // 6 cierres: semana 100 → 95,79 (−4,21 %), día 97 → 95,79 (−1,25 %)
    const closes = [100, 99, 98, 98.5, 97, 95.79];
    expect(companyMove(closes, 4.21)).toMatchObject({ period: "week", pct: -4.21, ok: true });
    expect(companyMove(closes, 1.25)).toMatchObject({ period: "day", pct: -1.25, ok: true });
    expect(companyMove(closes, 9)).toMatchObject({ period: "day", ok: false });
    expect(companyMove(closes)).toMatchObject({ period: "day", ok: true });
    expect(moveLabel({ pct: -4.21, period: "day", ok: true }, "2026-12-11")).toEqual({
      label: "▼ −4,21 %",
      note: "viernes 11 dic"
    });
    expect(moveLabel({ pct: 3.04, period: "week", ok: true }, "2026-12-11")).toEqual({
      label: "▲ +3,04 %",
      note: "semana al 11 dic"
    });
  });
});
