/** Perfiles de marca del panel: CRUD, duplicar y la «Base calibrada» (solo lectura, sale de la configuración). */
import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import type { Config } from "@cms/config";
import { deleteBrand, getBrand, listBrands, saveBrand } from "@cms/database";
import { BASE_BRAND_ID, BrandProfile, baseBrand } from "@cms/domain";
import { PALETTES } from "@cms/renderer";

const MAX_BRANDS = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/** Cuerpo de crear/editar: el perfil sin id (lo pone el servidor); estricto, como el esquema del dominio. */
const BrandBody = BrandProfile.omit({ id: true, default: true })
  .extend({ default: z.boolean().default(false) })
  .strict();

const clean = (s: string) => s.replace(CONTROL, "").trim();

/** Quita caracteres de control de los textos y comprueba la paleta; devuelve el perfil listo o un mensaje de error. */
function normalize(id: string, body: z.infer<typeof BrandBody>): { brand: BrandProfile } | { error: string } {
  const name = clean(body.name);
  if (!name) return { error: "Pon un nombre al perfil." };
  if (body.palette !== "auto" && !(body.palette in PALETTES)) return { error: "Esa paleta no existe." };
  const brand = {
    ...body,
    id,
    name,
    channel: clean(body.channel),
    script: { ...body.script, text: clean(body.script.text) }
  };
  return { brand };
}

/** Paletas disponibles con sus colores (para las muestras del panel). */
const palettes = () => Object.values(PALETTES).map((p) => ({ name: p.name, a: p.a, b: p.b, bg0: p.bg0, bg1: p.bg1 }));

export function registerAdminBrands(app: FastifyInstance, config: Config, pool: Pool) {
  const audit = (action: string, target: string, detail: object) =>
    pool.query("INSERT INTO audit_logs (actor, action, target, detail) VALUES ($1,$2,$3,$4)", [
      "admin-panel",
      action,
      target,
      JSON.stringify(detail)
    ]);

  app.get("/v1/admin/brands", async () => ({
    items: [
      { ...baseBrand(config), builtin: true },
      ...(await listBrands(pool)).map((b) => ({ ...b, builtin: false }))
    ],
    palettes: palettes(),
    max: MAX_BRANDS
  }));

  app.post("/v1/admin/brands", async (req, reply) => {
    const b = BrandBody.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "invalid_brand", issues: b.error.issues });
    if ((await listBrands(pool)).length >= MAX_BRANDS)
      return reply.code(409).send({ error: "too_many_brands", message: `Máximo ${MAX_BRANDS} perfiles.` });
    const n = normalize(randomUUID(), b.data);
    if ("error" in n) return reply.code(400).send({ error: "invalid_brand", message: n.error });
    await saveBrand(pool, n.brand);
    await audit("brand.created", n.brand.id, { name: n.brand.name, default: n.brand.default });
    return reply.code(201).send(n.brand);
  });

  app.put<{ Params: { id: string } }>("/v1/admin/brands/:id", async (req, reply) => {
    const { id } = req.params;
    if (id === BASE_BRAND_ID)
      return reply.code(409).send({ error: "builtin", message: "La base calibrada no se edita: duplícala." });
    if (!UUID.test(id)) return reply.code(400).send({ error: "invalid_id" });
    const b = BrandBody.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "invalid_brand", issues: b.error.issues });
    if (!(await getBrand(pool, id))) return reply.code(404).send({ error: "not_found" });
    const n = normalize(id, b.data);
    if ("error" in n) return reply.code(400).send({ error: "invalid_brand", message: n.error });
    await saveBrand(pool, n.brand);
    await audit("brand.updated", id, { name: n.brand.name, default: n.brand.default });
    return n.brand;
  });

  app.delete<{ Params: { id: string } }>("/v1/admin/brands/:id", async (req, reply) => {
    const { id } = req.params;
    if (id === BASE_BRAND_ID)
      return reply.code(409).send({ error: "builtin", message: "La base calibrada no se puede borrar." });
    if (!UUID.test(id)) return reply.code(400).send({ error: "invalid_id" });
    if (!(await deleteBrand(pool, id))) return reply.code(404).send({ error: "not_found" });
    await audit("brand.deleted", id, {});
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>("/v1/admin/brands/:id/duplicate", async (req, reply) => {
    const { id } = req.params;
    if (id !== BASE_BRAND_ID && !UUID.test(id)) return reply.code(400).send({ error: "invalid_id" });
    const src = id === BASE_BRAND_ID ? baseBrand(config) : await getBrand(pool, id);
    if (!src) return reply.code(404).send({ error: "not_found" });
    if ((await listBrands(pool)).length >= MAX_BRANDS)
      return reply.code(409).send({ error: "too_many_brands", message: `Máximo ${MAX_BRANDS} perfiles.` });
    // la base puede traer una duración fuera de rango (0 = guion corto): el perfil guardado necesita 20-90
    const seconds = Math.min(90, Math.max(20, src.script.seconds));
    const copy: BrandProfile = {
      ...src,
      id: randomUUID(),
      name: `${src.name} (copia)`.slice(0, 60),
      script: { ...src.script, seconds },
      default: false
    };
    await saveBrand(pool, copy);
    await audit("brand.duplicated", copy.id, { from: id });
    return reply.code(201).send(copy);
  });
}
