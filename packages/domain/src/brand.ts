/** Perfiles de marca: aspecto, narrador, ritmo y guion de un canal. Sin E/S; la base sale de la configuración. */
import { z } from "zod";
import type { Config } from "@cms/config";

/** Id fijo del perfil «Base calibrada» (la configuración por variables de entorno, tal cual). */
export const BASE_BRAND_ID = "base";

/** Perfil guardado. La paleta se valida contra `PALETTES` del renderer en el borde (API), no aquí. */
export const BrandProfile = z
  .object({
    id: z.string().min(1).max(64),
    name: z.string().trim().min(1).max(60),
    /** Nombre que se ve en la cabecera de portada y el cierre. */
    channel: z.string().trim().max(60),
    /** «auto» o el nombre de una paleta. */
    palette: z.string().trim().min(1).max(20),
    puppet: z.object({ narrator: z.boolean(), size: z.enum(["s", "m", "l"]) }).strict(),
    viral: z.object({ hook: z.boolean(), punch: z.boolean(), sfx: z.boolean(), cta: z.boolean() }).strict(),
    progressBar: z.boolean(),
    camera: z.boolean(),
    script: z.object({ text: z.string().max(1500), seconds: z.number().int().min(20).max(90) }).strict(),
    default: z.boolean()
  })
  .strict();
export type BrandProfile = z.infer<typeof BrandProfile>;

/** Los campos de `Config` que una marca puede sobrescribir. */
export type BrandConfig = Pick<
  Config,
  | "CHANNEL_BRAND"
  | "CHANNEL_PALETTE"
  | "PUPPET_NARRATOR"
  | "PUPPET_SIZE"
  | "VIRAL_HOOK"
  | "VIRAL_PUNCH"
  | "VIRAL_SFX"
  | "VIRAL_CTA"
  | "PROGRESS_BAR"
  | "RENDER_CAMERA"
  | "SCRIPT_SECONDS"
>;

/** «Base calibrada»: el perfil que reproduce exactamente la configuración actual. */
export function baseBrand(config: BrandConfig): BrandProfile {
  return {
    id: BASE_BRAND_ID,
    name: "Base calibrada",
    channel: config.CHANNEL_BRAND,
    palette: config.CHANNEL_PALETTE,
    puppet: { narrator: config.PUPPET_NARRATOR, size: config.PUPPET_SIZE },
    viral: { hook: config.VIRAL_HOOK, punch: config.VIRAL_PUNCH, sfx: config.VIRAL_SFX, cta: config.VIRAL_CTA },
    progressBar: config.PROGRESS_BAR,
    camera: config.RENDER_CAMERA,
    script: { text: "", seconds: config.SCRIPT_SECONDS },
    default: false
  };
}

/** Copia de la configuración con los campos de la marca sobrescritos (no muta la original). */
export function applyBrand<C extends BrandConfig>(config: C, brand: BrandProfile): C {
  return {
    ...config,
    CHANNEL_BRAND: brand.channel,
    CHANNEL_PALETTE: brand.palette,
    PUPPET_NARRATOR: brand.puppet.narrator,
    PUPPET_SIZE: brand.puppet.size,
    VIRAL_HOOK: brand.viral.hook,
    VIRAL_PUNCH: brand.viral.punch,
    VIRAL_SFX: brand.viral.sfx,
    VIRAL_CTA: brand.viral.cta,
    PROGRESS_BAR: brand.progressBar,
    RENDER_CAMERA: brand.camera,
    SCRIPT_SECONDS: brand.script.seconds
  };
}
