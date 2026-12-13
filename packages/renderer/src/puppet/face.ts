/**
 * La cara de la marioneta: expresiones, giro de cabeza, mirada, parpadeo y boca. Los trucos que «venden» volumen sin 3D:
 *  - al girar, la CARA se desplaza dentro de la silueta y el BRILLO se desplaza al revés; el ojo lejano se estrecha;
 *  - la silueta apenas cambia (se estrecha un poco) y el brazo lejano queda tapado por el cuerpo.
 */
import type { N } from "../native/domain/plan.js";
import { anim } from "../motion.js";
import { MOUTHS, type MouthShape } from "./art.js";
import type { Rig } from "./rig.js";
import type { Beat, Look, Mood, Performance } from "./types.js";

/** Lleva un nodo a unos valores en `d` segundos desde `at`. */
export const to = (n: N, props: Record<string, number>, at: number, d = 0.22, ease = "sine.inOut") =>
  anim(n, undefined, { ...props, duration: d, ease }, at);

interface MoodPose {
  happy: number;
  browY: number;
  brow: [number, number];
  eyes: number;
  cheek: number;
  rest: MouthShape;
}
const MOOD: Record<Mood, MoodPose> = {
  neutral: { happy: 0, browY: 0, brow: [0, 0], eyes: 1, cheek: 0.75, rest: "smile" },
  happy: { happy: 1, browY: -8, brow: [-6, 6], eyes: 1, cheek: 1, rest: "open" },
  surprised: { happy: 0, browY: -24, brow: [0, 0], eyes: 1.18, cheek: 0.5, rest: "o" },
  thinking: { happy: 0, browY: -4, brow: [-16, 8], eyes: 0.95, cheek: 0.5, rest: "worried" },
  worried: { happy: 0, browY: -8, brow: [18, -18], eyes: 1.05, cheek: 0.45, rest: "worried" }
};
const LOOK: Record<Look, [number, number]> = {
  center: [0, 0],
  left: [-13, 2],
  right: [13, 2],
  up: [3, -13],
  down: [0, 11]
};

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

export function poseMood(r: Rig, mood: Mood, at: number) {
  const m = MOOD[mood];
  const p = r.part;
  to(p.happyL!, { opacity: m.happy }, at, 0.12);
  to(p.happyR!, { opacity: m.happy }, at, 0.12);
  to(r.eyeL, { opacity: 1 - m.happy, scale: m.eyes }, at, 0.16, "back.out(2)");
  to(r.eyeR, { opacity: 1 - m.happy, scale: m.eyes }, at, 0.16, "back.out(2)");
  to(p.browL!, { y: m.browY, rotation: m.brow[0] }, at, 0.18, "back.out(1.6)");
  to(p.browR!, { y: m.browY, rotation: m.brow[1] }, at, 0.18, "back.out(1.6)");
  to(p.cheekL!, { opacity: m.cheek }, at, 0.3);
  to(p.cheekR!, { opacity: m.cheek }, at, 0.3);
}

/** Giro y mirada: cara y mejillas hacia un lado, brillo al contrario, ojo lejano estrecho, pupilas a donde mira. */
export function poseTurn(r: Rig, turn: number, look: Look, at: number, d = 0.35) {
  const p = r.part;
  const ease = "power2.inOut";
  to(r.face, { x: turn * 44 }, at, d, ease);
  to(p.shine!, { x: -turn * 32 }, at, d, ease);
  to(p.body!, { scaleX: 1 - 0.07 * Math.abs(turn) }, at, d, ease);
  to(r.eyeL, { scaleX: turn > 0 ? 1 - 0.3 * turn : 1 - 0.06 * turn }, at, d, ease);
  to(r.eyeR, { scaleX: turn < 0 ? 1 + 0.3 * turn : 1 + 0.06 * turn }, at, d, ease);
  for (const a of [p.armL!, p.armR!]) to(a, { x: turn * 30 }, at, d, ease);
  const [lx, ly] = LOOK[look];
  for (const pu of [p.pupilL!, p.pupilR!]) to(pu, { x: lx + turn * 9, y: ly }, at, d * 0.7, ease);
}

/** Parpadeo cada 2,6–4,2 s (repartido de forma fija, sin azar: el mismo vídeo sale siempre igual). */
export function blinks(r: Rig, duration: number) {
  for (let i = 0, t = 1.6; t < duration - 0.3; i++, t += 2.6 + ((i * 7919) % 17) / 10) {
    for (const e of [r.eyeL, r.eyeR]) {
      to(e, { scaleY: 0.08 }, t, 0.06, "power2.in");
      to(e, { scaleY: 1 }, t + 0.06, 0.1, "power2.out");
    }
  }
}

/** Boca: en cada palabra se abre (alterna «abierta» y «o»); entre palabras, la de la expresión vigente. */
export function mouthTrack(r: Rig, perf: Performance) {
  const events: { t: number; shape: MouthShape }[] = [];
  for (const b of perf.beats) if (b.mood) events.push({ t: b.t, shape: MOOD[b.mood].rest });
  perf.speech.forEach((w, i) => {
    const talk: MouthShape = w.end - w.start < 0.2 || i % 3 === 2 ? "o" : "open";
    events.push({ t: w.start, shape: talk });
    events.push({ t: w.end, shape: MOOD[stateAt(perf.beats, w.end).mood].rest });
  });
  events.sort((a, b) => a.t - b.t);
  let cur: MouthShape = "smile";
  for (const e of events) {
    if (e.shape === cur) continue;
    for (const m of Object.keys(MOUTHS) as MouthShape[])
      to(r.part[`mouth_${m}`]!, { opacity: m === e.shape ? 1 : 0 }, e.t, 0.001, "none");
    cur = e.shape;
  }
}

export const moodBrowY = (mood: Mood) => MOOD[mood].browY;
