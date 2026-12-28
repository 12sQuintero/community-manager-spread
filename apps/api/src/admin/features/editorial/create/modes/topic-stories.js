import { post } from "../../../../core/api.js";
import { el, toast, icon } from "../../../../core/dom.js";

// Historias de bolsa: de una idea genérica a dos o tres casos reales; el modelo propone, el servidor comprueba la fuente (Wikipedia) y la
// serie real del activo, y la persona elige cuál se convierte en vídeo
export const proposeStories = (TB, NV) =>
  NV.go(async () => {
    const q = TB.u.value.trim();
    if (q.length < 3) throw new Error("Escribe una idea (mínimo 3 letras).");
    if (!(await NV.ensureOllama(TB.proposeStories))) return;
    NV.W.stories = await post("/v1/admin/sources/stories", { q });
    NV.W.dossier = null; // una sola propuesta a la vista
    NV.W.topicv = null;
    if (!NV.W.stories.stories.length)
      throw new Error(
        "El modelo no propuso ningún caso con fuente comprobable: prueba a formular la idea de otra manera."
      );
  });

export const createStory = (TB, NV, index) =>
  NV.go(async () => {
    if (!(await NV.ensureOllama(() => TB.createStory(index)))) return;
    const r = await post("/v1/admin/sources/stories/create", { token: NV.W.stories.token, index, ...NV.ctxBody() });
    NV.W.stories = null;
    if (r.notes && r.notes.length) toast(r.notes.join(" "));
    await NV.startFollow(r.id);
  });

const pct = (n) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1).replace(".", ",")} %`;

/** Tarjeta con los casos propuestos y un botón por caso. */
export const storiesCard = (TB, NV) => {
  const st = NV.W.stories;
  if (!st) return null;
  return el(
    "div",
    { class: "card st-pick" },
    el("h3", {}, "Historias de bolsa · elige un caso"),
    el(
      "p",
      { class: "dim" },
      "El modelo propone el caso; la fuente del guion es su artículo de Wikipedia y las cifras del gráfico salen de la serie real. Revisa el guion antes de publicar."
    ),
    st.dropped
      ? el(
          "p",
          { class: "dim", role: "status" },
          `${st.dropped} propuesta(s) descartada(s): no se encontró su artículo.`
        )
      : null,
    st.stories.map((s, k) =>
      el(
        "div",
        { class: "px-card st-case" },
        el("span", { class: "st-num", "aria-hidden": "true" }, String(k + 1)),
        el("strong", {}, s.title),
        s.why ? el("div", { class: "dim" }, s.why) : null,
        el(
          "div",
          { class: "dim" },
          "Fuente: ",
          el("a", { href: s.source.url, target: "_blank", rel: "noopener noreferrer" }, `Wikipedia · ${s.source.title}`)
        ),
        s.chart
          ? el(
              "div",
              { class: "dim" },
              `Gráfico: ${s.chart.name}, del ${s.chart.from} al ${s.chart.to} (${pct(s.chart.changePct)})${s.chart.days ? ` · ${s.chart.days} fecha(s) de la fuente en la serie` : ""}`
            )
          : null,
        s.notes.map((n) => el("div", { class: "rv-warn" }, [icon("warn"), `${n}`])),
        el(
          "button",
          { class: "on", onclick: () => TB.createStory(k), "aria-label": `Crear vídeo de: ${s.title}` },
          s.chart ? "Crear vídeo de esta historia" : "Crear vídeo sin gráfico"
        )
      )
    ),
    NV.ctxPicker()
  );
};
