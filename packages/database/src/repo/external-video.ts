/**
 * Vídeo hecho FUERA del pipeline de noticias (p. ej. la sección «WebGL (creativo)») convertido en un vídeo aprobado (RENDERED) para
 * publicarlo con el sistema de siempre (cuentas, opciones de TikTok, trabajos idempotentes). No encola análisis ni render: el MP4 ya existe.
 * Idempotente por `externalId`: importar dos veces devuelve el mismo artículo y actualiza el vídeo.
 */
import type { Pool } from "pg";
import { audit, withTx } from "./core.js";

export interface ExternalVideoInput {
  externalId: string;
  title: string;
  description: string;
  hashtags: string[];
  /** Texto narrado (o el prompt si no hay voz): queda como guion del vídeo. */
  script: string;
  videoPath: string;
  sha256: string;
  durationMs: number;
  language: string;
  /** Origen para la fuente y la URL (p. ej. «webgl»). */
  origin: string;
}

export async function importExternalVideo(
  pool: Pool,
  v: ExternalVideoInput
): Promise<{ id: string; created: boolean }> {
  return withTx(pool, async (c) => {
    const s = await c.query<{ id: string }>(
      "INSERT INTO sources (name, kind, slug) VALUES ($1,'rss',$1) ON CONFLICT (slug) DO UPDATE SET name = sources.name RETURNING id",
      [v.origin]
    );
    const url = `https://${v.origin}.local/${v.externalId}`;
    const ins = await c.query<{ id: string; correlation_id: string }>(
      `INSERT INTO articles (source_id, external_id, url, title, content, language, status)
       VALUES ($1,$2,$3,$4,$5,$6,'RENDERED')
       ON CONFLICT (source_id, external_id) DO UPDATE SET title=EXCLUDED.title, content=EXCLUDED.content, status='RENDERED'
       RETURNING id, correlation_id, (xmax = 0) AS created`,
      [s.rows[0]!.id, v.externalId, url, v.title.slice(0, 100), v.script, v.language]
    );
    const row = ins.rows[0] as { id: string; correlation_id: string; created: boolean };
    const analysis = {
      title: v.title.slice(0, 100),
      description: v.description.slice(0, 2000),
      hashtags: v.hashtags.slice(0, 10),
      category: "economy",
      urgency: 0,
      facts: [{ statement: v.title, excerpt: v.title }],
      script: v.script,
      needsHumanReview: false
    };
    await c.query("DELETE FROM editorial_reviews WHERE article_id=$1", [row.id]);
    await c.query(
      `INSERT INTO editorial_reviews (article_id, model, analysis, needs_human_review, decision, decided_by)
       VALUES ($1,$2,$3,false,'approve','admin-panel')`,
      [row.id, v.origin, JSON.stringify(analysis)]
    );
    await c.query(
      "INSERT INTO scripts (article_id, body) VALUES ($1,$2) ON CONFLICT (article_id) DO UPDATE SET body=EXCLUDED.body",
      [row.id, v.script]
    );
    await c.query(
      `INSERT INTO media_assets (article_id, kind, path, sha256, duration_ms, validated) VALUES ($1,'video',$2,$3,$4,true)
       ON CONFLICT (article_id, kind) DO UPDATE SET path=EXCLUDED.path, sha256=EXCLUDED.sha256, duration_ms=EXCLUDED.duration_ms, validated=true`,
      [row.id, v.videoPath, v.sha256, v.durationMs]
    );
    await audit(c, "admin-panel", "video.imported", row.id, row.correlation_id, {
      origin: v.origin,
      externalId: v.externalId
    });
    return { id: row.id, created: row.created };
  });
}
