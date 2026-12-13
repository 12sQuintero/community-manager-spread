/**
 * Motor 3D de la sección WebGL: Three.js (MIT) sobre WebGL 2. Las escenas se ejecutan AISLADAS y sin red, así que no pueden cargarlo
 * de un CDN: lo empaquetamos nosotros desde el paquete npm (versión fijada) como un script clásico que define `window.THREE` y lo
 * inyectamos en la página antes del código del modelo. Se construye una vez por proceso (≈ 0,3 s) y se guarda en memoria.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

/** Carpeta del paquete `three` (su package.json no se exporta: se localiza por su punto de entrada). */
const threeDir = () => path.resolve(path.dirname(createRequire(import.meta.url).resolve("three")), "..");

let cached: Promise<string> | undefined;

/** Three.js como script clásico (IIFE) que deja `THREE` en `window`. */
export function threeBundle(): Promise<string> {
  cached ??= (async () => {
    const { build } = await import("esbuild");
    const r = await build({
      stdin: { contents: 'export * from "three";', resolveDir: threeDir() },
      bundle: true,
      format: "iife",
      globalName: "THREE",
      minify: true,
      write: false,
      legalComments: "inline",
      target: "es2022",
      logLevel: "silent"
    });
    return r.outputFiles[0]!.text.replace(/<\/script/gi, "<\\/script");
  })();
  return cached;
}

/** Versión de Three.js que se inyecta (para el prompt y el registro). */
export const THREE_VERSION = (
  JSON.parse(readFileSync(path.join(threeDir(), "package.json"), "utf8")) as { version: string }
).version;

/** Inyecta Three.js justo después de <head> (o al principio) para que `THREE` exista antes del código de la escena. */
export async function withThree(html: string): Promise<string> {
  if (!/\bTHREE\b/.test(html)) return html; // escenas 2D: no se carga el motor (ahorra ≈ 700 KB y tiempo de arranque)
  const tag = `<script>${await threeBundle()}</script>`;
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + tag) : tag + html;
}
