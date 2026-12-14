// Graba un efecto WebGL (tools/webgl-fx/<nombre>.html) a MP4 para el motor nativo: node tools/webgl-fx/build.cjs impact
// Necesita Playwright con Chromium y ffmpeg. El MP4 resultante se versiona en packages/renderer/assets/fx/.
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const FPS = 15; // el motor nativo reproduce los clips a 15 fps
(async () => {
  const name = process.argv[2] || "impact";
  const src = path.join(__dirname, `${name}.html`);
  const out = path.join(__dirname, "../../packages/renderer/assets/fx", `${name}.mp4`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "webgl-fx-"));
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const page = await browser.newPage();
  await page.goto(`file://${src}`);
  const dur = await page.evaluate(() => window.__duration);
  const n = Math.round(dur * FPS);
  for (let k = 0; k < n; k++) {
    const url = await page.evaluate((t) => { window.__render(t); return document.getElementById("stage").toDataURL("image/png"); }, k / FPS);
    fs.writeFileSync(path.join(tmp, `f${String(k).padStart(3, "0")}.png`), Buffer.from(url.split(",")[1], "base64"));
  }
  await browser.close();
  execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", String(FPS), "-i", path.join(tmp, "f%03d.png"), "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out]);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`${out} · ${n} fotogramas · ${fs.statSync(out).size} bytes`);
})();
