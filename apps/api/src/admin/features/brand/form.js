/** Formulario de crear/editar un perfil de marca (diálogo). */
import { api } from "../../core/api.js";
import { dialog, el, toast } from "../../core/dom.js";
import { swatch } from "./swatch.js";

const NEW_BRAND = {
  name: "",
  channel: "",
  palette: "auto",
  puppet: { narrator: true, size: "s" },
  viral: { hook: true, punch: true, sfx: true, cta: true },
  progressBar: true,
  camera: true,
  script: { text: "", seconds: 60 },
  default: false
};

const SIZES = [
  ["s", "Pequeño"],
  ["m", "Mediano"],
  ["l", "Grande"]
];

const group = (title, hint, ...kids) =>
  el("fieldset", { class: "br-grp" }, el("legend", {}, title), el("p", { class: "dim" }, hint), ...kids);

const field = (label, input, hint) =>
  el(
    "label",
    { class: "vm-f" },
    el("span", { class: "vm-l" }, label, hint ? el("span", { class: "dim" }, ` · ${hint}`) : null),
    input
  );

const text = (value, max, label) => {
  const i = el("input", { type: "text", maxlength: max, "aria-label": label });
  i.value = value;
  return i;
};

const check = (checked, label, hint) => {
  const c = el("input", { type: "checkbox" });
  c.checked = checked;
  return {
    input: c,
    node: el(
      "label",
      { class: "tt-chk" },
      c,
      el("span", {}, label),
      hint ? el("span", { class: "dim" }, ` · ${hint}`) : null
    )
  };
};

/** Selector de paleta con su muestra de color. `palettes` viene de la API. */
function palettePicker(palettes, value) {
  const sel = el(
    "select",
    { "aria-label": "Paleta de colores" },
    el("option", { value: "auto" }, "Automática (según el tema de cada vídeo)"),
    palettes.map((p) => el("option", { value: p.name }, p.name))
  );
  sel.value = value;
  const box = el("span", { class: "row" });
  const paint = () => box.replaceChildren(swatch(palettes.find((p) => p.name === sel.value)));
  sel.addEventListener("change", paint);
  paint();
  return { sel, node: el("div", { class: "row" }, sel, box) };
}

/** Instrucción del guionista con contador de caracteres y palabras aproximadas. */
function scriptFields(cur) {
  const ta = el("textarea", {
    rows: 7,
    maxlength: 1500,
    placeholder: "Cómo debe ser cada vídeo de esta marca (enfoque, orden, tono). Vacío = el guionista habitual.",
    "aria-label": "Instrucción para el guionista"
  });
  ta.value = cur.text;
  const sec = el("input", {
    type: "number",
    min: 20,
    max: 90,
    step: 1,
    class: "fm-num",
    "aria-label": "Duración objetivo en segundos"
  });
  sec.value = String(cur.seconds);
  const count = el("span", { class: "dim", role: "status" });
  const upd = () =>
    (count.textContent = `${ta.value.length}/1500 · guion de ≈ ${Math.round(Number(sec.value || 60) * 2.8)} palabras`);
  ta.addEventListener("input", upd);
  sec.addEventListener("input", upd);
  upd();
  return {
    ta,
    sec,
    nodes: [field("Instrucción para el guionista", ta), count, field("Duración objetivo (segundos, 20-90)", sec)]
  };
}

/** Construye el contenido del diálogo; devuelve el nodo y una función que lee el perfil del formulario. */
function build(cur, palettes) {
  const name = text(cur.name, 60, "Nombre del perfil");
  const channel = text(cur.channel, 60, "Nombre del canal");
  const pal = palettePicker(palettes, cur.palette);
  const nar = check(cur.puppet.narrator, "Narrador (la mascota que habla)", "arriba a la derecha");
  const size = el(
    "select",
    { "aria-label": "Tamaño del narrador" },
    SIZES.map(([v, l]) => el("option", { value: v }, l))
  );
  size.value = cur.puppet.size;
  const v = {
    hook: check(cur.viral.hook, "Gancho", "arranque que atrapa"),
    punch: check(cur.viral.punch, "Zoom", "golpe de zoom en lo importante"),
    sfx: check(cur.viral.sfx, "Sonido", "efectos de sonido"),
    cta: check(cur.viral.cta, "Tarjeta final", "pregunta de cierre")
  };
  const bar = check(cur.progressBar, "Barra de progreso", "arriba del vídeo");
  const cam = check(cur.camera, "Cámara", "planos y movimientos por escena");
  const sc = scriptFields(cur.script);
  const def = check(cur.default, "Usar por defecto", "se aplica a los vídeos nuevos si no eliges otra marca");
  const node = el(
    "div",
    { class: "br-form" },
    group(
      "Identidad",
      "El nombre es solo para ti; el del canal se ve en la portada y en el cierre.",
      field("Nombre del perfil", name),
      field("Nombre del canal", channel, "opcional")
    ),
    group(
      "Aspecto",
      "Colores del vídeo y narrador.",
      field("Paleta", pal.node),
      nar.node,
      field("Tamaño del narrador", size)
    ),
    group("Ritmo", "Recursos de retención del vídeo.", ...Object.values(v).map((x) => x.node), bar.node, cam.node),
    group("Guion", "Instrucción fija y duración para el guionista de la IA.", ...sc.nodes),
    def.node
  );
  const read = () => ({
    name: name.value.trim(),
    channel: channel.value.trim(),
    palette: pal.sel.value,
    puppet: { narrator: nar.input.checked, size: size.value },
    viral: {
      hook: v.hook.input.checked,
      punch: v.punch.input.checked,
      sfx: v.sfx.input.checked,
      cta: v.cta.input.checked
    },
    progressBar: bar.input.checked,
    camera: cam.input.checked,
    script: { text: sc.ta.value, seconds: Math.round(Number(sc.sec.value)) },
    default: def.input.checked
  });
  return { node, read };
}

/**
 * Abre el diálogo de un perfil (`brand` = el que se edita; sin él, uno nuevo). `draft`: valores de partida de uno nuevo (p. ej. la receta
 * de «Inspirarse en referencias»). Devuelve true si se guardó.
 */
export function brandDialog(brand, palettes, draft) {
  const editing = !!brand;
  return dialog(
    editing ? `Editar marca · ${brand.name}` : "Nueva marca",
    (close) => {
      const f = build(brand ?? (draft ? { ...NEW_BRAND, ...draft, default: false } : NEW_BRAND), palettes);
      const msg = el("p", { class: "rv-warn", role: "alert" });
      const save = async () => {
        try {
          const body = JSON.stringify(f.read());
          await api(editing ? `/v1/admin/brands/${brand.id}` : "/v1/admin/brands", {
            method: editing ? "PUT" : "POST",
            body
          });
          toast("Marca guardada");
          close(true);
        } catch (e) {
          msg.textContent = e.message;
        }
      };
      return el(
        "div",
        {},
        f.node,
        msg,
        el(
          "div",
          { class: "dlg-actions" },
          el("button", { onclick: () => close(false) }, "Cancelar"),
          el("button", { class: "on", onclick: save }, "Guardar")
        )
      );
    },
    { wide: true }
  ).then((v) => v === true);
}
