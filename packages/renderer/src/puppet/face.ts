/**
 * La cara de la marioneta: expresiones, giro de cabeza, mirada, parpadeo y boca. Los trucos que «venden» volumen sin 3D:
 *  - al girar, la CARA se desplaza dentro de la silueta y el BRILLO se desplaza al revés; el ojo lejano se estrecha;
 *  - la silueta apenas cambia (se estrecha un poco) y el brazo lejano queda tapado por el cuerpo.
 */
import type { N } from "../native/domain/plan.js";
import { anim } from "../motion.js";
import { MOUTHS, type MouthShape } from "./art.js";
import type { Rig } from "./rig.js";
import { EXPRESSIONS } from "./expressions.js";
import type { Beat, Look, Mood, Performance } from "./types.js";

/** Lleva un nodo a unos valores en `d` segundos desde `at`. */
export const to = (n: N, props: Record<string, number>, at: number, d = 0.22, ease = "sine.inOut") =>
  anim(n, undefined, { ...props, duration: d, ease }, at);

const LOOK: Record<Look, [number, number]> = {
  center: [0, 0],
  left: [-13, 2],
  right: [13, 2],
  up: [3, -13],
  down: [0, 11]
};

/** Posición de las pupilas: a donde pide el guion + lo que tira la emoción + un poco hacia donde gira la cabeza. */
export function gazeOf(s: { turn: number; look: Look; mood: Mood }): [number, number] {
  const [lx, ly] = LOOK[s.look];
  const [gx, gy] = EXPRESSIONS[s.mood].gaze;
  return [lx + gx + s.turn * 9, ly + gy];
}

/** Estado vigente en el segundo t (el último valor dado por los momentos anteriores). */
export function stateAt(beats: Beat[], t: number) {
  let mood: Mood = "neutral",
    turn = 0,
    look: Look = "center";
  for (const b of beats) {
    if (b.t > t) break;
    mood = b.mood ?? mood;
    turn = b.turn ?? turn;
    look = b.look ?? look;
  }
  return { mood, turn, look };
}

/** Expresión completa (cara + postura) en `d` segundos; con d muy corto sirve para las microexpresiones. */
export function poseMood(r: Rig, mood: Mood, at: number, d = 0.18) {
  const e = EXPRESSIONS[mood];
  const p = r.part;
  const ease = d < 0.05 ? "none" : "back.out(1.6)";
  to(p.happyL!, { opacity: e.happy }, at, Math.min(d, 0.12));
  to(p.happyR!, { opacity: e.happy }, at, Math.min(d, 0.12));
  to(r.eyeL, { opacity: 1 - e.happy, scale: e.wide }, at, d, ease);
  to(r.eyeR, { opacity: 1 - e.happy, scale: e.wide }, at, d, ease);
  to(r.lidL, { scaleY: e.lid }, at, d, ease);
  to(r.lidR, { scaleY: e.lid }, at, d, ease);
  to(p.browL!, { y: e.browY[0], rotation: e.brow[0] }, at, d, ease);
  to(p.browR!, { y: e.browY[1], rotation: e.brow[1] }, at, d, ease);
  to(p.cheekL!, { opacity: e.cheek, y: e.cheekY }, at, d * 1.6);
  to(p.cheekR!, { opacity: e.cheek, y: e.cheekY }, at, d * 1.6);
  if (d >= 0.05) to(r.posture, { y: e.sink, rotation: e.lean }, at, 0.45, "power2.inOut");
}

/** Microexpresión: destello de otra emoción ≈ 1/20 s (0,06 s = 2 fotogramas a 30 fps) y vuelta a la vigente. */
export function microFlash(r: Rig, flash: Mood, current: Mood, at: number) {
  poseMood(r, flash, at, 0.012);
  poseMood(r, current, at + MICRO_S, 0.03);
}
export const MICRO_S = 0.06;

