import { describe, expect, it } from "vitest";
import { chartSync, revealAt } from "../src/native/application/build/chart-sync.js";
import { figures } from "../src/native/domain/figures.js";

// serie SINTÉTICA con dos cierres conocidos: 18.807,2 (parecido a 18.810, pero NO es) y el último, 19.042,4
const points = [19000, 18950, 18807.2, 19300, 20028, 19500, 18636, 19200, 19042.4];

describe("gráfico al ritmo de la voz", () => {
  it("lee las cifras en formato español (miles con punto, decimales con coma, %) y no confunde años con cifras", () => {
    expect(figures("Salvar los 19.000: pierde un 2,18 por ciento, en 2026 cerró en 19.042 y 3,04 %")).toEqual([
      { raw: "19.000", value: 19000, pct: false },
      { raw: "2,18", value: 2.18, pct: true },
      { raw: "19.042", value: 19042, pct: false },
      { raw: "3,04", value: 3.04, pct: true }
    ]);
  });

  it("solo señala un cierre si ES la cifra dicha (redondeada como se dice); un parecido es un nivel, nunca otro día", () => {
    const sync = chartSync({ start: 2.4, end: 14 }, { points }, [
      { t: 0.1, text: "Salvar los 19.000 no es buena noticia" }, // bajo la portada: al entrar el gráfico
      { t: 6.5, text: "se hundió hasta los 18.810" },
      { t: 11, text: "cerrando en 19.042." }
    ]);
    expect(sync.marks).toEqual([
      { t: 3, kind: "point", value: 19000, idx: 0, label: "19.000" }, // ese cierre existe (el primero)
      { t: 6.5, kind: "level", value: 18810, label: "18.810" }, // 18.807,2 ≠ 18.810: nivel, no el punto de 18.807
      { t: 11, kind: "point", value: 19042.4, idx: 8, label: "19.042" }
    ]);
  });

  it("la línea se completa hasta el cierre que se nombra, cuando se nombra (como mínimo en 3 s); sin cifras, en los primeros segundos", () => {
    const sync = chartSync({ start: 2.4, end: 14 }, { points }, [{ t: 11, text: "cerrando en 19.042." }]);
    expect(sync.reveal).toEqual([
      { t: 2.8, upto: 0 },
      { t: 11, upto: 1 }
    ]);
    expect(revealAt(sync, 0.5)).toBeCloseTo(6.9, 5);
    const none = chartSync({ start: 2.4, end: 30 }, { points }, [{ t: 5, text: "La bolsa sufre." }]);
    expect(none.reveal.at(-1)).toEqual({ t: 10.8, upto: 1 }); // 8 s desde que empieza a dibujarse si la voz no nombra ningún cierre
    expect(none.marks).toEqual([]);
  });

  it("la cifra se señala al DECIRLA (con la hora de la palabra), no al empezar la frase", () => {
    const sync = chartSync(
      { start: 2.4, end: 14 },
      { points },
      [{ t: 6.5, text: "El viernes se hundió hasta los 18.810 y lo salvó", pos: 100 }],
      (raw, pos) => (raw === "18.810" && pos === 100 ? 7.9 : undefined)
    );
    expect(sync.marks[0]!.t).toBe(7.9);
  });
});
