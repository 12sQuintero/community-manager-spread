/** Sección «WebGL»: idea visual → el modelo escribe la escena (HTML con su motor gráfico) → vista previa aislada → vídeo. */
import { api, post } from "../../core/api.js";
import { el, toast, icon } from "../../core/dom.js";
import { loader, paintProgress, streamGenerate } from "./stream.js";

/*
 * Libertad creativa: aquí el modelo SÍ escribe código, pero se ejecuta siempre aislado (iframe en origen opaco, sin red ni acceso
 * al panel; la grabación, en un navegador sin red). A la izquierda, el historial de prompts para reutilizarlos o iterar sobre una versión.
 */
const fmt = (iso) =>
  new Date(iso).toLocaleString("es-ES", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Nodos y estado de la vista (uno por visita a la sección). */
function makeView() {
  const V = { cur: null, busy: false, poll: 0, canRender: true };
  V.hist = el("ol", { class: "wg-hist", "aria-label": "Historial de prompts" });
  V.ta = el("textarea", {
    rows: 5,
    maxlength: 12000,
    "aria-label": "Idea visual",
    // un guion largo (≥ 1500 caracteres) marca «Por actos» la primera vez: de una sola vez el modelo local se corta o se pierde
    oninput: () => {
      if (V.ta.value.length >= 1500 && !V.actsAuto) V.actsChk.checked = V.actsAuto = true;
    },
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
  V.againBtn = el(
    "button",
    {
      hidden: true,
      title: "Llama al modelo aunque ya exista una escena con esta idea",
      onclick: () => generate(V, false, true)
    },
    "Generar de nuevo"
  );
  V.iterBtn = el(
    "button",
    { disabled: true, onclick: () => generate(V, true), title: "Usa la versión abierta como base" },
    "Iterar sobre esta versión"
  );
  V.recBtn = el("button", { disabled: true, onclick: () => record(V) }, "Grabar vídeo");
  // sonido: voz en off o voces de los personajes (Edge TTS) y efectos sintetizados; nunca música ambiente
  V.voiceSel = el(
    "select",
    { "aria-label": "Voz" },
    el("option", { value: "narrator" }, "Voz en off (narrador)"),
    el("option", { value: "characters" }, "Voces de los personajes"),
    el("option", { value: "none" }, "Sin voz")
  );
  V.sfxChk = el("input", { type: "checkbox", checked: true });
  // historias largas: plan → mundo → un acto por llamada (el modelo local no se corta ni pierde el hilo)
  V.actsChk = el("input", {
    type: "checkbox",
    title: "Plan → mundo → un acto por llamada, probado y corregido por partes"
  });
  V.list = el("div", { class: "wg-cards" });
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
  const meta = `${fmt(it.at)}${it.video ? " · con vídeo" : ""}${it.parent ? " · iteración" : ""}`;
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
        [icon("refresh"), "Reutilizar"]
      ),
      el("button", { class: "ghost", "aria-label": "Borrar", onclick: () => remove(V, it.id) }, icon("x"))
    )
  );
}

/** Tarjeta de un vídeo grabado: verlo, descargarlo, abrir su escena o publicarlo en redes (pasa a «Vídeos»). */
function videoCard(V, it) {
  const audio = it.audio
    ? `${{ narrator: "voz en off", characters: "voces de personajes", none: "sin voz" }[it.audio.voice] ?? ""}${it.audio.sfx ? " · efectos" : ""}`
    : "";
  const meta = [it.seconds ? `${Math.round(it.seconds)} s` : "", audio].filter(Boolean).join(" · ");
  return el(
    "article",
    { class: "wg-card" },
    el("video", { src: it.videoUrl, controls: true, playsinline: true, preload: "metadata" }),
    el("strong", {}, it.title || it.prompt),
    el("small", { class: "dim" }, meta),
    el(
      "div",
      { class: "row" },
      el("button", { class: "ghost", onclick: () => open(V, it.id) }, "Abrir escena"),
      el("a", { class: "btn ghost", href: it.videoUrl, download: `webgl-${it.id}.mp4` }, "Descargar"),
      it.articleId
        ? el("a", { class: "btn", href: `#/videos/${it.articleId}` }, "Ver en Vídeos")
        : el("button", { class: "on", onclick: () => toVideos(it.id) }, "Publicar en redes")
    )
  );
}

