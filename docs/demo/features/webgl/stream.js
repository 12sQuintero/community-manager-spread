/** Sección WebGL: generación en streaming (SSE sobre fetch) y su tarjeta de carga con métricas reales. */
import { el } from "../../core/dom.js";
import { ui } from "../../core/state.js";

const sec = (ms) => `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
/** Tokens que suele ocupar una escena completa: solo para estimar la barra mientras escribe (nunca llega al 100 % hasta terminar). */
const TYPICAL_TOKENS = 3000;
const STEP = {
  model: "El modelo escribe la escena",
  plan: "Planificando los actos",
  world: "Construyendo el mundo (personajes y escenario)",
  act: "Escribiendo el acto",
  probe: "Probando la escena en el navegador aislado",
  repair: "Corrigiendo errores"
};

/** Tarjeta de carga con las métricas reales del streaming: fase, espera hasta el primer token (TTFT), tokens, velocidad y duración. */
export function loader() {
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

export function paintProgress(L, e) {
  const round = e.round ? ` (corrección ${e.round})` : "";
  const part = e.part ? ` · acto ${e.part}/${e.parts}` : "";
  L.phase.textContent = `${STEP[e.step] ?? "Trabajando"}${round}${part}`;
  if (e.phase) {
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
export async function streamGenerate(body, onEvent) {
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
