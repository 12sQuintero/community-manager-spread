import path from "node:path";
import os from "node:os";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, importExternalVideo, migrate } from "@cms/database";
import { buildServer } from "../src/server.js";

/** Rutas de borrado definitivo de vídeos rechazados/fallidos: base de datos de pruebas y ficheros reales en DATA_ROOT. */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };

describe.skipIf(!DB)("eliminar vídeos rechazados (API)", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  let app: ReturnType<typeof buildServer>;
  let root = "";
  let n = 0;
  /** Vídeo con su MP4, audio y portada en disco, en el estado pedido. */
  const video = async (status: string) => {
    n++;
    const { id } = await importExternalVideo(pool, {
      externalId: `api-purge-${n}`,
      title: `V${n}`,
      description: "",
      hashtags: [],
      script: "guion",
      videoPath: path.join(root, "renders", `v${n}.mp4`),
      sha256: "0".repeat(64),
      durationMs: 1000,
      language: "es",
      origin: "apipurge"
    });
    for (const [f, b] of [
      [`renders/v${n}.mp4`, 4096],
      [`renders/${id}-thumb.jpg`, 1024],
      [`audio/${id}.mp3`, 2048]
    ] as const) {
      await mkdir(path.dirname(path.join(root, f)), { recursive: true });
      await writeFile(path.join(root, f), Buffer.alloc(b));
    }
    await pool.query("UPDATE articles SET status=$2 WHERE id=$1", [id, status]);
    return { id, file: path.join(root, "renders", `v${n}.mp4`), thumb: path.join(root, "renders", `${id}-thumb.jpg`) };
  };
  beforeAll(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "cms-purge-"));
    app = buildServer(
      loadConfig({ APP_ENV: "test", API_KEY: "k".repeat(32), DATABASE_URL: "x", REDIS_URL: "y", DATA_ROOT: root }),
      pool
    );
    await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await migrate(pool, migrations);
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it("borra uno rechazado (datos y ficheros), protege los demás estados y vacía en bloque rechazados y fallidos", async () => {
    const rejected = await video("REJECTED");
    const approved = await video("RENDERED");
    const failed = await video("FAILED");
    expect((await app.inject({ url: "/v1/admin/videos/purge/summary", headers: h })).json()).toEqual({ count: 2 });

    const del = await app.inject({ method: "DELETE", url: `/v1/admin/videos/${rejected.id}`, headers: h });
    expect(del.statusCode).toBe(200);
    expect(del.json()).toEqual({ ok: true, freedBytes: 4096 + 1024 + 2048 });
    expect(existsSync(rejected.file) || existsSync(rejected.thumb)).toBe(false);
    expect((await pool.query("SELECT 1 FROM articles WHERE id=$1", [rejected.id])).rowCount).toBe(0);

    const no = await app.inject({ method: "DELETE", url: `/v1/admin/videos/${approved.id}`, headers: h });
    expect(no.statusCode).toBe(409);
    expect(no.json().message).toMatch(/RENDERED/);
    expect(existsSync(approved.file)).toBe(true);
    expect(
      (await app.inject({ method: "DELETE", url: `/v1/admin/videos/${rejected.id}`, headers: h })).statusCode
    ).toBe(404);
    expect((await app.inject({ method: "DELETE", url: "/v1/admin/videos/..%2F..%2Fetc", headers: h })).statusCode).toBe(
      400
    );
    expect((await app.inject({ method: "DELETE", url: `/v1/admin/videos/${failed.id}` })).statusCode).toBe(401);

    const bulk = await app.inject({ method: "POST", url: "/v1/admin/videos/purge", headers: h });
    expect(bulk.json()).toEqual({ count: 1, freedBytes: 4096 + 1024 + 2048 });
    expect(existsSync(failed.file)).toBe(false);
    expect(existsSync(approved.file)).toBe(true);
    expect((await pool.query("SELECT 1 FROM articles WHERE id=$1", [approved.id])).rowCount).toBe(1);
  });
});
