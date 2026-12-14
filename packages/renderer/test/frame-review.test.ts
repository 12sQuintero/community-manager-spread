import { describe, expect, it } from "vitest";
import { frameWarnings, measureFrames } from "../src/frame-review.js";
import { wrapCount } from "../src/native/composition/opener.js";

const W = 90,
  H = 160;
/** Fotograma gris: fondo `bg` y, si `detail`, un tablero en la zona de escena (y un rótulo que cambia con `tick`). */
function frame(bg: number, detail: boolean, tick = 0): Uint8Array {
  const f = new Uint8Array(W * H).fill(bg);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (detail && y > 30 && y < 90 && (Math.floor(x / 6) + Math.floor(y / 6)) % 2) f[y * W + x] = 220;
      if (tick && y > 120 && y < 130 && x > tick * 3 && x < tick * 3 + 12) f[y * W + x] = 255; // «subtítulo» que avanza
    }
  return f;
}
const video = (frames: Uint8Array[]) => {
  const b = new Uint8Array(frames.length * W * H);
  frames.forEach((f, k) => b.set(f, k * W * H));
  return b;
};

describe("revisor de fotogramas", () => {
  it("un vídeo normal (escena con contenido y subtítulos que cambian) no da avisos", () => {
    const v = video(Array.from({ length: 20 }, (_, k) => frame(40, true, (k % 20) + 1)));
    const stats = measureFrames(v, 1);
    expect(stats).toHaveLength(20);
    expect(stats[5]!.diff).toBeGreaterThan(0.35);
    expect(frameWarnings(stats, 1)).toEqual([]);
  });
  it("avisa de la imagen congelada, de la escena vacía, de lo oscuro y de una miniatura vacía", () => {
    const frozen = video([
      ...Array.from({ length: 4 }, (_, k) => frame(40, true, k + 1)),
      ...Array.from({ length: 8 }, () => frame(40, true, 9)),
      ...Array.from({ length: 4 }, (_, k) => frame(40, true, k + 10))
    ]);
    expect(frameWarnings(measureFrames(frozen, 1), 1).join(" ")).toMatch(/no cambia nada entre 5–12 s/);
    const empty = video([
      ...Array.from({ length: 4 }, (_, k) => frame(40, true, k + 1)),
      ...Array.from({ length: 4 }, (_, k) => frame(40, false, k + 5)),
      ...Array.from({ length: 6 }, (_, k) => frame(40, true, k + 9))
    ]);
    expect(frameWarnings(measureFrames(empty, 1), 1).join(" ")).toMatch(/zona de escena está casi vacía entre 4–8 s/);
    const dark = video(Array.from({ length: 10 }, (_, k) => frame(3, false, k)));
    const w = frameWarnings(measureFrames(dark, 1), 1).join(" ");
    expect(w).toMatch(/muy oscura/);
    expect(w).toMatch(/primer fotograma \(la miniatura\) está casi vacío/);
  });
  it("los 1,5 s finales (la firma) no se juzgan", () => {
    const v = video([...Array.from({ length: 10 }, (_, k) => frame(40, true, k + 1)), frame(3, false)]);
    expect(frameWarnings(measureFrames(v, 1), 1)).toEqual([]);
  });
});

describe("titular de la portada: líneas reales al partir por palabras", () => {
  it("un titular que por superficie cabría en dos líneas ocupa tres (y la mascota baja con él)", () => {
    const words = "La operación que hundió un banco de 1762".split(" ");
    expect(wrapCount(words, 80, 936)).toBe(3);
    expect(wrapCount("La operación que hundió un banco".split(" "), 96, 936)).toBe(2);
    expect(wrapCount(["Nokia"], 112, 936)).toBe(1);
  });
});
