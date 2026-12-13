import { describe, expect, it } from "vitest";
import { shareLine } from "../src/render/plan-input.js";

describe("cierre para compartir del guion → tarjeta final", () => {
  it("coge literal la frase «Envíaselo a quien…»; sin ella (o si es larguísima), nada", () => {
    expect(
      shareLine("El peso cae. Envíaselo a quien tenga ahorros en pesos. Esto es información, no asesoramiento.")
    ).toBe("Envíaselo a quien tenga ahorros en pesos.");
    expect(shareLine("Compártelo con tu cuñado. Fin.")).toBe("Compártelo con tu cuñado.");
    expect(shareLine("El peso cae. Fin.")).toBeUndefined();
    expect(shareLine(`Envíaselo a ${"alguien ".repeat(20)}.`)).toBeUndefined();
  });
});
