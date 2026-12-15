import path from "node:path";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, migrate } from "@cms/database";
import type { RefPost } from "@cms/inspiration";
import { registerAdminInspire } from "../src/admin-inspire.js";

/** «Inspirarse en referencias»: gallery-dl y el modelo, SIMULADOS. Solo escribe una fila de auditoría (se borra al final). */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const post = (id: string, text: string, views: number, durationSec: number): RefPost => ({
  platform: "tiktok",
  account: "cuenta_ejemplo",
  id,
  text,
  hashtags: [],
  durationSec,
  views,
  likes: views / 20,
  topics: [],
  searches: []
});
const POSTS = [
  post("1", "¿Por qué sube todo? Te lo explico en 40 segundos", 90000, 40),
  post("2", "¿Cuánto pierde tu dinero al año?", 70000, 45),
  post("3", "Repaso de la semana", 9000, 120),
  post("4", "Más noticias de hoy", 11000, 110),
  post("5", "Otra noticia", 10000, 95)
];

describe.skipIf(!DB)("inspirarse en referencias (panel)", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  const config = loadConfig({
    APP_ENV: "test",
    API_KEY: "k".repeat(32),
    DATABASE_URL: "x",
    REDIS_URL: "y",
    DATA_ROOT: "/tmp/cms-insp",
    SCRIPT_SECONDS: "60"
  });
  const calls: string[] = [];
  const app = Fastify();
  let modelUp = true;
  beforeAll(async () => {
    await migrate(pool, migrations);
    registerAdminInspire(app, config, pool, {
      collect: async (u) => (
        calls.push(u),
        u.includes("instagram")
          ? { posts: [], warning: "www.instagram.com: pide iniciar sesión: no se usa" }
          : { posts: POSTS }
      ),
      recipe: async (input) =>
        modelUp
          ? {
              recipe: {
                claves: [{ que: "Pregunta al bolsillo", evidencia: input.report.split("\n")[0]! }],
                receta: {
                  duracion_s: 42,
                  gancho: "Pregunta",
                  estructura: ["gancho", "dato"],
                  cierre: "Pregunta",
                  ritmo: "Corto"
                },
                ideas: [{ titulo: "Tu sueldo y la inflación", gancho: "¿Tu nómina rinde menos?", por_que: "Personal" }],
                instruccion_guionista: "Abre con una pregunta. 42 s.",
                evitar: []
              },
              copies: []
            }
          : { error: "Ollama no responde" }
    });
  });
  afterAll(async () => {
    await pool.query("DELETE FROM audit_logs WHERE action='brand.inspire'");
    await app.close();
    await pool.end();
  });
  const inspire = (payload: object) => app.inject({ method: "POST", url: "/v1/admin/brands/inspire", payload });

  it("informe, receta del modelo y borrador de marca (sin guardar) con la instrucción y la duración de la receta", async () => {
    const r = await inspire({
      urls: ["https://www.tiktok.com/@cuenta_ejemplo", "https://www.instagram.com/x/"],
      niche: "Finanzas para quien empieza"
    });
    expect(r.statusCode).toBe(200);
    const b = r.json();
    expect(b.report.viral).toBe(2);
    expect(b.recipeFrom).toBe("modelo");
    expect(b.recipe.ideas[0].titulo).toBe("Tu sueldo y la inflación");
    expect(b.brandDraft).toMatchObject({
      name: "Receta de referencias",
      script: { text: "Abre con una pregunta. 42 s.", seconds: 42 }
    });
    expect(b.brandDraft.id).toBe("base"); // borrador: el panel lo guarda como marca nueva si la persona quiere
    expect(b.warnings).toEqual(["www.instagram.com: pide iniciar sesión: no se usa"]);
    expect((await pool.query("SELECT detail FROM audit_logs WHERE action='brand.inspire'")).rows[0].detail).toEqual({
      urls: 2,
      posts: 5,
      viral: 2,
      model: true
    });
  });
  it("sin modelo, receta solo con los datos y un aviso", async () => {
    modelUp = false;
    const b = (await inspire({ urls: ["https://www.tiktok.com/@cuenta_ejemplo"], niche: "Finanzas" })).json();
    modelUp = true;
    expect(b.recipeFrom).toBe("datos");
    expect(b.recipe.receta.duracion_s).toBe(43);
    expect(b.warnings[0]).toMatch(/receta sin modelo/);
  });
  it("cuerpo inválido → 400; nada que leer → 422 con los avisos", async () => {
    expect((await inspire({ urls: [], niche: "x" })).statusCode).toBe(400);
    expect((await inspire({ urls: ["a", "b", "c", "d"], niche: "Finanzas" })).statusCode).toBe(400);
    const r = await inspire({ urls: ["https://www.instagram.com/x/"], niche: "Finanzas" });
    expect(r.statusCode).toBe(422);
    expect(r.json().warnings).toHaveLength(1);
  });
});
