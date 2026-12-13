import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDatabase, migrate } from "../src/migrate.js";
import { createPool, importExternalVideo, purgeArticle, purgeableIds, rejectedOlderThan } from "../src/repo.js";

/** Borrado definitivo de vídeos rechazados: procedimiento crítico, se prueba contra PostgreSQL real con todo el grafo de datos. */
const url = process.env.TEST_DATABASE_URL;
const pool = url ? createPool(assertTestDatabase(url)) : undefined;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const q = async (sql: string, p: unknown[] = []) => (await pool!.query(sql, p)).rows;
const count = async (table: string, where: string, p: unknown[]) =>
  Number((await q(`SELECT count(*)::int AS n FROM ${table} WHERE ${where}`, p))[0]!.n);

let n = 0;
/** Vídeo con TODO lo que puede colgar de él: fuente, análisis, guion, render, recurso, envío, publicación, métricas, cola y ajustes. */
async function fullVideo(status: string, published = false) {
  n++;
  const { id } = await importExternalVideo(pool!, {
    externalId: `purge-${Date.now()}-${n}`,
    title: `Vídeo ${n}`,
    description: "d",
    hashtags: [],
    script: "guion",
    videoPath: `renders/x-${n}.mp4`,
    sha256: "0".repeat(64),
    durationMs: 1000,
    language: "es",
    origin: "purgetest"
  });
  const asset = (await q("SELECT id FROM media_assets WHERE article_id=$1", [id]))[0]!.id as string;
  const script = (await q("SELECT id FROM scripts WHERE article_id=$1", [id]))[0]!.id as string;
  await q("INSERT INTO article_sources (article_id, url) VALUES ($1, 'https://e.test/a')", [id]);
  await q(
    "INSERT INTO article_visuals (article_id, license, source_url, query) VALUES ($1, 'cc0', 'https://e.test/i.jpg', 'q')",
    [id]
  );
  await q("INSERT INTO render_jobs (script_id, status) VALUES ($1, 'DONE')", [script]);
  const acc = (
    await q(
      "INSERT INTO social_accounts (platform, label, credentials_encrypted) VALUES ('youtube', $1, 'x') RETURNING id",
      [`purge-${n}`]
    )
  )[0]!.id;
  const job = (
    await q(
      "INSERT INTO publication_jobs (media_asset_id, account_id, idempotency_key, status) VALUES ($1, $2, $3, 'CANCELLED') RETURNING id",
      [asset, acc, `k-${id}`]
    )
  )[0]!.id as string;
  const pub = (
    await q("INSERT INTO publications (job_id, remote_id) VALUES ($1, $2) RETURNING id", [
      job,
      published ? "yt-1" : null
    ])
  )[0]!.id;
  await q("INSERT INTO publication_metrics (publication_id) VALUES ($1)", [pub]);
  await q("INSERT INTO outbox (queue, payload) VALUES ('render', $1)", [JSON.stringify({ articleId: id })]);
  await q("INSERT INTO outbox (queue, payload) VALUES ('publish', $1)", [JSON.stringify({ jobId: job })]);
  await q("INSERT INTO system_settings (key, value) VALUES ($1, '1'), ($2, '1')", [`engine:${id}`, `contrast:${id}`]);
  await q("UPDATE articles SET status=$2 WHERE id=$1", [id, status]);
  return { id, asset, job, acc };
}

