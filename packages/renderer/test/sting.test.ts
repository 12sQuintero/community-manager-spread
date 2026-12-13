import { describe, expect, it } from "vitest";
import { buildNativePlan } from "../src/index.js";
import { STING_SEC } from "../src/brand/sting.js";

const base = {
  template: "news-vertical" as const,
  projectDir: "/tmp/x",
  title: "Nvidia sube en bolsa",
  script: "Nvidia sube un cinco por ciento en bolsa. Los inversores celebran el repunte.",
  audioPath: "/tmp/a.mp3",
  audioDurationSec: 10,
  category: "economy" as const
};

describe("firma final del canal (el «?» animado)", () => {
  it("alarga el vídeo 1,2 s y añade el «?» con mueca, el normal y el nombre del canal al final", () => {
    const off = buildNativePlan({ ...base, sting: false }).plan;
    const on = buildNativePlan({ ...base, brand: "Canal de Ejemplo" }).plan;
    expect(on.duration).toBeCloseTo(off.duration + STING_SEC, 3);
    const sting = on.root.kids!.find((n) => n.vis?.[0] === off.duration)!;
    expect(sting.kids!.filter((n) => n.k === "svg")).toHaveLength(2);
    expect(sting.kids!.some((n) => n.st?.text === "Canal de Ejemplo")).toBe(true);
    expect(on.sfx).toContainEqual({ t: expect.any(Number), k: "pop" });
  });
  it("sin sonidos (viral.sfx = false) no añade el «pop»", () => {
    const p = buildNativePlan({ ...base, viral: { sfx: false } }).plan;
    expect(p.sfx ?? []).toEqual([]);
  });
});
