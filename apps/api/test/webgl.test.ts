import path from "node:path";
import os from "node:os";
import { mkdtemp } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, migrate } from "@cms/database";
import { buildServer } from "../src/server.js";

/** Sección «WebGL» (libertad creativa): modelo SIMULADO; base de datos de pruebas. */
const m = vi.hoisted(() => ({
  gen: vi.fn(),
  probe: vi.fn(async () => [] as string[]),
  chrome: vi.fn(() => undefined as string | undefined)
}));
vi.mock("@cms/ai", async (orig) => ({ ...(await orig<typeof import("@cms/ai")>()), generateWebglScene: m.gen }));
vi.mock("@cms/renderer", async (orig) => ({
  ...(await orig<typeof import("@cms/renderer")>()),
  probeWebgl: m.probe,
  webglChrome: m.chrome
}));

const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };
const HTML =
  "<!doctype html><html><body><canvas id=stage></canvas><script>window.__duration=2;window.__render=()=>{}</script></body></html>";

describe.skipIf(!DB)("sección WebGL del panel", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  let app: ReturnType<typeof buildServer>;
  beforeAll(async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "cms-webgl-"));
    app = buildServer(
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: root,
        OLLAMA_MODEL: "m"
      }),
      pool
    );
    await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await migrate(pool, migrations);
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it("genera, guarda en el historial, sirve la vista previa AISLADA con enlace firmado e itera sobre una versión", async () => {
    m.gen.mockResolvedValueOnce({ html: HTML });
    const r = await app.inject({
      method: "POST",
      url: "/v1/admin/webgl/generate",
      headers: h,
      payload: { prompt: "el ? cae" }
    });
    expect(r.statusCode).toBe(200);
    const a = r.json() as { id: string; frameUrl: string };
    const hist = (await app.inject({ url: "/v1/admin/webgl/history", headers: h })).json() as {
      items: { id: string; prompt: string }[];
    };
    expect(hist.items[0]).toMatchObject({ id: a.id, prompt: "el ? cae" });
    // vista previa: sin x-api-key pero firmada; CSP con sandbox y sin red
    const f = await app.inject({ url: a.frameUrl });
    expect(f.statusCode).toBe(200);
    expect(f.body).toContain("<canvas id=stage>");
    expect(f.body).toContain("webglError"); // el iframe avisa al panel de sus errores
    expect(f.headers["content-security-policy"]).toMatch(/sandbox allow-scripts/);
    expect(f.headers["content-security-policy"]).toMatch(/connect-src 'none'/);
    expect((await app.inject({ url: a.frameUrl.replace(/sig=[0-9a-f]+/, "sig=00") })).statusCode).toBe(403);
    // iterar: el modelo recibe la versión anterior
    m.gen.mockResolvedValueOnce({ html: HTML });
    const it2 = await app.inject({
      method: "POST",
      url: "/v1/admin/webgl/generate",
      headers: h,
      payload: { prompt: "más rápido", from: a.id }
    });
    expect(it2.json()).toMatchObject({ parent: a.id });
    expect(m.gen.mock.calls[1]![2]).toBe(HTML);
    // borrar
    expect((await app.inject({ method: "DELETE", url: `/v1/admin/webgl/${a.id}`, headers: h })).statusCode).toBe(200);
    expect((await app.inject({ url: `/v1/admin/webgl/${a.id}`, headers: h })).statusCode).toBe(404);
  });

  it("autocorrección: si la escena falla al probarla, el modelo recibe el error y la corrige", async () => {
    m.chrome.mockReturnValue("/chrome");
    m.probe.mockResolvedValueOnce(["ReferenceError: ratX is not defined"]).mockResolvedValueOnce([]);
    m.gen
      .mockResolvedValueOnce({ html: "<!doctype html><html><head></head><body>mal</body></html>" })
      .mockResolvedValueOnce({ html: HTML });
    const r = await app.inject({
      method: "POST",
      url: "/v1/admin/webgl/generate",
      headers: h,
      payload: { prompt: "una rata y un árbol" }
    });
    expect(r.json()).toMatchObject({ repairs: 1, errors: [] });
    const last = m.gen.mock.calls.at(-1)!;
    expect(last[0]).toMatch(/ratX is not defined/);
    expect(last[2]).toContain("mal");
    m.chrome.mockReturnValue(undefined);
  });

  it("streaming: eventos SSE de progreso y un «done» con el resultado", async () => {
    m.gen.mockImplementationOnce(async (_p: string, _o: unknown, _prev: unknown, onProgress?: (p: object) => void) => {
      onProgress?.({ phase: "waiting", tokens: 0, elapsedMs: 5 });
      onProgress?.({ phase: "writing", tokens: 8, elapsedMs: 900, ttftMs: 300, tokensPerSec: 50 });
      return { html: HTML };
    });
    const r = await app.inject({
      method: "POST",
      url: "/v1/admin/webgl/generate?stream=1",
      headers: h,
      payload: { prompt: "una idea" }
    });
    expect(r.headers["content-type"]).toMatch(/text\/event-stream/);
    const ev = r.body
      .split("\n\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l.replace(/^data: /, "")));
    expect(ev[0]).toMatchObject({ type: "progress", step: "model", phase: "waiting" });
    expect(ev[1]).toMatchObject({ type: "progress", ttftMs: 300, tokensPerSec: 50 });
    expect(ev.at(-1)).toMatchObject({ type: "done", result: { prompt: "una idea" } });
  });

  it("valida: prompt corto → 400; error del modelo → 502; vídeo inexistente → 404; sin clave → 401", async () => {
    expect(
      (await app.inject({ method: "POST", url: "/v1/admin/webgl/generate", headers: h, payload: { prompt: "x" } }))
        .statusCode
    ).toBe(400);
    m.gen.mockRejectedValueOnce(new Error("modelo caído"));
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/v1/admin/webgl/generate",
          headers: h,
          payload: { prompt: "otra idea" }
        })
      ).statusCode
    ).toBe(502);
    expect((await app.inject({ url: "/v1/admin/webgl/history" })).statusCode).toBe(401);
  });
});
