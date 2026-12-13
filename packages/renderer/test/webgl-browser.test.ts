import http from "node:http";
import { existsSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { afterAll, describe, expect, it } from "vitest";
import { closeWebglBrowser, withIsolatedContext } from "../src/webgl-browser.js";
import { captureWebgl } from "../src/webgl-capture.js";

const CHROME = process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium";

/** El navegador de las escenas del modelo no debe llegar a NINGÚN sitio: ni WebSocket ni ventanas emergentes (que la
 * intercepción por pestaña no ve), ni fetch ni imágenes. Se prueba SIN la intercepción, solo con el arranque del navegador. */
describe.skipIf(!existsSync(CHROME))("navegador de las escenas WebGL: sin red", () => {
  afterAll(() => closeWebglBrowser());
  it("WebSocket, window.open, fetch e img a un servidor local: no llega ninguna petición", async () => {
    let hits = 0;
    const srv = http.createServer((_q, r) => {
      hits++;
      r.end("x");
    });
    srv.on("upgrade", (_q, sock) => {
      hits++;
      sock.destroy();
    });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
    const url = `127.0.0.1:${(srv.address() as AddressInfo).port}`;
    await withIsolatedContext(CHROME, false, async (ctx) => {
      const page = await ctx.newPage();
      await page.setContent("<!doctype html><html><body></body></html>");
      await page.evaluate((u: string) => {
        try {
          const ws = new WebSocket(`ws://${u}/ws`);
          ws.addEventListener("error", () => undefined);
        } catch {
          /* bloqueado */
        }
        window.open(`http://${u}/popup`);
        void fetch(`http://${u}/fetch`).catch(() => undefined);
        const img = new Image();
        img.src = `http://${u}/img`;
      }, url);
      await new Promise((r) => setTimeout(r, 1500));
    });
    srv.close();
    expect(hits).toBe(0);
  }, 30_000);

  it("dos usos a la vez comparten UN navegador (no quedan procesos huérfanos)", async () => {
    const pids = new Set<number | undefined>();
    await Promise.all(
      [0, 1, 2].map(() =>
        withIsolatedContext(CHROME, false, async (ctx) => {
          pids.add(ctx.browser().process()?.pid);
        })
      )
    );
    expect(pids.size).toBe(1);
  }, 30_000);

  it("FFmpeg inexistente: la grabación falla con un error claro (antes tumbaba la API con un «error» sin manejar)", async () => {
    const html =
      "<!doctype html><html><body><canvas id=stage width=200 height=200></canvas><script>window.__duration=1;window.__render=()=>{}</script></body></html>";
    await expect(
      captureWebgl(html, "/tmp/no-se-escribe.mp4", { chrome: CHROME, ffmpeg: "/no/existe/ffmpeg" })
    ).rejects.toThrow(/ffmpeg/);
  }, 30_000);
});
