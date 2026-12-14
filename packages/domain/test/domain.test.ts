import { describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import {
  BASE_BRAND_ID,
  BrandProfile,
  applyBrand,
  assertTransition,
  baseBrand,
  canRetry,
  idempotencyKey
} from "../src/index.js";

describe("publication state machine", () => {
  it("UNKNOWN no puede reintentarse sin reconciliar", () => {
    expect(canRetry("UNKNOWN")).toBe(false);
    expect(() => assertTransition("UNKNOWN", "PROCESSING")).toThrow();
    expect(() => assertTransition("UNKNOWN", "PUBLISHED")).not.toThrow();
  });
  it("PUBLISHED es terminal", () => {
    expect(() => assertTransition("PUBLISHED", "PENDING")).toThrow();
  });
  it("la clave de idempotencia es estable y distinta por plataforma", () => {
    const a = idempotencyKey("m1", "telegram", "acc");
    expect(a).toBe(idempotencyKey("m1", "telegram", "acc"));
    expect(a).not.toBe(idempotencyKey("m1", "youtube", "acc"));
  });
});

describe("perfiles de marca", () => {
  const cfg = loadConfig({
    APP_ENV: "test",
    API_KEY: "k".repeat(32),
    DATABASE_URL: "x",
    REDIS_URL: "y",
    DATA_ROOT: "/tmp/cms-brand"
  });
  it("aplicar la base calibrada deja la configuración idéntica", () => {
    expect(applyBrand(cfg, baseBrand(cfg))).toEqual(cfg);
    expect(baseBrand(cfg).id).toBe(BASE_BRAND_ID);
  });
  it("solo sobrescribe lo que declara y no muta la original", () => {
    const before = structuredClone(cfg);
    const b = {
      ...baseBrand(cfg),
      channel: "Canal de Ejemplo",
      palette: "gold",
      puppet: { narrator: false, size: "l" as const }
    };
    const out = applyBrand(cfg, b);
    expect(out).toEqual({
      ...cfg,
      CHANNEL_BRAND: "Canal de Ejemplo",
      CHANNEL_PALETTE: "gold",
      PUPPET_NARRATOR: false,
      PUPPET_SIZE: "l"
    });
    expect(cfg).toEqual(before);
  });
  it("el esquema es estricto: rechaza campos extra y valores fuera de rango", () => {
    const ok = { ...baseBrand(cfg), script: { text: "", seconds: 60 } };
    expect(BrandProfile.safeParse(ok).success).toBe(true);
    expect(BrandProfile.safeParse({ ...ok, extra: 1 }).success).toBe(false);
    expect(BrandProfile.safeParse({ ...ok, puppet: { ...ok.puppet, x: 1 } }).success).toBe(false);
    expect(BrandProfile.safeParse({ ...ok, script: { text: "", seconds: 10 } }).success).toBe(false);
    expect(BrandProfile.safeParse({ ...ok, name: "" }).success).toBe(false);
  });
});
