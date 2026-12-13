/**
 * Sonido de las escenas WebGL: el modelo declara en la página un guion sincronizado (`window.__audio`) y aquí se convierte en
 * voz en off o voces de personajes (Edge TTS) y efectos de sonido sintetizados por FFmpeg. Nunca hay música ambiente.
 */
import path from "node:path";
import { z } from "zod";
import { synthesize } from "@cms/tts";
import { mixWebglAudio } from "@cms/renderer";

export const AudioScript = z.object({
  lines: z
    .array(
      z.object({
        t: z.number().min(0).max(30),
        who: z.string().max(20).default("narrador"),
        text: z.string().trim().min(1).max(220)
      })
    )
    .max(24)
    .default([]),
  sfx: z
    .array(z.object({ t: z.number().min(0).max(30), k: z.enum(["whoosh", "pop", "hit"]) }))
    .max(12)
    .default([])
});
export type AudioScript = z.infer<typeof AudioScript>;

export const Meta = z.object({
  title: z.string().trim().max(100).default(""),
  description: z.string().trim().max(400).default(""),
  hashtags: z.array(z.string().trim().max(40)).max(5).default([])
});

export const AudioOptions = z.object({
  voice: z.enum(["none", "narrator", "characters"]).default("narrator"),
  sfx: z.boolean().default(true)
});
export type AudioOptions = z.infer<typeof AudioOptions>;

/** Voces de los personajes, por orden de aparición (el narrador usa la voz del canal). */
export const CHARACTER_VOICES = ["es-ES-ElviraNeural", "es-MX-JorgeNeural", "es-MX-DaliaNeural", "es-AR-TomasNeural"];

/** Voz de cada línea: narrador → la del canal; con «characters», cada personaje la suya (en «narrator» todo lo dice el narrador). */
export function voiceFor(
  who: string,
  mode: AudioOptions["voice"],
  narrator: string,
  cast: Map<string, string>
): string {
  if (mode !== "characters" || who === "narrador") return narrator;
  if (!cast.has(who)) cast.set(who, CHARACTER_VOICES[cast.size % CHARACTER_VOICES.length]!);
  return cast.get(who)!;
}

/** Sintetiza las líneas (las que caben en la duración) y mezcla voz y efectos sobre el vídeo mudo. Devuelve el texto narrado. */
export async function addSound(o: {
  video: string;
  out: string;
  dir: string;
  duration: number;
  script: AudioScript;
  opts: AudioOptions;
  narratorVoice: string;
  ffmpeg: string;
}): Promise<string> {
  const lines = o.opts.voice === "none" ? [] : o.script.lines.filter((l) => l.t < o.duration - 0.5);
  const cast = new Map<string, string>();
  const voices: { t: number; file: string }[] = [];
  for (const [i, l] of lines.entries()) {
    const file = path.join(o.dir, `line-${i}.mp3`);
    await synthesize({
      text: l.text,
      outPath: file,
      voice: voiceFor(l.who, o.opts.voice, o.narratorVoice, cast),
      wordTimings: false,
      fallbackVoice: o.narratorVoice
    });
    voices.push({ t: l.t, file });
  }
  const sfx = o.opts.sfx ? o.script.sfx.filter((s) => s.t < o.duration) : [];
  await mixWebglAudio({ video: o.video, out: o.out, duration: o.duration, voices, sfx, ffmpeg: o.ffmpeg });
  return lines.map((l) => l.text).join(" ");
}
