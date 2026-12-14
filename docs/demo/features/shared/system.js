/** Uso de recursos en la cabecera (junto al modelo): CPU, memoria, GPU y VRAM. Se consulta cada 5 s con la pestaña visible. */
import { api } from "../../core/api.js";
import { $, el } from "../../core/dom.js";
import { ui } from "../../core/state.js";

const GB = 1024 ** 3;
const gb = (b) => (b / GB).toFixed(1).replace(".", ",");
const pct = (a, b) => (b > 0 ? Math.round((100 * a) / b) : 0);
/** Nivel por umbrales: verde < 70 %, ámbar < 90 %, rojo a partir de 90 %. */
const level = (p) => {
  if (p >= 90) return "bad";
  return p >= 70 ? "warn" : "ok";
};

/** Un indicador: etiqueta, valor y una barrita proporcional (sin estilos en línea: compatible con la CSP del panel). */
function chip(label, p, text, title) {
  const bar = el("span", { class: "sbar", "aria-hidden": "true" }, el("span", { class: `sfill ${level(p)}` }));
  bar.firstChild.style.setProperty("--p", `${Math.min(100, Math.max(0, p))}%`);
  return el(
    "span",
    { class: `schip ${level(p)}`, title, role: "img", "aria-label": `${label}: ${text}` },
    el("small", {}, label),
    el("b", {}, text),
    bar
  );
}

function ramChip(mem) {
  const m = pct(mem.used, mem.total);
  const scope = mem.scope === "container" ? "límite del contenedor" : "sistema";
  return chip("RAM", m, `${m} %`, `${gb(mem.used)} de ${gb(mem.total)} GB (${scope})`);
}

function chips(u) {
  if (typeof u.cpu !== "number") return []; // sin medidas (p. ej. la demo estática)
  const out = [chip("CPU", u.cpu, `${u.cpu} %`, "Uso de CPU del servidor (en Docker, el de su máquina virtual)")];
  if (u.mem) out.push(ramChip(u.mem));
  if (u.gpu) {
    out.push(chip("GPU", u.gpu.util, `${u.gpu.util} %`, u.gpu.name));
    const v = pct(u.gpu.vramUsed, u.gpu.vramTotal);
    out.push(chip("VRAM", v, `${gb(u.gpu.vramUsed)}/${gb(u.gpu.vramTotal)} GB`, `${u.gpu.name}: ${v} % de la memoria`));
  } else if (u.model?.size) {
    // sin nvidia-smi (p. ej. en Docker): al menos cuánto del modelo está en la GPU según Ollama
    const v = pct(u.model.vram, u.model.size);
    out.push(
      chip(
        "VRAM",
        v,
        `${gb(u.model.vram)} GB`,
        `${u.model.name}: ${v} % del modelo cargado en la GPU (${gb(u.model.size)} GB en total)`
      )
    );
  }
  return out;
}

const box = () => $("#sysbar");

const refresh = async () => {
  const b = box();
  if (!b || !ui.key) return;
  const u = await api("/v1/admin/system/usage").catch(() => null);
  b.hidden = !u;
  if (u) b.replaceChildren(...chips(u));
};

export const systemUi = (() => {
  let timer = 0;
  const start = () => {
    const b = box();
    if (!b) return;
    if (!ui.key) {
      b.hidden = true;
      clearInterval(timer);
      timer = 0;
      return;
    }
    if (!timer) {
      refresh();
      timer = setInterval(() => {
        if (document.visibilityState === "visible") refresh();
      }, 5000);
    }
  };
  return { start, refresh };
})();
