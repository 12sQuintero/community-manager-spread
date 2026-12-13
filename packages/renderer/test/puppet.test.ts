import { describe, expect, it } from "vitest";
import { PUPPET_ACTIONS, PUPPET_LOOKS, PUPPET_MOODS, PuppetPerformance } from "@cms/contracts";
import type { N, Tw } from "../src/native/domain/plan.js";
import { ACTIONS, LOOKS, MOODS, performPuppet, type Performance } from "../src/puppet/index.js";

const all = (n: N, out: N[] = []) => {
  out.push(n);
  for (const k of n.kids ?? []) all(k, out);
  return out;
};
const tweens = (n: N): Tw[] => all(n).flatMap((x) => x.tw ?? []);
const at = { x: 540, y: 1500, height: 900, skin: "gummy" as const };
/** Pasos del temblor de ansiedad (±2,2°) y parpadeos (párpado a 0,08). */
const tremor = (tw: Tw[]) => tw.filter((t) => t.p === "rot" && Math.abs(t.t) === 2.2).length;
/** Cambios de opacidad de un nodo: [instante, valor]. */
const ops = (n: N) => (n.tw ?? []).filter((t) => t.p === "op").map((t) => [t.at, t.t]);
/** Instantes del temblor (pasos de ±2,2°) y del botecito de énfasis. */
const tremorAt = (tw: Tw[]) =>
  [...new Set(tw.filter((t) => t.p === "rot" && Math.abs(t.t) === 2.2).map((t) => t.at))].sort((a, b) => a - b);
const starts = (tw: Tw[]) => tremorAt(tw).filter((t, k, a) => k === 0 || t - a[k - 1]! > 0.1);
const pop = (t: Tw) => t.p === "y" && t.t === -8 && t.d === 0.09;
const blinks = (tw: Tw[]) => tw.filter((t) => t.p === "sy" && t.t === 0.08).length;

