import { describe, expect, it } from "vitest";
import { resolveVoices } from "../src/render/tasks/tts.js";

const qwen = { TTS_PROVIDER: "qwen" as const, TTS_VOICE: "" };
const edge = { TTS_PROVIDER: "edge" as const, TTS_VOICE: "" };

describe("voz del guion (Rayan y Serena)", () => {
  it("con Qwen: Rayan, Serena y el dúo son las voces locales; las elecciones antiguas equivalen a ellas", () => {
    expect(resolveVoices("cr7", qwen, "es")).toEqual({ voice: "qwen:cr7" });
    expect(resolveVoices("rayan", qwen, "es")).toEqual({ voice: "qwen:rayan" });
    expect(resolveVoices("serena", qwen, "es")).toEqual({ voice: "qwen:serena" });
    expect(resolveVoices("alvaro", qwen, "es")).toEqual({ voice: "qwen:rayan" });
    expect(resolveVoices("elvira", qwen, "es")).toEqual({ voice: "qwen:serena" });
    expect(resolveVoices("duo", qwen, "es")).toEqual({ voice: "qwen:rayan", voices: ["qwen:rayan", "qwen:serena"] });
    expect(resolveVoices(null, qwen, "es")).toEqual({ voice: "qwen:rayan" });
  });
  it("con Edge (o un idioma que Qwen no habla) se usan sus equivalentes: Álvaro y Elvira", () => {
    expect(resolveVoices("duo", edge, "es")).toEqual({
      voice: "es-ES-AlvaroNeural",
      voices: ["es-ES-AlvaroNeural", "es-ES-ElviraNeural"]
    });
    expect(resolveVoices("serena", qwen, "ca")).toEqual({ voice: "es-ES-ElviraNeural" });
    expect(resolveVoices(null, qwen, "ca")).toEqual({ voice: "ca-ES-JoanaNeural" });
    expect(resolveVoices(null, edge, "es")).toEqual({ voice: "es-ES-AlvaroNeural" });
  });
  it("TTS_VOICE manda cuando no se eligió voz; una voz de Qwen con Edge pasa a su equivalente", () => {
    expect(resolveVoices(null, { ...edge, TTS_VOICE: "es-ES-ElviraNeural" }, "es")).toEqual({
      voice: "es-ES-ElviraNeural"
    });
    expect(resolveVoices(null, { ...qwen, TTS_VOICE: "qwen:serena" }, "es")).toEqual({ voice: "qwen:serena" });
    expect(resolveVoices(null, { ...edge, TTS_VOICE: "qwen:serena" }, "es")).toEqual({ voice: "es-ES-ElviraNeural" });
  });
});
