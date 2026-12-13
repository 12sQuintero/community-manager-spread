import { describe, expect, it } from "vitest";
import { ActPlan, actsClient, assembleActs, extractJs, planJson } from "../src/webgl-acts.js";

const plan = ActPlan.parse({
  title: "La manzana y la rata",
  duration: 6,
  actors: [{ id: "manzana", desc: "esfera roja" }],
  acts: [
    { title: "Cae", from: 0, to: 3, action: "cae", camera: "general" },
    { title: "Llega", from: 3, to: 6, action: "llega", camera: "bajo" }
  ],
  lines: [
    { t: 0.3, who: "narrador", text: "Cae una manzana." },
    { t: 4, who: "personaje1", text: "¡Para mí!" }
  ],
  sfx: [{ t: 1, k: "hit" }]
});

/** Modelo falso (Ollama sin streaming) que responde en orden y apunta lo que se le pide. */
function fakeModel(answers: string[]) {
  const asked: string[] = [];
  const fetch = (async (_u: unknown, init: { body: string }) => {
    asked.push(JSON.parse(init.body).messages.at(-1).content);
    return new Response(JSON.stringify({ message: { content: answers[asked.length - 1] } }));
  }) as unknown as typeof globalThis.fetch;
  return { asked, fetch };
}

describe("WebGL por actos: plan → mundo → actos montados por nuestro código", () => {
  it("el plan exige actos contiguos desde 0 e identificadores JavaScript", () => {
    const bad = { ...plan, acts: [plan.acts[0], { ...plan.acts[1], from: 4 }] };
    expect(ActPlan.safeParse(bad).success).toBe(false);
    expect(ActPlan.safeParse({ ...plan, actors: [{ id: "la rata", desc: "" }] }).success).toBe(false);
    expect(planJson('Aquí tienes:\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(planJson("nada")).toBeUndefined();
  });
  it("extrae el JavaScript aunque venga con vallas o etiquetas <script>", () => {
    expect(extractJs("Claro:\n```js\nconst a = 1;\n```\nListo")).toBe("const a = 1;");
    expect(extractJs("<script>function act0(t, k) {}</script>")).toBe("function act0(t, k) {}");
  });
  it("monta la página: actos pasados en su final (k = 1), duración hasta el último acto escrito y sonido de esos actos", () => {
    const one = assembleActs(plan, "const manzana = 1;", ["function act0(t, k) {}"]);
    expect(one).toContain("window.__duration = 3;");
    expect(one).toContain("[0, 3, act0]");
    expect(one).not.toContain("¡Para mí!");
    expect(one).toContain("const THREE_OK"); // la plantilla (renderer, cámara, luces) la pone nuestro código
    const all = assembleActs(plan, "const manzana = 1;", ["function act0(t, k) {}", "function act1(t, k) {}"]);
    expect(all).toContain("window.__duration = 6;");
    expect(all).toContain("[0, 3, act0], [3, 6, act1]");
    expect(all).toContain("a[2](a[1], 1)");
    expect(all).toContain("¡Para mí!");
    expect(all.match(/function drawScene/g)).toHaveLength(1);
  });
  it("una llamada por parte con el plan y el mundo como contexto; exige la función del acto", async () => {
    const m = fakeModel([
      JSON.stringify(plan),
      "```js\nconst manzana = new THREE.Group();\n```",
      "function act0(t, k) { manzana.position.y = 3 - 3 * k; }",
      "algo sin función"
    ]);
    const ai = actsClient({ baseUrl: "http://127.0.0.1:11434", model: "m", fetch: m.fetch });
    const p = (await ai.plan("historia")).plan;
    const world = await ai.world(p);
    expect(world).toBe("const manzana = new THREE.Group();");
    expect(await ai.act(p, world, 0)).toMatch(/^function act0/);
    expect(m.asked[2]).toContain("const manzana = new THREE.Group();");
    expect(m.asked[2]).toContain("ACTO 1/2 «Cae»");
    await expect(ai.act(p, world, 1, "function act0(t, k) {}")).rejects.toThrow(/act1/);
    expect(m.asked[3]).toContain("ACTO ANTERIOR");
  });
});
