import { writeFile } from "node:fs/promises";
import type { Cue, SynthesizeResult } from "./index.js";

/**
 * QWEN3-TTS LOCAL (motor principal). Un servicio en el propio equipo (packages/tts/py/qwen_tts_server.py, GPU) genera la voz y devuelve
 * el MP3 con los tiempos de cada palabra (alineación forzada). El texto no sale del equipo. Si no responde, `synthesize` vuelve a Edge TTS.
 * Las voces se nombran «qwen:<nombre>» (p. ej. qwen:rayan, qwen:serena) y se definen en el JSON de voces del servicio.
 */
export const QWEN_VOICE = /^qwen:[a-z0-9_-]{1,32}$/;
export const isQwenVoice = (v: string | undefined): v is string => !!v && QWEN_VOICE.test(v);

/** Voz de Edge que sustituye a cada voz de Qwen cuando el servicio falla (así el dúo sigue siendo hombre + mujer). */
export const EDGE_EQUIVALENT: Record<string, string> = {
  "qwen:rayan": "es-ES-AlvaroNeural",
  "qwen:serena": "es-ES-ElviraNeural"
};

/** Idiomas que habla Qwen3-TTS (el resto, p. ej. catalán, va directo a Edge). */
const QWEN_LANGS = new Set(["es", "en", "fr", "de", "it", "pt", "ru", "ja", "ko", "zh"]);
export const qwenSpeaks = (language: string | null | undefined) =>
  QWEN_LANGS.has((language ?? "es").slice(0, 2).toLowerCase());

export interface QwenOptions {
  text: string;
  outPath: string;
  voice: string;
  baseUrl: string;
  language?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

interface QwenResponse {
  audio?: unknown;
  words?: unknown;
}

function toCues(words: unknown): Cue[] {
  if (!Array.isArray(words)) return [];
  return words
    .filter(
      (w): w is Cue =>
        !!w &&
        typeof w.text === "string" &&
        !!w.text.trim() &&
        Number.isFinite(w.start) &&
        Number.isFinite(w.end) &&
        w.end >= w.start &&
        w.start >= 0
    )
    .map((w) => ({ start: w.start, end: w.end, text: w.text.trim() }));
}

export async function synthesizeQwen(o: QwenOptions): Promise<SynthesizeResult> {
  if (!isQwenVoice(o.voice)) throw new Error(`Voz de Qwen no válida: ${o.voice}`);
  if (!o.text.trim()) throw new Error("Texto vacío");
  const res = await (o.fetchImpl ?? fetch)(`${o.baseUrl.replace(/\/+$/, "")}/v1/tts`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: o.text, voice: o.voice.slice(5), language: (o.language ?? "es").slice(0, 2) }),
    signal: AbortSignal.timeout(o.timeoutMs ?? 300_000)
  });
  if (!res.ok) throw new Error(`Qwen3-TTS respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as QwenResponse;
  if (typeof body.audio !== "string" || !body.audio) throw new Error("Qwen3-TTS no devolvió audio");
  const mp3 = Buffer.from(body.audio, "base64");
  if (!mp3.length) throw new Error("Qwen3-TTS devolvió un audio vacío");
  await writeFile(o.outPath, mp3);
  const cues = toCues(body.words);
  return { cues, source: cues.length ? "words" : "none" };
}
