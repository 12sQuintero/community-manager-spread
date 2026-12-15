/** Sección «Marca»: perfiles de marca del canal (aspecto, narrador, ritmo y guion de cada vídeo). */
import { act, api, post } from "../../core/api.js";
import { confirmDialog, el } from "../../core/dom.js";
import { render } from "../../core/router.js";
import { brandDialog } from "./form.js";
import { swatch } from "./swatch.js";
import { inspireCard } from "./inspire.js";

/** Resumen en una línea de lo que declara el perfil. */
const on = (v, label) => (v ? [label] : []);

function summary(b) {
  const rhythm = [
    ...on(b.viral.hook, "gancho"),
    ...on(b.viral.punch, "zoom"),
    ...on(b.viral.sfx, "sonido"),
    ...on(b.viral.cta, "tarjeta final"),
    ...on(b.progressBar, "barra"),
    ...on(b.camera, "cámara")
  ];
  return [
    `Canal: ${b.channel || "—"}`,
    `Narrador: ${b.puppet.narrator ? `sí (${b.puppet.size})` : "no"}`,
    `Ritmo: ${rhythm.join(", ") || "ninguno"}`,
    `Guion: ${b.script.text ? "instrucción propia" : "habitual"} · ${b.script.seconds} s`
  ];
}

function actions(b, palettes) {
  const dup = el(
    "button",
    { onclick: () => act(() => post(`/v1/admin/brands/${b.id}/duplicate`), "Perfil duplicado") },
    "Duplicar"
  );
  if (b.builtin) return [dup];
  const edit = el("button", { onclick: async () => ((await brandDialog(b, palettes)) ? render() : null) }, "Editar");
  const del = el(
    "button",
    {
      class: "ghost",
      onclick: async () => {
        if (
          await confirmDialog(
            "Borrar marca",
            `¿Borrar «${b.name}»? Los vídeos nuevos dejarán de poder elegirla.`,
            "Borrar"
          )
        )
          act(() => api(`/v1/admin/brands/${b.id}`, { method: "DELETE" }), "Marca borrada");
      }
    },
    "Borrar"
  );
  return [edit, dup, del];
}

function card(b, palettes) {
  const pal = palettes.find((p) => p.name === b.palette);
  return el(
    "article",
    { class: b.default ? "px-card br-card" : "card br-card", "aria-label": b.name },
    el(
      "div",
      { class: "row" },
      el("h3", {}, b.name),
      b.builtin
        ? el(
            "span",
            { class: "tag", title: "Sale de la configuración actual; no se edita" },
            "Base calibrada · solo lectura"
          )
        : null,
      b.default ? el("span", { class: "tag PUBLISHED" }, "Por defecto") : null
    ),
    el(
      "div",
      { class: "row" },
      swatch(pal),
      el("span", { class: "dim" }, b.palette === "auto" ? "Paleta automática" : `Paleta ${b.palette}`)
    ),
    el(
      "ul",
      { class: "br-sum" },
      summary(b).map((t) => el("li", { class: "dim" }, t))
    ),
    el("div", { class: "row" }, actions(b, palettes))
  );
}

export async function marca() {
  const r = await api("/v1/admin/brands");
  const add = el(
    "button",
    { class: "on", onclick: async () => ((await brandDialog(null, r.palettes)) ? render() : null) },
    "Nueva marca"
  );
  return el(
    "div",
    {},
    el(
      "div",
      { class: "card" },
      el("h2", {}, "Marca"),
      el(
        "p",
        { class: "dim" },
        "Un perfil de marca fija el aspecto (paleta, nombre del canal, narrador), el ritmo (gancho, zoom, sonido, tarjeta final, barra de progreso, cámara) y el enfoque del guion de un vídeo. Lo que no declara lo pone la configuración. Eliges la marca al crear cada vídeo; si no eliges ninguna se usa la marcada «por defecto»."
      ),
      el(
        "div",
        { class: "row" },
        add,
        el("span", { class: "dim" }, `${r.items.length - 1} de ${r.max} perfiles propios`)
      )
    ),
    inspireCard(r.palettes, r.items),
    r.items.map((b) => card(b, r.palettes))
  );
}
