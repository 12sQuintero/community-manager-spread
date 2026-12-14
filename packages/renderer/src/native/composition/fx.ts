/**
 * EFECTOS DE LUZ en WebGL para los golpes clave. El motor nativo no ejecuta WebGL: cada efecto es un shader nuestro
 * (tools/webgl-fx/*.html), grabado una vez a un clip sobre negro (packages/renderer/assets/fx/*.mp4), que aquí se superpone con
 * mezcla «screen» (el negro desaparece y solo queda la luz). Es sutil a propósito: un destello de ≈ 1 s, nunca encima de un texto
 * que haya que leer en ese instante.
 */
import path from "node:path";
import { r3 } from "../domain/plan.js";
import type { N } from "../domain/plan.js";

const ASSETS = path.resolve(import.meta.dirname, "../../../assets/fx");
/** Duración del clip de impacto (s): un poco menos que el clip para que no llegue a repetirse. */
export const IMPACT_S = 1.15;

/** Destello de impacto (anillo de energía, chispas y fogonazo) centrado en (`cx`, `cy`), de lado `size`, que empieza en `at`. */
export function impactFx(o: { cx: number; cy: number; size: number; at: number }): N {
  return {
    k: "gif",
    x: Math.round(o.cx - o.size / 2),
    y: Math.round(o.cy - o.size / 2),
    w: Math.round(o.size),
    h: Math.round(o.size),
    vis: [r3(o.at), r3(o.at + IMPACT_S)],
    st: { path: path.join(ASSETS, "impact.mp4"), blend: "screen" }
  };
}