/** Giro y mirada: cara y mejillas hacia un lado, brillo al contrario, ojo lejano estrecho, pupilas a donde mira. */
export function poseTurn(r: Rig, s: { turn: number; look: Look; mood: Mood }, at: number, d = 0.35) {
  const turn = s.turn;
  const p = r.part;
  const ease = "power2.inOut";
  to(r.face, { x: turn * 44 }, at, d, ease);
  to(p.shine!, { x: -turn * 32 }, at, d, ease);
  to(p.body!, { scaleX: 1 - 0.07 * Math.abs(turn) }, at, d, ease);
  to(r.eyeL, { scaleX: turn > 0 ? 1 - 0.3 * turn : 1 - 0.06 * turn }, at, d, ease);
  to(r.eyeR, { scaleX: turn < 0 ? 1 + 0.3 * turn : 1 + 0.06 * turn }, at, d, ease);
  for (const a of [p.armL!, p.armR!]) to(a, { x: turn * 30 }, at, d, ease);
  const [x, y] = gazeOf(s);
  for (const pu of [p.pupilL!, p.pupilR!]) to(pu, { x, y }, at, d * 0.7, ease);
}

/** Parpadeo cada 2,6–4,2 s (repartido de forma fija: el mismo vídeo sale siempre igual) más los `extra` (p. ej. los de la
 * ansiedad); nunca dos a menos de 0,3 s. */
export function blinks(r: Rig, duration: number, extra: number[] = []) {
  const times: number[] = [];
  for (let i = 0, t = 1.6; t < duration - 0.3; i++, t += 2.6 + ((i * 7919) % 17) / 10) times.push(t);
  let last = -1;
  for (const t of [...times, ...extra].sort((a, b) => a - b)) {
    if (t - last < 0.3 || t > duration - 0.2) continue;
    last = t;
    for (const e of [r.eyeL, r.eyeR]) {
      to(e, { scaleY: 0.08 }, t, 0.06, "power2.in");
      to(e, { scaleY: 1 }, t + 0.06, 0.1, "power2.out");
    }
  }
}

/** Boca: en cada palabra se abre (alterna «abierta» y «o»); entre palabras, la de la expresión vigente. */
/** Boca: en cada palabra se abre (alterna «abierta» y «o»); entre palabras, la de la expresión vigente; destellos y muecas encima. */
export function mouthTrack(r: Rig, perf: Performance) {
  const rest = (t: number) => EXPRESSIONS[stateAt(perf.beats, t).mood].rest;
  const events: { t: number; shape: MouthShape }[] = [];
  for (const b of perf.beats) if (b.mood) events.push({ t: b.t, shape: EXPRESSIONS[b.mood].rest });
  perf.speech.forEach((w, i) => {
    const talk: MouthShape = w.end - w.start < 0.2 || i % 3 === 2 ? "o" : "open";
    events.push({ t: w.start, shape: talk });
    events.push({ t: w.end, shape: rest(w.end) });
  });
  // lo involuntario manda sobre la palabra: microexpresión y mueca de dolor
  const over: { t: number; end: number; shape: MouthShape }[] = [];
  for (const b of perf.beats) {
    if (b.micro) over.push({ t: b.t, end: b.t + MICRO_S, shape: EXPRESSIONS[b.micro].rest });
    if (b.action === "wince") over.push({ t: b.t, end: b.t + 0.6, shape: "grimace" });
  }
  const covered = (t: number) => over.some((o) => t >= o.t && t < o.end);
  const all = [
    ...events.filter((e) => !covered(e.t)),
    ...over.flatMap((o) => [
      { t: o.t, shape: o.shape },
      { t: o.end, shape: rest(o.end) }
    ])
  ].sort((a, b) => a.t - b.t);
  let cur: MouthShape = "smile";
  for (const e of all) {
    if (e.shape === cur) continue;
    for (const m of Object.keys(MOUTHS) as MouthShape[])
      to(r.part[`mouth_${m}`]!, { opacity: m === e.shape ? 1 : 0 }, e.t, 0.001, "none");
    cur = e.shape;
  }
}

export const moodBrowY = (mood: Mood) => EXPRESSIONS[mood].browY[0];
