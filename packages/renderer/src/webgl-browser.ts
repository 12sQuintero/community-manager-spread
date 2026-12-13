/**
 * Navegador «caliente» de la sección WebGL: arrancar Chrome cuesta ≈ 2 s, y el modo por actos lo hacía en CADA prueba
 * (plan + mundo + N actos). Se reutiliza un solo proceso y cada prueba o grabación trabaja en un CONTEXTO DE INCÓGNITO nuevo:
 * no comparte cookies, almacenamiento ni caché con otras escenas, y se destruye al terminar. Toda petición de red se sigue
 * bloqueando en cada pestaña. Sin uso durante `IDLE_MS`, el navegador se cierra y su perfil temporal se borra.
 */
import type { Browser, BrowserContext } from "puppeteer-core";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const IDLE_MS = 5 * 60_000;
type Mode = "gpu" | "cpu";
type Shared = {
  exe: string;
  gpu: boolean;
  dir: string;
  browser: Promise<Browser>;
  mode: Mode;
  users: number;
  idle?: NodeJS.Timeout;
};
let shared: Shared | undefined;

/** WebGL por CPU (SwiftShader, igual en cualquier máquina) o por la GPU del equipo (mucho más rápido si la hay). */
const ARGS: Record<Mode, string[]> = {
  cpu: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  gpu: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=default"]
};

/**
 * SIN RED a nivel de navegador (la intercepción de peticiones de cada pestaña no ve WebSocket ni las ventanas emergentes):
 * todo va a un proxy inexistente, ningún nombre se resuelve, sin WebRTC por UDP ni tráfico de fondo.
 */
const NO_NETWORK = [
  "--proxy-server=127.0.0.1:9",
  "--proxy-bypass-list=<-loopback>",
  "--host-resolver-rules=MAP * ~NOTFOUND",
  "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
  "--disable-background-networking",
  "--dns-prefetch-disable"
];

async function launchMode(exe: string, dir: string, mode: Mode): Promise<Browser> {
  const { default: puppeteer } = await import("puppeteer-core");
  return puppeteer.launch({
    executablePath: exe,
    headless: true,
    userDataDir: path.join(dir, `profile-${mode}`),
    // --disable-dev-shm-usage: en Docker /dev/shm es de 64 MB y varias pestañas grabando lo agotan
    args: [
      "--no-sandbox",
      ...ARGS[mode],
      ...NO_NETWORK,
      "--disable-dev-shm-usage",
      "--disable-extensions",
      "--mute-audio"
    ],
    // una escena que se cuelga (bucle infinito en __render) no bloquea la grabación más de 60 s por llamada
    protocolTimeout: 60_000
  });
}

/** Nombre del dibujador WebGL 2 que ve una página («SwiftShader…», «ANGLE (NVIDIA…)»…), o "" si no hay WebGL 2. */
export async function webglRenderer(b: Browser): Promise<string> {
  const ctx = await b.createBrowserContext();
  try {
    const page = await ctx.newPage();
    return await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      if (!gl) return "";
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    });
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

/** Con `gpu`, comprueba que WebGL va por GPU de verdad; si no (Docker, sin drivers, por software), vuelve a SwiftShader. */
async function launch(s: Shared): Promise<Browser> {
  if (!s.gpu) return launchMode(s.exe, s.dir, "cpu");
  const b = await launchMode(s.exe, s.dir, "gpu").catch(() => undefined);
  const name = b ? await webglRenderer(b).catch(() => "") : "";
  if (b && name && !/swiftshader|llvmpipe|software|basic render/i.test(name)) {
    s.mode = "gpu";
    return b;
  }
  await b?.close().catch(() => undefined);
  console.warn(`WebGL: no hay GPU utilizable (${name || "sin WebGL 2"}); se graba por CPU (SwiftShader).`);
  return launchMode(s.exe, s.dir, "cpu");
}

async function close(s: Shared) {
  if (shared === s) shared = undefined;
  await (await s.browser.catch(() => undefined))?.close().catch(() => undefined);
  await rm(s.dir, { recursive: true, force: true }).catch(() => undefined);
}

/** Toma el navegador compartido (lo crea SIN esperas antes de publicarlo: dos llamadas a la vez comparten el mismo). */
function acquire(exe: string, gpu: boolean): Shared {
  // otro navegador (otra ruta o modo GPU): el anterior se cierra cuando lo suelte quien lo esté usando
  if (shared && (shared.exe !== exe || shared.gpu !== gpu)) {
    const old = shared;
    shared = undefined;
    if (old.users <= 0) void close(old);
  }
  if (!shared) {
    const dir = mkdtempSync(path.join(os.tmpdir(), "webgl-chrome-"));
    const s: Shared = {
      exe,
      gpu,
      dir,
      browser: Promise.resolve(undefined as unknown as Browser),
      mode: "cpu",
      users: 0
    };
    s.browser = launch(s);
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
  if (s.users > 0) return;
  if (shared !== s) void close(s); // ya sustituido: se cierra al quedar libre
  else {
    s.idle = setTimeout(() => void close(s), IDLE_MS);
    s.idle.unref();
  }
}

/** Ejecuta `fn` en un contexto de incógnito nuevo del navegador compartido; el contexto se cierra siempre al terminar. */
export async function withIsolatedContext<T>(
  exe: string,
  gpu: boolean,
  fn: (ctx: BrowserContext) => Promise<T>
): Promise<T> {
  const s = acquire(exe, gpu);
  try {
    const ctx = await (await s.browser).createBrowserContext();
    // ventanas emergentes (window.open) de la escena: se cierran al nacer
    ctx.on("targetcreated", (t) => {
      if (t.opener()) void t.page().then((p) => p?.close().catch(() => undefined));
    });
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

/** Modo real del navegador compartido ("gpu" o "cpu"), para informar en el panel y en los registros. */
export const webglMode = (): Mode | undefined => shared?.mode;
