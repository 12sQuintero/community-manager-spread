import type { Config } from "@cms/config";
import type { probeMedia } from "@cms/renderer";
import {
  defaultVoice,
  EDGE_EQUIVALENT,
  isQwenVoice,
  pickVoice,
  qwenSpeaks,
  type SynthesizeOptions,
  type SynthesizeResult
} from "@cms/tts";
import { recordAverage } from "../../phases.js";
import type { Pool } from "pg";
import type { RenderInput, Tracker, WarnLog } from "../shared.js";

/** Sintetizador de voz (Qwen3-TTS local o Edge TTS): el mismo contrato que `Deps.tts`. */
export type TtsFn = (
  o: SynthesizeOptions & { onProgress?: (done: number, total: number) => void; voices?: string[] }
) => Promise<SynthesizeResult & { parts?: number }>;

export interface TtsTaskInput {
  id: string;
  input: Pick<RenderInput, "script" | "language" | "voice">;
  config: Pick<
    Config,
    | "TTS_PROVIDER"
    | "QWEN_TTS_URL"
    | "TTS_VOICE"
    | "TTS_RATE"
    | "TTS_PITCH"
    | "TTS_COMMAND"
    | "TTS_WORDS"
    | "TTS_PYTHON"
    | "FFPROBE_PATH"
  >;
  tts: TtsFn;
  probe: typeof probeMedia;
  log: WarnLog;
  track: Tracker;
  pool: Pool;
  /** Ruta temporal del audio (solo se sustituye el definitivo si el vídeo nuevo pasa la validación). */
  audio: string;
}

export interface TtsResult {
  cues: SynthesizeResult["cues"];
  ttsSource: SynthesizeResult["source"];
  audioInfo: Awaited<ReturnType<typeof probeMedia>>;
  voice: string;
}

/** Voces del canal: Rayan (masculina, principal) y Serena (femenina). Con Qwen son las locales; con Edge, sus equivalentes. */
const QWEN = { rayan: "qwen:rayan", serena: "qwen:serena" } as const;
const EDGE = { rayan: EDGE_EQUIVALENT[QWEN.rayan]!, serena: EDGE_EQUIVALENT[QWEN.serena]! } as const;
// «alvaro»/«elvira» son las elecciones guardadas antes de Rayan y Serena: se tratan como su equivalente
const CHOICE: Record<string, "rayan" | "serena"> = {
  rayan: "rayan",
  alvaro: "rayan",
  serena: "serena",
  elvira: "serena"
};

/** Voz (o voces del dúo) según la elección de la revisión, el motor configurado y el idioma. */
export function resolveVoices(
  choice: string | null | undefined,
  config: Pick<Config, "TTS_PROVIDER" | "TTS_VOICE">,
  language: string | null | undefined
): { voice: string; voices?: string[] } {
  const set = config.TTS_PROVIDER === "qwen" && qwenSpeaks(language) ? QWEN : EDGE;
  if (choice === "cr7") return { voice: "qwen:cr7" };
  if (choice === "duo") return { voice: set.rayan, voices: [set.rayan, set.serena] };
  const picked = choice ? CHOICE[choice] : undefined;
  if (picked) return { voice: set[picked] };
  // sin elección: la de configuración (una voz de Qwen solo si el motor es Qwen), o Rayan con Qwen, o la del idioma
  const cfg = config.TTS_VOICE;
  if (cfg) return { voice: isQwenVoice(cfg) && set === EDGE ? (EDGE_EQUIVALENT[cfg] ?? defaultVoice(language)) : cfg };
  return { voice: set === QWEN ? QWEN.rayan : defaultVoice(language) };
}

/** Sintetiza la voz del guion y mide el audio resultante; la fase «voz» del panel queda en «error» si algo falla. */
export async function synthesizeVoice(o: TtsTaskInput): Promise<TtsResult> {
  const { id, input, config, track } = o;
  const { voice, voices } = resolveVoices(input.voice, config, input.language);
  const usedVoice = pickVoice(input.language, voice);
  void track.set("voice", { state: "running" });
  // si la voz falla, la fase queda en «error» (el panel no se queda en «Sintetizando» hasta el reintento)
  const {
    cues,
    source: ttsSource,
    parts,
    engine
  } = await o
    .tts({
      onProgress: (done, total) => void track.set("voice", { state: "running", done, total }),
      text: input.script,
      outPath: o.audio,
      voice: usedVoice,
      ...(voices ? { voices } : {}),
      language: input.language ?? undefined,
      qwenUrl: config.TTS_PROVIDER === "qwen" ? config.QWEN_TTS_URL : undefined,
      rate: config.TTS_RATE,
      pitch: config.TTS_PITCH,
      fallbackVoice: defaultVoice(input.language),
      command: config.TTS_COMMAND,
      wordTimings: config.TTS_WORDS,
      python: config.TTS_PYTHON || undefined
    })
    .catch(async (e: unknown) => {
      await track.finish("voice", "error").catch(() => undefined);
      throw e;
    });
  if (isQwenVoice(usedVoice) && engine === "edge")
    o.log.warn(
      { id, qwenFallback: true, url: config.QWEN_TTS_URL },
      "voz: Qwen3-TTS no respondió (¿está abierto el servicio local?); se usó Edge TTS en su lugar"
    );
  // el dúo solo existe si el guion se partió en ≥ 2 trozos; si se cayó a una sola petición (fallo de una parte, sin ffmpeg…) sale con Rayan
  if (voices && parts === 1)
    o.log.warn(
      { id, duoFallback: true },
      "voz dúo: se sintetizó en una sola parte; el vídeo sale con una sola voz (Rayan)"
    );
  const audioInfo = await o.probe(o.audio, config.FFPROBE_PATH);
  void track.finish("voice").then((ms) => recordAverage(o.pool, "voice", ms));
  return { cues, ttsSource, audioInfo, voice: usedVoice };
}
