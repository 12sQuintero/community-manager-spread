/**
 * Genera las ilustraciones de país (una ciudad por país, con su bandera oficial) → packages/renderer/assets/countries/<iso>.jpg,
 * el índice ordenado `index.json` y la hoja de contacto docs/assets/paises.jpg.
 *   NODE_PATH=<playwright> node scripts/countries/build.cjs      (Chromium de Playwright; Playwright solo con require)
 * Las escenas están en scenes.cjs (formas planas propias). La bandera NO se dibuja a mano: es el SVG oficial de «flag-icons» (MIT).
 */
const { chromium } = require("playwright");
const { mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const path = require("node:path");
const { COUNTRIES, SKY, W, B } = require("./scenes.cjs");

const root = path.resolve(__dirname, "../..");
const out = path.join(root, "packages/renderer/assets/countries");
const H = 1920;
const flagSvg = (iso) => readFileSync(path.join(root, "node_modules/flag-icons/flags/4x3", `${iso}.svg`));

/** Escena completa: cielo, sol, monumento, suelo y la bandera en su mástil (en primer plano, bajo el horizonte, para no tapar el monumento). */
function scene(c) {
  const [top, mid, sun] = SKY[c.sky];
  const flag = `data:image/svg+xml;base64,${flagSvg(c.iso).toString("base64")}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${mid}"/></linearGradient></defs>
<rect width="${W}" height="${B}" fill="url(#sky)"/><circle cx="850" cy="330" r="130" fill="${sun}" opacity=".9"/>
${[
  [170, 250, 150],
  [520, 180, 110],
  [330, 420, 90]
]
  .map(
    ([x, y, w]) =>
      `<rect x="${x}" y="${y}" width="${w * 2}" height="${w * 0.36}" rx="${w * 0.18}" fill="#ffffff" opacity=".55"/>`
  )
  .join("")}
${c.draw()}
<rect y="${B}" width="${W}" height="${H - B}" fill="${c.ground}"/><rect y="${B}" width="${W}" height="22" fill="#000" opacity=".12"/>
<rect x="96" y="${B + 64}" width="16" height="${H - B}" fill="#5b4632"/><circle cx="104" cy="${B + 58}" r="14" fill="#d9b44a"/>
<rect x="118" y="${B + 86}" width="392" height="294" fill="#000" opacity=".18"/>
<image href="${flag}" x="112" y="${B + 78}" width="392" height="294" preserveAspectRatio="none"/>
</svg>`;
}

(async () => {
  mkdirSync(out, { recursive: true });
  const list = [...COUNTRIES].sort((a, b) => a.iso.localeCompare(b.iso));
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: W, height: H } });
  for (const c of list) {
    await p.setContent(`<style>html,body{margin:0}svg{display:block}</style>${scene(c)}`);
    await p.waitForFunction(() => [...document.images].every((i) => i.complete));
    await p.screenshot({ path: path.join(out, `${c.iso}.jpg`), type: "jpeg", quality: 82 });
  }
  const cols = 6,
    tw = 216,
    th = 384;
  await p.setViewportSize({ width: cols * tw, height: Math.ceil(list.length / cols) * th });
  const thumbs = list
    .map((c) => `<img src="data:image/jpeg;base64,${readFileSync(path.join(out, `${c.iso}.jpg`)).toString("base64")}">`)
    .join("");
  const css = `html,body{margin:0;background:#0b0e17}img{width:${tw}px;height:${th}px;display:block;float:left}`;
  await p.setContent(`<style>${css}</style>${thumbs}`);
  await p.waitForFunction(() => [...document.images].every((i) => i.complete));
  await p.screenshot({ path: path.join(root, "docs/assets/paises.jpg"), type: "jpeg", quality: 80 });
  await b.close();
  const catalog = list.map(({ iso, pais, ciudad, motivo }) => ({ iso, pais, ciudad, motivo }));
  writeFileSync(path.join(out, "index.json"), `${JSON.stringify(catalog, null, 2)}\n`);
  console.log(`ilustraciones: ${list.length} → ${path.relative(root, out)}`);
})();
