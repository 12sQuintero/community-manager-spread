import type { Pool } from "pg";
import { reviewFrames } from "@cms/renderer";
import { getSetting, setSetting } from "@cms/database";
import { resolveInside } from "@cms/storage";
import { msg } from "../shared.js";

/**
 * Revisor de fotogramas tras el render (ver @cms/renderer frame-review.ts): mide el vídeo definitivo, guarda la hoja de fotogramas
 * junto a él (`renders/<id>-frames.jpg`, la enseña el editor del panel) y añade sus avisos a los de la revisión del montaje.
 * Nunca bloquea: si ffmpeg falla, el vídeo sigue adelante sin hoja.
 */
export async function reviewRenderedFrames(o: {
  pool: Pool;
  id: string;
  root: string;
  video: string;
  ffmpeg: string;
  durationSec: number;
  log: { warn(o: object, m: string): void };
  review?: typeof reviewFrames;
}): Promise<string[]> {
  try {
    const r = await (o.review ?? reviewFrames)(o.video, {
      ffmpeg: o.ffmpeg,
      sheet: resolveInside(o.root, "renders", `${o.id}-frames.jpg`),
      duration: o.durationSec
    });
    // los avisos del montaje (línea de tiempo del plan) se conservan; los de fotogramas de un render anterior se sustituyen
    const prev =
      (await getSetting<{ warnings?: string[] }>(o.pool, `visual_lint:${o.id}`).catch(() => undefined))?.warnings ?? [];
    const warnings = [...prev.filter((w) => !w.startsWith("Fotogramas:")), ...r.warnings];
    if (warnings.length) await setSetting(o.pool, `visual_lint:${o.id}`, { at: new Date().toISOString(), warnings });
    if (r.warnings.length)
      o.log.warn({ id: o.id, n: r.warnings.length }, `revisor de fotogramas: ${r.warnings.join(" | ").slice(0, 500)}`);
    return r.warnings;
  } catch (e) {
    o.log.warn({ id: o.id }, `revisor de fotogramas omitido (${msg(e)})`);
    return [];
  }
}