describe.skipIf(!pool)("borrado definitivo de vídeos rechazados (SQL)", () => {
  beforeAll(async () => {
    await pool!.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await migrate(pool!, migrations);
  });
  afterAll(async () => pool?.end());

  it("borra TODO lo del rechazado y nada de otro vídeo; deja constancia en auditoría", async () => {
    const gone = await fullVideo("REJECTED");
    const keep = await fullVideo("REJECTED");
    // ajustes que NO son de este vídeo aunque contengan su id en medio, y uno global
    await q("INSERT INTO system_settings (key, value) VALUES ($1, '1'), ('channel:context', '1')", [`${gone.id}:otro`]);
    const r = await purgeArticle(pool!, gone.id, "test");
    expect(r).toEqual({ ok: true, paths: ["renders/x-1.mp4"], status: "REJECTED" });
    for (const [t, w] of [
      ["articles", "id=$1"],
      ["article_sources", "article_id=$1"],
      ["article_visuals", "article_id=$1"],
      ["editorial_reviews", "article_id=$1"],
      ["scripts", "article_id=$1"],
      ["media_assets", "article_id=$1"],
      ["outbox", "payload->>'articleId'=$1::text"]
    ] as const)
      expect(await count(t, w, [gone.id]), t).toBe(0);
    expect(await count("publication_jobs", "id=$1", [gone.job])).toBe(0);
    expect(await count("publications", "job_id=$1", [gone.job])).toBe(0);
    expect(await count("outbox", "payload->>'jobId'=$1::text", [gone.job])).toBe(0);
    expect(await count("system_settings", "key = ANY($1)", [[`engine:${gone.id}`, `contrast:${gone.id}`]])).toBe(0);
    // lo ajeno sigue: el otro vídeo entero, su cuenta, el ajuste con el id en medio y el global
    expect(await count("articles", "id=$1", [keep.id])).toBe(1);
    expect(await count("publication_jobs", "id=$1", [keep.job])).toBe(1);
    expect(
      await count("publication_metrics", "publication_id IN (SELECT id FROM publications WHERE job_id=$1)", [keep.job])
    ).toBe(1);
    expect(
      await count("system_settings", "key = ANY($1)", [[`engine:${keep.id}`, `${gone.id}:otro`, "channel:context"]])
    ).toBe(3);
    expect(await count("social_accounts", "id=$1", [gone.acc])).toBe(1);
    expect(await count("publication_metrics", "TRUE", [])).toBe(1);
    const log = (
      await q("SELECT actor, action, detail FROM audit_logs WHERE target=$1 AND action='article.purged'", [gone.id])
    )[0]!;
    expect(log).toMatchObject({
      actor: "test",
      action: "article.purged",
      detail: { status: "REJECTED", assets: 1, jobs: 1 }
    });
  });

  it("no borra lo que no está rechazado/fallido ni lo que llegó a publicarse; un id inválido no toca nada", async () => {
    const approved = await fullVideo("APPROVED");
    expect(await purgeArticle(pool!, approved.id)).toEqual({ ok: false, error: "not_purgeable", status: "APPROVED" });
    const published = await fullVideo("REJECTED", true);
    expect(await purgeArticle(pool!, published.id)).toEqual({ ok: false, error: "published", status: "REJECTED" });
    expect(await count("articles", "id = ANY($1::uuid[])", [[approved.id, published.id]])).toBe(2);
    expect(await count("media_assets", "article_id=$1", [published.id])).toBe(1);
    expect(await purgeArticle(pool!, "%")).toEqual({ ok: false, error: "not_found" });
    expect(await purgeArticle(pool!, "00000000-0000-4000-8000-000000000000")).toEqual({
      ok: false,
      error: "not_found"
    });
  });

  it("limpieza automática: solo rechazados con más días que el plazo; los fallidos solo a mano", async () => {
    const old = await fullVideo("REJECTED");
    const fresh = await fullVideo("REJECTED");
    const failed = await fullVideo("FAILED");
    await q("UPDATE articles SET status_at = now() - interval '8 days' WHERE id = ANY($1::uuid[])", [
      [old.id, failed.id]
    ]);
    const due = await rejectedOlderThan(pool!, 7);
    expect(due).toContain(old.id);
    expect(due).not.toContain(fresh.id);
    expect(due).not.toContain(failed.id);
    expect(await purgeableIds(pool!)).toEqual(expect.arrayContaining([old.id, fresh.id, failed.id]));
    expect((await purgeArticle(pool!, failed.id)).ok).toBe(true);
  });
});
