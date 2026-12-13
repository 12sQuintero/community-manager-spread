/** Estado compartido de la sección WebGL: historial en `settings`, rutas de ficheros y enlaces firmados. */
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import path from "node:path";
import { z } from "zod";
import { getSetting, setSetting } from "@cms/database";
import { safeEq } from "./safe-eq.js";

export interface Item {
  id: string;
  prompt: string;
  at: string;
  parent?: string;
  /** "acts" = generada por actos (plan → mundo → actos). */
  mode?: "acts";
  video?: boolean;
  /** Datos del vídeo grabado: duración, título/descripción para publicar, texto narrado y opciones de sonido usadas. */
  seconds?: number;
  title?: string;
  description?: string;
  hashtags?: string[];
  narration?: string;
  audio?: { voice: string; sfx: boolean };
  /** Vídeo enviado al sistema de publicación (id en «Vídeos»). */
  articleId?: string;
}
export type Job = { state: "running" | "done" | "error"; message?: string };
export interface Ctx {
  app: FastifyInstance;
  config: Config;
  pool: Pool;
  sign: (id: string, exp: number) => string;
  jobs: Map<string, Job>;
}
export const HISTORY = "webgl:history";
export const KEEP = 40;
export const htmlKey = (id: string) => `webgl:html:${id}`;
export const ID = /^[0-9a-f-]{36}$/;
export const Body = z.object({
  prompt: z.string().trim().min(3, "describe la idea (mín. 3 caracteres)").max(12_000),
  /** "acts": historias largas por partes (plan → mundo → un acto por llamada). */
  mode: z.enum(["single", "acts"]).optional(),
  from: z.string().regex(ID).optional(),
  /** true = llamar al modelo aunque ya exista una escena con la misma idea («Generar de nuevo»). */
  force: z.boolean().optional()
});

/** Idea normalizada (minúsculas, sin acentos ni signos ni espacios repetidos) para reconocer el mismo prompt. */
export const samePrompt = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    // letras y números de CUALQUIER alfabeto: un prompt en cirílico o con solo emojis no comparte caché con otro
    .replace(/[^\p{L}\p{N}\p{Extended_Pictographic}]+/gu, " ")
    .trim();
/** CSP de la vista previa: la página del modelo corre en un origen opaco (sandbox), sin red ni acceso al panel. */
export const FRAME_CSP =
  "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";

/** Avisa al panel de los errores de JavaScript de la escena (el iframe aislado no se puede leer desde fuera: se lo cuenta él). */
export const RELAY =
  '<script>addEventListener("error",function(e){parent.postMessage({webglError:String(e.message||e)},"*")});</script>';
export const withRelay = (html: string) =>
  /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + RELAY) : RELAY + html;
/** Rondas de autocorrección: si la escena falla al probarla, el modelo recibe el error y la corrige (con navegador disponible). */
export const REPAIRS = 2;

export const mp4 = (c: Ctx, id: string) => path.join(c.config.DATA_ROOT, "webgl", `${id}.mp4`);
export const history = async (c: Ctx) => (await getSetting<Item[]>(c.pool, HISTORY)) ?? [];
export const signed = (c: Ctx, kind: "frame" | "media", id: string) => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  // el tipo va dentro de la firma: un enlace de la vista previa no sirve para descargar el vídeo (ni al revés)
  return `/webgl-${kind}/${id}${kind === "media" ? ".mp4" : ""}?exp=${exp}&sig=${c.sign(`${kind}:${id}`, exp)}`;
};
export const okSig = (c: Ctx, kind: "frame" | "media", id: string, q: { exp?: string; sig?: string }) => {
  const exp = Number(q.exp);
  return (
    ID.test(id) &&
    Number.isInteger(exp) &&
    exp >= Date.now() / 1000 &&
    typeof q.sig === "string" &&
    safeEq(q.sig, c.sign(`${kind}:${id}`, exp))
  );
};

/** Guarda en el historial lo que se supo al grabar o publicar. */
export async function patchItem(c: Ctx, id: string, patch: Partial<Item>) {
  await setSetting(
    c.pool,
    HISTORY,
    (await history(c)).map((x) => (x.id === id ? { ...x, ...patch } : x))
  );
}
