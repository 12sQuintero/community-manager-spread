import { describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { applyBrand, baseBrand } from "@cms/domain";
import { buildPlanInput, type PlanParts } from "../src/render/plan-input.js";

/** Plan con y sin marca: la base no cambia nada y un perfil solo cambia lo que declara. Datos de ejemplo, sin red. */
const config = loadConfig({
  APP_ENV: "test",
  API_KEY: "k".repeat(32),
  DATABASE_URL: "x",
  REDIS_URL: "y",
  DATA_ROOT: "/tmp/cms-brand"
});
const parts = (c: typeof config): PlanParts =>
  ({
    input: {
      title: "Titular de ejemplo",
      script: "Un guion corto. Envíaselo a quien lo necesite.",
      url: "https://example.com/a",
      language: "es"
    },
    a: undefined,
    config: c,
    tutorial: undefined,
    audio: "/tmp/a.mp3",
    audioDurationSec: 30,
    cues: [],
    visuals: [],
    realExample: undefined,
    sticker: undefined,
    clips: undefined,
    overlay: undefined,
    dossier: undefined,
    data: {},
    sceneList: [],
    art: []
  }) as unknown as PlanParts;

describe("marca en el plan del vídeo", () => {
  it("RENDER_FLOWS=false quita los esquemas animados del catálogo; por defecto siguen", () => {
    expect(buildPlanInput(parts(config), true).flows).toBe(true);
    expect(buildPlanInput(parts({ ...config, RENDER_FLOWS: false }), true).flows).toBe(false);
  });
  it("la base calibrada produce exactamente el mismo plan que la configuración sin marca", () => {
    const before = buildPlanInput(parts(config), true);
    const after = buildPlanInput(parts(applyBrand(config, baseBrand(config))), true);
    expect(after).toEqual(before);
    expect(before.puppet).toBeDefined(); // la config por defecto lleva narrador
  });
  it("un perfil fija paleta, nombre de canal, narrador y viral", () => {
    const brand = {
      ...baseBrand(config),
      id: "x",
      name: "Canal de Ejemplo",
      channel: "Canal de Ejemplo",
      palette: "gold",
      puppet: { narrator: false, size: "m" as const },
      viral: { hook: false, punch: false, sfx: false, cta: false },
      progressBar: false,
      camera: false
    };
    const p = buildPlanInput(parts(applyBrand(config, brand)), true);
    expect(p.brand).toBe("Canal de Ejemplo");
    expect(p.direction?.palette).toBe("gold");
    expect(p.puppet).toBeUndefined();
    expect(p.viral).toMatchObject({ hook: false, punch: false, sfx: false, cta: false });
    expect(p.progressBar).toBe(false);
    expect(p.camera).toBe(false);
  });
});
