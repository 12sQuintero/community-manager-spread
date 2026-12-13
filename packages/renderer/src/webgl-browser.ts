/**
 * Navegador «caliente» de la sección WebGL: arrancar Chrome cuesta ≈ 2 s, y el modo por actos lo hacía en CADA prueba
 * (plan + mundo + N actos). Se reutiliza un solo proceso y cada prueba o grabación trabaja en un CONTEXTO DE INCÓGNITO nuevo:
 * no comparte cookies, almacenamiento ni caché con otras escenas, y se destruye al terminar. Toda petición de red se sigue
 * bloqueando en cada pestaña. Sin uso durante `IDLE_MS`, el navegador se cierra y su perfil temporal se borra.
 */
import type { Browser, BrowserContext } from "puppeteer-core";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const IDLE_MS = 5 * 60_000;
type Shared = { exe: string; dir: string; browser: Promise<Browser>; users: number; idle?: NodeJS.Timeout };
let shared: Shared | undefined;

async function launch(exe: string, dir: string): Promise<Browser> {
  const { default: puppeteer } = await import("puppeteer-core");
  return puppeteer.launch({
    executablePath: exe,
    headless: true,
    userDataDir: path.join(dir, "profile"),
    args: [
      "--no-sandbox",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--disable-extensions",
      "--mute-audio"
    ]
  });
}

async function close(s: Shared) {
  if (shared === s) shared = undefined;
  await (await s.browser.catch(() => undefined))?.close().catch(() => undefined);
  await rm(s.dir, { recursive: true, force: true }).catch(() => undefined);
}

async function acquire(exe: string): Promise<Shared> {
  if (shared && shared.exe !== exe) await close(shared);
  if (!shared) {
    const dir = await mkdtemp(path.join(os.tmpdir(), "webgl-chrome-"));
    const s: Shared = { exe, dir, browser: launch(exe, dir), users: 0 };
    shared = s;
    // si el navegador muere (o no arranca), la próxima vez se lanza otro
    s.browser.then(
      (b) => b.once("disconnected", () => void close(s)),
      () => void close(s)
    );
  }
  clearTimeout(shared.idle);
  shared.users++;
  return shared;
}

function release(s: Shared) {
  s.users--;
  if (s.users <= 0 && shared === s) {
    s.idle = setTimeout(() => void close(s), IDLE_MS);
    s.idle.unref();
  }
}

/** Ejecuta `fn` en un contexto de incógnito nuevo del navegador compartido; el contexto se cierra siempre al terminar. */
export async function withIsolatedContext<T>(exe: string, fn: (ctx: BrowserContext) => Promise<T>): Promise<T> {
  const s = await acquire(exe);
  try {
    const ctx = await (await s.browser).createBrowserContext();
    try {
      return await fn(ctx);
    } finally {
      await ctx.close().catch(() => undefined);
    }
  } finally {
    release(s);
  }
}

/** Cierra el navegador compartido (al apagar el servidor y en los tests). */
export async function closeWebglBrowser(): Promise<void> {
  if (shared) await close(shared);
}
