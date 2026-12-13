/** Borrado DEFINITIVO de vídeos rechazados o fallidos: base de datos y ficheros (el volumen de Docker deja de crecer). */
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { purgeArticle, purgeableIds } from "@cms/database";
import { removeArticleFiles } from "@cms/storage";
import { UUID } from "../schema.js";

/** Borra un vídeo por completo; `freedBytes` = espacio liberado en disco. */
export async function purgeVideo(config: Config, pool: Pool, id: string) {
  const r = await purgeArticle(pool, id);
  if (!r.ok) return r;
  return { ...r, freedBytes: await removeArticleFiles(config.DATA_ROOT, id, r.paths) };
}

export function registerPurgeRoutes(app: FastifyInstance, config: Config, pool: Pool) {
  app.get("/v1/admin/videos/purge/summary", async () => ({ count: (await purgeableIds(pool)).length }));
  app.delete<{ Params: { id: string } }>("/v1/admin/videos/:id", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const r = await purgeVideo(config, pool, req.params.id);
    if (r.ok) return { ok: true, freedBytes: r.freedBytes };
    if (r.error === "not_found") return reply.code(404).send({ error: "not_found" });
    return reply.code(409).send({
      error: r.error,
      message:
        r.error === "published"
          ? "Este vídeo llegó a publicarse: no se borra desde aquí."
          : `Solo se borran vídeos rechazados o fallidos (este está en ${r.status}).`
    });
  });
  // todos los rechazados y fallidos de una vez; el fallo de uno (p. ej. permisos de un fichero) no corta los demás
  app.post("/v1/admin/videos/purge", async (req) => {
    let count = 0;
    let freedBytes = 0;
    const failed: string[] = [];
    for (const id of await purgeableIds(pool)) {
      try {
        const r = await purgeVideo(config, pool, id);
        if (r.ok) {
          count++;
          freedBytes += r.freedBytes;
        }
      } catch (e) {
        failed.push(id);
        req.log.warn({ id, error: (e as Error).message }, "borrado: no se pudo completar un vídeo");
      }
    }
    return { count, freedBytes, ...(failed.length ? { failed } : {}) };
  });
}
