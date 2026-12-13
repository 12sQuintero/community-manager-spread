/**
 * Demo de la marioneta 2D: guion → voz (Edge TTS con tiempos por palabra) → actuación (momentos ligados a palabras) → vídeo con
 * el motor nativo. Uso: node --import tsx scripts/puppet/demo.mts   (OUT=carpeta; SNAP=1 solo instantáneas)
 */
import { mkdirSync } from "node:fs";
import { renderNative } from "../../packages/renderer/src/index.js";
import { performPuppet, type Beat } from "../../packages/renderer/src/puppet/index.js";
import { synthesize } from "../../packages/tts/src/index.js";

const OUT = process.env.OUT ?? "/tmp/puppet-demo";
const W = 1080;
const H = 1920;
const TEXT =
  "¡Hola! Soy el interrogante de Canal de Ejemplo. Cada día me pregunto por qué baja la bolsa. ¿Tú también? Pues quédate: te lo explico en un minuto, sin humo.";

/** Momentos ligados a la palabra que los dispara (así se ajustan solos a la voz). */
const SCRIPT: [string, Omit<Beat, "t">][] = [
  ["Hola", { mood: "happy", action: "wave", look: "center" }],
  ["Soy", { mood: "neutral", turn: 0.35, look: "right" }],
  ["Cada", { mood: "thinking", turn: -0.45, look: "up" }],
  ["bolsa", { mood: "worried", turn: 0, look: "center", action: "shrug" }],
  ["Tú", { mood: "surprised", turn: 0.6, look: "right", action: "point" }],
  ["quédate", { mood: "happy", turn: 0, look: "center", action: "jump" }],
  ["humo", { mood: "happy", action: "nod" }]
];

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z]/g, "");

mkdirSync(OUT, { recursive: true });
const voice = await synthesize({
  text: TEXT,
  outPath: `${OUT}/voz.mp3`,
  voice: "es-ES-AlvaroNeural",
  wordTimings: true
});
const words = voice.cues;
let from = 0;
const beats: Beat[] = [{ t: 0, mood: "neutral" }];
for (const [word, beat] of SCRIPT) {
  const i = words.findIndex((w, k) => k >= from && norm(w.text) === norm(word));
  if (i < 0) continue;
  from = i + 1;
  beats.push({ t: Math.max(0, words[i]!.start - 0.12), ...beat });
}
const duration = (words.at(-1)?.end ?? 8) + 1;
const puppet = performPuppet(
  { duration, beats, speech: words.map((w) => ({ start: w.start, end: w.end })) },
  { x: W / 2, y: 1520, height: 980 }
);
const glow = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><radialGradient id="r"><stop offset="0" stop-color="#2b2f55"/><stop offset="1" stop-color="#131722" stop-opacity="0"/></radialGradient></defs><circle cx="5" cy="5" r="5" fill="url(#r)"/></svg>`;
const plan = {
  version: 1 as const,
  width: W,
  height: H,
  fps: 30,
  duration,
  audio: `${OUT}/voz.mp3`,
  root: {
    k: "group",
    w: W,
    h: H,
    kids: [
      { k: "rect", x: 0, y: 0, w: W, h: H, st: { fill: "#131722" } },
      { k: "svg", x: -200, y: 300, w: 1480, h: 1480, st: { svg: glow, stretch: true } },
      puppet
    ]
  }
};
console.log(`palabras: ${words.length} (${voice.source}) · momentos: ${beats.length} · ${duration.toFixed(1)} s`);
const t0 = Date.now();
if (process.env.SNAP)
  await renderNative({
    plan,
    output: `${OUT}/x.mp4`,
    planPath: `${OUT}/plan.json`,
    snap: [0.6, 3.2, 5.0, 6.6],
    snapDir: OUT
  });
else await renderNative({ plan, output: `${OUT}/marioneta.mp4`, planPath: `${OUT}/plan.json` });
console.log(`render: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
