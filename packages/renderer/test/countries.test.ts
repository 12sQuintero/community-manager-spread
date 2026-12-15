import { createRequire } from "node:module";
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildNativePlan, countryArtIndex, countryArtPath, mentionedCountries } from "../src/index.js";
import { countryFlag, countryIso } from "../src/flags.js";
import { photoSlots } from "../src/native/domain/photo-slots.js";
import type { N } from "../src/native/domain/plan.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, "../assets/countries");
const { COUNTRIES } = createRequire(import.meta.url)(path.resolve(here, "../../../scripts/countries/scenes.cjs")) as {
  COUNTRIES: { iso: string; pais: string }[];
};

describe("ilustraciones de país", () => {
  const index = countryArtIndex();
  it("una por país, ordenadas por código ISO, cada una con su fichero y su bandera oficial", () => {
    expect(index.length).toBeGreaterThanOrEqual(25);
    expect(index.map((c) => c.iso)).toEqual([...new Set(index.map((c) => c.iso))].sort());
    for (const c of index) {
      expect(statSync(countryArtPath(c.iso)!).size, c.iso).toBeGreaterThan(15_000);
      expect(countryFlag(c.iso), c.iso).toContain("<svg");
      expect(countryIso(c.pais), c.pais).toBe(c.iso); // el nombre del país es el que el proyecto ya reconoce
      expect(c.ciudad.length && c.motivo.length).toBeTruthy();
    }
  });
  it("el índice y los ficheros coinciden con las escenas del generador (ni sobran ni faltan)", () => {
    const isos = COUNTRIES.map((c) => c.iso).sort();
    expect(index.map((c) => c.iso)).toEqual(isos);
    expect(
      readdirSync(dir)
        .filter((f) => f.endsWith(".jpg"))
        .map((f) => f.slice(0, -4))
        .sort()
    ).toEqual(isos);
    expect(existsSync(path.join(dir, "index.json"))).toBe(true);
    expect(countryArtPath("zz")).toBeUndefined();
  });
  it("detecta los países nombrados por orden de mención, con tildes, alias y palabra completa", () => {
    const m = mentionedCountries("En Japón sube la bolsa; México y EE. UU. negocian. Luego, otra vez México.");
    expect(m.map((x) => x.iso)).toEqual(["jp", "mx", "us"]);
    expect(m.map((x) => x.mention)).toEqual(["Japón", "México", "EE. UU."]);
    expect(mentionedCountries("La piloto corre en Indiana y come chilena.")).toEqual([]);
    expect(mentionedCountries("Holanda y los Países Bajos son lo mismo").map((x) => x.iso)).toEqual(["nl"]);
    expect(mentionedCountries("Sin ningún país aquí.")).toEqual([]);
  });
});

describe("turnos de las fotos de fondo", () => {
  it("sin menciones: partes iguales y por orden, como siempre", () => {
    expect(photoSlots(3, 30)).toEqual([
      { index: 0, start: 0, dur: 10.6 },
      { index: 1, start: 10, dur: 10.6 },
      { index: 2, start: 20, dur: 10 }
    ]);
    expect(photoSlots(0, 30)).toEqual([]);
  });
  it("una foto con mención entra un instante antes de que se diga; siempre hay foto desde el segundo 0", () => {
    const s = photoSlots(2, 40, [undefined, 25]);
    expect(s.map((x) => [x.index, x.start])).toEqual([
      [0, 0],
      [1, 24.6]
    ]);
    // la única foto, nombrada tarde, se ve desde el principio
    expect(photoSlots(1, 40, [30])).toEqual([{ index: 0, start: 0, dur: 40 }]);
    // dos menciones seguidas: la segunda espera un mínimo
    const close = photoSlots(2, 40, [10, 10.5]);
    expect(close[1]!.start - close[0]!.start).toBeGreaterThanOrEqual(2.5);
  });
  it("en la clase la ilustración va tenue y el fondo tranquilo de la clase se sigue viendo", () => {
    const all = (n: N): N[] => [n, ...(n.kids ?? []).flatMap(all)];
    const input = {
      template: "news-vertical" as const,
      projectDir: "/tmp/x",
      title: "Qué es una vela japonesa",
      audioPath: "/tmp/a.mp3",
      audioDurationSec: 20,
      script:
        "Las velas japonesas nacieron en Japón para seguir el precio del arroz. Cada vela resume un día de mercado.",
      cues: [],
      language: "es",
      sourceLabel: "",
      tutorial: true,
      images: [{ path: "/tmp/jp.jpg", mention: "Japón" }]
    };
    const { plan } = buildNativePlan(input);
    const photo = all(plan.root).find(
      (n) => n.k === "group" && n.kids?.some((k) => k.k === "img" && k.st?.path === "/tmp/jp.jpg")
    )!;
    expect(photo.tw!.find((t) => t.p === "op")!.t).toBeLessThan(0.5);
    expect(plan.root.kids![0]!.vis).toBeUndefined(); // el fondo animado no se corta como con una foto opaca
    // fuera de la clase, la misma foto va opaca
    const news = buildNativePlan({ ...input, tutorial: undefined }).plan;
    const opaque = all(news.root).find(
      (n) => n.k === "group" && n.kids?.some((k) => k.k === "img" && k.st?.path === "/tmp/jp.jpg")
    )!;
    expect(opaque.tw!.find((t) => t.p === "op")!.t).toBe(1);
  });
  it("el plan nativo enseña la ilustración cuando la voz nombra el país", () => {
    const all = (n: N): N[] => [n, ...(n.kids ?? []).flatMap(all)];
    const { plan } = buildNativePlan({
      template: "news-vertical",
      projectDir: "/tmp/x",
      title: "Dos economías",
      audioPath: "/tmp/a.mp3",
      audioDurationSec: 30,
      script:
        "Hoy comparamos dos economías muy distintas con datos oficiales y sin prisa ninguna. La primera crece poco a poco desde hace años. La segunda, la de Japón, lleva décadas casi parada.",
      cues: [],
      language: "es",
      sourceLabel: "example.com",
      images: [{ path: "/tmp/a.jpg" }, { path: "/tmp/jp.jpg", mention: "Japón" }]
    });
    const photo = (p: string) =>
      all(plan.root).find((n) => n.k === "group" && n.kids?.some((k) => k.k === "img" && k.st?.path === p))!;
    expect(photo("/tmp/a.jpg").vis![0]).toBe(0);
    // por turno entraría en el segundo 15; con la mención, cuando se dice «Japón» (hacia el final del guion)
    expect(photo("/tmp/jp.jpg").vis![0]).toBeGreaterThan(19);
  });
});
