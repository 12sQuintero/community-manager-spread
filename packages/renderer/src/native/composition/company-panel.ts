/**
 * Panel de EMPRESAS (o países): el DIBUJO. Cada fila lleva su marca (bandera oficial, logotipo o iniciales), el minigráfico real y la
 * variación; entran alternando lado y la anterior se atenúa sin irse. Cuándo entra cada una lo decide el dominio (`company-timing`).
 */
import { R } from "../domain/plan.js";
import type { N } from "../domain/plan.js";
import type { CompanyTiming } from "../domain/company-timing.js";
import { text, tw } from "../../dossier-plan/kit.js";
import type { Pal } from "../../design.js";
import { countryFlag } from "../../flags.js";

/** Minigráfico de la serie (línea + área) en SVG; color de subida o bajada. */
function spark(points: number[], w: number, h: number, color: string): string {
  const lo = Math.min(...points),
    hi = Math.max(...points);
  const span = hi - lo || 1;
  const xy = points.map((v, k) => [
    (k / Math.max(1, points.length - 1)) * (w - 12) + 6,
    6 + (1 - (v - lo) / span) * (h - 12)
  ]);
  const d = xy.map(([x, y], k) => `${k ? "L" : "M"}${x!.toFixed(1)} ${y!.toFixed(1)}`).join("");
  const [ex, ey] = xy.at(-1)!;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">` +
    `<path d="${d}L${ex!.toFixed(1)} ${h}L6 ${h}Z" fill="${color}" fill-opacity="0.16"/>` +
    `<path d="${d}" fill="none" stroke="${color}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<circle cx="${ex!.toFixed(1)}" cy="${ey!.toFixed(1)}" r="9" fill="${color}"/></svg>`
  );
}

