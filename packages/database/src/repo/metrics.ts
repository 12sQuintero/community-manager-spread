/** Métricas de audiencia. */
import type { Platform } from "@cms/contracts";
import type { Pool } from "pg";

// ---------- métricas de audiencia (retención real) ----------
export interface MetricsDueRow {
  publication_id: string;
  remote_id: string;
  published_at: string;
  platform: Platform;
  config: Record<string, unknown>;
  credentials_encrypted: Buffer;
  account_id: string;
  account_label: string;
}

/** Publicaciones con id remoto de los últimos `maxAgeDays` días cuya última medición tiene más de `minGapHours` horas (o ninguna). */
export async function publicationsDueForMetrics(
  pool: Pool,
  o: { platforms: string[]; maxAgeDays?: number; minGapHours?: number; limit?: number }
): Promise<MetricsDueRow[]> {
  const r = await pool.query<MetricsDueRow>(
    `SELECT p.id AS publication_id, p.remote_id, p.published_at, s.platform, s.config, s.credentials_encrypted, s.id AS account_id,
            s.label AS account_label
     FROM publications p JOIN publication_jobs j ON j.id=p.job_id JOIN social_accounts s ON s.id=j.account_id
     WHERE p.remote_id IS NOT NULL AND p.published_at IS NOT NULL AND s.enabled AND s.platform = ANY($1)
       AND p.published_at > now() - make_interval(days => $2)
       AND NOT EXISTS (SELECT 1 FROM publication_metrics x WHERE x.publication_id=p.id AND x.fetched_at > now() - make_interval(hours => $3))
     ORDER BY p.published_at DESC LIMIT $4`,
    [o.platforms, o.maxAgeDays ?? 30, o.minGapHours ?? 6, o.limit ?? 25]
  );
  return r.rows;
}

export interface MetricsInput {
  views?: number;
  avgViewSec?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
  reach?: number;
  retention?: { at: number; ratio: number }[];
  unavailable?: string[];
}

/** Guarda una medición (o el error de la consulta, para verlo en el panel sin reintentar en bucle). */
export async function saveMetrics(
  pool: Pool,
  publicationId: string,
  m: MetricsInput | { error: string }
): Promise<void> {
  const e = "error" in m ? m.error.slice(0, 300) : null;
  const x = "error" in m ? {} : m;
  await pool.query(
    `INSERT INTO publication_metrics (publication_id, views, avg_view_sec, likes, comments, shares, saves, reach, retention, unavailable, error)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [
      publicationId,
      x.views ?? null,
      x.avgViewSec ?? null,
      x.likes ?? null,
      x.comments ?? null,
      x.shares ?? null,
      x.saves ?? null,
      x.reach ?? null,
      x.retention?.length ? JSON.stringify(x.retention) : null,
      x.unavailable ?? [],
      e
    ]
  );
}

export interface LatestMetricsRow {
  publication_id: string;
  /** Noticia del vídeo: la misma pieza publicada en varias redes comparte este id. */
  article_id: string;
  platform: string;
  account_label: string;
  title: string;
  remote_url: string | null;
  published_at: string;
  fetched_at: string;
  views: string | null;
  avg_view_sec: number | null;
  likes: string | null;
  comments: string | null;
  shares: string | null;
  saves: string | null;
  reach: string | null;
  retention: { at: number; ratio: number }[] | null;
  unavailable: string[];
  error: string | null;
  duration_ms: number | null;
  timeline: unknown;
}

/**
 * Última medición BUENA de cada publicación de los últimos `days` días (un fallo posterior, p. ej. un token caducado, no borra los datos
 * que ya había), con la línea de tiempo y la duración del vídeo; `error` es el del último intento (null si fue bien).
 */
export async function latestMetrics(pool: Pool, days = 30): Promise<LatestMetricsRow[]> {
  const r = await pool.query<LatestMetricsRow>(
    `SELECT DISTINCT ON (x.publication_id) x.publication_id, a.id AS article_id, s.platform, s.label AS account_label, a.title,
            p.remote_url, p.published_at,
            x.fetched_at, x.views, x.avg_view_sec, x.likes, x.comments, x.shares, x.saves, x.reach, x.retention, x.unavailable,
            (SELECT e.error FROM publication_metrics e WHERE e.publication_id=x.publication_id
              ORDER BY e.fetched_at DESC LIMIT 1) AS error,
            m.duration_ms, m.timeline
     FROM publication_metrics x JOIN publications p ON p.id=x.publication_id JOIN publication_jobs j ON j.id=p.job_id
     JOIN social_accounts s ON s.id=j.account_id JOIN media_assets m ON m.id=j.media_asset_id JOIN articles a ON a.id=m.article_id
     WHERE p.published_at > now() - make_interval(days => $1)
     ORDER BY x.publication_id, (x.error IS NOT NULL), x.fetched_at DESC`,
    [days]
  );
  return r.rows;
}

/**
 * Compacta el historial de métricas (crece ≈ 4 filas al día por publicación): lo de los últimos `keepDays` días se queda entero; de lo
 * anterior, solo la última medición BUENA de cada día (la evolución de vistas sigue) y ningún error viejo. Nunca borra la última
 * medición buena de una publicación (es la última buena de su día). Devuelve cuántas filas borró.
 */
export async function compactMetrics(pool: Pool, keepDays = 7): Promise<number> {
  const r = await pool.query(
    `DELETE FROM publication_metrics x
     WHERE x.fetched_at < now() - make_interval(days => $1::int)
       AND (x.error IS NOT NULL OR EXISTS (
         SELECT 1 FROM publication_metrics y
         WHERE y.publication_id = x.publication_id AND y.error IS NULL
           AND y.fetched_at::date = x.fetched_at::date AND y.fetched_at > x.fetched_at))`,
    [keepDays]
  );
  return r.rowCount ?? 0;
}
