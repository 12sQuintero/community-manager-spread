/**
 * Panel de EMPRESAS: cuando la voz nombra a una empresa de la noticia, entra su fila (logotipo o marca, minigráfico real y variación).
 * Regla de viralidad que cumple: nada desaparece antes de poder verse. Las filas se ACUMULAN (la anterior se atenúa un poco, no se va),
 * cada fila tiene al menos `ROW_GAP` s para ella sola y, tras la última, el panel completo aguanta `HOLD` s como comparación antes de
 * devolver la escena de debajo (o hasta que empiece el cierre).
 */
import { R, r3 } from "../../domain/plan.js";
import type { N } from "../../domain/plan.js";
import { text, tw } from "../../../dossier-plan/kit.js";
import type { BuildProjectInput, CompanyCard } from "../../../project.js";
import type { Pal } from "../../../design.js";
import { countryFlag } from "../../../flags.js";
import type { resolveContext } from "./context.js";
import type { artDirection } from "./direction.js";
import type { alignVoice } from "./captions.js";
import type { planTimeline } from "./timeline.js";
import type { planSound } from "./sound.js";
import type { frameScenes } from "./camera.js";

/** Separación mínima entre la entrada de dos filas (s) y tiempo que se queda el panel completo tras la última. */
export const ROW_GAP = 1.6;
export const HOLD = 3.5;
const MAX_ROWS = 4;

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

export interface CompanyTiming {
  card: CompanyCard;
  /** Cuándo la nombra la voz y cuándo entra su fila. */
  said: number;
  at: number;
}

/**
 * Cuándo entra cada fila y cuándo se va el panel. Se buscan las menciones en orden (nombre o alias, también de varias palabras);
 * las que no se dicen no salen. `limit`: no pasar de aquí (el cierre del vídeo).
 */
export function companyTimes(
  cards: CompanyCard[],
  words: { text: string; start: number; end: number }[],
  limit: number
): { rows: CompanyTiming[]; from: number; to: number } | undefined {
  const w = words.map((x) => norm(x.text));
  const rows: CompanyTiming[] = [];
  let from = 0;
  for (const card of cards.slice(0, MAX_ROWS)) {
    const forms = [card.name, ...(card.aliases ?? [])].map((f) => f.split(/\s+/).map(norm).filter(Boolean));
    let hit = -1;
    for (let k = from; k < w.length && hit < 0; k++)
      if (forms.some((f) => f.length && f.every((p, j) => w[k + j] === p))) hit = k;
    if (hit < 0) continue;
    from = hit + 1;
    const said = words[hit]!.start;
    const prev = rows.at(-1);
    rows.push({ card, said, at: r3(Math.max(said - 0.15, prev ? prev.at + ROW_GAP : 0)) });
  }
  // una fila que no tendría 1,5 s a la vista antes del límite (el cierre) no entra; sin ninguna, no hay panel
  const shown = rows.filter((r) => r.at <= limit - 1.5);
  const last = shown.at(-1);
  if (!last) return undefined;
  return { rows: shown, from: r3(Math.max(0, shown[0]!.at - 0.25)), to: r3(Math.min(limit, last.at + HOLD)) };
}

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
function row(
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

export function paintCompanies(
  i: BuildProjectInput,
  c: ReturnType<typeof resolveContext> &
    ReturnType<typeof artDirection> &
    ReturnType<typeof alignVoice> &
    ReturnType<typeof planTimeline> &
    ReturnType<typeof planSound> &
    ReturnType<typeof frameScenes>
) {
  const { K, P, pal, duration, directed, sfx, stage } = c;
  if (!i.companies?.length || !i.cues?.length) return {};
  const closing = Math.min(...Object.values(directed.closing).map((s) => s?.[0] ?? Infinity), duration - 0.5);
  const plan = companyTimes(i.companies, i.cues, closing);
  if (!plan) return {};
  const { rows, from, to } = plan;
  const { top, left, width, height } = P.stage;
  const bg = pal.bg0;
  // mientras dura el panel, las escenas de debajo (el gráfico) se apartan y queda el FONDO del vídeo, igual que en el resto; al
  // acabar vuelven. Sin rectángulo propio: el panel no cambia el fondo
  tw(stage, "op", 1, 0, from, 0.25, "power2.out");
  tw(stage, "op", 0, 1, to - 0.3, 0.3, "power2.in");
  const panel: N = {
    k: "group",
    x: left,
    y: top,
    w: width,
    h: height,
    ox: 0.5,
    oy: 0.5,
    vis: [from, to],
    // de borde a borde del lienzo: la escena de debajo puede estar ampliada por la cámara y asomar por los lados
    kids: []
  };
  // con fuente al pie, las filas dejan su hueco (con cuatro filas la pisaban)
  const foot = rows.some((r) => r.card.source) ? 44 : 0;
  const gap = 24,
    rh = Math.min(250, (height - foot - gap * (rows.length - 1)) / Math.max(rows.length, 2));
  const y0 = R((height - foot - (rh * rows.length + gap * (rows.length - 1))) / 2);
  rows.forEach((t, k) => {
    const [g] = row(t, { x: 0, y: y0 + k * (rh + gap), w: width, h: R(rh), side: k % 2 ? 1 : -1 }, pal, bg);
    // la anterior se atenúa un poco (sigue visible) cuando entra la siguiente; al final todas vuelven a plena luz para comparar
    const next = rows[k + 1];
    if (next) {
      tw(g!, "op", 1, 0.55, next.at, 0.3);
      tw(g!, "op", 0.55, 1, rows.at(-1)!.at + 1.2, 0.3);
    }
    panel.kids!.push(g!);
    sfx.push({ t: t.at, k: "pop" });
  });
  const sources = [...new Set(rows.flatMap((r) => (r.card.source ? [r.card.source] : [])))];
  if (sources.length)
    panel.kids!.push(text(width / 2, height - 6, `Datos: ${sources.join(" · ")}`, 24, 600, pal.dim, { va: "bottom" }));
  tw(panel, "op", 0, 1, from, 0.25, "power2.out");
  tw(panel, "op", 1, 0, to - 0.3, 0.3, "power2.in");
  K.push(panel);
  return { companiesShown: rows.map((r) => ({ name: r.card.name, at: r.at })) };
}
