import { describe, expect, it } from "vitest";
import { withUnit } from "../src/native/domain/plan.js";

describe("withUnit (cifra + unidad en las tarjetas)", () => {
  it("los símbolos van pegados y las palabras con espacio", () => {
    expect(withUnit("27,8", "%")).toBe("27,8%");
    expect(withUnit("12", "€")).toBe("12€");
    expect(withUnit("3", "M€")).toBe("3M€");
    expect(withUnit("172.000", "millones")).toBe("172.000 millones");
    expect(withUnit("905.000", "millones de dólares")).toBe("905.000 millones de dólares");
    expect(withUnit("7")).toBe("7");
  });
});
