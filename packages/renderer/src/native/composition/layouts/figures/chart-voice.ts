/**
 * Dibujo del gráfico AL RITMO DE LA VOZ (los tiempos los calcula native/application/build/chart-sync.ts): la línea se va completando
 * y cada cifra dicha se señala donde está: un cierre pulsa con un anillo; un nivel se traza como línea discontinua rotulada con la
 * cifra tal como se dice.
 */
import { R, r3 } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { anim } from "../../../../motion.js";
import { revealAt } from "../../../domain/chart-reveal.js";
import type { PlannedScene } from "../../../../scenes.js";
import type { C } from "../../canvas.js";

type Sync = NonNullable<PlannedScene["sync"]>;

/** La línea (y su área) se completan de izquierda a derecha según los fotogramas clave del revelado (instantes absolutos). */
export function revealByVoice(nodes: N[], sync: Sync) {
  for (const n of nodes) {
    let prev = sync.reveal[0]!;
    anim(n, { clipR: 100 }, { clipR: R((1 - prev.upto) * 100), duration: 0 }, 0);
    for (const k of sync.reveal.slice(1)) {
      anim(n, undefined, { clipR: R((1 - k.upto) * 100), duration: r3(k.t - prev.t), ease: "none" }, prev.t); // lineal: la cifra (counterByVoice) va al mismo paso
      prev = k;
    }
  }
}

/** La cifra grande sigue a la línea: en cada instante marca el valor del punto por el que va el revelado (tramos entre puntos). */
export function counterByVoice(num: N, points: number[], sync: Sync) {
  const n = points.length;
  let prevT = revealAt(sync, 0);
  anim(num, { val: points[0]! }, { val: points[0]!, duration: 0 }, 0);
  for (let k = 1; k < n; k++) {
    const t = revealAt(sync, k / (n - 1));
    if (t > prevT) anim(num, undefined, { val: points[k]!, duration: r3(t - prevT), ease: "none" }, prevT);
    prevT = Math.max(prevT, t);
  }
}

/** Anillos en los cierres nombrados y líneas de nivel rotuladas con la cifra dicha. `geo`: área del gráfico y cómo situar un valor. */
export function voiceMarks(
  c: C,
  sync: Sync,
  geo: {
    ax: number;
    aw: number;
    ay: number;
    ah: number;
    px: (idx: number) => number;
    py: (v: number) => number;
    color: string;
    ink: string;
  }
) {
  const r = c.S * 0.03;
  const seen = new Set<string>();
  const labelsY: number[] = []; // rótulos de nivel ya puestos a la derecha: si uno pisaría a otro, va a la izquierda
  for (const mk of sync.marks) {
    const key = `${mk.kind}:${mk.value}`;
    if (seen.has(key)) continue; // la misma cifra dicha dos veces: se señala la primera
    seen.add(key);
    const y = geo.py(mk.value);
    if (mk.kind === "point") {
      const x = geo.px(mk.idx!);
      const ring = c.add({
        k: "rect",
        x: x - r,
        y: y - r,
        w: r * 2,
        h: r * 2,
        st: { fill: "#00000000", bw: 5, bc: geo.ink, radp: 50 }
      });
      anim(ring, { opacity: 0 }, { opacity: 0, duration: 0 }, 0);
      anim(ring, { scale: 0.4, opacity: 1 }, { scale: 2.2, opacity: 0, duration: 0.9, ease: "power2.out" }, mk.t);
      continue;
    }
    levelMark(c, mk, { ...geo, y, labelsY });
  }
}

/** Nivel dicho: línea discontinua que se traza de izquierda a derecha y su cifra encima (a la derecha; si pisaría otro rótulo, a la izquierda). */
function levelMark(
  c: C,
  mk: Sync["marks"][number],
  geo: { ax: number; aw: number; ink: string; y: number; labelsY: number[] }
) {
  const { y, labelsY } = geo;
  // nivel: línea discontinua que se traza de izquierda a derecha y su cifra a la derecha, encima
  const fs = c.fs(0.046);
  const line: N = {
    k: "group",
    x: geo.ax,
    y: R(y - 3),
    w: geo.aw,
    h: 6,
    st: { clip: true },
    kids: [
      {
        k: "svg",
        x: 0,
        y: 0,
        w: geo.aw,
        h: 6,
        st: {
          svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${R(geo.aw)} 6" preserveAspectRatio="none"><line x1="0" y1="3" x2="${R(geo.aw)}" y2="3" stroke="${geo.ink}" stroke-width="4" stroke-dasharray="14 10" stroke-opacity=".85"/></svg>`
        }
      }
    ]
  };
  c.add(line);
  anim(line, { clipR: 100 }, { clipR: 100, duration: 0 }, 0);
  anim(line, { clipR: 100 }, { clipR: 0, duration: 0.5, ease: "power2.out" }, mk.t);
  const ly = R(y - fs * 1.35);
  const right = !labelsY.some((o) => Math.abs(o - ly) < fs * 1.3);
  if (right) labelsY.push(ly);
  const lab = c.add({
    k: "text",
    x: right ? geo.ax + geo.aw : geo.ax,
    y: ly,
    w: 0,
    st: {
      text: mk.label,
      fs,
      fw: 900,
      lh: 1,
      color: geo.ink,
      ha: right ? "right" : "left",
      tsh: { dx: 0, dy: 0, b: 12, c: "#000000cc" }
    }
  });
  anim(lab, { opacity: 0 }, { opacity: 0, duration: 0 }, 0);
  anim(lab, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.35, ease: "power2.out" }, r3(mk.t + 0.2));
}
