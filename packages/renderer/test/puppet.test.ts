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
const at = { x: 540, y: 1500, height: 900 };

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
});
