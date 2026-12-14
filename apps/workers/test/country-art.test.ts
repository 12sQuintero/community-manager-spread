import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { prepareVisuals, type VisualsTaskInput } from "../src/render/tasks/visuals.js";

const config = (over: Record<string, string> = {}) =>
  loadConfig({
    APP_ENV: "test",
    API_KEY: "k".repeat(32),
    DATABASE_URL: "x",
    REDIS_URL: "y",
    DATA_ROOT: "/tmp/cms-country",
    ...over
  });

function input(over: Partial<VisualsTaskInput>): VisualsTaskInput & { searched: number } {
  const dir = mkdtempSync(path.join(os.tmpdir(), "country-art-"));
  const o = {
    id: "v1",
    a: { imagesMode: "none", imageQueries: [], pinnedImages: [] } as unknown as VisualsTaskInput["a"],
    config: config(),
    log: { warn: () => undefined },
    root: dir,
    imageDir: dir,
    bgDir: dir,
    dossierWanted: false,
    tutorial: undefined,
    searched: 0,
    fetchImages: async () => {
      o.searched++;
      return [];
    },
    ...over
  } as unknown as VisualsTaskInput & { searched: number };
  return o;
}

describe("ilustraciones de país como fondo", () => {
  it("un vídeo «sin imágenes» que nombra países lleva sus ilustraciones, por orden de mención y sin buscar en la red", async () => {
    const o = input({ text: "La semana en bolsa. Primero sube Japón y después cae Argentina." });
    const r = await prepareVisuals(o);
    expect(r.visuals.map((v) => v.mention)).toEqual(["Japón", "Argentina"]);
    expect(r.visuals.every((v) => v.credit === "Ilustración propia")).toBe(true);
    expect(r.records.map((x) => [x.query, x.provider, x.license])).toEqual([
      ["país: jp", "own", "propia"],
      ["país: ar", "own", "propia"]
    ]);
    expect(o.searched).toBe(0);
  }, 60_000);
  it("sin países, apagado con COUNTRY_ART=false, en el dossier o en la clase: nada cambia", async () => {
    expect((await prepareVisuals(input({ text: "Hoy no se nombra ningún sitio." }))).visuals).toEqual([]);
    const text = "Hablamos de Francia.";
    expect((await prepareVisuals(input({ text, config: config({ COUNTRY_ART: "false" }) }))).visuals).toEqual([]);
    expect((await prepareVisuals(input({ text, dossierWanted: true }))).visuals).toEqual([]);
    expect((await prepareVisuals(input({ text, tutorial: { ids: ["x"] } as never }))).visuals).toEqual([]);
  }, 60_000);
  it("con búsqueda de fotos activa, la ilustración va primero y la búsqueda completa el resto", async () => {
    const o = input({
      text: "Hablamos de Francia.",
      a: { imagesMode: "auto", imageQueries: ["paris"], pinnedImages: [] } as unknown as VisualsTaskInput["a"]
    });
    const r = await prepareVisuals(o);
    expect(r.visuals.map((v) => v.mention)).toEqual(["Francia"]);
    expect(o.searched).toBe(1);
  }, 60_000);
});
