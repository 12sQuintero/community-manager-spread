/** Marca del vídeo: se resuelve UNA vez al empezar el render y su configuración viaja en `d.config` a todos los motores. */
import { PALETTES } from "@cms/renderer";
import { resolveArticleBrand, setSetting } from "@cms/database";
import { applyBrand } from "@cms/domain";
import type { Deps } from "../handlers.js";

/**
 * Devuelve las dependencias con la configuración sobrescrita por la marca del artículo (la elegida o la predeterminada). Sin marca, o si
 * la resolución falla, queda la configuración tal cual (base calibrada) y se avisa en el registro: el render no se cae por esto.
 * Anota en `brand_used:<id>` qué marca se aplicó (el editor la muestra).
 */
export async function withChosenBrand(d: Deps, id: string): Promise<Deps> {
  try {
    const brand = await resolveArticleBrand(d.pool, id);
    await setSetting(
      d.pool,
      `brand_used:${id}`,
      brand ? { id: brand.id, name: brand.name } : { id: "base", name: "Base calibrada" }
    ).catch(() => undefined);
    if (!brand) return d;
    if (brand.palette !== "auto" && !(brand.palette in PALETTES))
      d.log.warn({ id, palette: brand.palette }, "marca: la paleta ya no existe; se usa la automática");
    return { ...d, config: applyBrand(d.config, brand) };
  } catch (e) {
    d.log.warn({ id, err: String(e) }, "marca: no se pudo resolver; se usa la base calibrada");
    return d;
  }
}
