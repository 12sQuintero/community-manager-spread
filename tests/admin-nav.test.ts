import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LABEL, NAV, SECTIONS, parentOf, routeOf, tabsOf } from "../apps/api/src/admin/core/router.js";

/** Modelo del menú del panel: 9 entradas en 4 grupos; las secciones agrupadas son pestañas de su entrada y siguen teniendo URL propia. */
const dir = path.resolve(import.meta.dirname, "../apps/api/src/admin");
const read = (f: string) => readFileSync(path.join(dir, f), "utf8");
const viewKeys = [...read("shell/views.js").matchAll(/^\s{2}([a-z]+),?$/gm)].map((m) => m[1]!);
const entries = NAV.flatMap(([, group]) => group);

describe("menú lateral: entradas, pestañas y rutas", () => {
  it("son 9 entradas en 4 grupos, en el orden acordado", () => {
    expect(NAV.map(([g]) => g)).toEqual(["Trabajo", "Contenido", "Canal", "Análisis"]);
    expect(entries.map(([r]) => r)).toEqual([
      "revision",
      "nueva",
      "videos",
      "noticias",
      "clips",
      "marca",
      "cuentas",
      "publicaciones",
      "panorama"
    ]);
  });
  it("toda ruta de `views` es alcanzable desde el menú (entrada o pestaña) y no hay rutas huérfanas", () => {
    expect(viewKeys.length).toBeGreaterThan(10);
    expect([...viewKeys].sort()).toEqual(Object.keys(LABEL).sort());
    for (const r of viewKeys) expect(routeOf(`#/${r}`), r).toEqual({ t: r, id: null });
  });
  it("no hay rutas repetidas y toda pestaña tiene un padre que es entrada del menú", () => {
    const routes = SECTIONS.map((s) => s.route);
    expect(new Set(routes).size).toBe(routes.length);
    const parents = new Set(entries.map(([r]) => r));
    for (const s of SECTIONS) {
      expect(parents.has(s.parent), s.route).toBe(true);
      expect(parentOf(s.route)).toBe(s.parent);
    }
  });
  it("la primera pestaña es la propia entrada y las pestañas cuelgan de ella", () => {
    for (const [route, , tabs] of entries) {
      if (!tabs) {
        expect(tabsOf(route)).toEqual([]);
        continue;
      }
      expect(tabs[0]![0]).toBe(route);
      expect(tabs.length).toBeGreaterThan(1);
      for (const [t] of tabs) expect(tabsOf(t).map((s) => s.route)).toEqual(tabs.map(([r]) => r));
    }
    expect(parentOf("producto")).toBe("nueva");
    expect(parentOf("webgl")).toBe("nueva");
    expect(parentOf("feeds")).toBe("noticias");
    expect(parentOf("retencion")).toBe("panorama");
    expect(parentOf("auditoria")).toBe("panorama");
  });
  it("las rutas de pestaña y `#/ruta/<uuid>` siguen siendo válidas", () => {
    const id = "123e4567-e89b-42d3-a456-426614174000";
    for (const r of ["producto", "webgl", "feeds", "retencion", "auditoria", "marca"])
      expect(routeOf(`#/${r}`)).toEqual({ t: r, id: null });
    expect(routeOf(`#/videos/${id}`)).toEqual({ t: "videos", id });
    expect(routeOf("#/inexistente")).toBeNull();
  });
});

describe("tira de pestañas y paleta (estático)", () => {
  const nav = read("shell/navigation.js"),
    tabs = read("shell/tabs.js");
  it("la tira usa los roles de pestañas, flechas y foco único; el menú marca al padre", () => {
    for (const t of [
      'role: "tab"',
      "aria-selected",
      'tabindex: s.route === ui.tab ? "0" : "-1"',
      '"ArrowRight"',
      '"ArrowLeft"'
    ])
      expect(tabs).toContain(t);
    expect(nav).toContain('"aria-current": t === parentOf(ui.tab) ? "page" : null');
    expect(read("index.html")).toMatch(/id="tabs"[^>]*role="tablist"/);
  });
  it("el título del documento y el h1 son los de la sección concreta", () => {
    expect(nav).toContain("document.title = `${LABEL[ui.tab]} · Community Manager Spread`");
    expect(nav).toContain("h1.textContent = LABEL[ui.tab]");
  });
  it("la paleta lista todas las secciones (pestañas incluidas) con la entrada como pista", () => {
    expect(nav).toContain("...SECTIONS.map(");
  });
  it("el CSS de las pestañas no usa estilos en línea (CSP style-src 'self')", () => {
    expect(read("app.css")).toContain('.tabstrip button[role="tab"][aria-selected="true"]');
    expect(nav + tabs).not.toMatch(/\bstyle:/);
  });
});
