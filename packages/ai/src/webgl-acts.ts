import { z } from "zod";
import { AiError, assertLocalBaseUrl, ollamaDown, type OllamaStats } from "./index.js";
import { chat, type ChatRequest } from "./llm.js";
import { chatStream, type StreamProgress } from "./llm-stream.js";
import { stripThink } from "./think.js";
import { WEBGL_SYSTEM, type WebglOptions } from "./webgl.js";
import { normalizePlan } from "./webgl-plan.js";

/**
 * Modo «por actos» de la sección WebGL, para historias largas que un modelo local no escribe bien de una vez:
 *  1. PLAN (JSON pequeño): actores, actos con tiempos, guion de sonido y datos para publicar.
 *  2. MUNDO: el modelo crea UNA vez todos los objetos (fragmento JS).
 *  3. ACTOS: una llamada por acto, `function actN(t, k)` que solo anima los objetos del mundo.
 * Nuestro código monta la página (plantilla + mundo + actos + línea de tiempo), así que la estructura no depende del modelo:
 * cada fotograma ejecuta los actos ya pasados en su final (k = 1) y el actual en su progreso, lo que da continuidad
 * determinista. Cada parte es corta (menos cortes y errores), se prueba sola y se corrige sola.
 */
export const ActPlan = z
  .object({
    title: z.string().trim().min(1).max(90),
    duration: z.number().min(4).max(40),
    actors: z
      .array(z.object({ id: z.string().regex(/^[a-z][A-Za-z0-9]{0,30}$/), desc: z.string().max(400) }))
      .min(1)
      .max(12),
    acts: z
      .array(
        z.object({
          title: z.string().max(80),
          from: z.number().min(0),
          to: z.number(),
          action: z.string().max(700),
          camera: z.string().max(240).default("")
        })
      )
      .min(2)
      .max(6),
    lines: z.array(z.object({ t: z.number().min(0), who: z.string().max(20), text: z.string().max(220) })).max(24),
    sfx: z.array(z.object({ t: z.number().min(0), k: z.enum(["whoosh", "pop", "hit"]) })).max(12),
    description: z.string().max(300).default(""),
    hashtags: z.array(z.string().max(40)).max(5).default([])
  })
  .refine(
    (p) => p.acts[0]?.from === 0 && p.acts.every((a, i) => a.to > a.from && (i === 0 || a.from === p.acts[i - 1]!.to)),
    {
      message: "los actos deben ser contiguos y empezar en 0"
    }
  );
export type ActPlan = z.infer<typeof ActPlan>;

export const ACT_PLAN_SYSTEM = `Eres director de animación. Conviertes la idea o guion de la persona en un PLAN de vídeo vertical (9:16) de como mucho 40 s, dividido en 2 a 6 ACTOS contiguos, para animarlo luego en Three.js parte por parte.
Responde SOLO un objeto JSON con esta forma:
{"title":"≤ 90 caracteres","duration":35,
 "actors":[{"id":"manzana","desc":"forma, colores y piezas para construirlo con geometrías simples"}],
 "acts":[{"title":"…","from":0,"to":5,"action":"qué pasa, con posiciones y movimientos concretos","camera":"plano y movimiento"}],
 "lines":[{"t":0.4,"who":"narrador","text":"frase hablada"}],
 "sfx":[{"t":2,"k":"pop"}],
 "description":"≤ 300 caracteres","hashtags":["sin #"]}
Reglas: ids de actores en minúsculas sin espacios ni acentos (identificadores JavaScript). Actos contiguos: el primero empieza en 0, cada uno empieza donde acaba el anterior y el último acaba en duration. Usa los MISMOS actores en todos los actos (una sola escena que evoluciona). lines en español, sin solaparse (≈ 2,6 palabras/s), who = "narrador" o "personaje1".."personaje3". sfx: como mucho 12, k = "whoosh", "pop" o "hit". Sin música. Nada violento ni gráfico: humor visual.`;

export const PARTS_SYSTEM = `${WEBGL_SYSTEM.slice(0, WEBGL_SYSTEM.lastIndexOf("RESPUESTA:"))}
MODO POR PARTES: la página la MONTA nuestro sistema con la plantilla de arriba; tú escribes SOLO el fragmento de JavaScript que se te pida (sin HTML, sin <script>, sin vallas de código, sin explicaciones). Nuestro sistema ya pone __duration, __audio, __meta, los subtítulos, drawScene y renderer.render: no los escribas.`;

