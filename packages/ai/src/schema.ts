/**
 * Esquema exacto de la respuesta para el modelo local («salida estructurada»): el servidor restringe la generación a JSON con la forma del
 * contrato (claves, tipos, enumeraciones, obligatorios), así un modelo pequeño no inventa claves ni deja el JSON a medias.
 *
 * Se manda una versión SIMPLIFICADA del esquema de zod: sin longitudes, patrones, formatos ni límites numéricos. Los conversores a gramática
 * (llama.cpp, el de Ollama) no admiten todos y algunos (longitudes de miles de caracteres) generan gramáticas enormes; esas reglas las sigue
 * comprobando zod después, como siempre. `LLM_SCHEMA=off` vuelve al modo «solo JSON» de antes.
 */
import { z } from "zod";

/** Lo que se envía al servidor: nombre (el dialecto OpenAI lo exige) y el JSON Schema. */
export interface LlmSchema {
  name: string;
  schema: Record<string, unknown>;
}

/** Reglas que valida zod después y que no se mandan a la gramática. */
const DROP = new Set([
  "$schema",
  "pattern",
  "format",
  "minLength",
  "maxLength",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "default"
]);

/** Copia del esquema sin las reglas de DROP, a cualquier profundidad (las claves de `properties` se conservan aunque se llamen igual). */
export function simplifySchema(node: unknown, inProperties = false): unknown {
  if (Array.isArray(node)) return node.map((x) => simplifySchema(x));
  if (!node || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node)) {
    if (!inProperties && DROP.has(k)) continue;
    out[k] = simplifySchema(v, !inProperties && (k === "properties" || k === "$defs" || k === "definitions"));
  }
  return out;
}

const cache = new WeakMap<z.ZodType, LlmSchema>();

/** Esquema para el modelo a partir del contrato de zod (la forma de ENTRADA: lo que el modelo escribe). */
export function llmSchema(name: string, s: z.ZodType): LlmSchema {
  let hit = cache.get(s);
  if (!hit) {
    const raw = z.toJSONSchema(s, { io: "input", unrepresentable: "any" });
    hit = { name, schema: simplifySchema(raw) as Record<string, unknown> };
    cache.set(s, hit);
  }
  return hit;
}

/** `LLM_SCHEMA=off` (o false/0) desactiva el esquema y deja el modo «solo JSON». */
export const schemaEnabled = (env: Record<string, string | undefined> = process.env): boolean =>
  !/^(off|false|0|no)$/i.test((env.LLM_SCHEMA ?? "").trim());

/** Servidores que rechazaron el esquema (versión antigua): no se les vuelve a mandar en este proceso. */
const refused = new Set<string>();
export const schemaRefused = (baseUrl: string) => refused.has(baseUrl);
export const markSchemaRefused = (baseUrl: string) => void refused.add(baseUrl);
