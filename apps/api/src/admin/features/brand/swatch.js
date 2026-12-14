/** Muestra de una paleta: cuatro rectángulos SVG con atributo `fill` (la CSP prohíbe estilos en línea). */
import { el, svg } from "../../core/dom.js";

const COLORS = ["bg0", "bg1", "a", "b"];

/** Franja de color de una paleta (`p` = {a, b, bg0, bg1}); sin paleta («auto»), una franja punteada neutra. */
export function swatch(p) {
  const w = 18;
  const rects = p
    ? COLORS.map((k, i) => svg("rect", { x: i * w, y: 0, width: w, height: 18, fill: p[k] }))
    : [
        svg("rect", {
          x: 0,
          y: 0,
          width: w * 4,
          height: 18,
          fill: "none",
          stroke: "currentColor",
          "stroke-dasharray": "3 3"
        })
      ];
  return el(
    "span",
    { class: "br-sw" },
    svg("svg", { viewBox: `0 0 ${w * 4} 18`, width: w * 4, height: 18, "aria-hidden": "true" }, ...rects)
  );
}
