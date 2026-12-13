import { api, post } from "../../core/api.js";
import { confirmDialog, el, toast } from "../../core/dom.js";
import { tag } from "../../core/format.js";
import { render } from "../../core/router.js";
import { ui } from "../../core/state.js";

export const showList = async (VS) => {
  clearInterval(VS.timer);
  const [{ items }, purge] = await Promise.all([
    api("/v1/admin/videos"),
    api("/v1/admin/videos/purge/summary").catch(() => ({ count: 0 }))
  ]);
  VS.root.replaceChildren(
    el(
      "div",
      { class: "row vm-head vm-head-list" },
      el(
        "span",
        { class: "dim" },
        "Pulsa uno para ver y cambiar su título, texto, categoría, iconos y fondos, y mandarlo a regenerar."
      ),
      purge.count
        ? el(
            "button",
            {
              title: "Borra por completo (base de datos y ficheros) los vídeos rechazados y fallidos",
              onclick: () => purgeAll(VS, purge.count)
            },
            `Eliminar rechazados y fallidos (${purge.count})`
          )
        : null
    ),
    items.length
      ? el(
          "div",
          { class: "vm-grid" },
          items.map((v) =>
            el(
              "button",
              {
                class: `vm-card ${v.status === "AWAITING_VIDEO_REVIEW" ? "attn" : ""}`,
                onclick: () => VS.showEditor(v.id)
              },
              v.thumb
                ? el("img", { src: v.thumb, alt: "", loading: "lazy", class: "vm-thumb" })
                : el("div", { class: "vm-thumb ph" }, "Sin imagen"),
              el(
                "div",
                { class: "vm-card-b" },
                el("strong", { class: "vm-t" }, v.title),
                el(
                  "div",
                  { class: "row" },
                  tag(v.status),
                  el("span", { class: "tag" }, v.category),
                  v.durationMs ? el("span", { class: "dim" }, `${Math.round(v.durationMs / 1000)} s`) : null
                ),
                el("span", { class: "dim" }, VS.STATUS[v.status] || v.status)
              )
            )
          )
        )
      : el(
          "div",
          { class: "row" },
          el("span", { class: "dim" }, "Aún no hay vídeos."),
          el(
            "button",
            {
              onclick: () => {
                ui.tab = "nueva";
                render();
              }
            },
            "Crear el primero"
          )
        )
  );
};

/** Borrado DEFINITIVO de todos los rechazados y fallidos (pide confirmación; lo publicado nunca se toca). */
async function purgeAll(VS, n) {
  const ok = await confirmDialog(
    "Eliminar vídeos rechazados y fallidos",
    `Se borrarán por completo ${n} vídeo(s): su vídeo, audio, portadas, subidas y datos. No se puede deshacer. Lo que llegó a publicarse no se toca.`,
    "Eliminar definitivamente"
  );
  if (!ok) return;
  try {
    const r = await post("/v1/admin/videos/purge");
    toast(`${r.count} vídeo(s) eliminados · ${mb(r.freedBytes)} liberados`);
  } catch (e) {
    toast(e.message, true);
  }
  await showList(VS);
}

const mb = (b) => `${(b / 1048576).toFixed(1).replace(".", ",")} MB`;
