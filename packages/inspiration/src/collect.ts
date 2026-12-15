/**
 * Lee los datos PÚBLICOS de las publicaciones de una cuenta o de un vídeo con gallery-dl (programa aparte, GPL-2.0; no se incluye su
 * código): `-J` solo imprime los datos, nunca descarga vídeos ni imágenes. Sin cookies ni configuración del usuario (`--config-ignore`):
 * lo que pide iniciar sesión (Instagram, la mayoría de las veces) se avisa y no se usa.
 */
import { execFile } from "node:child_process";
import { postsFromGalleryDl } from "./normalize.js";
import type { RefPost } from "./types.js";

/** Webs admitidas como referencia (redes de vídeo corto y similares). */
const HOSTS = [
  "tiktok.com",
  "instagram.com",
  "bsky.app",
  "x.com",
  "twitter.com",
  "reddit.com",
  "threads.net",
  "threads.com",
  "pinterest.com",
  "pinterest.es",
  "tumblr.com"
];

/** URL https de una web admitida; si no, el motivo. */
export function checkRefUrl(raw: string): { url: string } | { error: string } {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { error: `no es una dirección válida: ${raw.slice(0, 80)}` };
  }
  if (u.protocol !== "https:") return { error: `solo https: ${u.host}` };
  const host = u.hostname.toLowerCase();
  if (!HOSTS.some((h) => host === h || host.endsWith(`.${h}`)))
    return { error: `web no admitida como referencia: ${host}` };
  return { url: u.toString() };
}

export interface CollectOptions {
  /** Ejecutable de gallery-dl. */
  bin?: string;
  /** Publicaciones como máximo por enlace. */
  limit?: number;
  timeoutMs?: number;
  /** Para las pruebas. */
  run?: (bin: string, args: string[], timeoutMs: number) => Promise<string>;
}

const runProcess = (bin: string, args: string[], timeoutMs: number) =>
  new Promise<string>((resolve, reject) =>
    execFile(bin, args, { timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 }, (err, stdout) =>
      // gallery-dl sale con código ≠ 0 cuando algo falla, pero imprime igualmente lo que sí pudo leer
      stdout ? resolve(stdout) : reject(err ?? new Error("sin salida"))
    )
  );

/** Mensaje claro para los errores típicos (sesión, bloqueo, no existe). Instagram responde «no existe» cuando falta la sesión. */
function explain(e: string, host = ""): string {
  if ((host === "instagram.com" || host.endsWith(".instagram.com")) && /not ?found|could not be found/i.test(e))
    return "pide iniciar sesión (o la cuenta no existe): no se usa";
  if (/login|log in|cookies|authenticat|private|PolarisProfile/i.test(e)) return "pide iniciar sesión: no se usa";
  if (/blocked|403|429|rate/i.test(e)) return "la web ha bloqueado la consulta";
  if (/not ?found|404|could not be found|Unable to resolve/i.test(e)) return "no se encuentra";
  return e.slice(0, 160);
}

/** Publicaciones de un enlace (perfil o publicación). Nunca lanza: los fallos vuelven en `warning`. */
export async function collectRefs(
  raw: string,
  o: CollectOptions = {}
): Promise<{ posts: RefPost[]; warning?: string }> {
  const ok = checkRefUrl(raw);
  if ("error" in ok) return { posts: [], warning: ok.error };
  const limit = Math.max(1, Math.min(o.limit ?? 30, 60));
  const args = ["--config-ignore", "-J", "--post-range", `1-${limit}`, "--sleep-request", "0.5", ok.url];
  try {
    const out = await (o.run ?? runProcess)(o.bin ?? "gallery-dl", args, o.timeoutMs ?? 120_000);
    const { posts, errors } = postsFromGalleryDl(JSON.parse(out));
    const warning = !posts.length
      ? explain(errors[0] ?? "no ha devuelto publicaciones", new URL(ok.url).hostname)
      : undefined;
    return { posts: posts.slice(0, limit), warning: warning && `${new URL(ok.url).hostname}: ${warning}` };
  } catch (e) {
    const msg =
      (e as NodeJS.ErrnoException).code === "ENOENT"
        ? "gallery-dl no está instalado"
        : explain(String((e as Error).message));
    return { posts: [], warning: `${new URL(ok.url).hostname}: ${msg}` };
  }
}
