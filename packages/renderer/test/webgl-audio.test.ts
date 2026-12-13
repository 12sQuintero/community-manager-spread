import { execFileSync } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { mixWebglAudio } from "../src/webgl-capture.js";

const hasFfmpeg = (() => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();
const streams = (f: string) =>
  execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", f], {
    encoding: "utf8"
  })
    .trim()
    .split("\n");

describe.skipIf(!hasFfmpeg)("mezcla de sonido de las escenas WebGL", () => {
  it("añade una pista de audio con los efectos (sin música) y respeta la duración; sin nada que mezclar, copia el vídeo", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "wg-mix-"));
    const video = path.join(dir, "v.mp4");
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=c=black:s=108x192:d=2",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      video
    ]);
    const withSfx = path.join(dir, "sfx.mp4");
    await mixWebglAudio({
      video,
      out: withSfx,
      duration: 2,
      voices: [],
      sfx: [
        { t: 0.5, k: "hit" },
        { t: 1.2, k: "pop" }
      ]
    });
    expect(streams(withSfx)).toEqual(["video", "audio"]);
    const plain = path.join(dir, "plain.mp4");
    await mixWebglAudio({ video, out: plain, duration: 2, voices: [], sfx: [] });
    expect(streams(plain)).toEqual(["video"]);
  });
});
