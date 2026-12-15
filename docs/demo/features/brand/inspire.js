/**
 * «Inspirarse en referencias» (Marca): enlaces de cuentas o vídeos que funcionan → por qué funcionan (datos públicos, comparando cada
 * vídeo con lo normal de su cuenta) → receta e ideas PROPIAS. Nada se descarga ni se copia: el texto de terceros solo se analiza.
 */
import { api } from "../../core/api.js";
import { el } from "../../core/dom.js";
import { deepLink, go, render } from "../../core/router.js";
import { brandDialog } from "./form.js";

const pct = (x) => `${Math.round(x * 100)} %`;
const num = (x) => (x == null ? "—" : Math.round(x).toLocaleString("es-ES"));

/** Qué distingue a los vídeos que despegan, con la proporción en ellos frente al resto. */
function liftsTable(lifts) {
  if (!lifts.length)
    return el("p", { class: "dim" }, "Con esta muestra no hay rasgos claros que distingan a los que despegan.");
  return el(
    "table",
    { class: "ins-tab", "aria-label": "Rasgos de los vídeos que despegan" },
    el(
      "thead",
      {},
      el(
        "tr",
        {},
        el("th", { scope: "col" }, "Rasgo"),
        el("th", { scope: "col" }, "En los que despegan"),
        el("th", { scope: "col" }, "En el resto")
      )
    ),
    el(
      "tbody",
      {},
      lifts.map((l) =>
        el(
          "tr",
          {},
          el("td", {}, l.trait),
          el("td", {}, `${pct(l.inViral)} (${l.viralCount})`),
          el("td", {}, pct(l.inRest))
        )
      )
    )
  );
}

function reportBlock(rep) {
  return el(
    "section",
    { "aria-label": "Por qué funcionan" },
    el("h3", {}, "Por qué funcionan"),
    el(
      "p",
      { class: "dim" },
      `${rep.posts} publicaciones; despegan ${rep.viral} (al menos el doble de las vistas normales de su cuenta). Duración mediana: ${num(rep.durationViral)} s en las que despegan, ${num(rep.durationRest)} s en el resto.`
    ),
    el(
      "ul",
      { class: "ins-acc" },
      rep.accounts.map((a) =>
        el(
          "li",
          { class: "dim" },
          `${a.account} (${a.platform}) · ${num(a.followers)} seguidores · vistas normales ${num(a.medianViews)} · despegan ${a.viral} de ${a.posts}`
        )
      )
    ),
    liftsTable(rep.lifts),
    rep.searches.length
      ? el(
          "p",
          { class: "dim" },
          `Lo que la gente busca con estos vídeos: ${rep.searches.map((s) => s.value).join(", ")}.`
        )
      : null,
    rep.examples.length
      ? el(
          "details",
          {},
          el("summary", {}, "Los que más despegan (solo como referencia; no se copian)"),
          el(
            "ul",
            {},
            rep.examples.map((e) =>
              el(
                "li",
                {},
                `×${e.factor} · ${e.durationSec ?? "?"} s · ${e.reaction ?? "—"} · `,
                e.url ? el("a", { href: e.url, target: "_blank", rel: "noopener noreferrer" }, e.hook || "ver") : e.hook
              )
            )
          )
        )
      : null
  );
}

