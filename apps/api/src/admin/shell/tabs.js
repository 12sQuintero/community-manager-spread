/** Tira de pestañas sobre la vista (Crear, Noticias, Análisis): patrón WAI-ARIA tabs con flechas, Inicio/Fin y foco único. */
import { $, el } from "../core/dom.js";
import { LABEL, SECTIONS, render, tabsOf } from "../core/router.js";
import { ui } from "../core/state.js";

/** Pestaña vecina (con vuelta al otro extremo) o el extremo pedido con Inicio/Fin; `null` si la tecla no navega. */
export function neighbourTab(tabs, i, key) {
  const last = tabs.length - 1;
  if (key === "ArrowRight") return tabs[i >= last ? 0 : i + 1];
  if (key === "ArrowLeft") return tabs[i <= 0 ? last : i - 1];
  if (key === "Home") return tabs[0];
  return key === "End" ? tabs[last] : null;
}

/** Botones de las pestañas de la entrada actual. */
function tabButtons(tabs) {
  const onkey = (e) => {
    const next = neighbourTab(
      tabs,
      tabs.findIndex((s) => s.route === ui.tab),
      e.key
    );
    if (!next) return;
    e.preventDefault();
    ui.tab = next.route;
    render(); // la tira se repinta y devuelve el foco a la pestaña activa
  };
  return tabs.map((s) =>
    el(
      "button",
      {
        role: "tab",
        id: `tab-${s.route}`,
        "aria-selected": s.route === ui.tab ? "true" : "false",
        "aria-controls": "view",
        tabindex: s.route === ui.tab ? "0" : "-1",
        onclick: () => {
          ui.tab = s.route;
          render();
        },
        onkeydown: onkey
      },
      s.label
    )
  );
}

/** Pinta (u oculta) la tira de pestañas sobre la vista; si el foco estaba en ella, vuelve a la pestaña activa. */
export function buildTabs() {
  const strip = $("#tabs"),
    view = $("#view"),
    tabs = tabsOf(ui.tab),
    hadFocus = strip.contains(document.activeElement);
  strip.hidden = !tabs.length;
  strip.setAttribute(
    "aria-label",
    `Secciones de ${SECTIONS.find((x) => x.route === ui.tab)?.parentLabel ?? LABEL[ui.tab]}`
  );
  strip.replaceChildren(...tabButtons(tabs));
  if (tabs.length) {
    view.setAttribute("role", "tabpanel");
    view.setAttribute("aria-labelledby", `tab-${ui.tab}`);
  } else {
    view.removeAttribute("role");
    view.removeAttribute("aria-labelledby");
  }
  if (hadFocus) $(`#tab-${ui.tab}`)?.focus();
}
