import { api, post } from "../../../core/api.js";
import { el } from "../../../core/dom.js";
import { revision } from "../review/view.js";

// Antes de crear: si Ollama no responde se explica aquí (con cómo arrancarlo) en vez de crear un vídeo que fallará.
export const ensureOllama = async (NV, again) => {
  const st = await api("/v1/admin/ollama/status");
  if (st.reachable && st.modelInstalled) {
    NV.W.ollama = null;
    return true;
  }
  NV.W.ollama = { st, again };
  return false;
};

/** Selector de la marca o el contexto de este vídeo. Vacío = el predeterminado (marca o cuenta). */
export const ctxPicker = (NV, o = {}) => {
  const def = NV.ctxAccounts.find((a) => a.context.default);
  const defBrand = NV.brands.find((b) => b.default);
  let defLabel = "Predeterminado (ninguno definido)";
  if (def) defLabel = `Predeterminado · ${def.label} (${def.context.seconds} s)`;
  if (defBrand) defLabel = `Predeterminado · marca ${defBrand.name}`;
  const sel = el(
    "select",
    { "aria-label": "Marca o contexto de este vídeo" },
    el("option", { value: "" }, defLabel),
    el("option", { value: "none" }, "Sin contexto"),
    NV.brands.length
      ? el(
          "optgroup",
          { label: "Marcas" },
          NV.brands.map((b) =>
            el("option", { value: `brand:${b.id}` }, b.builtin ? `${b.name} (config. actual)` : b.name)
          )
        )
      : null,
    NV.ctxAccounts.length
      ? el(
          "optgroup",
          { label: "Cuentas" },
          NV.ctxAccounts.map((a) =>
            el("option", { value: a.id }, `${a.platform} · ${a.label} (${a.context.seconds} s)`)
          )
        )
      : null
  );
  sel.value = NV.W.ctx;
  sel.addEventListener("change", () => (NV.W.ctx = sel.value));
  return el(
    "div",
    { class: "vm-f" },
    el(
      "span",
      { class: "vm-l" },
      "Marca o contexto de este vídeo",
      el("span", { class: "dim" }, " · aspecto, narrador, ritmo y enfoque del guion")
    ),
    sel,
    el(
      "span",
      { class: "dim" },
      "Crea y edita marcas en ",
      el("a", { href: "#/marca" }, "Marca"),
      NV.ctxAccounts.length ? "." : " · el contexto por cuenta se define en Cuentas → «Contexto»."
    ),
    o.tutorial ? null : NV.visualsPicker() // un tutorial nunca lleva fotos de fondo
  );
};

export const ctxBody = (NV, o = {}) => ({
  ...(NV.W.ctx ? { context: NV.W.ctx } : {}),
  ...(o.tutorial ? {} : { visuals: { images: !NV.W.noImages, parallax: !NV.W.noImages && NV.W.parallax } })
});

/** Casillas de fondos para ESTE vídeo. Se pueden cambiar luego en el editor (Fondos). */
export const visualsPicker = (NV) => {
  const chk = (checked, disabled, onChange, label, hint) => {
    const c = el("input", { type: "checkbox", disabled: disabled ? "" : null });
    c.checked = checked;
    c.addEventListener("change", () => onChange(c.checked));
    return el("label", { class: "tt-chk" }, c, el("span", {}, label), el("span", { class: "dim" }, hint));
  };
  const par = chk(
    NV.W.parallax && !NV.W.noImages,
    NV.W.noImages,
    (v) => (NV.W.parallax = v),
    "Parallax",
    " · profundidad sobre las fotos (motor nativo)"
  );
  const noImg = chk(
    NV.W.noImages,
    false,
    (v) => {
      NV.W.noImages = v;
      const box = par.querySelector("input");
      box.disabled = v;
      if (v) box.checked = false;
      else box.checked = NV.W.parallax;
    },
    "Sin imágenes de fondo",
    " · solo fondo animado y escenas"
  );
  return el("div", { class: "vm-f vm-vis", role: "group", "aria-label": "Fondos del vídeo" }, noImg, par);
};

export const create = (NV) =>
  NV.go(async () => {
    if (!(await NV.ensureOllama(NV.create))) return;
    const r = NV.W.art.token
      ? await post("/v1/admin/sources/create", { token: NV.W.art.token, ...NV.ctxBody() })
      : null;
    await NV.startFollow(r.id);
  });

export const startFollow = async (NV, id) => {
  NV.W.created = id;
  NV.W.step = "follow";
  NV.W.child = await revision({ focus: id });
};
