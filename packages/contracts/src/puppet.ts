/** Actuación de la marioneta 2D (lo que escribe el guionista o el modelo): validada antes de llegar al motor. */
import { z } from "zod";

export const PUPPET_MOODS = [
  "neutral",
  "happy",
  "sad",
  "angry",
  "afraid",
  "surprised",
  "disgusted",
  "contempt",
  "thinking",
  "worried"
] as const;
export const PUPPET_ACTIONS = ["jump", "wave", "point", "shrug", "nod", "shake", "bounce", "cheer", "wince"] as const;
export const PUPPET_LOOKS = ["center", "left", "right", "up", "down"] as const;

export const PuppetBeat = z.object({
  t: z.number().min(0).max(120),
  mood: z.enum(PUPPET_MOODS).optional(),
  turn: z.number().min(-1).max(1).optional(),
  look: z.enum(PUPPET_LOOKS).optional(),
  action: z.enum(PUPPET_ACTIONS).optional(),
  micro: z.enum(PUPPET_MOODS).optional()
});

export const PuppetPerformance = z.object({
  duration: z.number().min(1).max(120),
  beats: z.array(PuppetBeat).max(80).default([]),
  speech: z
    .array(z.object({ start: z.number().min(0), end: z.number().min(0) }))
    .max(2000)
    .default([]),
  /** Momentos (s) de las palabras resaltadas: mueca de énfasis y patógrafo ahí (ver docs/PUPPET.md). */
  stress: z.array(z.number().min(0)).max(400).optional()
});
export type PuppetPerformance = z.infer<typeof PuppetPerformance>;