const MUNDO = `Escribe la parte MUNDO: crea UNA vez todos los actores y el escenario del plan con THREE (mallas, materiales, luces extra si hacen falta). Cada actor es una const con su id EXACTO del plan (un THREE.Group si tiene piezas; guarda las piezas que se animan en group.userData, p. ej. rata.userData.patas). Puedes declarar constantes y funciones auxiliares. No animes nada aquí.`;

const actInstructions = (p: ActPlan, i: number) => {
  const a = p.acts[i]!;
  return `Escribe SOLO la función function act${i}(t, k) { … } del ACTO ${i + 1}/${p.acts.length} «${a.title}» (de ${a.from} a ${a.to} s).
Qué pasa: ${a.action}
Cámara: ${a.camera}
k va de 0 a 1 durante el acto y t son los segundos globales. Coloca la cámara (camera.position.set(…) y camera.lookAt(…)) y fija posición/rotación/escala/visible de los actores que intervienen calculándolas SOLO con k o t (nada de +=). Cuando el acto empieza (k = 0) cada actor está como lo dejó el acto anterior en k = 1: arranca desde ahí para que no haya saltos. visible = true/false (booleano, nunca 0/1). Puedes usar text2d para rótulos. No llames a renderer.render.`;
};

/** Saca el fragmento JS de la respuesta: quita razonamiento, vallas de código y etiquetas <script>. */
export function extractJs(raw: string): string {
  const s = stripThink(raw);
  const fenced = /```(?:js|javascript)?\s*\n([\s\S]*?)```/i.exec(s);
  return (fenced ? fenced[1]! : s.replace(/```(?:js|javascript)?/gi, "")).replace(/<\/?script[^>]*>/gi, "").trim();
}

/** Plantilla HTML del prompt (la misma que ve el modelo). */
export const WEBGL_TEMPLATE_HTML = WEBGL_SYSTEM.slice(
  WEBGL_SYSTEM.indexOf("<!doctype html>"),
  WEBGL_SYSTEM.lastIndexOf("</html>") + 7
);

const CAPTIONS = `function __captions(t) {
  for (const l of window.__audio.lines) {
    const words = l.text.split(" ");
    if (t < l.t || t > l.t + words.length / 2.6 + 0.3) continue;
    const rows = [""];
    for (const w of words) { const last = rows[rows.length - 1]; if ((last + " " + w).length > 24 && last) rows.push(w); else rows[rows.length - 1] = last ? last + " " + w : w; }
    for (let i = 0; i < rows.length; i++) text2d(rows[i], W / 2, 1450 + i * 72, 58, l.who === "narrador" ? "#ffffff" : "#ffb000", clamp((t - l.t) / 0.2, 0, 1));
  }
}`;

/** JSON seguro dentro de <script>: un «</script>» o «<!--» del modelo no puede cerrar la etiqueta ni romper la página. */
const inlineJson = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");

/** Monta la página: plantilla + mundo + actos escritos + línea de tiempo (actos pasados en k = 1, el actual en su progreso). */
export function assembleActs(plan: ActPlan, world: string, acts: string[]): string {
  const done = plan.acts.slice(0, acts.length);
  const end = done.at(-1)?.to ?? plan.duration;
  const zone = [
    `window.__duration = ${end};`,
    `window.__audio = ${inlineJson({ lines: plan.lines.filter((l) => l.t < end), sfx: plan.sfx.filter((s) => s.t < end) })};`,
    `window.__meta = ${inlineJson({ title: plan.title, description: plan.description, hashtags: plan.hashtags })};`,
    "// ----- MUNDO -----",
    world,
    ...acts.map((a, i) => `// ----- ACTO ${i + 1} -----\n${a}`),
    `const __ACTS = [${done.map((a, i) => `[${a.from}, ${a.to}, act${i}]`).join(", ")}];`,
    CAPTIONS,
    `function drawScene(t) {
  ctx.clearRect(0, 0, W, H);
  if (!THREE_OK) { ctx.fillStyle = "#0b0e14"; ctx.fillRect(0, 0, W, H); text2d("Sin WebGL", W / 2, H / 2, 60); return; }
  for (const a of __ACTS) if (t >= a[1] && a !== __ACTS[__ACTS.length - 1]) a[2](a[1], 1);
  ctx.clearRect(0, 0, W, H);
  for (const a of __ACTS) if (t >= a[0] && (t < a[1] || a === __ACTS[__ACTS.length - 1])) { a[2](t, clamp((t - a[0]) / (a[1] - a[0]), 0, 1)); break; }
  renderer.render(scene, camera);
  __captions(t);
}`
  ].join("\n");
  const a = WEBGL_TEMPLATE_HTML.indexOf("// ===== TU ESCENA");
  const b = WEBGL_TEMPLATE_HTML.indexOf("// ===== FIN DE TU ESCENA");
  return `${WEBGL_TEMPLATE_HTML.slice(0, WEBGL_TEMPLATE_HTML.indexOf("\n", a) + 1)}${zone}\n${WEBGL_TEMPLATE_HTML.slice(b)}`;
}

/** JSON del plan aunque venga con razonamiento, vallas o texto alrededor (del primer «{» al último «}»). */
export function planJson(raw: string): unknown {
  const s = stripThink(raw);
  try {
    return JSON.parse(s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1));
  } catch {
    return undefined;
  }
}

