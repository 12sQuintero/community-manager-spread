import { afterAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { createPool } from "@cms/database";
import { buildServer } from "../src/server.js";

/** Indicadores de la cabecera: CPU, memoria y (si hay) GPU/VRAM; sin base de datos. */
describe("uso de recursos del servidor", () => {
  const pool = createPool("postgresql://x:x@127.0.0.1:1/x_test");
  // Ollama inexistente: la VRAM del modelo simplemente no aparece (sin errores ni esperas largas)
  const app = buildServer(
    loadConfig({
      APP_ENV: "test",
      API_KEY: "k".repeat(32),
      DATABASE_URL: "x",
      REDIS_URL: "y",
      DATA_ROOT: "/tmp/cms-system-test",
      OLLAMA_BASE_URL: "http://127.0.0.1:9"
    }),
    pool
  );
  afterAll(async () => {
    await app.close();
    await pool.end();
  });
  it("devuelve CPU y memoria con valores válidos, pide la clave y responde rápido aunque Ollama no esté", async () => {
    expect((await app.inject({ url: "/v1/admin/system/usage" })).statusCode).toBe(401);
    const t = Date.now();
    const r = await app.inject({ url: "/v1/admin/system/usage", headers: { "x-api-key": "k".repeat(32) } });
    expect(Date.now() - t).toBeLessThan(3000);
    const u = r.json();
    expect(u.cpu).toBeGreaterThanOrEqual(0);
    expect(u.cpu).toBeLessThanOrEqual(100);
    expect(u.mem.total).toBeGreaterThan(0);
    expect(u.mem.used).toBeGreaterThan(0);
    expect(u.mem.used).toBeLessThanOrEqual(u.mem.total);
    expect(["container", "system"]).toContain(u.mem.scope);
    expect(u.model).toBeUndefined();
    if (u.gpu) expect(u.gpu.vramTotal).toBeGreaterThan(0);
  });
});
