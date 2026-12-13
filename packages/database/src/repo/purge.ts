import type { Pool } from "pg";
import { audit, withTx } from "./core.js";

/** Estados que se pueden borrar por completo: vídeo rechazado o que falló. Nunca uno aprobado, en curso o publicado. */
export const PURGEABLE = ["REJECTED", "FAILED"] as const;

export type PurgeResult =
  | { ok: true; paths: string[]; status: string }
  | { ok: false; error: "not_found" | "not_purgeable" | "published"; status?: string };

/**
 * Borra de la base de datos TODO lo de un artículo rechazado o fallido (fuentes, análisis, guiones, renders, recursos, envíos
 * cancelados, ajustes por artículo) en una transacción. Devuelve las rutas de sus recursos para borrar los ficheros después.
 * Si alguna publicación llegó a salir (remote_id), no se toca: lo publicado no se borra desde aquí.
 */
export async function purgeArticle(pool: Pool, id: string, actor = "admin-panel"): Promise<PurgeResult> {
  // el id entra en un LIKE: solo UUID (sin comodines % ni _)
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
    return { ok: false, error: "not_found" };
  return withTx(pool, async (c) => {
    // FOR UPDATE: nadie cambia el estado del artículo mientras se borra (p. ej. «regenerar» desde FAILED)
    const row = (
      await c.query<{ status: string; correlation_id: string | null }>(
        "SELECT status, correlation_id FROM articles WHERE id=$1 FOR UPDATE",
        [id]
      )
    ).rows[0];
    if (!row) return { ok: false, error: "not_found" };
    if (!(PURGEABLE as readonly string[]).includes(row.status))
      return { ok: false, error: "not_purgeable", status: row.status };
    // trabajos de publicación del artículo (cuelgan de sus recursos), bloqueados hasta el final
    const jobIds = (
      await c.query<{ id: string }>(
        "SELECT j.id FROM publication_jobs j JOIN media_assets m ON m.id = j.media_asset_id WHERE m.article_id=$1 FOR UPDATE OF j",
        [id]
      )
    ).rows.map((r) => r.id);
    // lo que llegó a publicarse en una red NO se borra desde aquí
    const live = await c.query(
      "SELECT 1 FROM publications WHERE job_id = ANY($1::uuid[]) AND (remote_id IS NOT NULL OR published_at IS NOT NULL) LIMIT 1",
      [jobIds]
    );
    if (live.rowCount) return { ok: false, error: "published", status: row.status };
    const paths = (await c.query<{ path: string }>("SELECT path FROM media_assets WHERE article_id=$1", [id])).rows.map(
      (r) => r.path
    );
    // orden de las claves foráneas: hijos antes que padres (publication_metrics cae en cascada con publications)
    await c.query("DELETE FROM publications WHERE job_id = ANY($1::uuid[])", [jobIds]);
    await c.query("DELETE FROM publication_jobs WHERE id = ANY($1::uuid[])", [jobIds]);
    await c.query("DELETE FROM media_assets WHERE article_id=$1", [id]);
    await c.query("DELETE FROM render_jobs WHERE script_id IN (SELECT id FROM scripts WHERE article_id=$1)", [id]);
    await c.query("DELETE FROM scripts WHERE article_id=$1", [id]);
    await c.query("DELETE FROM editorial_reviews WHERE article_id=$1", [id]);
    await c.query("DELETE FROM article_visuals WHERE article_id=$1", [id]);
    await c.query("DELETE FROM article_sources WHERE article_id=$1", [id]);
    // mensajes pendientes de la cola que apuntan a este artículo o a sus trabajos (si no, un worker los procesaría sin artículo)
    await c.query(
      "DELETE FROM outbox WHERE dispatched_at IS NULL AND (payload->>'articleId' = $1 OR payload->>'jobId' = ANY($2::text[]))",
      [id, jobIds]
    );
    // ajustes por artículo: su clave es «prefijo:<id>» (engine:, contrast:, dossier:, article_context:…); solo los que ACABAN en el id
    await c.query("DELETE FROM system_settings WHERE key LIKE '%:' || $1", [id]);
    await c.query("DELETE FROM articles WHERE id=$1", [id]);
    // queda constancia (el registro de auditoría no se borra)
    await audit(c, actor, "article.purged", id, row.correlation_id ?? undefined, {
      status: row.status,
      assets: paths.length,
      jobs: jobIds.length
    });
    return { ok: true, paths, status: row.status };
  });
}

/** Ids de vídeos rechazados hace más de `days` días (para la limpieza automática). */
export async function rejectedOlderThan(pool: Pool, days: number): Promise<string[]> {
  const r = await pool.query<{ id: string }>(
    "SELECT id FROM articles WHERE status='REJECTED' AND COALESCE(status_at, received_at) < now() - make_interval(days => $1::int) ORDER BY 1",
    [days]
  );
  return r.rows.map((x) => x.id);
}

/** Ids de todos los vídeos que se pueden borrar ahora (rechazados y fallidos). */
export async function purgeableIds(pool: Pool): Promise<string[]> {
  const r = await pool.query<{ id: string }>("SELECT id FROM articles WHERE status = ANY($1::text[]) ORDER BY 1", [
    [...PURGEABLE]
  ]);
  return r.rows.map((x) => x.id);
}