const planText = (p: ActPlan) => JSON.stringify(p);

/** Llamadas del modo por actos con el mismo modelo, prefijo fijo (caché KV) y progreso del streaming. */
export function actsClient(opts: WebglOptions, onProgress?: (p: StreamProgress) => void) {
  if (!opts.model) throw new AiError("OLLAMA_MODEL no está configurado", false, "OLLAMA_NOT_CONFIGURED");
  assertLocalBaseUrl(opts.baseUrl, opts.allowRemote);
  const call = async (system: string, user: string, json: boolean, maxTokens: number) => {
    const req: ChatRequest = {
      baseUrl: opts.baseUrl,
      model: opts.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user }
      ],
      json,
      maxTokens,
      temperature: json ? 0.5 : 0.45,
      numCtx: Math.max(opts.numCtx ?? 0, 16_384),
      timeoutMs: opts.timeoutMs ?? 900_000,
      fetch: opts.fetch
    };
    try {
      return onProgress ? await chatStream(req, onProgress) : await chat(req);
    } catch (e) {
      if (e instanceof AiError) throw e;
      throw ollamaDown(e, opts.baseUrl);
    }
  };
  return {
    async plan(idea: string): Promise<{ plan: ActPlan; stats?: OllamaStats }> {
      const ask = `Idea o guion de la persona:\n${idea}`;
      const r = await call(ACT_PLAN_SYSTEM, ask, true, 4000);
      // los detalles (listas largas, ids, tiempos, actos de más) se arreglan sin llamar al modelo
      let parsed = ActPlan.safeParse(normalizePlan(planJson(r.content)));
      if (parsed.success) return { plan: parsed.data, stats: r.stats };
      // falta algo esencial (sin actores o sin actos): UNA segunda oportunidad diciéndole qué falló
      const why = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      const again = await call(
        ACT_PLAN_SYSTEM,
        `${ask}\n\nTu plan anterior no era válido (${why}). Devuelve el JSON completo corregido.`,
        true,
        4000
      );
      parsed = ActPlan.safeParse(normalizePlan(planJson(again.content)));
      if (!parsed.success)
        throw new AiError(`El plan por actos no es válido: ${parsed.error.issues[0]?.message ?? "JSON"}`, true);
      return { plan: parsed.data, stats: again.stats };
    },
    async world(p: ActPlan, fix?: { code: string; errors: string[] }): Promise<string> {
      const ask = fix
        ? `PLAN:\n${planText(p)}\n\nEsta parte MUNDO falla:\n${fix.code}\n\nErrores:\n- ${fix.errors.join("\n- ")}\n\nDevuelve la parte MUNDO completa y corregida, sin cambiar la idea.`
        : `PLAN:\n${planText(p)}\n\n${MUNDO}`;
      return extractJs((await call(PARTS_SYSTEM, ask, false, 7000)).content);
    },
    async act(
      p: ActPlan,
      world: string,
      i: number,
      prev?: string,
      fix?: { code: string; errors: string[] }
    ): Promise<string> {
      const ctx = `PLAN:\n${planText(p)}\n\nMUNDO (ya escrito; usa estos identificadores, no lo repitas):\n${world}\n\n${prev ? `ACTO ANTERIOR (para continuar desde su final):\n${prev}\n\n` : ""}`;
      const ask = fix
        ? `${ctx}Esta función act${i} falla:\n${fix.code}\n\nErrores:\n- ${fix.errors.join("\n- ")}\n\nDevuelve SOLO function act${i}(t, k) { … } corregida.`
        : `${ctx}${actInstructions(p, i)}`;
      const code = extractJs((await call(PARTS_SYSTEM, ask, false, 5000)).content);
      if (!new RegExp(`function\\s+act${i}\\s*\\(`).test(code))
        throw new AiError(`El modelo no escribió la función act${i}(t, k); vuelve a intentarlo.`, true);
      return code;
    }
  };
}
