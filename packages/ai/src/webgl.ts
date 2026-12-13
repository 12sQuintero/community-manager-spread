import { AiError, assertLocalBaseUrl, ollamaDown, type OllamaStats } from "./index.js";
import { chat } from "./llm.js";
import { stripThink } from "./think.js";

/**
 * Sección «WebGL» del panel (libertad creativa): el modelo escribe UNA página HTML autocontenida con su propio motor gráfico
 * (WebGL2 y/o Canvas 2D). Excepción deliberada a la regla de «la IA no escribe código que se ejecute»: SOLO aquí, y la página
 * se ejecuta siempre aislada (en el panel, `iframe` con `sandbox` y CSP sin red; al renderizar, un navegador sin red que solo
 * llama a `window.__render(t)`). Nada de lo que genere toca el resto del sistema.
 */
export const WEBGL_SYSTEM = `Eres director de motion graphics y programador gráfico. Escribes UNA página HTML autocontenida que anima la idea de la persona para un vídeo vertical de redes (YouTube Shorts, TikTok, Reels).

CONTRATO TÉCNICO (obligatorio; la página se graba fotograma a fotograma para convertirla en vídeo):
- Un único <canvas id="stage" width="1080" height="1920"> que ocupa la ventana manteniendo la proporción 9:16 (CSS), fondo oscuro.
- Dibuja SOLO con WebGL2 (geometría, shaders) y/o Canvas 2D (texto y detalles). Puedes usar dos canvas superpuestos del mismo tamaño; si lo haces, la capa WebGL debe ser #stage y la de texto #overlay.
- Define window.__duration (segundos, entre 4 y 20) y window.__render = function (t) { … } que dibuja el fotograma EXACTO del instante t (segundos). Debe ser DETERMINISTA: el mismo t da el mismo dibujo (nada de Math.random sin semilla fija, nada que dependa del reloj).
- Para verla en vivo, un bucle con requestAnimationFrame llama a __render con el tiempo en bucle; si existe window.__frozen = true, el bucle no dibuja (la grabación controla el tiempo).
- Con WebGL usa getContext("webgl2", { preserveDrawingBuffer: true }).
- Sin recursos externos: nada de <script src>, fetch, XMLHttpRequest, WebSocket, imágenes ni fuentes remotas, ni almacenamiento. Todo en línea. Fuente: system-ui.
- Sin alert, prompt, formularios ni enlaces.

ESTILO DEL CANAL «Canal de Ejemplo» (bolsa y economía explicadas):
- Paleta terminal financiera: fondo #0b0e14 → #131722, texto #e8eaed, secundario #8a93a6, acento #ffb000, azul #4fc3f7, subida #26a69a, caída #ef5350.
- Personaje: el «?» en pixel-art (cuadrícula 9×14; X = blanco, E = ojo oscuro, M = boca oscura, . = vacío):
  "..XXXXX..", ".XXXXXXX.", "XXXXXXXXX", "XXEEXEEXX", "XXEEXEEXX", "XXXXXXXXX", "XXXMMMXXX", "......XXX", ".....XXX.", "....XXX..", "....XXX..", ".........", "....XXX..", "....XXX..".
  Puede hacer mueca (ladearse −9°, ojos entornados, cejas fruncidas) para remarcar algo.
- Motion graphics: el movimiento sirve para llevar la atención a lo importante (una cifra que golpea, una gráfica que sube o cae, una cámara que se acerca); una idea por momento; ritmo vivo; nada estático más de 2 s; textos grandes y legibles dentro del 80 % central.
- Los textos visibles salen de la idea de la persona; no inventes cifras ni datos reales que ella no dé. No dibujes personas reales ni logotipos de marcas.

RESPUESTA: SOLO el documento HTML completo, empezando por <!doctype html>, sin explicaciones ni vallas de código.`;

export interface WebglOptions {
  baseUrl: string;
  model: string;
  numCtx?: number;
  allowRemote?: boolean;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

/** Extrae el documento HTML de la respuesta (quita vallas de código y texto alrededor). `undefined` si no hay documento. */
export function extractHtml(raw: string): string | undefined {
  const s = stripThink(raw).replace(/```(?:html)?/gi, "");
  const a = s.search(/<!doctype html|<html[\s>]/i);
  const b = s.toLowerCase().lastIndexOf("</html>");
  if (a < 0 || b < a) return undefined;
  return s.slice(a, b + 7).trim();
}

/** Pide al modelo la escena. `previous` (HTML anterior) permite iterar sobre una versión: «hazlo más rápido», «cambia el color»… */
export async function generateWebglScene(
  prompt: string,
  opts: WebglOptions,
  previous?: string
): Promise<{ html: string; stats?: OllamaStats }> {
  if (!opts.model) throw new AiError("OLLAMA_MODEL no está configurado", false, "OLLAMA_NOT_CONFIGURED");
  assertLocalBaseUrl(opts.baseUrl, opts.allowRemote);
  const user = previous
    ? `Versión anterior de la página:\n${previous.slice(0, 24_000)}\n\nCambios que pide la persona:\n${prompt}`
    : `Idea visual de la persona:\n${prompt}`;
  try {
    const r = await chat({
      baseUrl: opts.baseUrl,
      model: opts.model,
      messages: [
        { role: "system", content: WEBGL_SYSTEM },
        { role: "user", content: user }
      ],
      maxTokens: 12_000,
      temperature: 0.8,
      numCtx: opts.numCtx,
      timeoutMs: opts.timeoutMs ?? 900_000,
      fetch: opts.fetch
    });
    const html = extractHtml(r.content);
    if (!html) throw new AiError("El modelo no devolvió una página HTML completa; vuelve a intentarlo.", true);
    return { html, stats: r.stats };
  } catch (e) {
    if (e instanceof AiError) throw e;
    throw ollamaDown(e, opts.baseUrl);
  }
}
