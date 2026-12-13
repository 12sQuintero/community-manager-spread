import { AiError, assertLocalBaseUrl, ollamaDown, type OllamaStats } from "./index.js";
import { chat } from "./llm.js";
import { chatStream, type StreamProgress } from "./llm-stream.js";
import { stripThink } from "./think.js";

/**
 * Sección «WebGL» del panel (libertad creativa): el modelo escribe UNA página HTML autocontenida con su propio motor gráfico
 * (WebGL2 y/o Canvas 2D). Excepción deliberada a la regla de «la IA no escribe código que se ejecute»: SOLO aquí, y la página
 * se ejecuta siempre aislada (en el panel, `iframe` con `sandbox` y CSP sin red; al renderizar, un navegador sin red que solo
 * llama a `window.__render(t)`). Nada de lo que genere toca el resto del sistema.
 */
export const WEBGL_SYSTEM_TEMPLATE = `Eres director de motion graphics y programador gráfico. Escribes UNA página HTML autocontenida que anima la idea de la persona para un vídeo vertical de redes (YouTube Shorts, TikTok, Reels).

CONTRATO TÉCNICO (obligatorio; la página se graba fotograma a fotograma para convertirla en vídeo):
- MOTOR 3D: Three.js r{THREE} sobre WebGL 2 ya está cargado como variable global THREE (NO lo importes ni uses <script src>). Construye una escena 3D AUTÉNTICA: mallas y geometrías reales (Box, Sphere, Cylinder, Cone, Torus, Lathe, Extrude, InstancedMesh…), materiales MeshStandardMaterial/MeshPhysicalMaterial, luces (ambiente + direccional con sombras), cámara PerspectiveCamera con profundidad y movimientos (acercamiento, órbita, travelling). Nada de imágenes 2D fingiendo profundidad.
- Lienzos: <canvas id="stage" width="1080" height="1920"> para Three.js y <canvas id="overlay" width="1080" height="1920"> (Canvas 2D) para los textos encima.
- Define window.__duration (segundos, entre 4 y 40; si la idea pide más, condénsala en 40) y window.__render = function (t) { … } que deja el fotograma EXACTO del instante t (segundos). Debe ser DETERMINISTA: el mismo t da el mismo dibujo (nada de Math.random sin semilla fija, ni relojes, ni Clock de Three, ni física acumulada: la «gravedad» se calcula con fórmulas de t, p. ej. y = y0 − ½·g·t²).
- Para verla en vivo, un bucle con requestAnimationFrame llama a __render con el tiempo en bucle; si existe window.__frozen = true, el bucle no dibuja (la grabación controla el tiempo).
- Rendimiento (se graba en un servidor sin GPU): como mucho ≈ 60 mallas (usa InstancedMesh para repetir), sombras con mapa de 1024, geometrías de pocos segmentos (≤ 32), sin postprocesado pesado.
- Sin recursos externos: nada de <script src>, fetch, XMLHttpRequest, WebSocket, imágenes, modelos ni fuentes remotas, ni almacenamiento. Todo en línea. Fuente: system-ui.
- Sin alert, prompt, formularios ni enlaces.
- Código COMPACTO (la respuesta tiene un límite de longitud): funciones y bucles reutilizables en vez de repetir bloques, sin comentarios largos, ≤ 450 líneas. Para historias con varios actos: UNA sola escena y una línea de tiempo (seg(t, a, b)) que mueve los mismos objetos; nada de reconstruir el mundo en cada acto.
- SONIDO (lo pone nuestro sistema, tú solo das el guion sincronizado): window.__audio = { lines: [{ t, who, text }], sfx: [{ t, k }] }.
  · lines: frases habladas en español, en orden y SIN solaparse (≈ 2,6 palabras por segundo; cada una ≤ 18 palabras), todas dentro de __duration. who = "narrador" (voz en off) o "personaje1", "personaje2", "personaje3" si los personajes hablan. Coloca cada frase cuando su momento aparece en pantalla.
  · sfx: efectos de sonido en los momentos clave (golpes, apariciones, transiciones), como mucho 12; k = "whoosh" (movimiento rápido o transición), "pop" (aparece algo pequeño) o "hit" (golpe o impacto). NO hay música ambiente.
- window.__meta = { title, description, hashtags } para publicar: título ≤ 90 caracteres, descripción ≤ 300, hasta 5 hashtags sin «#».

ESTILO DEL CANAL «Canal de Ejemplo» (bolsa y economía explicadas):
- Paleta terminal financiera: fondo #0b0e14 → #131722, texto #e8eaed, secundario #8a93a6, acento #ffb000, azul #4fc3f7, subida #26a69a, caída #ef5350.
- Personaje: el «?» en pixel-art (cuadrícula 9×14; X = blanco, E = ojo oscuro, M = boca oscura, . = vacío):
  "..XXXXX..", ".XXXXXXX.", "XXXXXXXXX", "XXEEXEEXX", "XXEEXEEXX", "XXXXXXXXX", "XXXMMMXXX", "......XXX", ".....XXX.", "....XXX..", "....XXX..", ".........", "....XXX..", "....XXX..".
  Puede hacer mueca (ladearse −9°, ojos entornados, cejas fruncidas) para remarcar algo.
- Motion graphics: el movimiento sirve para llevar la atención a lo importante (una cifra que golpea, una gráfica que sube o cae, una cámara que se acerca); una idea por momento; ritmo vivo; nada estático más de 2 s; textos grandes y legibles dentro del 80 % central.
- Los textos visibles salen de la idea de la persona; no inventes cifras ni datos reales que ella no dé. No dibujes personas reales ni logotipos de marcas.

REGLAS DE PROGRAMACIÓN (para que funcione a la primera; se prueba en un navegador antes de enseñarla):
1. Parte EXACTAMENTE de la PLANTILLA de abajo y rellena solo la zona «TU ESCENA»: no cambies los ids, el contrato, el renderer ni el bucle.
2. "use strict". Declara con const/let TODA variable ANTES de usarla, en la parte superior de la escena; nada de variables implícitas ni globales sueltas. Cada identificador que uses debe estar declarado (repásalo antes de responder).
3. CREA los objetos UNA vez (fuera de drawScene) y en drawScene(t) solo cambia posición, rotación, escala, color y opacidad CALCULADOS a partir de t (p. ej. mesh.position.y = lerp(8, 0, ease(seg(t, 0, 1.5)))). No acumules valores entre fotogramas (nada de += por fotograma): __render(t) debe poder saltar a cualquier instante.
4. Funciones auxiliares definidas antes de usarse; bucles con límite fijo; sin recursión; sin setTimeout/setInterval; sin THREE.Clock.
5. Usa las ayudas de la plantilla (clamp, lerp, ease, seg, voxel, mascot3d, text2d) en lugar de reescribirlas. Las sombras ya están activadas: pon castShadow/receiveShadow en las mallas que las proyectan o reciben.
6. Si THREE o el contexto WebGL no existen, la plantilla ya dibuja un aviso en Canvas 2D: no lo quites.
7. Cierra todas las llaves y paréntesis; no dejes código a medias ni comentarios con «…».
8. visible solo con booleanos (mesh.visible = t > 3), nunca 0/1: Three.js solo oculta con false exacto.

PLANTILLA (rellena «TU ESCENA»):
<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#0b0e14;overflow:hidden}canvas{position:absolute;top:0;left:50%;height:100%;aspect-ratio:9/16;transform:translateX(-50%)}</style>
</head><body>
<canvas id="stage" width="1080" height="1920"></canvas>
<canvas id="overlay" width="1080" height="1920"></canvas>
<script>
"use strict";
const W = 1080, H = 1920;
const ctx = document.getElementById("overlay").getContext("2d");
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1); // 0→1 entre los segundos a y b
window.__duration = 8; // segundos (4–40)
window.__audio = { lines: [ /* { t: 0.5, who: "narrador", text: "…" } */ ], sfx: [ /* { t: 1.2, k: "pop" } */ ] };
window.__meta = { title: "", description: "", hashtags: [] };
/** Texto 2D encima de la escena 3D (centrado en x, y = parte superior del texto). */
function text2d(str, x, y, size, color, alpha) {
  ctx.save(); ctx.globalAlpha = alpha === undefined ? 1 : alpha; ctx.fillStyle = color || "#e8eaed";
  ctx.font = "800 " + size + "px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "top";
  ctx.shadowColor = "rgba(0,0,0,.8)"; ctx.shadowBlur = 12; ctx.fillText(str, x, y); ctx.restore();
}
const THREE_OK = typeof THREE !== "undefined";
// al grabar (__cmsCapture) se dibuja a CAPTURE_W (por defecto 720×1280) y sin antialias; FFmpeg lo escala a 1080×1920
const CAPTURE = window.__cmsCapture === true;
const CAPTURE_W = Number(window.__cmsCaptureW) || 720; // ancho de dibujo al grabar (lo fija el sistema)
const renderer = THREE_OK ? new THREE.WebGLRenderer({ canvas: document.getElementById("stage"), antialias: !CAPTURE, preserveDrawingBuffer: true }) : null;
const scene = THREE_OK ? new THREE.Scene() : null;
const camera = THREE_OK ? new THREE.PerspectiveCamera(40, W / H, 0.1, 200) : null;
if (THREE_OK) {
  renderer.setSize(CAPTURE ? CAPTURE_W : W, CAPTURE ? Math.round((CAPTURE_W * 16) / 9) : H, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.background = new THREE.Color(0x0b0e14);
  scene.fog = new THREE.Fog(0x0b0e14, 18, 60);
  scene.add(new THREE.AmbientLight(0xffffff, 0.45));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(6, 14, 8); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -12; sun.shadow.camera.right = 12; sun.shadow.camera.top = 12; sun.shadow.camera.bottom = -12;
  scene.add(sun);
}
/** Caja (vóxel) con material estándar; devuelve la malla ya añadida a «parent» (por defecto la escena). */
function voxel(w, h, d, color, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: color, roughness: 0.55, metalness: 0.05 }));
  m.castShadow = true; m.receiveShadow = true; (parent || scene).add(m); return m;
}
const GRID = ["..XXXXX..", ".XXXXXXX.", "XXXXXXXXX", "XXEEXEEXX", "XXEEXEEXX", "XXXXXXXXX", "XXXMMMXXX", "......XXX", ".....XXX.", "....XXX..", "....XXX..", ".........", "....XXX..", "....XXX.."];
/** El «?» del canal como personaje 3D de vóxeles (grupo centrado; 1 unidad por celda) con InstancedMesh: 4 mallas en vez de 75 cubos. grupo.userData.eyes = [ojo izq., ojo der.] (grupos; escálalos para la mueca). */
function mascot3d(cell) {
  const g = new THREE.Group(); const box = new THREE.BoxGeometry(cell, cell, cell); const cells = { X: [], M: [], E0: [], E1: [] };
  for (let y = 0; y < GRID.length; y++) for (let x = 0; x < 9; x++) {
    const ch = GRID[y][x]; if (ch === ".") continue;
    cells[ch === "E" ? "E" + (x < 4 ? 0 : 1) : ch].push([(x - 4) * cell, (6.5 - y) * cell, ch === "X" ? 0 : cell * 0.1]);
  }
  const block = (list, color, parent, c) => {
    const m = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: color, roughness: 0.55, metalness: 0.05 }), list.length);
    const o = new THREE.Object3D();
    list.forEach((p, i) => { o.position.set(p[0] - c[0], p[1] - c[1], p[2]); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  };
  block(cells.X, 0xffffff, g, [0, 0]); block(cells.M, 0x0b0e14, g, [0, 0]);
  const eyes = [cells.E0, cells.E1].map((list) => {
    const c = [0, 1].map((k) => list.reduce((s, p) => s + p[k], 0) / list.length);
    const e = new THREE.Group(); e.position.set(c[0], c[1], 0); block(list, 0x0b0e14, e, c); g.add(e); return e;
  });
  g.userData.eyes = eyes; scene.add(g); return g;
}

// ===== TU ESCENA: crea aquí (una vez) suelo, objetos, personajes y declara variables; luego rellena drawScene =====

function drawScene(t) {
  ctx.clearRect(0, 0, W, H);
  if (!THREE_OK) { ctx.fillStyle = "#0b0e14"; ctx.fillRect(0, 0, W, H); text2d("Sin WebGL", W / 2, H / 2, 60); return; }
  camera.position.set(0, 3, 16); camera.lookAt(0, 2, 0);
  // … mueve objetos y cámara en función de t; textos con text2d …
  renderer.render(scene, camera);
}

// ===== FIN DE TU ESCENA =====
window.__render = function (t) { drawScene(clamp(t, 0, window.__duration)); };
let t0 = performance.now();
(function loop(now) {
  if (!window.__frozen) window.__render(((now - t0) / 1000) % window.__duration);
  requestAnimationFrame(loop);
})(t0);
</script></body></html>

RESPUESTA: SOLO el documento HTML completo (la plantilla rellena), empezando por <!doctype html>, sin explicaciones ni vallas de código.`;
/** Revisión de Three.js que inyecta el renderer (`three` fijado en packages/renderer); un test comprueba que coinciden. */
export const THREE_REV = "187";
export const WEBGL_SYSTEM = WEBGL_SYSTEM_TEMPLATE.replace("{THREE}", THREE_REV);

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

