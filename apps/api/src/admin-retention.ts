import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { latestMetrics } from "@cms/database";
import {
  aggregateRetention,
  analyzeRetention,
  powerLaw,
  type RetentionReport,
  type VideoTimeline
} from "@cms/renderer";

const num = (v: string | number | null) => (v === null || v === undefined ? undefined : Number(v));

/** Suma de dos contadores que pueden faltar (si faltan los dos, sigue faltando). */
const add = (a?: number, b?: number) => (a === undefined && b === undefined ? undefined : (a ?? 0) + (b ?? 0));

/**
 * La ley de potencia es de VÍDEOS: la misma noticia publicada en varias redes es un solo vídeo (suma de vistas y compartidos);
 * si no, seis publicaciones del mismo vídeo parecerían seis éxitos distintos y el reparto saldría «equilibrado».
 */
export function byVideo(
  rows: { article_id: string }[],
  items: { title: string; platform: string; views?: number; shares?: number }[]
) {
  const by = new Map<string, { title: string; platform: string; views?: number; shares?: number }>();
  items.forEach((it, k) => {
    const id = rows[k]!.article_id;
    const c = by.get(id);
    by.set(
      id,
      c
        ? {
            ...c,
            platform: c.platform.split(" + ").includes(it.platform) ? c.platform : `${c.platform} + ${it.platform}`,
            views: add(c.views, it.views),
            shares: add(c.shares, it.shares)
          }
        : { title: it.title, platform: it.platform, views: it.views, shares: it.shares }
    );
  });
  return [...by.values()];
}

/**
 * Retención real (solo lectura): la última medición de cada publicación, su curva cruzada con las escenas del vídeo y las conclusiones
 * agregadas. Lo recoge el worker cada METRICS_INTERVAL_MIN minutos con los permisos de lectura de estadísticas de cada cuenta.
 */
export async function retention(pool: Pool, days = 30) {
  const d = Math.min(90, Math.max(1, Math.floor(days) || 30));
  const rows = await latestMetrics(pool, d);
  const reports: RetentionReport[] = [];
  const items = rows.map((r) => {
    const tl = r.timeline as VideoTimeline | null;
    const dur = (r.duration_ms ?? 0) / 1000;
    const report = r.retention && tl?.scenes?.length && dur > 0 ? analyzeRetention(r.retention, dur, tl) : undefined;
    if (report) reports.push(report);
    return {
      publicationId: r.publication_id,
      platform: r.platform,
      account: r.account_label,
      title: r.title,
      url: r.remote_url,
      publishedAt: r.published_at,
      fetchedAt: r.fetched_at,
      views: num(r.views),
      avgViewSec: r.avg_view_sec ?? undefined,
      durationSec: dur || undefined,
      likes: num(r.likes),
      comments: num(r.comments),
      shares: num(r.shares),
      saves: num(r.saves),
      reach: num(r.reach),
      unavailable: r.unavailable,
      error: r.error ?? undefined,
      curve: r.retention ?? undefined,
      report
    };
  });
  return {
    days: d,
    items,
    insights: aggregateRetention(reports),
    powerLaw: powerLaw(byVideo(rows, items))
  };
}

export function registerAdminRetention(app: FastifyInstance, pool: Pool) {
  app.get<{ Querystring: { days?: string } }>("/v1/admin/retention", async (req) =>
    retention(pool, Number(req.query.days) || 30)
  );
}
