import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import {
  assertTestDatabase,
  createPool,
  getSetting,
  listBrands,
  migrate,
  setChannelContext,
  resolveArticleBrand,
  resolveArticleContext
} from "@cms/database";
import { buildServer } from "../src/server.js";

/** Perfiles de marca: CRUD, base protegida, un solo predeterminado y elección por vídeo. Filas propias, se borran al final. */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };
const RUN = Date.now().toString(36);
const body = (over: object = {}) => ({
  name: `Canal de Ejemplo ${RUN}`,
  channel: "Canal de Ejemplo",
  palette: "gold",
  puppet: { narrator: false, size: "m" },
  viral: { hook: true, punch: false, sfx: true, cta: true },
  progressBar: true,
  camera: false,
  script: { text: "Tono sobrio y directo.", seconds: 45 },
  default: false,
  ...over
});

describe.skipIf(!DB)("perfiles de marca (panel)", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  let app: ReturnType<typeof buildServer>;
  const brandIds: string[] = [];
  const articles: string[] = [];
  const call = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: unknown) =>
    app.inject({ method, url, headers: h, payload: payload as object });
  const create = async (over: object = {}) => {
    const r = await call("POST", "/v1/admin/brands", body(over));
    if (r.statusCode === 201) brandIds.push(r.json().id);
    return r;
  };
  const text = async (context: unknown) => {
    const r = await call("POST", "/v1/admin/sources/text", {
      title: `Texto de ejemplo ${RUN}-${articles.length}`,
      content: "Contenido de ejemplo suficientemente largo para pasar la validación del panel. ".repeat(3),
      context
    });
    if (r.json().id) articles.push(r.json().id);
    return r;
  };

  beforeAll(async () => {
    await migrate(pool, migrations);
    app = buildServer(
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: "/tmp/cms-brands"
      }),
      pool
    );
    // aislamiento: los perfiles previos (de otras ejecuciones) no deben influir en «predeterminado»
    await pool.query("DELETE FROM system_settings WHERE key LIKE 'brand:%'");
  });
  afterAll(async () => {
    for (const id of brandIds) await pool.query("DELETE FROM system_settings WHERE key=$1", [`brand:${id}`]);
    for (const a of articles)
      await pool.query("DELETE FROM system_settings WHERE key = ANY($1)", [
        [`article_context:${a}`, `article_visuals:${a}`]
      ]);
    await pool.query("DELETE FROM audit_logs WHERE action LIKE 'brand.%' AND at > now() - interval '1 hour'");
    await app.close();
    await pool.end();
  });

  it("la lista trae la base primero (builtin) y las paletas disponibles", async () => {
    const j = (await call("GET", "/v1/admin/brands")).json();
    expect(j.items[0]).toMatchObject({ id: "base", name: "Base calibrada", builtin: true });
    expect(j.palettes.map((p: { name: string }) => p.name)).toContain("gold");
  });

  it("CRUD: crea, edita, duplica y borra; todo queda auditado", async () => {
    const c = await create();
    expect(c.statusCode).toBe(201);
    const id = c.json().id;
    expect((await call("PUT", `/v1/admin/brands/${id}`, body({ channel: "Otro nombre" }))).json().channel).toBe(
      "Otro nombre"
    );
    const dup = await call("POST", `/v1/admin/brands/${id}/duplicate`);
    brandIds.push(dup.json().id);
    expect(dup.json()).toMatchObject({ palette: "gold", default: false });
    expect(dup.json().name).toContain("(copia)");
    expect((await call("DELETE", `/v1/admin/brands/${dup.json().id}`)).json()).toEqual({ ok: true });
    expect((await call("DELETE", `/v1/admin/brands/${dup.json().id}`)).statusCode).toBe(404);
    const actions = (await pool.query("SELECT action FROM audit_logs WHERE target=$1", [id])).rows.map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(["brand.created", "brand.updated"]));
  });

  it("la base no se edita ni se borra (409) pero se duplica", async () => {
    expect((await call("PUT", "/v1/admin/brands/base", body())).statusCode).toBe(409);
    expect((await call("DELETE", "/v1/admin/brands/base")).statusCode).toBe(409);
    const d = await call("POST", "/v1/admin/brands/base/duplicate");
    expect(d.statusCode).toBe(201);
    brandIds.push(d.json().id);
    expect(d.json().name).toBe("Base calibrada (copia)");
  });

  it("valida: campos extra, paleta inexistente, nombre vacío y control en textos", async () => {
    expect((await create({ extra: 1 })).statusCode).toBe(400);
    expect((await create({ palette: "no-existe" })).statusCode).toBe(400);
    expect((await create({ name: "" })).statusCode).toBe(400);
    expect((await create({ script: { text: "x", seconds: 5 } })).statusCode).toBe(400);
    const ok = await create({ channel: "Canal\u0000 de\u0007 Ejemplo" });
    expect(ok.json().channel).toBe("Canal de Ejemplo");
  });

  it("solo un perfil es el predeterminado", async () => {
    const a = (await create({ name: `A ${RUN}`, default: true })).json().id;
    const b = (await create({ name: `B ${RUN}`, default: true })).json().id;
    const defaults = (await listBrands(pool)).filter((x) => x.default).map((x) => x.id);
    expect(defaults).toEqual([b]);
    expect(defaults).not.toContain(a);
  });

  it("elección brand:<id> al crear: se acepta, se resuelve marca y contexto; lo inválido da 400", async () => {
    const id = (await create({ name: `C ${RUN}`, default: false })).json().id;
    const r = await text(`brand:${id}`);
    expect(r.statusCode).toBe(202);
    const art = r.json().id;
    expect(await getSetting(pool, `article_context:${art}`)).toBe(`brand:${id}`);
    expect((await resolveArticleBrand(pool, art))?.id).toBe(id);
    expect(await resolveArticleContext(pool, art)).toMatchObject({
      text: "Tono sobrio y directo.",
      seconds: 45,
      origin: "elegido",
      label: `C ${RUN}`
    });
    // base: marca = configuración tal cual (undefined)
    const base = (await text("brand:base")).json().id;
    expect(await resolveArticleBrand(pool, base)).toBeUndefined();
    // inválidos
    expect((await text("brand:00000000-0000-4000-8000-000000000000")).statusCode).toBe(400);
    expect((await text("brand:no-es-un-id")).statusCode).toBe(400);
    // sin elección: la marca predeterminada
    const none = (await text(undefined)).json().id;
    expect((await resolveArticleBrand(pool, none))?.default).toBe(true);
    expect((await resolveArticleContext(pool, none))?.origin).toBe("predeterminado");
  });

  it("«brand:base» no hereda el texto de la marca predeterminada: solo el contexto de cuenta, como antes de las marcas", async () => {
    await create({ name: `D ${RUN}`, default: true, script: { text: "Enfoque de la marca por defecto", seconds: 33 } });
    const art = (await text("brand:base")).json().id;
    expect(await resolveArticleBrand(pool, art)).toBeUndefined();
    expect(await resolveArticleContext(pool, art)).toBeUndefined();
    // con un contexto por defecto de cuenta, ese y no la marca
    const acc = (
      await pool.query(
        "INSERT INTO social_accounts (platform, label, credentials_encrypted, enabled) VALUES ('youtube',$1,'\\x00',false) RETURNING id",
        [`ctx-brand-${RUN}`]
      )
    ).rows[0].id as string;
    try {
      await setChannelContext(pool, acc, { text: "Texto de la cuenta", seconds: 40, default: true });
      expect(await resolveArticleContext(pool, art)).toMatchObject({ text: "Texto de la cuenta", seconds: 40 });
      // una marca elegida sin texto tampoco toma el texto de OTRA marca: cae al de la cuenta
      const noText = (await create({ name: `E ${RUN}`, script: { text: "", seconds: 50 } })).json().id;
      const art2 = (await text(`brand:${noText}`)).json().id;
      expect(await resolveArticleContext(pool, art2)).toMatchObject({
        text: "Texto de la cuenta",
        origin: "predeterminado"
      });
    } finally {
      await setChannelContext(pool, acc, null);
      await pool.query("DELETE FROM social_accounts WHERE id=$1", [acc]);
    }
  });

  it("una marca inexistente da 400 en cada endpoint de creación y NO se crea el artículo", async () => {
    const ghost = "brand:00000000-0000-4000-8000-000000000000";
    const count = async (like: string) =>
      Number(
        (await pool.query("SELECT count(*) FROM articles WHERE title LIKE $1 OR content LIKE $1", [like])).rows[0].count
      );
    const q = `Tema de ejemplo ${RUN}`;
    const script =
      `¿Tendencia alcista y Doji ${RUN}? Hoy te los explico fácil. Una tendencia alcista es cuando el precio forma máximos y mínimos cada vez más altos. ` +
      "Para identificarla trazas una recta por debajo de los mínimos. El Doji es una vela cuya apertura y cierre casi coinciden. Indica indecisión. ¿Los conocías?";
    const calls: [string, object, string][] = [
      [
        "/v1/admin/sources/text",
        {
          title: `Texto fantasma ${RUN}`,
          content: "Contenido de ejemplo suficientemente largo para pasar la validación. ".repeat(3)
        },
        `%Texto fantasma ${RUN}%`
      ],
      ["/v1/admin/topic/script", { script }, `%Doji ${RUN}%`],
      ["/v1/admin/topic/tutorial", { concepts: ["macd", "support"], q }, `%${q}%`]
    ];
    for (const [url, payload, like] of calls) {
      const r = await call("POST", url, { ...payload, context: ghost });
      expect(r.statusCode, url).toBe(400);
      expect(r.json().error, url).toBe("unknown_context");
      expect(r.json().message, url).toMatch(/marca/i);
      expect(await count(like), url).toBe(0);
    }
  });
});
