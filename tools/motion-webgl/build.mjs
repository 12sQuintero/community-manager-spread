// Construye la demo: incrusta el .wasm (base64) y una serie de cierres en template.html → demo.html.
// Uso: cargo build --release --target wasm32-unknown-unknown && node build.mjs serie.json   (serie.json = {"points":[…]} o […])
// La serie NO va al repositorio (datos de terceros): se pasa al construir.
import { readFileSync, writeFileSync } from "node:fs";
const dir = new URL(".", import.meta.url).pathname;
const wasm = readFileSync(`${dir}target/wasm32-unknown-unknown/release/mgdemo.wasm`);
const raw = JSON.parse(readFileSync(process.argv[2], "utf8"));
const pts = (Array.isArray(raw) ? raw : raw.points).map((x) => Math.round(x * 100) / 100);
const kb = (wasm.length / 1024).toFixed(1).replace(".", ",");
const html = readFileSync(`${dir}template.html`, "utf8")
  .replace("__WASM__", wasm.toString("base64"))
  .replace("__PTS__", JSON.stringify(pts))
  .replace("__KB__", kb);
writeFileSync(`${dir}demo.html`, html);
console.log(`demo.html (${pts.length} puntos, wasm ${kb} KB)`);
