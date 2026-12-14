/** Piezas de dibujo de las ilustraciones de país (lienzo 1080×1920, base de los edificios en y = B): formas planas en SVG. */
const W = 1080;
const B = 1400;
const R = (x, y, w, h, f, rx = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}"/>`;
const P = (d, f, extra = "") => `<path d="${d}" fill="${f}" ${extra}/>`;
const C = (cx, cy, r, f) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${f}"/>`;
const L = (x1, y1, x2, y2, s, w) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${s}" stroke-width="${w}" stroke-linecap="round"/>`;
const tri = (cx, baseY, w, h, f) => P(`M${cx - w / 2},${baseY} L${cx},${baseY - h} L${cx + w / 2},${baseY} Z`, f);
const dome = (cx, baseY, r, f, k = 1) => P(`M${cx - r},${baseY} A${r},${r * k} 0 0 1 ${cx + r},${baseY} Z`, f);
/** Hueco con arco de medio punto. */
const arch = (cx, baseY, w, h, f) =>
  P(
    `M${cx - w / 2},${baseY} V${baseY - h + w / 2} A${w / 2},${w / 2} 0 0 1 ${cx + w / 2},${baseY - h + w / 2} V${baseY} Z`,
    f
  );
const cols = (x, y, w, h, n, cw, f) =>
  Array.from({ length: n }, (_, i) => R(x + (i * (w - cw)) / (n - 1), y, cw, h, f)).join("");
const wins = (x, y, w, h, nx, ny, f, ww = 0.5, wh = 0.55) =>
  Array.from({ length: nx * ny }, (_, i) =>
    R(
      x + ((i % nx) + (1 - ww) / 2) * (w / nx),
      y + (Math.floor(i / nx) + (1 - wh) / 2) * (h / ny),
      (w / nx) * ww,
      (h / ny) * wh,
      f
    )
  ).join("");
const block = (x, w, h, f, wf, nx, ny) =>
  R(x, B - h, w, h, f) + (nx ? wins(x + 8, B - h + 14, w - 16, h - 28, nx, ny, wf) : "");
const hill = (x1, x2, h, f, peak = 0.5) => P(`M${x1},${B} Q${x1 + (x2 - x1) * peak},${B - h * 2} ${x2},${B} Z`, f);
const mountain = (cx, w, h, f, snow) =>
  tri(cx, B, w, h, f) +
  (snow
    ? P(
        `M${cx},${B - h} L${cx - w * 0.14},${B - h * 0.72} L${cx - w * 0.05},${B - h * 0.78} L${cx + w * 0.02},${B - h * 0.7} L${cx + w * 0.14},${B - h * 0.72} Z`,
        snow
      )
    : "");
const onion = (cx, baseY, r, f) =>
  P(
    `M${cx - r * 0.55},${baseY} C${cx - r * 1.5},${baseY - r * 0.9} ${cx - r * 0.5},${baseY - r * 1.7} ${cx},${baseY - r * 2.3} C${cx + r * 0.5},${baseY - r * 1.7} ${cx + r * 1.5},${baseY - r * 0.9} ${cx + r * 0.55},${baseY} Z`,
    f
  );

const SKY = {
  alba: ["#ffb86b", "#ffe2b0", "#fff1c9"],
  dia: ["#6fc3ea", "#c9ecfa", "#fff7d6"],
  tarde: ["#f4845f", "#f9c784", "#ffe8a3"],
  malva: ["#7d6bd6", "#f2a6c0", "#ffe0c2"],
  frio: ["#8fb8de", "#dceefb", "#ffffff"],
  noche: ["#27356b", "#6a6fb8", "#f6e7a1"]
};

module.exports = { W, B, R, P, C, L, tri, dome, arch, cols, wins, block, hill, mountain, onion, SKY };
