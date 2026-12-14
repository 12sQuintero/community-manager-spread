/** Perfiles de marca (claves `brand:<uuid>` de `system_settings`, sin migración) y su elección por vídeo. */
import type { Pool } from "pg";
import { BASE_BRAND_ID, BrandProfile } from "@cms/domain";
import { withTx } from "./core.js";

const PREFIX = "brand:";
/** Prefijo de la elección de un vídeo (`article_context:<id>` = `brand:<uuid>` o `brand:base`). */
export const BRAND_CHOICE_PREFIX = "brand:";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lee y valida el valor guardado; un valor corrupto se ignora (no rompe el listado ni el render). */
function parse(value: unknown): BrandProfile | undefined {
  const r = BrandProfile.safeParse(value);
  return r.success ? r.data : undefined;
}

/** Todos los perfiles guardados (sin la base): el predeterminado primero, luego por nombre. */
export async function listBrands(pool: Pool): Promise<BrandProfile[]> {
  const rows = (
    await pool.query<{ value: unknown }>("SELECT value FROM system_settings WHERE key LIKE $1", [`${PREFIX}%`])
  ).rows;
  return rows
    .map((r) => parse(r.value))
    .filter((b): b is BrandProfile => !!b)
    .sort((a, b) => Number(b.default) - Number(a.default) || a.name.localeCompare(b.name, "es"));
}

export async function getBrand(pool: Pool, id: string): Promise<BrandProfile | undefined> {
  if (!UUID.test(id)) return undefined;
  const r = await pool.query<{ value: unknown }>("SELECT value FROM system_settings WHERE key=$1", [`${PREFIX}${id}`]);
  return parse(r.rows[0]?.value);
}

/** Guarda un perfil (alta o cambio). Si es el predeterminado, quita la marca a los demás en la misma transacción. */
export async function saveBrand(pool: Pool, brand: BrandProfile): Promise<void> {
  await withTx(pool, async (c) => {
    if (brand.default)
      await c.query(
        "UPDATE system_settings SET value = jsonb_set(value, '{default}', 'false'), updated_at=now() WHERE key LIKE $1 AND key <> $2",
        [`${PREFIX}%`, `${PREFIX}${brand.id}`]
      );
    await c.query(
      "INSERT INTO system_settings (key, value, updated_at) VALUES ($1,$2,now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()",
      [`${PREFIX}${brand.id}`, JSON.stringify(brand)]
    );
  });
}

/** Borra un perfil; `false` si no existía. */
export async function deleteBrand(pool: Pool, id: string): Promise<boolean> {
  return ((await pool.query("DELETE FROM system_settings WHERE key=$1", [`${PREFIX}${id}`])).rowCount ?? 0) > 0;
}

/** El perfil marcado como predeterminado, si lo hay. */
export async function getDefaultBrand(pool: Pool): Promise<BrandProfile | undefined> {
  const r = await pool.query<{ value: unknown }>(
    "SELECT value FROM system_settings WHERE key LIKE $1 AND value->>'default'='true' ORDER BY updated_at DESC LIMIT 1",
    [`${PREFIX}%`]
  );
  return parse(r.rows[0]?.value);
}

/** Id de marca de una elección `brand:<id>`; `undefined` si la elección no es de marca. */
export function brandIdOfChoice(choice: string | undefined): string | undefined {
  return choice?.startsWith(BRAND_CHOICE_PREFIX) ? choice.slice(BRAND_CHOICE_PREFIX.length) : undefined;
}

/**
 * Marca que se aplica a un artículo: la elegida al crearlo (`brand:<id>`), o la predeterminada; `undefined` = la base (configuración
 * tal cual): elección de otra cosa que no es marca con «none»/cuenta se trata como «sin elección de marca».
 */
export async function resolveArticleBrand(pool: Pool, articleId: string): Promise<BrandProfile | undefined> {
  const row = await pool.query<{ value: unknown }>("SELECT value FROM system_settings WHERE key=$1", [
    `article_context:${articleId}`
  ]);
  const id = brandIdOfChoice(typeof row.rows[0]?.value === "string" ? (row.rows[0].value as string) : undefined);
  if (id === BASE_BRAND_ID) return undefined;
  if (id) {
    const chosen = await getBrand(pool, id);
    if (chosen) return chosen;
  }
  return getDefaultBrand(pool);
}
