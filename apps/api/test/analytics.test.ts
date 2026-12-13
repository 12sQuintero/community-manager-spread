import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDatabase, compactMetrics, createPool, migrate, receiveArticle } from "@cms/database";
import { analytics } from "../src/analytics.js";

/** Panorama y compactación de métricas con Postgres real. Solo borra sus propias filas (se miden diferencias, no totales). */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");

describe.skipIf(!DB)("analítica: días en la zona del canal, embudo real y métricas compactadas", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  const articles: string[] = [];
  const ids = { account: "", asset: "", job: "", pub: "" };
  const newArticle = async (tag: string) => {
    const a = await receiveArticle(pool, {
      sourceId: "an-test",
      externalId: randomUUID(),
      url: `https://e.example/${tag}`,
      title: `Analítica ${tag}`,
      content: "Texto. ".repeat(40)
    });
    articles.push(a.id);
    return a.id;
  };
  const daily = async (tz: string) =>
    Object.fromEntries((await analytics(pool, 3, tz)).daily.map((d) => [d.day, d.received]));

  beforeAll(async () => {
    await migrate(pool, migrations);
  });
  afterAll(async () => {
    if (ids.pub) {
      await pool.query("DELETE FROM publication_metrics WHERE publication_id=$1", [ids.pub]);
      await pool.query("DELETE FROM publications WHERE id=$1", [ids.pub]);
      await pool.query("DELETE FROM publication_jobs WHERE id=$1", [ids.job]);
      await pool.query("DELETE FROM media_assets WHERE id=$1", [ids.asset]);
      await pool.query("DELETE FROM social_accounts WHERE id=$1", [ids.account]);
    }
    for (const id of articles) {
      await pool.query("DELETE FROM scripts WHERE article_id=$1", [id]);
      await pool.query("DELETE FROM article_sources WHERE article_id=$1", [id]);
      await pool.query("DELETE FROM outbox WHERE payload->>'articleId'=$1", [id]);
      await pool.query("DELETE FROM articles WHERE id=$1", [id]);
    }
    await pool.end();
  });

  it("una noticia de las 00:30 en Madrid cuenta en su día (en UTC caería en el anterior)", async () => {
    const [m0, u0] = [await daily("Europe/Madrid"), await daily("UTC")];
    const id = await newArticle("medianoche");
    // hoy a las 00:30 hora de Madrid
    await pool.query(
      `UPDATE articles SET received_at = (date_trunc('day', now() AT TIME ZONE 'Europe/Madrid') + interval '30 minutes') AT TIME ZONE 'Europe/Madrid' WHERE id=$1`,
      [id]
    );
    const { rows } = await pool.query<{ md: string; ud: string }>(
      `SELECT to_char((received_at AT TIME ZONE 'Europe/Madrid')::date,'YYYY-MM-DD') md,
              to_char((received_at AT TIME ZONE 'UTC')::date,'YYYY-MM-DD') ud FROM articles WHERE id=$1`,
      [id]
    );
    const [m1, u1] = [await daily("Europe/Madrid"), await daily("UTC")];
    expect(rows[0]!.md).not.toBe(rows[0]!.ud); // en invierno y en verano, las 00:30 de Madrid son el día anterior en UTC
    expect(m1[rows[0]!.md]! - m0[rows[0]!.md]!).toBe(1);
    expect(u1[rows[0]!.ud]! - u0[rows[0]!.ud]!).toBe(1);
  });

  it("embudo: una rechazada con guion cuenta como «con guion», no se queda en «recibida»", async () => {
    const f0 = (await analytics(pool, 3)).funnel!;
    const id = await newArticle("rechazada");
    await pool.query("INSERT INTO scripts (article_id, body) VALUES ($1,'Guion.')", [id]);
    await pool.query("UPDATE articles SET status='REJECTED' WHERE id=$1", [id]);
    const f1 = (await analytics(pool, 3)).funnel!;
    expect(f1.received - f0.received).toBe(1);
    expect(f1.planned - f0.planned).toBe(1);
    expect(f1.approved - f0.approved).toBe(0);
  });

  it("compacta el historial: lo reciente entero; de lo viejo, la última BUENA de cada día y ningún error", async () => {
    const art = await newArticle("metricas");
    ids.account = (
      await pool.query(
        "INSERT INTO social_accounts (platform, label, credentials_encrypted, enabled) VALUES ('youtube','an-test','\\x00',false) RETURNING id"
      )
    ).rows[0].id;
    ids.asset = (
      await pool.query(
        "INSERT INTO media_assets (article_id, kind, path, validated, duration_ms) VALUES ($1,'video','/tmp/x.mp4',true,10000) RETURNING id",
        [art]
      )
    ).rows[0].id;
    ids.job = (
      await pool.query(
        "INSERT INTO publication_jobs (media_asset_id, account_id, idempotency_key, status) VALUES ($1,$2,$3,'PUBLISHED') RETURNING id",
        [ids.asset, ids.account, `an-${randomUUID()}`]
      )
    ).rows[0].id;
    ids.pub = (
      await pool.query(
        "INSERT INTO publications (job_id, remote_id, published_at) VALUES ($1,'V',now() - interval '20 days') RETURNING id",
        [ids.job]
      )
    ).rows[0].id;
    // día viejo: tres buenas y un error después; ayer: dos buenas (recientes, se quedan)
    const add = (ago: string, views: number | null, error: string | null) =>
      pool.query(
        "INSERT INTO publication_metrics (publication_id, fetched_at, views, error) VALUES ($1, now() - $2::interval, $3, $4)",
        [ids.pub, ago, views, error]
      );
    const oldDay = `date_trunc('day', now() - interval '10 days')`;
    for (const [h, v, e] of [
      [1, 10, null],
      [7, 20, null],
      [13, 30, null],
      [19, null, "token caducado"]
    ] as const)
      await pool.query(
        `INSERT INTO publication_metrics (publication_id, fetched_at, views, error) VALUES ($1, ${oldDay} + make_interval(hours => $2), $3, $4)`,
        [ids.pub, h, v, e]
      );
    await add("1 day", 40, null);
    await add("20 hours", 50, null);
    const removed = await compactMetrics(pool);
    expect(removed).toBeGreaterThanOrEqual(3);
    const left = (
      await pool.query<{ views: string | null; error: string | null }>(
        "SELECT views, error FROM publication_metrics WHERE publication_id=$1 ORDER BY fetched_at",
        [ids.pub]
      )
    ).rows;
    expect(left.map((r) => (r.views === null ? r.error : Number(r.views)))).toEqual([30, 40, 50]);
  });
});
