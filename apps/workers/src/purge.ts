import type { Pool } from "pg";
import { purgeArticle, rejectedOlderThan } from "@cms/database";
import { removeArticleFiles } from "@cms/storage";

/**
 * Limpieza automática: los vídeos RECHAZADOS hace más de `days` días se borran por completo (base de datos y ficheros), para
 * que el volumen de datos de Docker no crezca sin fin. Mientras tanto se pueden reabrir y corregir desde el panel.
 */
export async function purgeRejected(
  pool: Pool,
  root: string,
  days: number,
  log: { info: (o: object, m: string) => void; warn: (o: object, m: string) => void }
) {
  if (days <= 0) return { count: 0, freedBytes: 0 };
  let count = 0;
  let freedBytes = 0;
  for (const id of await rejectedOlderThan(pool, days)) {
    try {
      const r = await purgeArticle(pool, id, "auto-purge");
      if (!r.ok) continue;
      freedBytes += await removeArticleFiles(root, id, r.paths);
      count++;
    } catch (e) {
      log.warn({ id, error: (e as Error).message }, "limpieza: no se pudo borrar un vídeo rechazado");
    }
  }
  if (count) log.info({ count, freedMB: Math.round(freedBytes / 1048576) }, "limpieza: vídeos rechazados borrados");
  return { count, freedBytes };
}
