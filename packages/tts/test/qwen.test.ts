import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isQwenVoice, pickVoice, qwenSpeaks, synthesize, synthesizeQwen } from "../src/index.js";

const tmp = () => mkdtemp(path.join(os.tmpdir(), "cms-qwen-"));
const reply = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("qwen3-tts local", () => {
  it("una prueba CR7 sin servicio local no envía texto a Edge", async () => {
    const o = { voice: "qwen:cr7", text: "Prueba", outPath: "unused.mp3" };
    await expect(synthesize(o)).rejects.toThrow("Qwen local");
    await expect(synthesize({ ...o, qwenUrl: "https://example.org" })).rejects.toThrow("Qwen local");
  });
  it("reconoce las voces «qwen:…» y pickVoice las acepta (y sigue rechazando lo demás)", () => {
    expect(isQwenVoice("qwen:rayan")).toBe(true);
    expect(isQwenVoice("qwen:Rayan")).toBe(false);
    expect(isQwenVoice("qwen:ray an")).toBe(false);
    expect(isQwenVoice("es-ES-AlvaroNeural")).toBe(false);
    expect(pickVoice("es", "qwen:serena")).toBe("qwen:serena");
    expect(() => pickVoice("es", "qwen:x; rm -rf /")).toThrow();
    expect(qwenSpeaks("es")).toBe(true);
    expect(qwenSpeaks("ca")).toBe(false);
  });

  it("escribe el MP3 que devuelve el servicio y usa sus tiempos por palabra", async () => {
    const out = path.join(await tmp(), "v.mp3");
    let sent: { voice?: string; language?: string } = {};
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body));
      return new Response(
        JSON.stringify({
          audio: Buffer.from("ID3-falso").toString("base64"),
          words: [
            { start: 0, end: 0.4, text: "Hola" },
            { start: 0.4, end: 0.9, text: " mundo " },
            { start: -1, end: 2, text: "malo" },
            { start: 1, end: 0.5, text: "al revés" }
          ]
        })
      );
    }) as unknown as typeof fetch;
    const r = await synthesizeQwen({
      text: "Hola mundo",
      outPath: out,
      voice: "qwen:rayan",
      baseUrl: "http://x/",
      fetchImpl
    });
    expect(sent).toMatchObject({ voice: "rayan", language: "es" });
    expect(await readFile(out, "utf8")).toBe("ID3-falso");
    expect(r).toEqual({
      cues: [
        { start: 0, end: 0.4, text: "Hola" },
        { start: 0.4, end: 0.9, text: "mundo" }
      ],
      source: "words"
    });
  });

  it("un error o una respuesta sin audio del servicio se propagan (para volver a Edge)", async () => {
    const out = path.join(await tmp(), "v.mp3");
    const o = { text: "Hola", outPath: out, voice: "qwen:rayan", baseUrl: "http://x" };
    await expect(synthesizeQwen({ ...o, fetchImpl: reply({ detail: "voz desconocida" }, 404) })).rejects.toThrow(/404/);
    await expect(synthesizeQwen({ ...o, fetchImpl: reply({ words: [] }) })).rejects.toThrow(/audio/);
  });

  it.skipIf(process.platform === "win32")(
    "si el servicio no responde, la voz se genera con su equivalente de Edge (Serena → Elvira)",
    async () => {
      const d = await tmp();
      const fake = path.join(d, "fake-edge-tts");
      // la CLI falsa escribe en el «audio» la voz que recibió
      await writeFile(
        fake,
        `#!/bin/sh\nwhile [ $# -gt 0 ]; do case "$1" in --voice) v="$2";; --write-media) o="$2";; esac; shift; done\nprintf '%s' "$v" > "$o"\n`
      );
      await chmod(fake, 0o755);
      const out = path.join(d, "o.mp3");
      const r = await synthesize({
        text: "Hola",
        outPath: out,
        voice: "qwen:serena",
        qwenUrl: "http://127.0.0.1:9", // nada escucha ahí: conexión rechazada
        command: fake,
        wordTimings: false
      });
      expect(await readFile(out, "utf8")).toBe("es-ES-ElviraNeural");
      expect(r.engine).toBe("edge");
    }
  );
});
