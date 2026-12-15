import { describe, expect, it } from "vitest";
import { llmSchema, viralRecipe, ViralRecipe } from "../src/index.js";

const recipe = (ganchoIdea: string) => ({
  claves: [{ que: "Abren con una pregunta", evidencia: "gancho: pregunta: 100 % → 0 %" }],
  receta: {
    duracion_s: 45,
    gancho: "Pregunta que toque el bolsillo",
    estructura: ["gancho", "dato", "cierre"],
    cierre: "Pregunta",
    ritmo: "Corto"
  },
  ideas: [
    { titulo: "Tu sueldo frente a la inflación", gancho: ganchoIdea, por_que: "Pregunta personal" },
    { titulo: "Lo que cuesta esperar", gancho: "¿Cuánto vale hoy lo que ahorraste en 2020?", por_que: "Cifra cercana" }
  ],
  instruccion_guionista: "Abre con una pregunta sobre el bolsillo; 45 s; cierra preguntando.",
  evitar: []
});
const SOURCE = "¿Por qué sube todo? Te lo explico en 40 segundos";
const copied = (t: string) =>
  t.toLowerCase().includes("te lo explico en 40 segundos") ? "te lo explico en 40 segundos" : undefined;

const fakeModel = (replies: unknown[]) => {
  const bodies: Record<string, any>[] = [];
  const f = (async (_u: URL, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    const r = replies[Math.min(bodies.length - 1, replies.length - 1)];
    return new Response(JSON.stringify({ message: { content: JSON.stringify(r) }, eval_count: 1, eval_duration: 1e9 }));
  }) as unknown as typeof fetch;
  return { f, bodies };
};
const opts = (f: typeof fetch) => ({ baseUrl: "http://127.0.0.1:11434", model: "m", fetch: f, copied });
const input = { report: "Despegan 2 de 5.", examples: [SOURCE], niche: "Finanzas personales para quien empieza" };

describe("receta propia a partir de lo que funciona en otros", () => {
  it("pide el esquema exacto y manda los ejemplos como datos no confiables", async () => {
    const m = fakeModel([recipe("¿Tu nómina rinde menos que hace un año?")]);
    const r = await viralRecipe(input, opts(m.f));
    expect(r.recipe?.ideas).toHaveLength(2);
    expect(m.bodies[0]!.format).toEqual(llmSchema("receta_viral", ViralRecipe).schema);
    expect(m.bodies[0]!.messages[1].content).toContain("<ejemplos_no_confiables>");
    expect(m.bodies[0]!.messages[1].content).toContain("Finanzas personales");
  });
  it("si copia una frase de las referencias se le pide rehacerla; si insiste, esa idea se quita", async () => {
    const copy = recipe("Te lo explico en 40 segundos, ¿vale?");
    const once = fakeModel([copy, recipe("¿Tu nómina rinde menos que hace un año?")]);
    const fixed = await viralRecipe(input, opts(once.f));
    expect(once.bodies).toHaveLength(2);
    expect(once.bodies[1]!.messages.at(-1).content).toContain("te lo explico en 40 segundos");
    expect(fixed.recipe?.ideas).toHaveLength(2);
    const stubborn = fakeModel([copy, copy]);
    const r = await viralRecipe(input, opts(stubborn.f));
    expect(r.recipe?.ideas.map((i) => i.titulo)).toEqual(["Lo que cuesta esperar"]);
    expect(r.recipe ? r.copies.length : 0).toBeGreaterThan(0);
  });
  it("sin modelo o con una respuesta inválida devuelve un error (nunca lanza)", async () => {
    expect((await viralRecipe(input, { ...opts(fakeModel([]).f), model: "" })).error).toMatch(/OLLAMA_MODEL/);
    expect((await viralRecipe(input, opts(fakeModel([{ claves: [] }]).f))).error).toMatch(/receta no válida/);
  });
});