function recipeBlock(res, brands, palettes) {
  const r = res.recipe;
  const ctxOf = () => brands.find((b) => b.default)?.id;
  const ideaBtn = (i) =>
    el(
      "button",
      {
        onclick: () => {
          deepLink.idea = { topic: `${i.titulo}. ${i.gancho}`, ctx: ctxOf() ? `brand:${ctxOf()}` : "" };
          go("nueva");
        }
      },
      "Crear vídeo con esta idea"
    );
  return el(
    "section",
    { "aria-label": "Nuestra receta" },
    el("h3", {}, res.recipeFrom === "modelo" ? "Nuestra receta" : "Nuestra receta (solo con los datos, sin modelo)"),
    r.claves.length
      ? el(
          "ul",
          {},
          r.claves.map((k) => el("li", {}, el("b", {}, k.que), el("span", { class: "dim" }, ` — ${k.evidencia}`)))
        )
      : null,
    el(
      "dl",
      { class: "ins-dl" },
      el("dt", {}, "Duración"),
      el("dd", {}, `${r.receta.duracion_s} s`),
      el("dt", {}, "Gancho"),
      el("dd", {}, r.receta.gancho),
      el("dt", {}, "Estructura"),
      el("dd", {}, r.receta.estructura.join(" → ")),
      el("dt", {}, "Cierre"),
      el("dd", {}, r.receta.cierre),
      el("dt", {}, "Ritmo"),
      el("dd", {}, r.receta.ritmo)
    ),
    r.evitar.length ? el("p", { class: "dim" }, `Evitar: ${r.evitar.join("; ")}.`) : null,
    r.ideas.length ? el("h4", {}, "Ideas para nuestros vídeos") : null,
    el(
      "ul",
      { class: "ins-ideas" },
      r.ideas.map((i) =>
        el(
          "li",
          { class: "card" },
          el("b", {}, i.titulo),
          el("p", {}, i.gancho),
          el("p", { class: "dim" }, i.por_que),
          ideaBtn(i)
        )
      )
    ),
    el(
      "button",
      { class: "on", onclick: async () => ((await brandDialog(null, palettes, res.brandDraft)) ? render() : null) },
      "Crear marca con esta receta"
    )
  );
}

/** Tarjeta de la sección Marca. */
export function inspireCard(palettes, brands) {
  const urls = el("textarea", {
    rows: 3,
    "aria-label": "Enlaces de referencia (uno por línea, hasta 3)",
    placeholder: "https://www.tiktok.com/@cuenta\nhttps://www.tiktok.com/@otra_cuenta"
  });
  const niche = el("input", {
    type: "text",
    maxlength: 600,
    "aria-label": "Nuestro tema o canal",
    placeholder: "p. ej. bolsa explicada para quien empieza"
  });
  const out = el("div", { role: "status", "aria-live": "polite" });
  const run = async () => {
    const list = urls.value.split(/\s+/).filter(Boolean).slice(0, 3);
    if (!list.length || niche.value.trim().length < 3) {
      out.replaceChildren(el("p", { class: "rv-warn" }, "Pon al menos un enlace y nuestro tema."));
      return;
    }
    btn.disabled = true;
    out.replaceChildren(
      el("p", { class: "dim" }, "Leyendo los datos públicos y analizando… (puede tardar un par de minutos)")
    );
    try {
      const res = await api("/v1/admin/brands/inspire", {
        method: "POST",
        body: JSON.stringify({ urls: list, niche: niche.value })
      });
      out.replaceChildren(
        ...res.warnings.map((w) => el("p", { class: "rv-warn" }, w)),
        reportBlock(res.report),
        recipeBlock(res, brands, palettes)
      );
    } catch (e) {
      out.replaceChildren(el("p", { class: "rv-warn", role: "alert" }, e.message));
    } finally {
      btn.disabled = false;
    }
  };
  const btn = el("button", { class: "on", onclick: run }, "Analizar");
  return el(
    "div",
    { class: "card ins" },
    el("h2", {}, "Inspirarse en referencias"),
    el(
      "p",
      { class: "dim" },
      "Pega enlaces de cuentas o vídeos que funcionan (TikTok funciona sin iniciar sesión; Instagram suele pedirla y no se usa). Se leen solo sus datos públicos —duración, primera frase, cuándo se publicó, cómo reacciona la gente— y se compara cada vídeo con lo normal de su cuenta para ver qué hace que despegue. Con eso se propone una receta y unas ideas PROPIAS para nuestro tema: no se descarga ni se copia nada."
    ),
    el("label", {}, "Enlaces (uno por línea, hasta 3)", urls),
    el("label", {}, "Nuestro tema o canal", niche),
    el("div", { class: "row" }, btn),
    out
  );
}
