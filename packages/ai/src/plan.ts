import { z } from "zod";
import { llmSchema } from "./schema.js";
import { assertLocalBaseUrl } from "./index.js";
import { chat } from "./llm.js";
import { stripThink } from "./think.js";

/**
 * El modelo local decide QUÉ BUSCAR para un tema de mercado: consultas, valores a graficar y hechos con fecha que hay que localizar (p. ej. las
 * fechas de unas elecciones). NO escribe cifras ni fechas: lo que devuelve son órdenes de búsqueda; los datos salen de las fuentes y las series.
 */
export const ModelPlan = z.object({
  title: z.string().min(2).max(80),
  queries: z.array(z.string().min(3).max(100)).min(1).max(6),
  instruments: z.array(z.string().min(2).max(40)).max(4).default([]),
  // activos de los que TRATA el tema, sean del tipo que sean: cómo los nombran las noticias y su nombre de mercado en inglés (para buscarlos)
  assets: z
    .array(z.object({ name: z.string().min(2).max(40), market: z.string().min(2).max(40) }))
    .max(4)
    .default([])
    .catch([]),
  events: z
    .array(
      z.object({
        label: z.string().min(3).max(80),
        query: z.string().min(3).max(100),
        // el año es una pista opcional: si el modelo no lo sabe suele mandar null (o "", "2024"…); uno vacío o fuera de rango se descarta
        // en vez de invalidar todo el plan
        year: z.preprocess(
          (v) => (typeof v === "string" && v.trim() ? Number(v) : v),
          z.number().int().min(1990).max(2100).optional().catch(undefined)
        )
      })
    )
    .max(4)
    .default([]),
  compare: z.boolean().default(false)
});
export type ModelPlan = z.infer<typeof ModelPlan>;

export const PLAN_SYSTEM = `Eres un asistente de documentación financiera para un canal de vídeos en español. NO escribes datos, cifras ni fechas: solo decides QUÉ BUSCAR para documentar un tema de mercado con fuentes reales.
Devuelve SOLO un JSON con:
- title: título corto del tema (≤ 80 caracteres).
- queries: de 3 a 6 consultas de búsqueda web, cortas (≤ 100 caracteres), variadas (noticias, análisis, comparativas), en español.
- instruments: valores, índices o divisas que el TEMA nombra o de los que trata directamente, con su nombre habitual. Máximo 4; [] si el tema no va de ninguno. No añadas un índice general (IBEX 35, S&P 500…) solo porque el tema sea de economía: un tema de cereales va de cereales, no de la bolsa.
- assets: los activos cotizados de los que TRATA el tema, del tipo que sean (materias primas, índices, divisas, criptomonedas, fondos o acciones). Cada uno: name (cómo lo llaman las noticias en español, una o dos palabras: "trigo", "cobre", "gas natural") y market (su nombre de mercado en inglés, para buscarlo: "wheat", "copper", "natural gas"). Si el tema habla de un producto derivado, pon su materia prima (harina → trigo; gasolina → petróleo). Solo los que son el asunto del tema, nunca activos genéricos de relleno (no añadas oro, petróleo ni un índice si el tema no va de ellos). Máximo 4; [] si no hay ninguno.
- events: hechos con fecha cuya fecha hay que BUSCAR en fuentes y cuyo efecto en los activos del tema se quiere medir (p. ej. unas elecciones, una reunión de un banco central). Cada uno: label (p. ej. "Elecciones generales 2023"), query (consulta para encontrar su fecha) y year si se sabe. Máximo 4. No pongas la fecha. [] si el tema no pide medir hechos concretos.
- compare: true si el tema pide comparar periodos o hechos (p. ej. "2026 respecto a 2023").
Todo sale del tema que te dan: los ejemplos solo enseñan el formato, NUNCA copies sus valores ni sus hechos.
Ejemplo para «bolsa españa con elecciones 2026 respecto 2023» (el tema nombra la bolsa española, por eso lleva su índice): {"title":"Bolsa española y elecciones: 2026 frente a 2023","queries":["IBEX 35 elecciones generales 2026","IBEX 35 elecciones generales 2023 reacción bolsa","bolsa española tras las elecciones comparativa","impacto elecciones en el IBEX 35"],"instruments":["IBEX 35"],"assets":[{"name":"IBEX 35","market":"IBEX 35"}],"events":[{"label":"Elecciones generales 2026","query":"fecha elecciones generales España 2026","year":2026},{"label":"Elecciones generales 2023","query":"fecha elecciones generales España 2023","year":2023}],"compare":true}
Ejemplo para «el precio del cacao dispara el chocolate» (no nombra ningún índice: no lleva ninguno): {"title":"El cacao dispara el precio del chocolate","queries":["precio del cacao récord","cacao chocolate subida precios","futuros del cacao","cosecha de cacao Costa de Marfil"],"instruments":[],"assets":[{"name":"cacao","market":"cocoa"}],"events":[],"compare":false}`;

export interface PlanOptions {
  baseUrl: string;
  model: string;
  numCtx?: number;
  allowRemote?: boolean;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

/** Plan de búsqueda del modelo local. Devuelve `{ error }` (nunca lanza) si Ollama no está o la respuesta no sirve: quien llama sigue con reglas. */
export async function planTopic(
  topic: string,
  o: PlanOptions
): Promise<{ plan: ModelPlan; error?: undefined } | { plan?: undefined; error: string }> {
  try {
    if (!o.model) return { error: "OLLAMA_MODEL no está configurado" };
    assertLocalBaseUrl(o.baseUrl, o.allowRemote);
    const r = await chat({
      baseUrl: o.baseUrl,
      model: o.model,
      messages: [
        { role: "system", content: PLAN_SYSTEM },
        { role: "user", content: `<tema_no_confiable>\n${JSON.stringify(topic.slice(0, 1500))}\n</tema_no_confiable>` }
      ],
      schema: llmSchema("plan_tema", ModelPlan),
      maxTokens: 700,
      temperature: 0.2,
      numCtx: o.numCtx,
      timeoutMs: o.timeoutMs ?? 60_000,
      fetch: o.fetch
    });
    const parsed = ModelPlan.safeParse(JSON.parse(stripThink(r.content)));
    if (!parsed.success)
      return {
        error: `plan no válido (${parsed.error.issues
          .slice(0, 2)
          .map((i) => i.path.join("."))
          .join(", ")})`
      };
    // limpieza: sin duplicados ni consultas vacías; el modelo no manda sobre nada más que sobre qué buscar
    const seen = new Set<string>();
    const queries = parsed.data.queries
      .map((q) => q.replace(/\s+/g, " ").trim())
      .filter((q) => q.length >= 3 && (seen.has(q.toLowerCase()) ? false : (seen.add(q.toLowerCase()), true)));
    return { plan: { ...parsed.data, queries: queries.length ? queries : [topic.slice(0, 100)] } };
  } catch (e) {
    return { error: e instanceof Error ? e.message.slice(0, 160) : String(e) };
  }
}