describe("marioneta 2D: actuación → nodo animado del motor nativo", () => {
  it("el vocabulario del motor y el del contrato (lo que valida lo que llega de fuera) coinciden", () => {
    expect([...MOODS]).toEqual([...PUPPET_MOODS]);
    expect([...ACTIONS]).toEqual([...PUPPET_ACTIONS]);
    expect([...LOOKS]).toEqual([...PUPPET_LOOKS]);
    expect(PuppetPerformance.safeParse({ duration: 5, beats: [{ t: 1, action: "volar" }] }).success).toBe(false);
    expect(PuppetPerformance.parse({ duration: 5 })).toEqual({ duration: 5, beats: [], speech: [] });
  });

  it("piezas SVG independientes (se rasterizan una vez) y vida de fondo: respira y parpadea sin que nadie lo pida", () => {
    const root = performPuppet({ duration: 10, beats: [], speech: [] }, at);
    const svgs = all(root).filter((n) => n.k === "svg");
    expect(svgs.length).toBeGreaterThanOrEqual(20);
    expect(svgs.every((n) => String(n.st?.svg).startsWith("<svg"))).toBe(true);
    const tw = tweens(root);
    expect(tw.some((t) => t.p === "sy" && t.yoyo && (t.rep ?? 0) >= 7)).toBe(true); // respiración durante todo el vídeo
    expect(tw.filter((t) => t.p === "sy" && t.t === 0.08).length).toBeGreaterThanOrEqual(4); // parpadeos (2 ojos × ≥ 2)
  });

  it("giro: la cara va hacia un lado y el brillo hacia el otro (el truco del volumen); salto con anticipación y caída aplastada", () => {
    const perf: Performance = { duration: 6, beats: [{ t: 1, turn: 0.5, action: "jump" }], speech: [] };
    const tw = tweens(performPuppet(perf, at));
    const xs = tw.filter((t) => t.p === "x" && t.at === 1).map((t) => t.t);
    expect(xs).toContain(22); // cara: 0,5 × 44
    expect(xs).toContain(-16); // brillo: −0,5 × 32
    const squash = tw.filter((t) => t.p === "sx" && t.at >= 1 && t.at < 2).map((t) => t.t);
    expect(squash[0]).toBeCloseTo(1.15); // se encoge antes de saltar
    expect(Math.max(...squash)).toBeCloseTo(1.2); // se aplasta al caer
    expect(tw.some((t) => t.p === "y" && t.t === -170)).toBe(true);
  });

  it("boca sincronizada: se abre en cada palabra y vuelve a la de la expresión; mismo guion → mismo resultado", () => {
    const perf: Performance = {
      duration: 4,
      beats: [{ t: 0, mood: "worried" }],
      speech: [
        { start: 0.5, end: 0.9 },
        { start: 1.0, end: 1.1 }
      ]
    };
    const root = performPuppet(perf, at);
    const opens = tweens(root)
      .filter((t) => t.p === "op" && t.t === 1 && t.d === 0.001)
      .map((t) => t.at)
      .sort((a, b) => a - b);
    expect(opens).toEqual([0, 0.5, 0.9, 1, 1.1]); // preocupada → abierta → preocupada → «o» (palabra corta) → preocupada
    expect(JSON.stringify(performPuppet(perf, at))).toBe(JSON.stringify(root));
  });

  it("Ekman: tristeza con el interior de las cejas arriba e ira con las cejas bajas; el desprecio es asimétrico", async () => {
    const { EXPRESSIONS } = await import("../src/puppet/expressions.js");
    expect(EXPRESSIONS.sad.brow[0]).toBeLessThan(0); // izquierda negativa = extremo interior arriba
    expect(EXPRESSIONS.sad.brow[1]).toBeGreaterThan(0);
    expect(EXPRESSIONS.angry.brow[0]).toBeGreaterThan(0); // al revés: interior abajo
    expect(EXPRESSIONS.angry.lid).toBeLessThan(1); // ojos entornados
    expect(EXPRESSIONS.happy.cheekY).toBeLessThan(0); // Duchenne: los mofletes suben
    expect(EXPRESSIONS.contempt.browY[0]).not.toBe(EXPRESSIONS.contempt.browY[1]);
    expect(EXPRESSIONS.contempt.rest).toBe("smirk");
  });

  it("microexpresión: destello de 0,06 s (≈ 1/20 s) de otra emoción, boca incluida, y vuelta a la vigente", () => {
    const perf: Performance = {
      duration: 5,
      beats: [
        { t: 0, mood: "neutral" },
        { t: 2, micro: "afraid" }
      ],
      speech: []
    };
    const tw = tweens(performPuppet(perf, at));
    expect(tw.some((t) => t.at === 2 && t.d === 0.012 && t.p === "sy" && t.t === 1.15)).toBe(true); // párpados muy abiertos
    expect(tw.some((t) => t.at === 2.06 && t.p === "sy" && t.t === 1)).toBe(true); // vuelve a neutral
    const mouths = tw.filter((t) => t.p === "op" && t.d === 0.001 && t.t === 1).map((t) => t.at);
    expect(mouths).toEqual(expect.arrayContaining([2, 2.06]));
  });

  it("patógrafos: la ansiedad tiembla en una palabra de concepto y parpadea de más en las pausas; la tensión sacude; la calma no", () => {
    const speech = [
      { start: 0.5, end: 1.0 },
      { start: 1.6, end: 2.0 }
    ];
    const run = (mood: "afraid" | "angry" | "neutral") =>
      tweens(performPuppet({ duration: 4, beats: [{ t: 0, mood }], speech }, at));
    expect(tremor(run("afraid"))).toBe(8); // un solo temblor (0,4 s a 20 pasos/s) en la palabra larga, no en cada palabra
    expect(tremor(run("neutral"))).toBe(0);
    expect(blinks(run("afraid"))).toBeGreaterThan(blinks(run("neutral"))); // parpadeo nervioso en la pausa
    expect(run("angry").some((t) => t.p === "y" && t.t === 7)).toBe(true); // sacudida seca en la palabra larga
  });

  it("con mesura: el temblor no va en cada palabra (≤ 1 cada 3 s) y va en las palabras RESALTADAS si las hay", () => {
    const speech = Array.from({ length: 30 }, (_, k) => ({ start: 0.3 + k * 0.4, end: 0.3 + k * 0.4 + 0.5 }));
    const free = starts(tweens(performPuppet({ duration: 13, beats: [{ t: 0, mood: "afraid" }], speech }, at)));
    expect(free.length).toBeLessThanOrEqual(5); // 12 s de habla → como mucho 4-5 temblores, no 30
    expect(free.every((t, k) => k === 0 || t - free[k - 1]! >= 3)).toBe(true);
    const stress = [speech[4]!.start, speech[5]!.start, speech[20]!.start];
    const keyed = starts(
      tweens(performPuppet({ duration: 13, beats: [{ t: 0, mood: "afraid" }], speech, stress }, at))
    );
    expect(keyed.map((t) => +t.toFixed(3))).toEqual([1.9, 8.3]); // la de 2,3 s queda a menos de 3 s de la anterior
  });

  it("énfasis: mueca coordinada con la palabra resaltada (botecito si es positiva, hundirse y entornar si es negativa)", () => {
    const speech = [
      { start: 1, end: 1.4 },
      { start: 1.5, end: 1.9 },
      { start: 3, end: 3.5 },
      { start: 5, end: 5.5 }
    ];
    const happy = performPuppet({ duration: 7, beats: [{ t: 0, mood: "neutral" }], speech, stress: [1, 1.5, 3] }, at);
    const pops = tweens(happy).filter(pop);
    expect(pops.map((t) => t.at)).toEqual([0.96, 2.96]); // 1,5 s queda a menos de 0,9 s: no se amontonan
    const sad = performPuppet({ duration: 7, beats: [{ t: 0, mood: "sad" }], speech, stress: [3] }, at);
    expect(tweens(sad).some((t) => t.p === "y" && t.t === 6 && t.at === 2.96)).toBe(true);
    expect(tweens(sad).some((t) => t.p === "sy" && t.at === 2.96 && t.t < 0.7)).toBe(true); // entorna los párpados
    // sin palabras resaltadas no hay énfasis; y nunca encima de un cambio de expresión
    expect(tweens(performPuppet({ duration: 7, beats: [], speech }, at)).some(pop)).toBe(false);
    const onBeat = performPuppet({ duration: 7, beats: [{ t: 3, mood: "happy" }], speech, stress: [3] }, at);
    expect(tweens(onBeat).some(pop)).toBe(false);
  });

  it("piel pixel (la del canal, por defecto): nada gira salvo los brazos en los gestos, cejas en escalón y píxeles nítidos", () => {
    const perf: Performance = {
      duration: 6,
      beats: [
        { t: 0, mood: "sad" },
        { t: 1, mood: "angry", action: "point" },
        { t: 2, mood: "contempt", action: "wince" },
        { t: 3, mood: "afraid" }
      ],
      speech: [{ start: 3.2, end: 3.8 }]
    };
    const root = performPuppet(perf, { x: 540, y: 1500, height: 900 });
    const nodes = all(root);
    const svgs = nodes.filter((n) => n.k === "svg");
    expect(svgs.every((n) => String(n.st?.svg).includes('shape-rendering="crispEdges"'))).toBe(true);
    const rotated = nodes.filter((n) => (n.tw ?? []).some((t) => t.p === "rot" && t.t !== 0));
    expect(rotated.length).toBeGreaterThan(0);
    expect(rotated.every((n) => n.st?.svg && String(n.st.svg).includes('width="52" height="156"'))).toBe(true); // solo brazos
    // tristeza: ceja izquierda con el interior arriba (variante «up» visible); ira: la variante «down»
    const byOps = nodes.filter((n) => (n.tw ?? []).some((t) => t.p === "op" && t.at === 0 && t.t === 1));
    expect(byOps.length).toBeGreaterThan(0);
    expect(
      nodes.some((n) => ops(n).some(([a, v]) => a === 1 && v === 1) && ops(n).some(([a, v]) => a === 0 && v === 0))
    ).toBe(true);
  });

  it("sin choques: el «no» con la cabeza va aparte del giro, y gesto y microexpresión esperan al cambio de emoción", () => {
    const root = performPuppet(
      { duration: 5, beats: [{ t: 1, mood: "angry", action: "shake", micro: "afraid" }], speech: [] },
      at
    );
    const tw = tweens(root);
    // el gesto empieza tras la transición de la emoción (0,2 s) y la microexpresión tras el gesto
    expect(tw.some((t) => t.p === "x" && t.t === 18 && t.at === 1.2)).toBe(true);
    expect(tw.some((t) => t.d === 0.012 && t.at === 1.8)).toBe(true);
    // el nodo del «no» no es el de la cara (que mueve el giro)
    const shaker = all(root).find((n) => (n.tw ?? []).some((t) => t.p === "x" && t.t === 18));
    expect((shaker?.tw ?? []).some((t) => t.p === "x" && t.t === 0 && t.d === 0.35)).toBe(false);
  });

  it("anclas: cada momento se ata a su palabra en orden (con anticipación) y lo que no aparece se descarta", async () => {
    const { anchorBeats } = await import("../src/puppet/index.js");
    const words = [
      { text: "¿Por", start: 1 },
      { text: "qué", start: 1.2 },
      { text: "cae?", start: 1.4 },
      { text: "Por", start: 3 }
    ];
    const beats = anchorBeats(words, [
      ["cae", { mood: "worried" }],
      ["por", { action: "nod" }],
      ["inexistente", { action: "jump" }]
    ]);
    // «por» se busca DESPUÉS de «cae» (el orden del guion manda): la segunda aparición, no la primera
    expect(beats).toEqual([
      { t: 1.28, mood: "worried" },
      { t: 2.88, action: "nod" }
    ]);
  });
});