/** Color de `bg` con un velo blanco de opacidad `a` encima (el fondo de la fila): así la cortina no se ve como un recuadro. */
function veil(bg: string, a: number): string {
  const n = parseInt(bg.slice(1), 16);
  const ch = [16, 8, 0].map((s) => R(((n >> s) & 255) * (1 - a) + 255 * a));
  return `#${ch.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Una fila: marca a la izquierda (con el nombre debajo), minigráfico en medio y variación a la derecha. */
function companyRow(
  t: CompanyTiming,
  box: { x: number; y: number; w: number; h: number; side: 1 | -1 },
  pal: Pal,
  bg: string
): N[] {
  const { card } = t;
  const up = !/[▼−-]/.test(card.label);
  const color = up ? pal.good : pal.bad;
  const { x, y, w, h } = box;
  const markW = R(w * 0.3),
    markH = R(h * 0.36);
  const kids: N[] = [{ k: "rect", x: 0, y: 0, w, h, st: { fill: veil(bg, 0.06), radp: 0.08 } }];
  // un país lleva su bandera oficial (4:3), con un borde fino para que el blanco no se pierda sobre el fondo
  const flag = card.logo ? undefined : countryFlag(card.flag ?? card.name);
  if (flag) {
    const fh = markH * 1.15,
      fw = (fh * 4) / 3;
    kids.push({ k: "rect", x: 22, y: R(h * 0.1) - 2, w: R(fw) + 4, h: R(fh) + 4, st: { fill: "#ffffff55", radp: 6 } });
    kids.push({ k: "svg", x: 24, y: R(h * 0.1), w: R(fw), h: R(fh), st: { svg: flag } });
  } else if (card.logo) {
    const lw = Math.min(markW, markH * card.logo.aspect);
    kids.push({ k: "svg", x: 24, y: R(h * 0.14), w: R(lw), h: R(lw / card.logo.aspect), st: { svg: card.logo.svg } });
  } else {
    // sin marca propia: iniciales («Banco Sabadell» → «BS») o, con una sola palabra, sus 4 primeras letras
    const ws = card.name.split(/\s+/).filter(Boolean);
    const g = (card.glyph ?? (ws.length > 1 ? ws.map((word) => word[0]).join("") : card.name))
      .slice(0, 4)
      .toUpperCase();
    kids.push({ k: "rect", x: 24, y: R(h * 0.12), w: markH * 1.6, h: markH, st: { fill: pal.a, radp: 0.18 } });
    kids.push(
      text(24 + markH * 0.8, R(h * 0.12 + markH / 2), g, R(markH * 0.5), 900, pal.bg0, {
        va: "middle",
        tw: markH * 1.6
      })
    );
  }
  // el nombre no llega al minigráfico (≈ 0,55 em por letra)
  const nameFs = R(Math.min(h * 0.17, (w * 0.34 - 48) / (card.name.length * 0.55)));
  kids.push(text(24, R(h * 0.6), card.name, nameFs, 800, pal.ink, { ha: "left", va: "top" }));
  if (card.logo)
    kids.push(
      text(24, R(h * 0.82), `Logotipo: ${card.logo.source}`, R(h * 0.09), 600, pal.dim, { ha: "left", va: "top" })
    );
  const sx = R(w * 0.34),
    sw = R(w * 0.3),
    sh = R(h * 0.62),
    sy = R((h - sh) / 2);
  kids.push({ k: "svg", x: sx, y: sy, w: sw, h: sh, st: { svg: spark(card.points, sw, sh, color) } });
  // la línea «se dibuja»: una cortina del color del panel que se retira de izquierda a derecha
  const curtain: N = {
    k: "rect",
    x: sx - 4,
    y: sy - 6,
    w: sw + 18,
    h: sh + 12,
    ox: 1,
    oy: 0.5,
    st: { fill: veil(bg, 0.06) }
  };
  tw(curtain, "sx", 1, 0, t.at + 0.25, 0.8, "power2.inOut");
  kids.push(curtain);
  const chip = text(w - 24, R(h * 0.42), card.label, R(h * 0.22), 900, color, { ha: "right", va: "middle" });
  tw(chip, "s", 0.6, 1, t.at + 0.9, 0.35, "back.out(2.4)");
  kids.push(chip);
  if (card.note) kids.push(text(w - 24, R(h * 0.66), card.note, R(h * 0.11), 600, pal.dim, { ha: "right", va: "top" }));
  const g: N = { k: "group", x, y, w, h, ox: 0.5, oy: 0.5, kids };
  tw(g, "op", 0, 1, t.at, 0.3, "power2.out");
  // entra deslizándose desde su lado (izquierda o derecha, alternando fila a fila)
  tw(g, "x", x + box.side * w * 0.7, x, t.at, 0.5, "power3.out");
  return [g];
}

/** El panel completo sobre el área de escena `box`, visible de `from` a `to`. Sin fondo propio: se ve el del vídeo. */
export function companyPanel(
  rows: CompanyTiming[],
  span: { from: number; to: number },
  box: { left: number; top: number; width: number; height: number },
  pal: Pal
): N {
  const { from, to } = span;
  const { width, height } = box;
  const bg = pal.bg0;
  const panel: N = {
    k: "group",
    x: box.left,
    y: box.top,
    w: width,
    h: height,
    ox: 0.5,
    oy: 0.5,
    vis: [from, to],
    kids: []
  };
  // con fuente al pie, las filas dejan su hueco (con cuatro filas la pisaban)
  const foot = rows.some((r) => r.card.source) ? 44 : 0;
  const gap = 24,
    rh = Math.min(250, (height - foot - gap * (rows.length - 1)) / Math.max(rows.length, 2));
  const y0 = R((height - foot - (rh * rows.length + gap * (rows.length - 1))) / 2);
  rows.forEach((t, k) => {
    const [g] = companyRow(t, { x: 0, y: y0 + k * (rh + gap), w: width, h: R(rh), side: k % 2 ? 1 : -1 }, pal, bg);
    // la anterior se atenúa un poco (sigue visible) cuando entra la siguiente; al final todas vuelven a plena luz para comparar
    const next = rows[k + 1];
    if (next) {
      tw(g!, "op", 1, 0.55, next.at, 0.3);
      tw(g!, "op", 0.55, 1, rows.at(-1)!.at + 1.2, 0.3);
    }
    panel.kids!.push(g!);
  });
  const sources = [...new Set(rows.flatMap((r) => (r.card.source ? [r.card.source] : [])))];
  if (sources.length)
    panel.kids!.push(text(width / 2, height - 6, `Datos: ${sources.join(" · ")}`, 24, 600, pal.dim, { va: "bottom" }));
  tw(panel, "op", 0, 1, from, 0.25, "power2.out");
  tw(panel, "op", 1, 0, to - 0.3, 0.3, "power2.in");
  return panel;
}
