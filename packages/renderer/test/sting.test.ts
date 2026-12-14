import { describe, expect, it } from "vitest";
import { buildNativePlan } from "../src/index.js";
import type { N } from "../src/native/domain/plan.js";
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
    // las dos caras del «?» y, detrás, las dos tandas de líneas diagonales que barren el fondo negro
    expect(sting.kids!.filter((n) => n.k === "svg" && !n.st?.stretch)).toHaveLength(2);
    const diag = sting.kids!.filter((n) => n.k === "svg" && n.st?.stretch);
    expect(diag).toHaveLength(2);
    expect(diag.every((n) => String(n.st?.svg).includes("<line") && n.tw!.some((t) => t.p === "x"))).toBe(true);
    expect(sting.kids!.some((n) => n.st?.text === "Canal de Ejemplo")).toBe(true);
    expect(on.sfx).toContainEqual({ t: expect.any(Number), k: "pop" });
  });
  it("sin sonidos (viral.sfx = false) no añade el «pop»", () => {
    const p = buildNativePlan({ ...base, viral: { sfx: false } }).plan;
    expect(p.sfx ?? []).toEqual([]);
  });
});

describe("palabra clave cinética de los subtítulos", () => {
  it("marca la primera cifra; sin cifra, la palabra de tesis; nunca más de una", async () => {
    const { captionKeyIndex, keyed } = await import("../src/native/domain/caption-key.js");
    expect(captionKeyIndex(["Roblox", "subió", "un", "53", "%"])).toBe(3);
    expect(captionKeyIndex(["Comprar", "y", "mantener", "no", "es", "seguro."])).toBe(3);
    expect(captionKeyIndex(["Los", "inversores", "celebran"])).toBe(-1);
    const ws = keyed([
      { text: "cae", start: 0, end: 0.2 },
      { text: "un", start: 0.2, end: 0.3 },
      { text: "5%", start: 0.3, end: 0.6 }
    ]);
    expect(ws.filter((w) => w.k === 1).map((w) => w.t)).toEqual(["5%"]);
  });

  it("narrador marioneta: arriba a la derecha en los tres tamaños, entero dentro del encuadre (también al saltar)", () => {
    const cues = [
      { text: "Nvidia", start: 0.2, end: 0.6 },
      { text: "sube", start: 0.7, end: 1.0 }
    ];
    const heights = (["s", "m", "l"] as const).map((size) => {
      const p = buildNativePlan({ ...base, cues, puppet: { anchors: [["sube", { action: "jump" }]], size } }).plan;
      const puppet = p.root.kids!.find((n) => n.k === "group" && (n.tw ?? []).some((t) => t.p === "s" && t.d === 0))!;
      const scale = puppet.tw!.find((t) => t.p === "s")!.t;
      const top = puppet.y!; // la caja del personaje (780 de alto, suelo en 760) empieza en y
      expect(puppet.x! + puppet.w! * 0.5).toBeGreaterThan(p.width / 2); // a la derecha
      expect(top + 760 * scale).toBeLessThan(p.height / 3); // arriba
      return 780 * scale;
    });
    expect(heights[0]).toBeLessThan(heights[1]!);
    expect(heights[1]).toBeLessThan(heights[2]!);
  });
});

/** Todos los nodos de un árbol. */
const all = (n: N, out: N[] = []): N[] => {
  out.push(n);
  for (const k of n.kids ?? []) all(k, out);
  return out;
};

/** Nodos de la portada de apertura (con o sin marca). */
const cover = (brand?: string) => {
  const plan = buildNativePlan({ ...base, brand, viral: { hook: true } }).plan;
  return all(plan.root.kids!.find((n) => n.st?.layer && n.vis?.[0] === 0)!);
};