async function toVideos(id) {
  try {
    const r = await post(`/v1/admin/webgl/${id}/to-videos`);
    toast("Vídeo enviado a «Vídeos»: elige allí las cuentas y publica.");
    location.hash = `#/videos/${r.articleId}`;
  } catch (e) {
    toast(e.message, true);
  }
}

async function loadHistory(V) {
  const r = await api("/v1/admin/webgl/history");
  V.canRender = r.canRender;
  const vids = r.items.filter((it) => it.videoUrl);
  V.list.replaceChildren(
    ...(vids.length
      ? vids.map((it) => videoCard(V, it))
      : [el("p", { class: "dim" }, "Aún no hay vídeos. Genera una escena y pulsa «Grabar vídeo».")])
  );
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

async function generate(V, iterate, force = false) {
  const prompt = V.ta.value.trim();
  if (prompt.length < 3 || V.busy) return;
  V.busy = V.genBtn.disabled = V.iterBtn.disabled = true;
  const L = loader();
  V.status.replaceChildren(L.node);
  let result = null;
  try {
    await streamGenerate(
      {
        prompt,
        ...(iterate && V.cur ? { from: V.cur.id } : {}),
        ...(force ? { force: true } : {}),
        ...(V.actsChk.checked && !iterate ? { mode: "acts" } : {})
      },
      (e) => {
        if (e.type === "progress") paintProgress(L, e);
        else if (e.type === "error") throw new Error(e.message);
        else if (e.type === "done") result = e.result;
      }
    );
    if (!result) throw new Error("La generación terminó sin resultado.");
    show(V, result);
    const d = V.cur;
    V.againBtn.hidden = !d.cached;
    if (d.cached) {
      V.status.textContent =
        "Reutilizada: ya habías pedido esta idea (no se ha llamado al modelo). Pulsa «Generar de nuevo» si quieres otra versión.";
      return;
    }
    const st = d.stats;
    const speed = st?.tokensPerSec
      ? ` · ${st.outputTokens} tokens a ${String(st.tokensPerSec).replace(".", ",")} tok/s`
      : "";
    V.status.textContent = d.errors?.length
      ? `Sigue con errores tras ${d.repairs} correcciones automáticas: ${d.errors[0]}`
      : `Lista${d.plan ? ` por actos: ${d.plan.acts.join(" → ")}` : ""}${d.repairs ? ` (el modelo corrigió ${d.repairs} vez/veces sus errores)` : ""}${speed}. Si no te convence, itera.`;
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
  // sondeo ligero (solo el estado); la escena completa se pide UNA vez, al terminar
  const job = await api(`/v1/admin/webgl/${id}/job`).catch(() => null);
  if (!job || job.state === "running") return;
  clearInterval(V.poll);
  V.recBtn.disabled = false;
  if (job.state === "error") {
    V.status.textContent = "La grabación falló.";
    return toast(job.message, true);
  }
  V.status.textContent = job.message ? `Vídeo listo con avisos: ${job.message}` : "Vídeo listo.";
  if (job.message) toast(job.message, true);
  const d = await api(`/v1/admin/webgl/${id}`).catch(() => null);
  if (d && V.cur?.id === id) show(V, d);
}

async function record(V) {
  if (!V.cur) return;
  try {
    await post(`/v1/admin/webgl/${V.cur.id}/render`, { voice: V.voiceSel.value, sfx: V.sfxChk.checked });
  } catch (e) {
    return toast(e.message, true);
  }
  V.recBtn.disabled = true;
  V.status.textContent = "Grabando fotograma a fotograma en un navegador aislado y poniendo voz y efectos…";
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
        el("div", { class: "row" }, V.genBtn, V.againBtn, V.iterBtn, V.fixBtn),
        el("label", { class: "row" }, V.actsChk, "Por actos (historias largas: plan → mundo → un acto por llamada)"),
        el(
          "div",
          { class: "row wg-rec" },
          V.voiceSel,
          el("label", { class: "row" }, V.sfxChk, "Efectos de sonido (sin música)"),
          V.recBtn
        ),
        V.status
      ),
      el("div", { class: "card wg-preview" }, V.frame),
      el("div", { class: "card" }, el("h2", {}, "Vídeo de esta escena"), V.video)
    ),
    el("aside", { class: "card wg-side wg-videos" }, el("h2", {}, "Vídeos creados"), V.list)
  );
}
