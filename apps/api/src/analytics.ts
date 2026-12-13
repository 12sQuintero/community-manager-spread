import type { Pool } from "pg";

/**
 * Analítica 360° para /admin: embudo editorial, rendimiento por plataforma, serie diaria, fuentes, calidad de la IA, motor de render y
 * lo que requiere atención. Solo lectura y sin datos sensibles (nunca credenciales, textos de noticias ni claves).
 * Son métricas de NUESTRO pipeline y, salvo la serie diaria (`days`), históricas; las vistas, la retención y los me gusta de cada red los
 * recoge el worker y los enseña «Retención real» (admin-retention.ts).
 */
export async function analytics(pool: Pool, days = 14, tz = "Europe/Madrid") {
  const d = Math.min(90, Math.max(1, Math.floor(days)));
  const q = async <T extends object>(sql: string, p: unknown[] = []) => (await pool.query<T>(sql, p)).rows;

  const [funnel] = await q<{
    received: number;
    planned: number;
    approved: number;
    rendered: number;
    published: number;
  }>(
    `WITH r AS (
       SELECT a.id, CASE
         WHEN EXISTS (SELECT 1 FROM media_assets m JOIN publication_jobs j ON j.media_asset_id=m.id WHERE m.article_id=a.id AND j.status='PUBLISHED') THEN 5
         WHEN a.status IN ('RENDERED') THEN 4
         WHEN a.status IN ('APPROVED','RENDERING','AWAITING_VIDEO_REVIEW') THEN 3
         WHEN a.status IN ('AWAITING_REVIEW') THEN 2
         -- rechazadas o fallidas: hasta donde llegaron de verdad (vídeo hecho, guion aprobado, guion escrito), no al nivel 1
         WHEN EXISTS (SELECT 1 FROM media_assets m WHERE m.article_id=a.id AND m.kind='video') THEN 4
         WHEN EXISTS (SELECT 1 FROM editorial_reviews e WHERE e.article_id=a.id AND e.decision='approve') THEN 3
         WHEN EXISTS (SELECT 1 FROM scripts sc WHERE sc.article_id=a.id)
           OR EXISTS (SELECT 1 FROM editorial_reviews e WHERE e.article_id=a.id) THEN 2
         ELSE 1 END AS lvl FROM articles a)
     SELECT count(*)::int received, count(*) FILTER (WHERE lvl>=2)::int planned, count(*) FILTER (WHERE lvl>=3)::int approved,
            count(*) FILTER (WHERE lvl>=4)::int rendered, count(*) FILTER (WHERE lvl>=5)::int published FROM r`
  );

  const platforms = await q<{
    platform: string;
    accounts: number;
    published: number;
    failed: number;
    unknown: number;
    pending: number;
    avg_minutes: number | null;
    last_at: string | null;
  }>(
    `SELECT s.platform, count(DISTINCT s.id)::int accounts,
            count(*) FILTER (WHERE j.status='PUBLISHED')::int published, count(*) FILTER (WHERE j.status='FAILED')::int failed,
            count(*) FILTER (WHERE j.status='UNKNOWN')::int unknown, count(*) FILTER (WHERE j.status IN ('PENDING','PROCESSING'))::int pending,
            round(avg(EXTRACT(EPOCH FROM (p.published_at - a.received_at))/60) FILTER (WHERE p.published_at IS NOT NULL))::int avg_minutes,
            max(p.published_at) last_at
     FROM social_accounts s
     LEFT JOIN publication_jobs j ON j.account_id=s.id
     LEFT JOIN publications p ON p.job_id=j.id
     LEFT JOIN media_assets m ON m.id=j.media_asset_id
     LEFT JOIN articles a ON a.id=m.article_id
     GROUP BY s.platform ORDER BY s.platform`
  );

  // días en la zona horaria del canal (no en la de la sesión de Postgres, normalmente UTC); publicadas por su fecha de publicación
  // real y fallidas por cuándo fallaron (status_at), no por la última vez que se tocó la fila (p. ej. «marcar como visto»)
  const daily = await q<{ day: string; received: number; published: number; failed: number }>(
    `WITH days AS (SELECT generate_series((now() AT TIME ZONE $2)::date - ($1 - 1), (now() AT TIME ZONE $2)::date, '1 day')::date AS d)
     SELECT to_char(days.d, 'YYYY-MM-DD') AS day,
            (SELECT count(*)::int FROM articles a WHERE (a.received_at AT TIME ZONE $2)::date=days.d) AS received,
            (SELECT count(*)::int FROM publications p WHERE p.published_at IS NOT NULL AND (p.published_at AT TIME ZONE $2)::date=days.d) AS published,
            (SELECT count(*)::int FROM publication_jobs j WHERE j.status='FAILED' AND (j.status_at AT TIME ZONE $2)::date=days.d) AS failed
     FROM days ORDER BY days.d`,
    [d, tz]
  );

  const sources = await q<{ name: string; articles: number; published: number }>(
    `SELECT COALESCE(s.name, 'sin fuente') AS name, count(DISTINCT a.id)::int articles,
            count(DISTINCT a.id) FILTER (WHERE j.status='PUBLISHED')::int published
     FROM articles a LEFT JOIN sources s ON s.id=a.source_id
     LEFT JOIN media_assets m ON m.article_id=a.id LEFT JOIN publication_jobs j ON j.media_asset_id=m.id
     GROUP BY 1 ORDER BY articles DESC LIMIT 8`
  );

  const [quality] = await q<{ reviewed: number; flagged: number }>(
    `SELECT count(*)::int reviewed, count(*) FILTER (WHERE needs_human_review)::int flagged FROM editorial_reviews`
  );
  const languages = await q<{ language: string; n: number }>(
    `SELECT COALESCE(language, '?') AS language, count(*)::int n FROM articles GROUP BY 1 ORDER BY n DESC LIMIT 6`
  );
  const categories = await q<{ category: string; n: number }>(
    `SELECT COALESCE(analysis->>'category', 'other') AS category, count(*)::int n FROM editorial_reviews GROUP BY 1 ORDER BY n DESC LIMIT 8`
  );
  const [render] = await q<{ n: number; avg_ms: number; min_ms: number | null; max_ms: number | null; failed: number }>(
    `SELECT count(*) FILTER (WHERE render_ms IS NOT NULL)::int n, COALESCE(round(avg(render_ms)),0)::int avg_ms, min(render_ms) min_ms, max(render_ms) max_ms,
            count(*) FILTER (WHERE status='FAILED')::int failed FROM render_jobs`
  );

  const attention = {
    scriptsWaiting: (await q<{ n: number }>(`SELECT count(*)::int n FROM articles WHERE status='AWAITING_REVIEW'`))[0]!
      .n,
    videosWaiting: (
      await q<{ n: number }>(`SELECT count(*)::int n FROM articles WHERE status='AWAITING_VIDEO_REVIEW'`)
    )[0]!.n,
    unknown: (await q<{ n: number }>(`SELECT count(*)::int n FROM publication_jobs WHERE status='UNKNOWN'`))[0]!.n,
    stuck: (
      await q<{ n: number }>(
        `SELECT count(*)::int n FROM publication_jobs WHERE status='PROCESSING' AND updated_at < now() - interval '1 hour'`
      )
    )[0]!.n,
    failedArticles: (
      await q<{ n: number }>(`SELECT count(*)::int n FROM articles WHERE status='FAILED' AND ack_at IS NULL`)
    )[0]!.n,
    failedPublications: (
      await q<{ n: number }>(`SELECT count(*)::int n FROM publication_jobs WHERE status='FAILED' AND ack_at IS NULL`)
    )[0]!.n,
    // fallos que ya has revisado («visto»): no cuentan arriba, pero se avisa de que existen
    acknowledged: (
      await q<{ n: number }>(
        `SELECT ((SELECT count(*) FROM articles WHERE status='FAILED' AND ack_at IS NOT NULL) + (SELECT count(*) FROM publication_jobs WHERE status='FAILED' AND ack_at IS NOT NULL))::int AS n`
      )
    )[0]!.n,
    disabledAccounts: (await q<{ n: number }>(`SELECT count(*)::int n FROM social_accounts WHERE NOT enabled`))[0]!.n
  };
  const errors = await q<{ error: string; n: number }>(
    `SELECT left(regexp_replace(last_error, '[0-9a-f]{8,}', '…', 'g'), 90) AS error, count(*)::int n FROM publication_jobs WHERE status IN ('FAILED','UNKNOWN') AND last_error IS NOT NULL GROUP BY 1 ORDER BY n DESC LIMIT 5`
  );

  return { days: d, funnel, platforms, daily, sources, quality, languages, categories, render, attention, errors };
}
