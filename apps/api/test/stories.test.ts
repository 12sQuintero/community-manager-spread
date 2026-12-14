import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, getSetting, migrate } from "@cms/database";
import { storiesDeps } from "../src/admin-stories.js";
import { buildServer } from "../src/server.js";

/** Idea → casos propuestos y comprobados → artículo con su historia. Modelo, Wikipedia y series SIMULADOS. Filas propias, se borran al final. */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };
/** Sufijo único por ejecución: el artículo se identifica por su fuente y su título (una ejecución anterior no debe contar como duplicado). */
const RUN = Date.now().toString(36);
const proposal = (wiki: string, asset: string) => ({
  title: `Caso ${wiki} ${RUN}`,
  why: "Encaja con la idea",
  wiki,
  asset: { name: asset, market: asset },
  fromYear: 1994,
  toYear: 1995
});
const nikkei = {
  id: "^N225",
  ticker: "Nikkei 225",
  name: "Nikkei 225",
  kind: "index",
  provider: "yahoo",
  symbol: "^N225",
  currency: "JPY",
  aliases: ["nikkei 225"],
  mark: { icon: "chart-line" }
} as const;

describe.skipIf(!DB)("historias de bolsa (panel)", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  let app: ReturnType<typeof buildServer>;
  const ids: string[] = [];
  const post = (url: string, payload: unknown) =>
    app.inject({ method: "POST", url, headers: h, payload: payload as object });

  beforeAll(async () => {
    await migrate(pool, migrations);
    app = buildServer(
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: "/tmp/cms-stories"
      }),
      pool
    );
    storiesDeps.planner = async () => ({
      stories: [
        proposal("Nick Leeson", "Nikkei 225"),
        proposal("Caso inventado", "Nada"),
        proposal("Tulipomanía", "Tulipanes")
      ]
    });
    storiesDeps.wiki = async (q) =>
      q === "Caso inventado"
        ? []
        : [
            {
              title: q,
              url: `https://es.wikipedia.org/wiki/${encodeURIComponent(q)}`,
              source: "Wikipedia",
              content: `Artículo de ${q}. El 17 de enero de 1995 tembló Kobe. `.repeat(8)
            }
          ];
    storiesDeps.instrument = async (p) =>
      p.asset.name === "Nikkei 225" ? { ...nikkei, aliases: [...nikkei.aliases] } : undefined;
    storiesDeps.chart = async (st) =>
      ({
        name: st.instrument.name,
        dates: ["1994-01-04"],
        asOf: "1995-12-29",
        changePct: -12.3,
        kept: ["1995-01-17"]
      }) as never;
  });
  afterAll(async () => {
    for (const k of ["planner", "wiki", "instrument", "chart"] as const) delete storiesDeps[k];
    for (const id of ids) {
      await pool.query("DELETE FROM system_settings WHERE key=$1", [`story:${id}`]);
      await pool.query("DELETE FROM outbox WHERE payload->>'articleId'=$1", [id]);
      await pool.query("DELETE FROM article_sources WHERE article_id=$1", [id]);
      await pool.query("DELETE FROM articles WHERE id=$1", [id]);
    }
    await app.close();
    await pool.end();
  });

  it("ofrece solo los casos con fuente; el que no tiene serie se ofrece avisando; el inventado se descarta", async () => {
    storiesDeps.resetLimit?.();
    const r = await post("/v1/admin/sources/stories", { q: "la operación que hundió un banco" });
    expect(r.statusCode).toBe(200);
    const j = r.json();
    expect(j.dropped).toBe(1);
    expect(j.stories.map((s: { title: string }) => s.title)).toEqual([
      `Caso Nick Leeson ${RUN}`,
      `Caso Tulipomanía ${RUN}`
    ]);
    expect(j.stories[0].chart).toMatchObject({ name: "Nikkei 225", changePct: -12.3, days: 1 });
    expect(j.stories[1].chart).toBeNull();
    expect(j.stories[1].notes.join(" ")).toMatch(/saldría sin gráfico/);
    // crear el vídeo del primero: artículo con Wikipedia como fuente y la historia guardada para el guion y el render
    const c = await post("/v1/admin/sources/stories/create", { token: j.token, index: 0 });
    expect(c.statusCode).toBe(202);
    const id = c.json().id as string;
    ids.push(id);
    const art = (await pool.query("SELECT title, url, content FROM articles WHERE id=$1", [id])).rows[0];
    expect(art.title).toBe(`Caso Nick Leeson ${RUN}`);
    expect(art.url).toContain("wikipedia.org");
    expect(art.content).toContain("Fuente: Wikipedia, «Nick Leeson»");
    expect(await getSetting(pool, `story:${id}`)).toMatchObject({
      instrument: { symbol: "^N225" },
      fromYear: 1994,
      toYear: 1995
    });
    // el caso sin serie se crea sin historia guardada (vídeo sin gráfico)
    const c2 = await post("/v1/admin/sources/stories/create", { token: j.token, index: 1 });
    ids.push(c2.json().id);
    expect(await getSetting(pool, `story:${c2.json().id}`)).toBeFalsy();
  });
  it("valida la entrada, caduca con un token desconocido y avisa si el modelo no responde", async () => {
    storiesDeps.resetLimit?.();
    expect((await post("/v1/admin/sources/stories", { q: "a" })).statusCode).toBe(400);
    expect((await post("/v1/admin/sources/stories/create", { token: "f".repeat(32), index: 0 })).statusCode).toBe(410);
    const keep = storiesDeps.planner;
    storiesDeps.planner = async () => ({ error: "sin respuesta" });
    const r = await post("/v1/admin/sources/stories", { q: "una idea cualquiera" });
    expect(r.statusCode).toBe(503);
    expect(r.json().message).toMatch(/Ollama/);
    storiesDeps.planner = keep;
  });
});
