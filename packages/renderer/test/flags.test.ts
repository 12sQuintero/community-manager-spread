import { describe, expect, it } from "vitest";
import { countryFlag, countryIso } from "../src/flags.js";

describe("banderas oficiales de los países (flag-icons)", () => {
  it("por nombre en español (con o sin tildes) o por código ISO; lo que no es un país, nada", () => {
    expect(countryIso("España")).toBe("es");
    expect(countryIso("Países Bajos")).toBe("nl");
    expect(countryIso("lu")).toBe("lu");
    expect(countryIso("Repsol")).toBeUndefined();
    expect(countryIso("XX")).toBeUndefined();
  });
  it("devuelve el SVG del paquete (no se redibuja a mano): Alemania en tres franjas, España con su escudo", () => {
    const de = countryFlag("Alemania")!;
    expect(de.startsWith("<svg")).toBe(true);
    expect(de).toMatch(/#fc0|#ffce00|#fd0/i); // la franja dorada
    expect(countryFlag("España")!.length).toBeGreaterThan(20_000); // lleva el escudo
    expect(countryFlag("Banco Sabadell")).toBeUndefined();
  });
});
