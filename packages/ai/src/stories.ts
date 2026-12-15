import { z } from "zod";
import { llmSchema } from "./schema.js";
import { assertLocalBaseUrl } from "./index.js";
import { chat } from "./llm.js";
import { stripThink } from "./think.js";

/**
 * HISTORIAS DE LA BOLSA: de una idea genérica («la operación que arruinó a un inversor») a dos o tres CASOS REALES entre los que
 * elegir. El modelo solo propone QUÉ caso y dónde buscarlo: no escribe cifras ni fechas. Cada propuesta se comprueba después con su
 * artículo de Wikipedia (la fuente del guion) y con la serie real del activo en esos años; la que no tiene fuente no se ofrece.
 */
export const StoryProposals = z.object({
  stories: z
    .array(
      z.object({
        title: z.string().min(4).max(80),
        why: z.string().max(160).default(""),
        /** Título o consulta para encontrar su artículo en Wikipedia. */
        wiki: z.string().min(3).max(90),
        asset: z.object({ name: z.string().min(2).max(40), market: z.string().min(2).max(40) }),
        fromYear: z.coerce.number().int().min(1970).max(2100),
        toYear: z.coerce.number().int().min(1970).max(2100)
      })
    )
    .min(1)
    .max(3)
});
export type StoryProposal = z.infer<typeof StoryProposals>["stories"][number];

export const STORIES_SYSTEM = `Eres documentalista de un canal de vídeos sobre la bolsa, en español. Te dan una IDEA genérica de vídeo y propones hasta 3 CASOS REALES, famosos y bien documentados de la historia de los mercados que la ilustren. NO escribes cifras, fechas exactas ni el guion: solo dices qué caso es y dónde documentarlo.
Devuelve SOLO un JSON: {"stories":[{...}]} y cada caso con:
- title: titular corto del caso (≤ 80 caracteres), con su protagonista por su nombre.
- why: por qué encaja con la idea (≤ 160 caracteres), sin cifras.
- wiki: el título de su artículo en Wikipedia en español (o una consulta corta para encontrarlo).
- asset: el activo cotizado cuyo gráfico cuenta la historia (el índice, la acción o la materia prima): name (cómo se le llama en español) y market (su nombre de mercado en inglés, para buscarlo). Si la empresa quebró o ya no cotiza, pon el índice de su mercado.
- fromYear y toYear: los años que abarca la historia (aproximados; como mucho 15 años).
Solo casos que ocurrieron de verdad y que conozcas bien; si dudas de uno, no lo pongas. Casos distintos entre sí (otro protagonista, otra época).
Ejemplo para «la operación que hundió un banco»: {"stories":[{"title":"Nick Leeson y la quiebra del banco Barings","why":"Un solo operador ocultó pérdidas hasta tumbar un banco centenario","wiki":"Nick Leeson","asset":{"name":"Nikkei 225","market":"Nikkei 225"},"fromYear":1994,"toYear":1995}]}`;

export interface StoriesOptions {
  baseUrl: string;
  model: string;
  numCtx?: number;
  allowRemote?: boolean;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

/** Propuestas del modelo local. Devuelve `{ error }` (nunca lanza) si Ollama no está o la respuesta no sirve. */
export async function proposeStories(
  idea: string,
  o: StoriesOptions
): Promise<{ stories: StoryProposal[]; error?: undefined } | { stories?: undefined; error: string }> {
  try {
    if (!o.model) return { error: "OLLAMA_MODEL no está configurado" };
    assertLocalBaseUrl(o.baseUrl, o.allowRemote);
    const r = await chat({
      baseUrl: o.baseUrl,
      model: o.model,
      messages: [
        { role: "system", content: STORIES_SYSTEM },
        { role: "user", content: `<idea_no_confiable>\n${JSON.stringify(idea.slice(0, 600))}\n</idea_no_confiable>` }
      ],
      schema: llmSchema("historias", StoryProposals),
      maxTokens: 900,
      temperature: 0.4,
      numCtx: o.numCtx,
      timeoutMs: o.timeoutMs ?? 90_000,
      fetch: o.fetch
    });
    const parsed = StoryProposals.safeParse(JSON.parse(stripThink(r.content)));
    if (!parsed.success)
      return {
        error: `propuesta no válida (${parsed.error.issues
          .slice(0, 2)
          .map((i) => i.path.join("."))
          .join(", ")})`
      };
    // sin repetir caso (por título o por artículo)
    const seen = new Set<string>();
    const stories = parsed.data.stories.filter((s) => {
      const k = s.wiki.toLowerCase().trim();
      return seen.has(k) ? false : (seen.add(k), true);
    });
    return { stories };
  } catch (e) {
    return { error: e instanceof Error ? e.message.slice(0, 160) : String(e) };
  }
}
