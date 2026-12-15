import { describe, expect, it } from "vitest";
import { ensureDataScenes } from "../src/index.js";
import type { SceneSpec } from "@cms/icons";

const script =
  "¿Cuáles son hoy las criptomonedas más grandes? Se miden por capitalización: lo que valen todas sus monedas juntas. Primero, bitcoin, con unos 905.000 millones de dólares. Segundo, tether, con unos 172.000 millones. Tercero, ether, con unos 170.000 millones. Les siguen USDC y solana. Pero ojo: casi todas caen con fuerza. Ether, más de un 50 % en un año. La gran excepción es hyperliquid, que en un año ha más que duplicado su precio. Ser de las más grandes no significa ser segura.";
const hero = (anchor: string, icon: string) => ({ layout: "hero", anchor, icons: [icon] }) as SceneSpec;
const plan = [
  hero("¿Cuáles son hoy las", "currency-btc"),
  hero("Se miden por capitalización", "bar-chart"),
  hero("Les siguen USDC y", "coins"),
  hero("Pero ojo: casi todas", "trend-down"),
  hero("Ether, más de un", "arrow-down"),
  hero("La gran excepción es", "rocket"),
  hero("Ser de las más", "warning")
];
const points = [
  { value: 905000, unit: "millones", label: "Bitcoin", excerpt: "bitcoin, con unos 905.000 millones" },
  { value: 172000, unit: "millones", label: "Tether", excerpt: "tether, con unos 172.000 millones" },
  { value: 170000, unit: "millones", label: "Ether", excerpt: "ether, con unos 170.000 millones" }
];

describe("ensureDataScenes", () => {
  it("con más de 8 escenas quita las ilustraciones que menos guion cubren, no las del final del plan", () => {
    const out = ensureDataScenes(plan, points, script);
    expect(out).toHaveLength(8);
    expect(out.filter((s) => s.layout === "stat")).toHaveLength(3);
    const icons = out.flatMap((s) => s.icons ?? []);
    expect(icons).toContain("rocket");
    expect(icons).toContain("warning");
    expect(out.at(-1)?.icons).toEqual(["warning"]);
  });
  it("dos cifras de una frase con unidades distintas no se comparan; las comparables llevan separador de miles", () => {
    const nft =
      "Un CryptoPunk cuesta hoy unos 28 ethers, casi 39.000 dólares. Un fondo tenía 12.000 dólares y otro 15.000 dólares.";
    const out = ensureDataScenes(
      [],
      [
        { value: 28, unit: "ethers", label: "CryptoPunk", excerpt: "28 ethers" },
        { value: 39000, unit: "dólares", label: "En dólares", excerpt: "39.000 dólares" },
        { value: 12000, unit: "dólares", label: "Uno", excerpt: "12.000 dólares" },
        { value: 15000, unit: "dólares", label: "Otro", excerpt: "15.000 dólares" }
      ],
      nft
    );
    expect(out.map((s) => s.layout)).toEqual(["stat", "stat", "compare"]);
    expect(out[2]?.items?.map((x) => x.value)).toEqual(["12.000", "15.000"]);
  });
});
