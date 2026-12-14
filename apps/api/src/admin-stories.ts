import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import {
  articlesLastHour,
  getChannelContext,
  parseArticleVisuals,
  receiveArticle,
  setArticleContext,
  setArticleVisuals,
  setSetting
} from "@cms/database";
import { proposeStories, type StoryProposal } from "@cms/ai";
import { historicInstrument, lookupAsset, storyChart, type Instrument, type StoredStory } from "@cms/market";
import { searchWiki } from "@cms/media-search";

/**
 * «HISTORIAS DE BOLSA»: de una idea genérica a dos o tres casos reales entre los que elegir. El modelo solo propone el caso; aquí se
 * comprueba cada uno: su artículo de Wikipedia (será la fuente del guion) y la serie real del activo en esos años (será el gráfico).
 * Un caso sin fuente no se ofrece; sin serie se ofrece avisando de que saldrá sin gráfico. La persona elige antes de crear nada.
 */
interface Checked {
  title: string;
  why: string;
  source: { title: string; url: string; text: string };
  story?: StoredStory;
  chart?: { name: string; from: string; to: string; changePct: number; days: number };
  notes: string[];
}
interface Entry {
  at: number;
  idea: string;
  stories: Checked[];
}
const cache = new Map<string, Entry>();
const TTL = 30 * 60 * 1000;

/** Solo tests: sustituyen al modelo y a la red. */
export const storiesDeps: {
  planner?: (idea: string) => Promise<{ stories?: StoryProposal[]; error?: string }>;
  wiki?: typeof searchWiki;
  instrument?: (p: StoryProposal) => Promise<Instrument | undefined>;
  chart?: typeof storyChart;
  resetLimit?: () => void;
} = {};

/** El activo de la propuesta: un índice mundial o un valor del catálogo por su nombre; si no, se busca por su nombre de mercado. */
async function instrumentOf(p: StoryProposal): Promise<Instrument | undefined> {
  return (
    (await historicInstrument("", p.asset.name, { lookupCompanies: false })) ??
    (await lookupAsset({ name: p.asset.name, market: p.asset.market }).catch(() => undefined))
  );
}

/** Comprueba una propuesta: fuente obligatoria (sin artículo no se ofrece), serie opcional (sin ella saldría sin gráfico). */
async function checkStory(p: StoryProposal, lang: string): Promise<Checked | undefined> {
  const hit = (await (storiesDeps.wiki ?? searchWiki)(p.wiki, { lang, limit: 1 }).catch(() => []))[0];
  if (!hit?.content) return undefined;
  const notes: string[] = [];
  const text = hit.content.slice(0, 6000);
  const instrument = await (storiesDeps.instrument ?? instrumentOf)(p).catch(() => undefined);
  const story = instrument ? { instrument, fromYear: p.fromYear, toYear: p.toYear } : undefined;
  const c = story ? await (storiesDeps.chart ?? storyChart)(story, text).catch(() => undefined) : undefined;
  if (!instrument) notes.push(`No se encontró el activo «${p.asset.name}»: el vídeo saldría sin gráfico.`);
  else if (!c)
    notes.push(`Sin datos de ${instrument.name} entre ${p.fromYear} y ${p.toYear}: el vídeo saldría sin gráfico.`);
  return {
    title: p.title,
    why: p.why,
    source: { title: hit.title, url: hit.url, text },
    story: c ? story : undefined,
    chart: c ? { name: c.name, from: c.dates[0]!, to: c.asOf, changePct: c.changePct, days: c.kept.length } : undefined,
    notes
  };
}

/** Guarda las propuestas comprobadas (30 min, como mucho 50) y devuelve su token. */
function remember(idea: string, stories: Checked[]): string {
  const now = Date.now();
  for (const [k, v] of cache) if (now - v.at > TTL) cache.delete(k);
  while (cache.size >= 50) cache.delete(cache.keys().next().value as string);
  const token = randomBytes(16).toString("hex");
  cache.set(token, { at: now, idea, stories });
  return token;
}

/** Contexto de canal y casillas de creación del artículo, igual que en el resto de vías del panel. */
async function applyCreateOptions(
  pool: Pool,
  id: string,
  created: boolean,
  body: { context?: unknown; visuals?: unknown }
) {
  const c = body.context;
  const isCtx = typeof c === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c);
  if (c === "none" || (isCtx && (await getChannelContext(pool, c as string))))
    await setArticleContext(pool, id, c as string);
  const vis = parseArticleVisuals(body.visuals);
  if (vis && created) await setArticleVisuals(pool, id, vis);
}

