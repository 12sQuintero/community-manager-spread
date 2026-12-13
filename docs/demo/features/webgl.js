/** Sección «WebGL»: idea visual → el modelo escribe la escena (HTML con su motor gráfico) → vista previa aislada → vídeo. */
import { api, post } from "../core/api.js";
import { ui } from "../core/state.js";
import { el, toast } from "../core/dom.js";

/*
 * Libertad creativa: aquí el modelo SÍ escribe código, pero se ejecuta siempre aislado (iframe en origen opaco, sin red ni acceso
 * al panel; la grabación, en un navegador sin red). A la izquierda, el historial de prompts para reutilizarlos o iterar sobre una versión.
 */
const sec = (ms) => `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
/** Tokens que suele ocupar una escena completa: solo para estimar la barra mientras escribe (nunca llega al 100 % hasta terminar). */
const TYPICAL_TOKENS = 3000;
const STEP = {
  model: "El modelo escribe la escena",
  probe: "Probando la escena en el navegador aislado",
  repair: "Corrigiendo errores"
};

/** Tarjeta de carga con las métricas reales del streaming: fase, espera hasta el primer token (TTFT), tokens, velocidad y duración. */
function loader() {
  const L = {
    phase: el("strong", {}, "Conectando con el modelo…"),
    bar: el("progress", { max: 100, class: "pg-b", "aria-label": "Progreso de la generación" }),
    metrics: el("div", { class: "wg-metrics" }),
    note: el("small", { class: "dim" })
  };
  L.node = el("div", { class: "wg-loader", role: "status", "aria-live": "polite" }, L.phase, L.bar, L.metrics, L.note);
  return L;
}

function metric(label, value, title) {
  return el("span", { class: "wg-m", title }, el("small", { class: "dim" }, label), el("b", {}, value));
}

function paintProgress(L, e) {
  const round = e.round ? ` (corrección ${e.round})` : "";
  L.phase.textContent = `${STEP[e.step] ?? "Trabajando"}${round}`;
  if (e.step === "model") {
    const pct = e.phase === "waiting" ? undefined : Math.min(95, Math.round((e.tokens / TYPICAL_TOKENS) * 95));
    if (pct === undefined) L.bar.removeAttribute("value");
    else L.bar.value = pct;
    L.metrics.replaceChildren(
      metric(
        "TTFT",
        e.ttftMs === undefined ? "…" : sec(e.ttftMs),
        "Espera hasta el primer token (el modelo lee el contexto)"
      ),
      metric("Tokens", String(e.tokens), "Tokens generados hasta ahora"),
      metric(
        "Generación",
        e.tokensPerSec ? `${String(e.tokensPerSec).replace(".", ",")} tok/s` : "…",
        "Velocidad de escritura"
      ),
      metric("Duración", sec(e.elapsedMs), "Tiempo total de esta petición"),
      ...(e.keepAliveSec
        ? [
            metric(
              "TTL",
              `${Math.round(e.keepAliveSec / 60)} min`,
              "El modelo se queda cargado en memoria este tiempo tras la petición"
            )
          ]
        : [])
    );
    L.note.textContent =
      e.phase === "waiting" ? "Esperando el primer token: el modelo está leyendo las reglas y la plantilla." : "";
  } else {
    L.bar.value = e.step === "probe" ? 97 : 90;
    L.note.textContent = e.step === "repair" ? `Error encontrado: ${e.errors?.[0] ?? ""}` : "";
  }
}

/** POST en streaming (SSE sobre fetch, con la clave en la cabecera): llama a `onEvent` con cada evento. */
async function streamGenerate(body, onEvent) {
  const r = await fetch("/v1/admin/webgl/generate?stream=1", {
    method: "POST",
    headers: { "x-api-key": ui.key, "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!r.ok || !r.body) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j.message || j.error || `HTTP ${r.status}`);
  }
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const line = buf.slice(0, i).replace(/^data:\s*/, "");
      buf = buf.slice(i + 2);
      if (line) onEvent(JSON.parse(line));
    }
  }
}

const fmt = (iso) =>
  new Date(iso).toLocaleString("es-ES", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Nodos y estado de la vista (uno por visita a la sección). */
function makeView() {
  const V = { cur: null, busy: false, poll: 0, canRender: true };
  V.hist = el("ol", { class: "wg-hist", "aria-label": "Historial de prompts" });
  V.ta = el("textarea", {
    rows: 5,
    maxlength: 4000,
    "aria-label": "Idea visual",
    placeholder: "Ej.: el «?» cae por una escalera de velas rojas, rebota y señala un −52 % que golpea en el centro"
  });
  V.frame = el("iframe", {
    class: "wg-frame",
    title: "Vista previa de la escena",
    sandbox: "allow-scripts",
    referrerpolicy: "no-referrer"
  });
  V.status = el("p", { class: "dim", role: "status" }, "Escribe una idea y pulsa «Generar».");
  V.video = el("div", { class: "wg-video" });
  V.genBtn = el("button", { class: "on", onclick: () => generate(V, false) }, "Generar");
  V.iterBtn = el(
    "button",
    { disabled: true, onclick: () => generate(V, true), title: "Usa la versión abierta como base" },
    "Iterar sobre esta versión"
  );
  V.recBtn = el("button", { disabled: true, onclick: () => record(V) }, "Grabar vídeo");
  V.fixBtn = el("button", { hidden: true, onclick: () => fixError(V) }, "Pedir al modelo que corrija el error");
  // la escena (iframe aislado) avisa de sus errores de JavaScript con postMessage; solo se aceptan los de NUESTRO iframe
  V.onMsg = (e) => {
    if (e.source !== V.frame.contentWindow || typeof e.data?.webglError !== "string" || !V.cur) return;
    V.lastError = e.data.webglError.slice(0, 500);
    V.fixBtn.hidden = false;
    V.status.textContent = `La escena tiene un error: ${V.lastError}`;
  };
  addEventListener("message", V.onMsg);
  return V;
}

function historyItem(V, it) {
  const meta = `${fmt(it.at)}${it.video ? " · 🎬" : ""}${it.parent ? " · iteración" : ""}`;
  return el(
    "li",
    { class: V.cur?.id === it.id ? "on" : "" },
    el(
      "button",
      { class: "wg-open", title: it.prompt, onclick: () => open(V, it.id) },
      el("span", {}, it.prompt),
      el("small", { class: "dim" }, meta)
    ),
    el(
      "div",
      { class: "row" },
      el(
        "button",
        {
          class: "ghost",
          title: "Copiar el prompt al cuadro",
          onclick: () => {
            V.ta.value = it.prompt;
            V.ta.focus();
          }
        },
        "↻ Reutilizar"
      ),
      el("button", { class: "ghost", "aria-label": "Borrar", onclick: () => remove(V, it.id) }, "✕")
    )
  );
}

async function loadHistory(V) {
  const r = await api("/v1/admin/webgl/history");
  V.canRender = r.canRender;
  V.hist.replaceChildren(
    ...(r.items.length ? r.items.map((it) => historyItem(V, it)) : [el("li", { class: "dim" }, "Aún no hay prompts.")])
  );
}

function fixError(V) {
  if (!V.lastError || !V.cur) return;
  V.ta.value = `La página falla al ejecutarse con este error: ${V.lastError}. Corrígelo sin cambiar la idea ni el estilo.`;
  generate(V, true);
}

function show(V, d) {
  V.cur = d;
  V.lastError = "";
  V.fixBtn.hidden = true;
  V.frame.src = d.frameUrl;
  V.iterBtn.disabled = V.recBtn.disabled = false;
  V.recBtn.title = V.canRender ? "" : "Para grabar hace falta la imagen con HYPERFRAMES=true";
  V.video.replaceChildren(
    ...(d.videoUrl
      ? [
          el("video", { src: d.videoUrl, controls: true, playsinline: true }),
          el("a", { href: d.videoUrl, download: `webgl-${d.id}.mp4` }, "Descargar MP4")
        ]
      : [])
  );
  loadHistory(V);
}

async function open(V, id) {
  show(V, await api(`/v1/admin/webgl/${id}`));
  V.status.textContent = `Abierto: «${V.cur.prompt.slice(0, 80)}»`;
}

async function generate(V, iterate) {
  const prompt = V.ta.value.trim();
  if (prompt.length < 3 || V.busy) return;
  V.busy = V.genBtn.disabled = V.iterBtn.disabled = true;
  const L = loader();
  V.status.replaceChildren(L.node);
  let result = null;
  try {
    await streamGenerate({ prompt, ...(iterate && V.cur ? { from: V.cur.id } : {}) }, (e) => {
      if (e.type === "progress") paintProgress(L, e);
      else if (e.type === "error") throw new Error(e.message);
      else if (e.type === "done") result = e.result;
    });
    if (!result) throw new Error("La generación terminó sin resultado.");
    show(V, result);
    const d = V.cur;
    const st = d.stats;
    const speed = st?.tokensPerSec
      ? ` · ${st.outputTokens} tokens a ${String(st.tokensPerSec).replace(".", ",")} tok/s`
      : "";
    V.status.textContent = d.errors?.length
      ? `Sigue con errores tras ${d.repairs} correcciones automáticas: ${d.errors[0]}`
      : `Lista${d.repairs ? ` (el modelo corrigió ${d.repairs} vez/veces sus errores)` : ""}${speed}. Si no te convence, itera.`;
  } catch (e) {
    toast(e.message, true);
    V.status.textContent = "No se pudo generar.";
  } finally {
    V.busy = V.genBtn.disabled = false;
    V.iterBtn.disabled = !V.cur;
  }
}

async function pollRender(V, id) {
  if (!document.body.contains(V.hist)) {
    removeEventListener("message", V.onMsg);
    return clearInterval(V.poll);
  }
  const d = await api(`/v1/admin/webgl/${id}`).catch(() => null);
  if (!d || d.job?.state === "running") return;
  clearInterval(V.poll);
  V.recBtn.disabled = false;
  if (d.job?.state === "error") {
    V.status.textContent = "La grabación falló.";
    return toast(d.job.message, true);
  }
  V.status.textContent = "Vídeo listo.";
  if (V.cur?.id === id) show(V, d);
}

async function record(V) {
  if (!V.cur) return;
  try {
    await post(`/v1/admin/webgl/${V.cur.id}/render`);
  } catch (e) {
    return toast(e.message, true);
  }
  V.recBtn.disabled = true;
  V.status.textContent = "Grabando fotograma a fotograma en un navegador aislado…";
  const id = V.cur.id;
  clearInterval(V.poll);
  V.poll = setInterval(() => pollRender(V, id), 3000);
}

async function remove(V, id) {
  await api(`/v1/admin/webgl/${id}`, { method: "DELETE" });
  if (V.cur?.id === id) {
    V.cur = null;
    V.frame.removeAttribute("src");
    V.video.replaceChildren();
    V.iterBtn.disabled = V.recBtn.disabled = true;
  }
  loadHistory(V);
}

export async function webgl() {
  const V = makeView();
  await loadHistory(V);
  return el(
    "div",
    { class: "wg" },
    el("aside", { class: "card wg-side" }, el("h2", {}, "Historial"), V.hist),
    el(
      "div",
      { class: "wg-main" },
      el(
        "div",
        { class: "card" },
        el(
          "p",
          { class: "dim" },
          "Libertad creativa: el modelo escribe la escena completa (personajes, gráficos, cámara) con WebGL y Canvas 2D. Se ejecuta aislada, sin red ni acceso al panel, y se graba a vídeo vertical."
        ),
        V.ta,
        el("div", { class: "row" }, V.genBtn, V.iterBtn, V.recBtn, V.fixBtn),
        V.status
      ),
      el(
        "div",
        { class: "wg-out" },
        el("div", { class: "card wg-preview" }, V.frame),
        el("div", { class: "card" }, el("h2", {}, "Vídeo"), V.video)
      )
    )
  );
}
