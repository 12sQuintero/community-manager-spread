import os from "node:os";
import path from "node:path";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { removeArticleFiles } from "../src/index.js";

const ID = "11111111-2222-4333-8444-555555555555";
const OTHER = "99999999-2222-4333-8444-555555555555";

describe("borrado de los ficheros de un vídeo", () => {
  it("borra solo lo suyo (prefijo del id, su carpeta de subidas y sus recursos) y nunca fuera de DATA_ROOT", async () => {
    const top = await mkdtemp(path.join(os.tmpdir(), "purge-"));
    const root = path.join(top, "data");
    const put = async (rel: string, bytes: number) => {
      await mkdir(path.dirname(path.join(root, rel)), { recursive: true });
      await writeFile(path.join(root, rel), Buffer.alloc(bytes));
    };
    const mine = [
      [`renders/${ID}.mp4`, 1000],
      [`renders/${ID}-thumb.jpg`, 100],
      [`renders/${ID}-cover-a-16x9.jpg`, 100],
      [`audio/${ID}.mp3`, 300],
      [`temporary/${ID}/scene.html`, 50],
      [`temporary/${ID}-img/a.png`, 50],
      [`uploads/${ID}/foto.jpg`, 200],
      [`webgl/escena.mp4`, 400]
    ] as const;
    for (const [f, b] of mine) await put(f, b);
    const others = [`renders/${OTHER}.mp4`, `audio/${OTHER}.mp3`, `uploads/${OTHER}/foto.jpg`, "renders/x.mp4"];
    for (const f of others) await put(f, 10);
    await writeFile(path.join(top, "fuera.txt"), "no tocar");

    const freed = await removeArticleFiles(root, ID, ["webgl/escena.mp4", "../fuera.txt", path.join(top, "fuera.txt")]);
    expect(freed).toBe(2200);
    for (const [f] of mine) expect(existsSync(path.join(root, f)), f).toBe(false);
    for (const f of others) expect(existsSync(path.join(root, f)), f).toBe(true);
    expect(existsSync(path.join(top, "fuera.txt"))).toBe(true);
    expect(existsSync(path.join(root, "renders"))).toBe(true);
    await expect(removeArticleFiles(root, "../../etc")).rejects.toThrow();
    expect(await removeArticleFiles(root, ID)).toBe(0); // repetir no falla
  });
});
