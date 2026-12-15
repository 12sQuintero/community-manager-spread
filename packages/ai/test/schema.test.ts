import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { DirectorBrief, EditorialAnalysis } from "@cms/contracts";
import { chat, llmSchema, ModelPlan, schemaEnabled, simplifySchema } from "../src/index.js";
import { StoryProposals } from "../src/stories.js";
import { TutorialBlock } from "../src/tutorial-write.js";
import { TopicResearchPlan, TopicVerification } from "../src/topicverify.js";

const walk = (n: unknown, f: (k: string, v: unknown, inProps: boolean) => void, inProps = false): void => {
  if (Array.isArray(n)) return n.forEach((x) => walk(x, f));
  if (!n || typeof n !== "object") return;
  for (const [k, v] of Object.entries(n)) {
    f(k, v, inProps);
    walk(v, f, !inProps && (k === "properties" || k === "$defs"));
  }
};

describe("esquema exacto para el modelo local", () => {
  const all = {
    EditorialAnalysis,
    ModelPlan,
    StoryProposals,
    TopicResearchPlan,
    TopicVerification,
    DirectorBrief,
    TutorialBlock
  };
  it("cada contrato se convierte: mismas claves y obligatorios, sin reglas que la gramática no entiende", () => {
    for (const [name, s] of Object.entries(all)) {
      const raw = z.toJSONSchema(s, { io: "input", unrepresentable: "any" }) as Record<string, any>;
      const { schema } = llmSchema(name, s);
      expect(Object.keys(schema.properties as object), name).toEqual(Object.keys(raw.properties));
      expect(schema.required, name).toEqual(raw.required);
      walk(schema, (k, _v, inProps) => {
        if (!inProps)
          expect(
            ["pattern", "maxLength", "minLength", "format", "minimum", "maximum", "$schema"],
            `${name}.${k}`
          ).not.toContain(k);
      });
    }
  });
  it("las enumeraciones y los tipos se conservan; una propiedad que se llame como una regla, también", () => {
    const s = z.object({ format: z.enum(["a", "b"]), n: z.number().min(0).max(1), t: z.string().max(9).regex(/x/) });
    const out = simplifySchema(z.toJSONSchema(s)) as any;
    expect(out.properties.format.enum).toEqual(["a", "b"]);
    expect(out.properties.n).toEqual({ type: "number" });
    expect(out.properties.t).toEqual({ type: "string" });
  });
  it("LLM_SCHEMA=off lo desactiva; por defecto está activo", () => {
    expect(schemaEnabled({})).toBe(true);
    expect(schemaEnabled({ LLM_SCHEMA: "off" })).toBe(false);
    expect(schemaEnabled({ LLM_SCHEMA: "false" })).toBe(false);
  });
});

/** fetch simulado que guarda los cuerpos enviados y responde con el estado que diga `status(n)` (n = número de petición). */
const recorder = (status: (n: number) => number) => {
  const bodies: Record<string, any>[] = [];
  const f = (async (_u: URL, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    const st = status(bodies.length);
    if (st !== 200) return new Response("bad format", { status: st });
    return new Response(
      JSON.stringify({
        message: { content: "{}" },
        choices: [{ message: { content: "{}" } }],
        eval_count: 1,
        eval_duration: 1e9
      })
    );
  }) as unknown as typeof fetch;
  return { bodies, f };
};
describe("chat con esquema", () => {
  const schema = llmSchema("plan_tema", ModelPlan);
  const base = { model: "m", messages: [{ role: "user", content: "x" }], maxTokens: 50, temperature: 0.2 };
  afterEach(() => delete process.env.LLM_SCHEMA);
  it("Ollama: el esquema va en `format`", async () => {
    const { bodies, f } = recorder(() => 200);
    await chat({ ...base, api: "ollama", baseUrl: "http://127.0.0.1:1", schema, fetch: f });
    expect(bodies[0]!.format).toEqual(schema.schema);
  });
  it("dialecto OpenAI (llama-server, LM Studio): response_format json_schema con nombre", async () => {
    const { bodies, f } = recorder(() => 200);
    await chat({ ...base, api: "openai", baseUrl: "http://127.0.0.1:2", schema, fetch: f });
    expect(bodies[0]!.response_format).toEqual({
      type: "json_schema",
      json_schema: { name: "plan_tema", strict: true, schema: schema.schema }
    });
  });
  it("si el servidor no entiende el esquema (400) repite en modo «solo JSON» y ya no se lo manda más", async () => {
    for (const api of ["ollama", "openai"] as const) {
      const url = `http://127.0.0.1:${api === "ollama" ? 3 : 4}`;
      const { bodies, f } = recorder((n) => (n === 1 ? 400 : 200));
      await chat({ ...base, api, baseUrl: url, schema, fetch: f });
      await chat({ ...base, api, baseUrl: url, schema, fetch: f });
      expect(bodies.length, api).toBe(3);
      if (api === "ollama") expect(bodies.slice(1).map((b) => b.format)).toEqual(["json", "json"]);
      else
        expect(bodies.slice(1).map((b) => b.response_format)).toEqual([
          { type: "json_object" },
          { type: "json_object" }
        ]);
    }
  });
  it("otros errores no se esconden; con LLM_SCHEMA=off se pide «solo JSON»", async () => {
    const { f } = recorder(() => 500);
    await expect(chat({ ...base, api: "openai", baseUrl: "http://127.0.0.1:5", schema, fetch: f })).rejects.toThrow(
      /500/
    );
    process.env.LLM_SCHEMA = "off";
    const r = recorder(() => 200);
    await chat({ ...base, api: "ollama", baseUrl: "http://127.0.0.1:6", schema, fetch: r.f });
    expect(r.bodies[0]!.format).toBe("json");
  });
});

describe("guion de las clases con esquema", () => {
  it("el bloque de un concepto pide {frases:[{rol,texto}]} con los seis papeles como únicos valores", () => {
    const sch = llmSchema("bloque_clase", TutorialBlock).schema as any;
    expect(sch.required).toEqual(["frases"]);
    expect(sch.properties.frases.items.properties.rol.enum).toEqual([
      "definicion",
      "analogia",
      "se_ve",
      "se_lee",
      "falla",
      "regla"
    ]);
  });
});
