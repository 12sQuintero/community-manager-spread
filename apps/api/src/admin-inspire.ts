/**
 * «Inspirarse en referencias» (sección Marca): a partir de enlaces de cuentas o vídeos que funcionan, entiende POR QUÉ funcionan (datos
 * públicos: duración, gancho escrito, reacción del público, cuándo se publicó, sonido, temas…) y propone una receta y una marca PROPIAS.
 * Nunca descarga vídeos ni imágenes; el texto de terceros solo se analiza y un control anti-copia rechaza las frases repetidas.
 */
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import type { Config } from "@cms/config";
import { viralRecipe } from "@cms/ai";
import { baseBrand } from "@cms/domain";
import {
  collectRefs,
  copiedPhrase,
  fallbackRecipe,
  firstSentence,
  reportSummary,
  viralReport,
  type RefPost
} from "@cms/inspiration";

const Body = z
  .object({
    urls: z.array(z.string().max(400)).min(1).max(3),
    niche: z.string().trim().min(3).max(600),
    posts: z.number().int().min(5).max(60).default(30)
  })
  .strict();

export interface InspireDeps {
  collect?: typeof collectRefs;
  recipe?: typeof viralRecipe;
}

/** Publicaciones de todos los enlaces (uno tras otro, para no saturar a la web) y los avisos de los que fallaron. */
async function collectAll(urls: string[], limit: number, bin: string, collect: typeof collectRefs) {
  const posts: RefPost[] = [];
  const warnings: string[] = [];
  for (const u of new Set(urls)) {
    const r = await collect(u, { bin, limit });
    posts.push(...r.posts);
    if (r.warning) warnings.push(r.warning);
  }
  return { posts, warnings };
}

export function registerAdminInspire(app: FastifyInstance, config: Config, pool: Pool, deps: InspireDeps = {}) {
  const collect = deps.collect ?? collectRefs;
  const recipeOf = deps.recipe ?? viralRecipe;
  let running = false;

  app.post("/v1/admin/brands/inspire", async (req, reply) => {
    const b = Body.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "invalid_body", issues: b.error.issues });
    // una consulta a la vez: cada enlace son decenas de peticiones a la web de origen
    if (running) return reply.code(429).send({ error: "busy", message: "Ya hay un análisis en marcha." });
    running = true;
    try {
      const { posts, warnings } = await collectAll(b.data.urls, b.data.posts, config.GALLERY_DL_PATH, collect);
      if (!posts.length)
        return reply
          .code(422)
          .send({ error: "no_posts", message: "No se ha podido leer ninguna publicación.", warnings });
      const report = viralReport(posts);
      const sources = posts.flatMap((p) => [p.text, p.spoken ?? ""]).filter(Boolean);
      const examples = report.examples.map((e) => e.hook);
      const r = await recipeOf(
        { report: reportSummary(report), examples, niche: b.data.niche },
        {
          baseUrl: config.OLLAMA_BASE_URL,
          model: config.OLLAMA_MODEL,
          numCtx: config.OLLAMA_NUM_CTX,
          allowRemote: config.ALLOW_REMOTE_OLLAMA,
          copied: (t) => copiedPhrase(t, sources)
        }
      );
      const recipe = r.recipe ?? fallbackRecipe(report);
      if (r.error) warnings.push(`receta sin modelo (${r.error}): solo con los datos`);
      const copies = r.recipe ? r.copies.length : 0;
      if (copies) warnings.push(`se quitaron ideas que repetían frases de las referencias (${copies})`);
      const base = baseBrand(config);
      const brandDraft = {
        ...base,
        name: "Receta de referencias",
        script: {
          text: recipe.instruccion_guionista.slice(0, 1500),
          seconds: Math.max(20, Math.min(90, recipe.receta.duracion_s))
        }
      };
      await pool.query("INSERT INTO audit_logs (actor, action, target, detail) VALUES ($1,$2,$3,$4)", [
        "admin-panel",
        "brand.inspire",
        "brands",
        JSON.stringify({ urls: b.data.urls.length, posts: posts.length, viral: report.viral, model: !r.error })
      ]);
      return {
        report: { ...report, examples: report.examples.map((e) => ({ ...e, hook: firstSentence(e.hook) })) },
        recipe,
        recipeFrom: r.error ? "datos" : "modelo",
        brandDraft,
        warnings
      };
    } finally {
      running = false;
    }
  });
}
