/** Rutas y navegación: secciones, enlace profundo, insignias y `render` (delegado: lo registra shell, así core y features no dependen de shell). */
import { UUID_RE } from "./format.js";
import { ui } from "./state.js";

/** Pinta la sección actual. Lo registra shell/navigation al cargar (inversión de dependencias). */
let renderer = null;
export const onRender = (fn) => {
  renderer = fn;
};
export const render = (opts) => renderer(opts);

/**
 * Menú agrupado por intención: [grupo, [entrada…]]. Cada entrada es `[ruta, etiqueta, pestañas?]`; si trae pestañas
 * (`[ruta, etiqueta]`), la primera es la propia entrada y las demás son secciones hermanas dentro de ella.
 * Toda pestaña sigue siendo una ruta con URL propia (`#/producto`): el menú solo marca como activa a su entrada padre.
 */
export const NAV = [
  [
    "Trabajo",
    [
      ["revision", "Revisión"],
      [
        "nueva",
        "Crear",
        [
          ["nueva", "Publicación"],
          ["producto", "Guion de producto"],
          ["webgl", "WebGL (creativo)"]
        ]
      ]
    ]
  ],
  [
    "Contenido",
    [
      ["videos", "Vídeos"],
      [
        "noticias",
        "Noticias",
        [
          ["noticias", "Noticias"],
          ["feeds", "Feeds"]
        ]
      ],
      ["clips", "Clips de vídeo"]
    ]
  ],
  [
    "Canal",
    [
      ["marca", "Marca"],
      ["cuentas", "Cuentas"],
      ["publicaciones", "Publicaciones"]
    ]
  ],
  [
    "Análisis",
    [
      [
        "panorama",
        "Análisis",
        [
          ["panorama", "Panorama 360°"],
          ["retencion", "Retención real"],
          ["auditoria", "Auditoría"]
        ]
      ]
    ]
  ]
];

/** Todas las secciones con su procedencia: una fila por ruta (pestañas incluidas), con grupo y entrada padre. */
export const SECTIONS = NAV.flatMap(([group, entries]) =>
  entries.flatMap(([route, label, tabs]) =>
    (tabs || [[route, label]]).map(([t, l]) => ({ route: t, label: l, group, parent: route, parentLabel: label }))
  )
);

/** Título de cada ruta válida (entradas y pestañas). */
export const LABEL = Object.fromEntries(SECTIONS.map((s) => [s.route, s.label]));

/** Entrada del menú a la que pertenece una ruta (ella misma si no es pestaña de otra). */
export const parentOf = (route) => SECTIONS.find((s) => s.route === route)?.parent ?? route;

/** Pestañas de la entrada de una ruta (vacío si su entrada no las tiene). */
export const tabsOf = (route) => {
  const tabs = SECTIONS.filter((s) => s.parent === parentOf(route));
  return tabs.length > 1 ? tabs : [];
};

/** Enlaces entre secciones. `idea`: { topic, ctx } para abrir «Crear» en modo Tema con la idea y la marca elegidas (desde Marca). */
export const deepLink = { video: null, back: null, review: null, noticiasSt: null, pubSt: null, idea: null };

export const routeOf = (h) => {
  const m = String(h).match(new RegExp(`^#/([a-z]+)(?:/(${UUID_RE}))?$`, "i"));
  return m && Object.hasOwn(LABEL, m[1]) ? { t: m[1], id: m[2] || null } : null;
};

export function setRoute(t, id, replace = false) {
  const h = `#/${t}${id ? `/${id}` : ""}`;
  if (location.hash === h) {
    ui.curHash = h;
    return;
  }
  ui.curHash = h;
  try {
    history[replace ? "replaceState" : "pushState"](null, "", h);
  } catch {
    /* sin historial */
  }
}

export const badges = { revision: 0, publicaciones: 0 };

export const setBadge = (id, n) => {
  badges[id] = n;
  const b = document.querySelector(`#side [data-tab="${id}"] .nbadge`);
  if (b) {
    b.textContent = n || "";
    b.hidden = !n;
    b.setAttribute("aria-label", n ? `${n} pendientes` : "");
  }
};

export const badge = (n) => setBadge("revision", n);

export const go = (t) => {
  ui.tab = t;
  render({ focus: true });
};
