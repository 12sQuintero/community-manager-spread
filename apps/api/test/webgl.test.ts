import path from "node:path";
import os from "node:os";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, migrate } from "@cms/database";
import { buildServer } from "../src/server.js";

/** Sección «WebGL» (libertad creativa): modelo SIMULADO; base de datos de pruebas. */
const m = vi.hoisted(() => ({
  gen: vi.fn(),
  acts: vi.fn(),
  probe: vi.fn(async () => [] as string[]),
  chrome: vi.fn(() => undefined as string | undefined)
}));
vi.mock("@cms/ai", async (orig) => ({
  ...(await orig<typeof import("@cms/ai")>()),
  generateWebglScene: m.gen,
  actsClient: m.acts
}));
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
  let root = "";
  /** Servidor nuevo (su límite de 6 generaciones por minuto empieza de cero). */
  const fresh = () =>
    buildServer(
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
  beforeAll(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "cms-webgl-"));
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
    // comprimida si el navegador lo acepta: mismo contenido, mucho menos peso
    const z = await app.inject({ url: a.frameUrl, headers: { "accept-encoding": "gzip, deflate, br" } });
    expect(z.headers["content-encoding"]).toBe("gzip");
    expect(gunzipSync(z.rawPayload).toString()).toBe(f.body);
    expect(z.rawPayload.length).toBeLessThan(f.rawPayload.length);
    // sondeo ligero del estado de la grabación (no devuelve la escena)
    const job = await app.inject({ url: `/v1/admin/webgl/${a.id}/job`, headers: h });
    expect(job.json()).toEqual({ state: "none" });
    expect(job.body.length).toBeLessThan(40);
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

  it("publicar en redes: el vídeo grabado pasa a «Vídeos» como vídeo aprobado (RENDERED), con su título y su texto", async () => {
    m.gen.mockResolvedValueOnce({ html: HTML });
    const g = (
      await app.inject({
        method: "POST",
        url: "/v1/admin/webgl/generate",
        headers: h,
        payload: { prompt: "una escena para publicar" }
      })
    ).json() as { id: string };
    // sin vídeo grabado todavía → 404
    expect(
      (await app.inject({ method: "POST", url: `/v1/admin/webgl/${g.id}/to-videos`, headers: h })).statusCode
    ).toBe(404);
    await mkdir(path.join(root, "webgl"), { recursive: true });
    await writeFile(path.join(root, "webgl", `${g.id}.mp4`), Buffer.from("mp4"));
    const r = await app.inject({ method: "POST", url: `/v1/admin/webgl/${g.id}/to-videos`, headers: h });
    expect(r.statusCode).toBe(200);
    const { articleId } = r.json() as { articleId: string };
    const a = await pool.query("SELECT status, title FROM articles WHERE id=$1", [articleId]);
    expect(a.rows[0]).toMatchObject({ status: "RENDERED", title: "una escena para publicar" });
    const v = await pool.query("SELECT path FROM media_assets WHERE article_id=$1 AND kind='video'", [articleId]);
    expect(v.rows[0].path).toBe(path.join(root, "webgl", `${g.id}.mp4`));
    // idempotente: segunda vez, mismo artículo
    const r2 = (await app.inject({ method: "POST", url: `/v1/admin/webgl/${g.id}/to-videos`, headers: h })).json() as {
      articleId: string;
      created: boolean;
    };
    expect(r2).toMatchObject({ articleId, created: false });
    const hist = (await app.inject({ url: "/v1/admin/webgl/history", headers: h })).json() as {
      items: { id: string; articleId?: string }[];
    };
    expect(hist.items.find((x) => x.id === g.id)?.articleId).toBe(articleId);
    // grabar: opciones de sonido inválidas → 400
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/v1/admin/webgl/${g.id}/render`,
          headers: h,
          payload: { voice: "música" }
        })
      ).statusCode
    ).toBe(400);
  });

  it("ahorro de modelo: la misma idea reutiliza la escena; «force» vuelve a llamar al modelo", async () => {
    const srv = fresh();
    m.gen.mockClear();
    m.gen.mockResolvedValueOnce({ html: HTML });
    const a = (
      await srv.inject({
        method: "POST",
        url: "/v1/admin/webgl/generate",
        headers: h,
        payload: { prompt: "Un platillo volante sobre el IBEX" }
      })
    ).json() as { id: string };
    const b = (
      await srv.inject({
        method: "POST",
        url: "/v1/admin/webgl/generate",
        headers: h,
        payload: { prompt: "un platillo volante, sobre el ibex" }
      })
    ).json() as { id: string; cached?: boolean };
    expect(b).toMatchObject({ id: a.id, cached: true });
    expect(m.gen).toHaveBeenCalledTimes(1);
    m.gen.mockResolvedValueOnce({ html: HTML });
    const c = (
      await srv.inject({
        method: "POST",
        url: "/v1/admin/webgl/generate",
        headers: h,
        payload: { prompt: "Un platillo volante sobre el IBEX", force: true }
      })
    ).json() as { id: string; cached?: boolean };
    expect(c.cached).toBeUndefined();
    expect(c.id).not.toBe(a.id);
    expect(m.gen).toHaveBeenCalledTimes(2);
    await srv.close();
  });

  it("valida: prompt corto → 400; error del modelo → 502; vídeo inexistente → 404; sin clave → 401", async () => {
    const srv = fresh();
    expect(
      (await srv.inject({ method: "POST", url: "/v1/admin/webgl/generate", headers: h, payload: { prompt: "x" } }))
        .statusCode
    ).toBe(400);
    m.gen.mockRejectedValueOnce(new Error("modelo caído"));
    expect(
      (
        await srv.inject({
          method: "POST",
          url: "/v1/admin/webgl/generate",
          headers: h,
          payload: { prompt: "otra idea" }
        })
      ).statusCode
    ).toBe(502);
    expect((await srv.inject({ url: "/v1/admin/webgl/history" })).statusCode).toBe(401);
  });

  it("por actos: plan → mundo → un acto por llamada, probado por partes; corrige solo el acto que falla y cachea por modo", async () => {
    const { ActPlan } = await import("@cms/ai");
    const plan = ActPlan.parse({
      title: "Manzana",
      duration: 6,
      actors: [{ id: "manzana", desc: "roja" }],
      acts: [
        { title: "Cae", from: 0, to: 3, action: "cae" },
        { title: "Rueda", from: 3, to: 6, action: "rueda" }
      ],
      lines: [],
      sfx: []
    });
    const client = {
      plan: vi.fn(async () => ({ plan })),
      world: vi.fn(async () => "const manzana = new THREE.Group();"),
      act: vi.fn(async (_p: unknown, _w: string, i: number, _prev?: string, fix?: unknown) =>
        fix ? `function act${i}(t, k) { /* corregido */ }` : `function act${i}(t, k) {}`
      )
    };
    m.acts.mockReturnValue(client);
    m.chrome.mockReturnValue("/chrome");
    // mundo OK, acto 1 OK, acto 2 falla una vez y luego OK
    m.probe
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(["colaRata is not defined"])
      .mockResolvedValueOnce([]);
    const srv = fresh();
    const idea = "De la manzana al agujero negro, por actos";
    const r = await srv.inject({
      method: "POST",
      url: "/v1/admin/webgl/generate",
      headers: h,
      payload: { prompt: idea, mode: "acts" }
    });
    expect(r.statusCode).toBe(200);
    const d = r.json();
    expect(d.mode).toBe("acts");
    expect(d.plan).toEqual({ title: "Manzana", duration: 6, acts: ["Cae", "Rueda"] });
    expect(d.repairs).toBe(1);
    expect(d.html).toContain("[0, 3, act0], [3, 6, act1]");
    expect(d.html).toContain("/* corregido */");
    expect(client.act).toHaveBeenCalledTimes(3);
    expect(client.act.mock.calls[2]![4]).toEqual({
      code: "function act1(t, k) {}",
      errors: ["colaRata is not defined"]
    });
    // misma idea por actos → caché; la misma idea en modo normal es otra escena (llama al modelo)
    const again = await srv.inject({
      method: "POST",
      url: "/v1/admin/webgl/generate",
      headers: h,
      payload: { prompt: idea, mode: "acts" }
    });
    expect(again.json().cached).toBe(true);
    m.gen.mockResolvedValueOnce({ html: HTML });
    const single = await srv.inject({
      method: "POST",
      url: "/v1/admin/webgl/generate",
      headers: h,
      payload: { prompt: idea }
    });
    expect(single.json().cached).toBeUndefined();
    expect(m.gen).toHaveBeenLastCalledWith(idea, expect.anything(), undefined, expect.anything());
    m.chrome.mockReturnValue(undefined);
    await srv.close();
  });
});

describe("sonido de las escenas WebGL", () => {
  it("si Edge TTS falla (p. ej. «spawn edge-tts ENOENT»), el vídeo se graba igual con los efectos y un aviso", async () => {
    const { addSound } = await import("../src/admin-webgl-audio.js");
    const dir = await mkdtemp(path.join(os.tmpdir(), "webgl-snd-"));
    const video = path.join(dir, "mudo.mp4");
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=c=black:s=64x64:d=2",
      "-pix_fmt",
      "yuv420p",
      video
    ]);
    const r = await addSound({
      video,
      out: path.join(dir, "final.mp4"),
      dir,
      duration: 2,
      script: { lines: [{ t: 0.2, who: "narrador", text: "Hola" }], sfx: [{ t: 0.5, k: "pop" }] },
      opts: { voice: "narrator", sfx: true },
      narratorVoice: "es-ES-AlvaroNeural",
      ffmpeg: "ffmpeg",
      tts: { command: path.join(dir, "no-existe-edge-tts") }
    });
    expect(r.warning).toMatch(/SIN 1 de 1 frase/);
    expect(r.narration).toBe("Hola");
    expect(existsSync(path.join(dir, "final.mp4"))).toBe(true);
  });
  it("voz por línea: narrador con la del canal; con «personajes», una voz distinta por personaje y estable", async () => {
    const { voiceFor, AudioScript, CHARACTER_VOICES } = await import("../src/admin-webgl-audio.js");
    const cast = new Map<string, string>();
    expect(voiceFor("narrador", "characters", "es-ES-AlvaroNeural", cast)).toBe("es-ES-AlvaroNeural");
    const p1 = voiceFor("personaje1", "characters", "es-ES-AlvaroNeural", cast);
    const p2 = voiceFor("personaje2", "characters", "es-ES-AlvaroNeural", cast);
    expect(p1).toBe(CHARACTER_VOICES[0]);
    expect(p2).not.toBe(p1);
    expect(voiceFor("personaje1", "characters", "es-ES-AlvaroNeural", cast)).toBe(p1);
    expect(voiceFor("personaje1", "narrator", "es-ES-AlvaroNeural", new Map())).toBe("es-ES-AlvaroNeural");
    // guion que declara la página: efectos fuera de catálogo (música) no pasan
    expect(AudioScript.safeParse({ sfx: [{ t: 1, k: "music" }] }).success).toBe(false);
    expect(AudioScript.parse({ lines: [{ t: 0.5, text: "Hola" }] }).lines[0]!.who).toBe("narrador");
  });
});

describe("motor 3D: el prompt y el renderer usan la misma versión de Three.js", () => {
  it("THREE_REV del prompt = versión del paquete three que se inyecta", async () => {
    const { THREE_REV, WEBGL_SYSTEM } = await import("@cms/ai");
    const { THREE_VERSION } = await import("@cms/renderer");
    expect(THREE_VERSION).toBe(`0.${THREE_REV}.0`);
    expect(WEBGL_SYSTEM).toContain(`Three.js r${THREE_REV}`);
  });
  it("la mascota de la plantilla son 4 mallas instanciadas (75 cubos) con los ojos escalables", async () => {
    const { WEBGL_SYSTEM } = await import("@cms/ai");
    const { threeBundle } = await import("@cms/renderer");
    const a = WEBGL_SYSTEM.indexOf("const GRID");
    const code = WEBGL_SYSTEM.slice(a, WEBGL_SYSTEM.indexOf("return g;\n}", a) + 11);
    const THREE = new Function(`${await threeBundle()}; return THREE;`)();
    const scene = new THREE.Scene();
    const g = new Function("THREE", "scene", `${code}; return mascot3d(0.3);`)(THREE, scene);
    const meshes: { isInstancedMesh?: boolean; count: number }[] = [];
    g.traverse((o: { isMesh?: boolean }) => o.isMesh && meshes.push(o as never));
    expect(meshes).toHaveLength(4);
    expect(meshes.every((mesh) => mesh.isInstancedMesh)).toBe(true);
    expect(meshes.reduce((s, mesh) => s + mesh.count, 0)).toBe(75);
    expect(g.userData.eyes).toHaveLength(2);
    expect(g.userData.eyes.map((e: { children: { count: number }[] }) => e.children[0]!.count)).toEqual([4, 4]);
  });
});
