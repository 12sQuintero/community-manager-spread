import { describe, expect, it } from "vitest";
import { currencyMention, sourceMention } from "../src/native/domain/context-mention.js";
import { SCENE_LAYOUTS } from "../src/native/composition/layouts/index.js";

describe("menciones con escena propia: fuente citada y moneda", () => {
  it("la fuente citada, con su nombre literal: periódico si es prensa; si no, informe; sin nombre propio, nada", () => {
    expect(sourceMention("¿Por qué baja? Según The Rio Times,")).toEqual({ name: "The Rio Times", kind: "press" });
    expect(sourceMention("Según Reuters, el BCE sube tipos")).toEqual({ name: "Reuters", kind: "press" });
    expect(sourceMention("Según el análisis de XTB, la Reserva Federal")).toEqual({ name: "XTB", kind: "report" });
    expect(sourceMention("de acuerdo con el Banco de España.")).toEqual({ name: "Banco de España", kind: "report" });
    expect(sourceMention("según fuentes del sector")).toBeUndefined();
    expect(sourceMention("La bolsa sube.")).toBeUndefined();
  });
  it("la primera moneda nombrada, con su símbolo", () => {
    expect(currencyMention("un dólar más fuerte y el euro")).toBe("$");
    expect(currencyMention("el euro frente al dólar")).toBe("€");
    expect(currencyMention("cómo fluctúa el bolívar")).toBe("Bs");
    expect(currencyMention("la libra esterlina")).toBe("£");
    expect(currencyMention("los mercados emergentes")).toBeUndefined();
  });
  it("las escenas «source» y «money» están registradas", () => {
    expect(SCENE_LAYOUTS.source).toBeTypeOf("function");
    expect(SCENE_LAYOUTS.money).toBeTypeOf("function");
  });
});