/** Crea el artículo de la historia elegida: la fuente es Wikipedia y el activo con sus años se guarda aparte. */
async function createStoryArticle(pool: Pool, config: Config, e: Entry, s: Checked) {
  const key = createHash("sha256").update(`${s.source.url}|${s.title}`).digest("hex").slice(0, 24);
  // la fuente del guion es el artículo de Wikipedia: el guion solo puede contar lo que dice (misma regla que una noticia)
  const content = `HISTORIA DE LA BOLSA (caso real). Idea del vídeo: ${e.idea}\n\nFuente: Wikipedia, «${s.source.title}».\n\n${s.source.text}`;
  const r = await receiveArticle(pool, {
    sourceId: "admin",
    externalId: `story:${key}`,
    url: s.source.url,
    title: s.title,
    content: content.slice(0, 100_000),
    language: config.CONTENT_LANGUAGE
  });
  // el activo y los años se guardan aparte: el guionista recibe sus cierres reales y el render, su gráfico
  if (s.story) await setSetting(pool, `story:${r.id}`, s.story);
  return r;
}

export function registerAdminStories(app: FastifyInstance, config: Config, pool: Pool) {
  let calls: number[] = [];
  storiesDeps.resetLimit = () => {
    calls = [];
  };
  const limited = () => {
    const now = Date.now();
    calls = calls.filter((t) => now - t < 60_000);
    if (calls.length >= 6) return true;
    calls.push(now);
    return false;
  };
  const planner = (idea: string) =>
    (
      storiesDeps.planner ??
      ((x: string) =>
        proposeStories(x, {
          baseUrl: config.OLLAMA_BASE_URL,
          model: config.OLLAMA_MODEL,
          numCtx: config.OLLAMA_NUM_CTX,
          allowRemote: config.ALLOW_REMOTE_OLLAMA
        }))
    )(idea);

  app.post<{ Body: { q?: unknown } }>("/v1/admin/sources/stories", async (req, reply) => {
    if (limited()) return reply.code(429).send({ error: "too_many_requests" });
    const q = typeof req.body?.q === "string" ? req.body.q.replace(/\s+/g, " ").trim().slice(0, 600) : "";
    if (q.length < 3) return reply.code(400).send({ error: "query_too_short" });
    const pr = await planner(q);
    if (!pr.stories)
      return reply.code(503).send({
        error: "model_unavailable",
        message: `El modelo local no pudo proponer historias (${pr.error ?? "sin respuesta"}). Comprueba que Ollama está en marcha.`
      });
    const checked = (await Promise.all(pr.stories.map((p) => checkStory(p, config.CONTENT_LANGUAGE)))).filter(
      (x): x is Checked => !!x
    );
    return {
      token: remember(q, checked),
      // lo descartado se dice: el modelo propuso un caso del que no hay artículo
      dropped: pr.stories.length - checked.length,
      stories: checked.map((s) => ({
        title: s.title,
        why: s.why,
        source: { title: s.source.title, url: s.source.url },
        chart: s.chart ?? null,
        notes: s.notes
      }))
    };
  });

  app.post<{ Body: { token?: unknown; index?: unknown; context?: unknown; visuals?: unknown } }>(
    "/v1/admin/sources/stories/create",
    async (req, reply) => {
      const body = req.body ?? {};
      const e = cache.get(typeof body.token === "string" ? body.token : "");
      const s = e?.stories[Number.isInteger(body.index) ? (body.index as number) : -1];
      if (!e || !s)
        return reply.code(410).send({ error: "expired", message: "La propuesta caducó: vuelve a pedir historias." });
      if (config.INGEST_MAX_PER_HOUR > 0 && (await articlesLastHour(pool)) >= config.INGEST_MAX_PER_HOUR)
        return reply.code(429).send({ error: "ingest_rate_limited", limitPerHour: config.INGEST_MAX_PER_HOUR });
      const r = await createStoryArticle(pool, config, e, s);
      await applyCreateOptions(pool, r.id, r.created, body);
      return reply
        .code(r.created ? 202 : 200)
        .send({ status: r.created ? "accepted" : "duplicate", id: r.id, notes: s.notes });
    }
  );
}
