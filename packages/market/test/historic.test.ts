import { describe, expect, it } from "vitest";
import {
  fetchHistoricChart,
  historicInstrument,
  historicWindow,
  resolveHistoricChart,
  thinSeries
} from "../src/index.js";

const now = new Date("2026-12-14T10:00:00Z");
const day = (k: number) => new Date(Date.UTC(1995, 0, 2) + k * 86_400_000).toISOString().slice(0, 10);
/** Yahoo simulado: una sesión por día laborable desde el 2/1/1995, subiendo un punto al día. */
const yahoo = (async (url: string) => {
  const u = new URL(url);
  const from = Number(u.searchParams.get("period1")),
    to = Number(u.searchParams.get("period2"));
  const ts: number[] = [],
    close: number[] = [];
  for (let k = 0; k < 400; k++) {
    const t = Date.parse(`${day(k)}T00:00:00Z`) / 1000;
    if (new Date(t * 1000).getUTCDay() % 6 === 0 || t < from || t > to) continue;
    ts.push(t);
    close.push(19000 + k);
  }
  return new Response(
    JSON.stringify({
      chart: { result: [{ meta: { currency: "JPY" }, timestamp: ts, indicators: { quote: [{ close }] } }] }
    })
  );
}) as never;

describe("series históricas: la ventana de fechas de la que habla el texto", () => {
  it("con días concretos: de 20 días antes del primero a 10 después del último, y esos días se conservan", () => {
    const w = historicWindow(
      "Un banco fundado en 1762. El 17 de enero de 1995 tembló Kobe. El 23 de enero bajó. El 27 de febrero cerró en 16.809.",
      now
    );
    expect(w).toEqual({
      from: "1994-12-28",
      to: "1995-03-09",
      interval: "1d",
      keep: ["1995-01-17", "1995-01-23", "1995-02-27"]
    });
  });
  it("con solo años: esos años enteros; con más de 12 años, cierres semanales", () => {
    expect(historicWindow("Entre 2007 y 2013 Nokia lo perdió todo.", now)).toMatchObject({
      from: "2007-01-01",
      to: "2013-12-31",
      interval: "1d",
      keep: []
    });
    expect(historicWindow("De 1990 a 2010 la bolsa de Japón no levantó cabeza.", now)?.interval).toBe("1wk");
  });
  it("la actualidad no es historia: sin fechas, o todo de los dos últimos años, no hay ventana", () => {
    expect(historicWindow("El Ibex cae un 2 % hoy.", now)).toBeUndefined();
    expect(historicWindow("El 14 de diciembre de 2026 cayó, tras subir en 2025.", now)).toBeUndefined();
    // un año seguido de punto o un porcentaje no se confunden
    expect(historicWindow("Pasó en 1995. Fin.", now)?.from).toBe("1995-01-01");
    expect(historicWindow("Subió un 2000 % desde entonces.", now)).toBeUndefined();
  });
  it("al aligerar se conservan el máximo, el mínimo y los días nombrados (o su sesión siguiente)", () => {
    const dates = Array.from({ length: 1000 }, (_, k) =>
      new Date(Date.UTC(2000, 0, 3) + k * 86_400_000).toISOString().slice(0, 10)
    );
    const closes = dates.map((_, k) => (k === 437 ? 999 : k === 611 ? 1 : 100 + (k % 7)));
    const t = thinSeries(dates, closes, [dates[500]!, "1999-01-01"]);
    expect(t.dates.length).toBeLessThanOrEqual(210);
    expect(t.closes).toContain(999);
    expect(t.closes).toContain(1);
    expect(t.kept).toEqual([dates[500]]);
    expect(t.dates).toContain(dates[500]);
  });
});

describe("series históricas: instrumento y descarga", () => {
  it("un índice mundial se pide con su símbolo real, no con el fondo que lo sustituye en el catálogo", async () => {
    expect(await historicInstrument("", "El Nasdaq marcó su máximo.", { lookupCompanies: false })).toMatchObject({
      symbol: "^IXIC",
      name: "Nasdaq Composite",
      kind: "index"
    });
    expect(
      await historicInstrument("", "El Nikkei estaba en 19.241 puntos.", { lookupCompanies: false })
    ).toMatchObject({
      symbol: "^N225"
    });
    expect(await historicInstrument("", "Una historia sin valores.", { lookupCompanies: false })).toBeUndefined();
  });
  it("descarga el periodo pedido y conserva los días nombrados; fuera de la ventana no hay nada", async () => {
    const i = (await historicInstrument("", "El Nikkei", { lookupCompanies: false }))!;
    const c = await fetchHistoricChart(
      i,
      { from: "1995-01-02", to: "1995-03-09", interval: "1d", keep: ["1995-01-17", "1995-02-25"] },
      { fetch: yahoo }
    );
    expect(c).toMatchObject({ name: "Nikkei 225", currency: "JPY", source: "Yahoo Finance", asOf: "1995-03-09" });
    expect(c.dates[0]).toBe("1995-01-02");
    // el 25 de febrero de 1995 fue sábado: vale la sesión siguiente
    expect(c.kept).toEqual(["1995-01-17", "1995-02-27"]);
    await expect(
      fetchHistoricChart(i, { from: "1980-01-01", to: "1980-03-01", interval: "1d", keep: [] }, { fetch: yahoo })
    ).rejects.toThrow(/sin datos/);
  });
  it("texto histórico → serie; texto de actualidad → nada (lo resuelve el flujo normal)", async () => {
    const o = { fetch: yahoo, lookupCompanies: false, now: () => now };
    const c = await resolveHistoricChart(
      "",
      "El 17 de enero de 1995 el Nikkei estaba en 19.241. El 27 de febrero cerró en 16.809.",
      o
    );
    expect(c?.kept).toEqual(["1995-01-17", "1995-02-27"]);
    expect(await resolveHistoricChart("", "El Nikkei cae hoy un 2 %.", o)).toBeUndefined();
  });
});