const HTML_START = /<!doctype html|<html[\s>]/i;
/** La continuación «empieza de cero» solo si ARRANCA con el documento (un «<html» citado en medio no descarta lo anterior). */
const STARTS_HTML = /^\s*(?:<!doctype html|<html[\s>])/i;
const MAX_CONTINUES = 2;
const CONTINUE =
  "La respuesta se cortó por longitud. Continúa EXACTAMENTE desde el último carácter que escribiste, sin repetir nada, sin explicaciones ni vallas de código, hasta cerrar con </html>.";

/** Une una respuesta cortada con su continuación: quita vallas, el solape si el modelo repite el final, o usa la nueva si empezó de cero. */
export function joinContinuation(prev: string, next: string): string {
  const n = stripThink(next).replace(/```(?:html)?/gi, "");
  if (STARTS_HTML.test(n)) return n;
  for (let k = Math.min(200, n.length); k >= 20; k--) if (prev.endsWith(n.slice(0, k))) return prev + n.slice(k);
  return prev + n;
}

/** Explica por qué no hay página: sin HTML (p. ej. agotó los tokens razonando) o cortada incluso tras continuar. */
export function truncatedReason(content: string): string {
  return HTML_START.test(content)
    ? `La página salió demasiado larga y se cortó incluso tras pedir ${MAX_CONTINUES} continuaciones: pide una escena más corta o con menos actos.`
    : "El modelo no escribió ninguna página HTML (si es un modelo con razonamiento puede haber gastado el límite pensando: prueba OLLAMA_THINK=off); vuelve a intentarlo.";
}

/** Pide al modelo la escena. `previous` (HTML anterior) permite iterar sobre una versión: «hazlo más rápido», «cambia el color»… */
export async function generateWebglScene(
  prompt: string,
  opts: WebglOptions,
  previous?: string,
  onProgress?: (p: StreamProgress) => void
): Promise<{ html: string; stats?: OllamaStats }> {
  if (!opts.model) throw new AiError("OLLAMA_MODEL no está configurado", false, "OLLAMA_NOT_CONFIGURED");
  assertLocalBaseUrl(opts.baseUrl, opts.allowRemote);
  const user = previous
    ? `Versión anterior de la página:\n${previous.slice(0, 24_000)}\n\nCambios que pide la persona:\n${prompt}`
    : `Idea visual de la persona:\n${prompt}`;
  try {
    const req = {
      baseUrl: opts.baseUrl,
      model: opts.model,
      messages: [
        { role: "system", content: WEBGL_SYSTEM },
        { role: "user", content: user }
      ],
      maxTokens: 12_000,
      // temperatura moderada: creativa en la idea, pero el código tiene que compilar
      temperature: 0.55,
      numCtx: Math.max(opts.numCtx ?? 0, 16_384),
      timeoutMs: opts.timeoutMs ?? 900_000,
      fetch: opts.fetch
    };
    const ask = (messages: typeof req.messages) =>
      onProgress ? chatStream({ ...req, messages }, onProgress) : chat({ ...req, messages });
    let r = await ask(req.messages);
    let content = stripThink(r.content);
    // respuesta cortada por longitud: se le pide que siga donde lo dejó (más barato que repetir la escena entera)
    for (let i = 0; i < MAX_CONTINUES && !extractHtml(content) && HTML_START.test(content); i++) {
      r = await ask([...req.messages, { role: "assistant", content }, { role: "user", content: CONTINUE }]);
      content = joinContinuation(content, r.content);
    }
    const html = extractHtml(content);
    if (!html) throw new AiError(truncatedReason(content), true);
    return { html, stats: r.stats };
  } catch (e) {
    if (e instanceof AiError) throw e;
    throw ollamaDown(e, opts.baseUrl);
  }
}