describe("primer fotograma de marca (feed uniforme)", () => {
  it("con marca: el nombre del canal con los colores del banner («Cae?» en rojo), quieto desde el fotograma 0 y sin «?» al lado", async () => {
    const BRAND_RED = (await import("../src/brand/colors.js")).BRAND_COLORS.punch;
    const nodes = cover("Canal de Ejemplo");
    const name = nodes.find(
      (n) => n.k === "flow" && (n.st?.words as string[] | undefined)?.join(" ") === "Canal de Ejemplo"
    )!;
    expect(name.tw ?? []).toEqual([]); // no se anima: igual en todos los vídeos
    expect(name.y!).toBeLessThan(1920 * 0.15);
    expect(name.st).toMatchObject({ color: "#ffffff", accentIdx: 2, accent: BRAND_RED });
    expect(BRAND_RED).toBe("#ef5350"); // el rojo del banner del canal
    // el «?» pequeño ya no va en la cabecera (el grande está abajo)
    expect(nodes.some((n) => n.k === "svg" && String(n.st?.svg).includes("crispEdges"))).toBe(false);
    expect(
      cover().some(
        (n) => n.k === "flow" && ((n.st?.words as string[] | undefined) ?? []).join(" ") === "Canal de Ejemplo"
      )
    ).toBe(false);
  });
  it("el destello golpea en el segundo fotograma: el fotograma 0 sale limpio", () => {
    const flash = cover("Canal de Ejemplo").find(
      (n) => n.k === "rect" && n.tw?.some((t) => t.p === "op" && t.f === 1)
    )!;
    expect(flash.tw![0]).toMatchObject({ p: "op", t: 0, at: 0, d: 0 });
    expect(flash.tw!.find((t) => t.f === 1)!.at).toBeGreaterThan(0);
  });
  it("como el cierre: diagonales de la marca de fondo desde el fotograma 0 y dos barridos en sentidos opuestos", () => {
    const nodes = cover("Canal de Ejemplo");
    const diag = nodes.filter((n) => n.k === "svg" && String(n.st?.svg).includes("<line"));
    expect(diag).toHaveLength(3);
    expect(diag.filter((n) => n.tw?.some((t) => t.p === "x"))).toHaveLength(2); // los barridos
    // sin nombre de canal la portada es la misma (diagonales y barridos); solo falta la cabecera
    expect(cover().filter((n) => n.k === "svg" && String(n.st?.svg).includes("<line"))).toHaveLength(3);
  });
  it("el «?» grande es la marioneta: emerge desde abajo, habla con la voz de la portada y vuelve a bajar al irse", async () => {
    const { bigMascot, EXIT_S } = await import("../src/native/composition/brand-cover.js");
    const speech = [
      { start: 0.2, end: 0.6 },
      { start: 0.7, end: 1.1 },
      { start: 2.9, end: 3.3 } // suena ya fuera de la portada: no cuenta
    ];
    const m = bigMascot(900, { width: 1080, height: 1920, intro: 3, speech })!;
    const ys = m.tw!.filter((t) => t.p === "y");
    expect(ys[0]).toMatchObject({ t: 0, at: 0.08 }); // sube desde abajo…
    expect(ys[0]!.f).toBeGreaterThan(0);
    expect(ys[0]!.f!).toBeLessThan(1920 - 960); // …y en el fotograma 0 ya asoma
    expect(ys[1]).toMatchObject({ at: 3 - EXIT_S }); // al irse la portada, vuelve a bajar
    const root = m.kids![0]!;
    expect((root.tw ?? []).some((t) => t.p === "op" && t.f === 0)).toBe(false); // sin fundido de entrada: visible desde el 0
    const mouths = all(root).filter((n) => n.k === "svg" && (n.tw ?? []).some((t) => t.p === "op" && t.d === 0.001));
    const opens = mouths.flatMap((n) => n.tw!.filter((t) => t.d === 0.001 && t.t === 1).map((t) => t.at));
    expect(opens).toEqual(expect.arrayContaining([0.2, 0.7])); // habla con las palabras de la portada
    expect(opens.some((t) => t >= 2.9)).toBe(false);
    expect(bigMascot(1500, { width: 1080, height: 1920 })).toBeUndefined(); // sin sitio para la cara, no se pone
  });
  it("relevo: con narrador pequeño, el «?» grande se encoge y vuela hasta él (va fuera de la portada para no fundirse con ella)", async () => {
    const { bigMascot, FLY_S } = await import("../src/native/composition/brand-cover.js");
    const to = { x: 900, y: 290, height: 180 };
    const m = bigMascot(900, { width: 1080, height: 1920, intro: 3, handoff: to })!;
    const last = (p: string) => m.tw!.filter((t) => t.p === p).at(-1)!;
    expect(last("s").t).toBeLessThan(0.2); // de ≈ 1.200 px a 180
    // llega a los pies del narrador (el grupo escala desde los pies del «?» grande: 540, 2093)
    expect(540 + last("x").t).toBeCloseTo(900, -1);
    expect(last("y").t).toBeLessThan(0);
    // sin cruzar por encima del titular: va por la izquierda (borde) y por arriba (fuera de pantalla), nunca por el centro
    const xs = m.tw!.filter((t) => t.p === "x" && t.at >= 3 - FLY_S - 0.06);
    const ys = m.tw!.filter((t) => t.p === "y" && t.at >= 3 - FLY_S - 0.06);
    expect(Math.min(...xs.map((t) => 540 + t.t))).toBeLessThan(0); // se abre por la izquierda, medio fuera de pantalla
    xs.forEach((t, k) => {
      const footY = 2093 + ys[k]!.t;
      if (540 + t.t > 200 && 540 + t.t < 800) expect(footY < 400 || footY > 1800).toBe(true); // por el centro solo arriba o abajo
    });
    expect(m.tw!.some((t) => t.p === "op" && t.t === 0 && t.at === 3 && t.d === 0)).toBe(true); // al llegar, cambio de golpe por el narrador
    // en el plan: con marioneta, el «?» grande es una capa aparte encima de la portada
    const cues = [
      { text: "Nvidia", start: 0.2, end: 0.6 },
      { text: "sube", start: 0.7, end: 1.0 }
    ];
    const plan = buildNativePlan({
      ...base,
      brand: "Canal de Ejemplo",
      cues,
      viral: { hook: true },
      puppet: { anchors: [], size: "s" }
    }).plan;
    const kids = plan.root.kids!;
    const coverAt = kids.findIndex((n) => n.st?.layer && n.vis?.[0] === 0);
    const bigAt = kids.findIndex(
      (n, k) => k > coverAt && n.k === "group" && n.tw?.some((t) => t.p === "s" && t.at > 2)
    );
    expect(bigAt).toBeGreaterThan(coverAt);
    // sin fundidos que rompan el relevo: la portada sube como una cortina (opaca) y el narrador no está hasta el relevo
    const coverTw = kids[coverAt]!.tw!;
    expect(coverTw.some((t) => t.p === "op" && t.t === 0)).toBe(false);
    expect(coverTw.find((t) => t.p === "y")).toMatchObject({ t: -1920 });
    const intro = kids[coverAt]!.vis![1] - 0.05;
    const narrator = kids.find(
      (n, k) =>
        k < coverAt && n.tw?.some((t) => t.p === "op" && t.t === 1 && t.d === 0 && Math.abs(t.at - intro) < 1e-6)
    );
    expect(narrator).toBeDefined();
    expect(narrator!.tw!.find((t) => t.p === "op")).toMatchObject({ at: 0, t: 0 }); // oculto desde el principio
  });
});

describe("destello de impacto (WebGL grabado)", () => {
  it("el clip existe en el repositorio y se superpone con mezcla «screen» durante ≈ 1 s", async () => {
    const { existsSync } = await import("node:fs");
    const { impactFx, IMPACT_S } = await import("../src/native/composition/fx.js");
    const n = impactFx({ cx: 900, cy: 200, size: 600, at: 3 });
    expect(n).toMatchObject({ k: "gif", x: 600, y: -100, w: 600, h: 600, vis: [3, 3 + IMPACT_S] });
    expect(n.st).toMatchObject({ blend: "screen" });
    // .gitignore excluye los .mp4: este tiene su excepción, y sin él el efecto no saldría en una instalación nueva
    expect(existsSync(String(n.st!.path))).toBe(true);
  });
});
