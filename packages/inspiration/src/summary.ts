/** El informe en texto para el modelo, y una receta mínima sin modelo (solo con los datos). Sin E/S. */
import type { ViralReport } from "./analyze.js";

const pct = (x: number) => `${Math.round(x * 100)} %`;
const n = (x: number | undefined) => (x === undefined ? "?" : Math.round(x).toLocaleString("es-ES"));

/** Resumen con cifras: cuentas, cuántos despegan, rasgos que los distinguen, duraciones, búsquedas y sonidos. */
export function reportSummary(r: ViralReport): string {
  const lines = [
    `Publicaciones analizadas: ${r.posts}. Despegan (≥ 2 veces las vistas medianas de su cuenta): ${r.viral}.`,
    ...r.accounts.map(
      (a) =>
        `Cuenta ${a.account} (${a.platform}): ${a.posts} publicaciones, ${n(a.followers)} seguidores, vistas medianas ${n(a.medianViews)}, despegan ${a.viral}.`
    ),
    `Duración mediana: ${n(r.durationViral)} s en las que despegan y ${n(r.durationRest)} s en el resto.`,
    ...(r.lifts.length
      ? ["Rasgos que más distinguen a las que despegan (proporción en las que despegan → en el resto):"]
      : ["Con esta muestra no hay rasgos claros que distingan a las que despegan."]),
    ...r.lifts.map((l) => `- ${l.trait}: ${pct(l.inViral)} → ${pct(l.inRest)} (${l.viralCount} vídeos)`),
    ...(r.examples.length ? ["Las que más despegan:"] : []),
    ...r.examples.map((e) => `- ×${e.factor ?? "?"} · ${e.durationSec ?? "?"} s · reacción: ${e.reaction ?? "?"}`),
    ...(r.searches.length
      ? [`Lo que la plataforma sugiere buscar con estos vídeos: ${r.searches.map((s) => s.value).join(", ")}.`]
      : []),
    ...(r.sounds.length
      ? [`Sonidos de otros que se repiten en las que despegan: ${r.sounds.map((s) => s.value).join(", ")}.`]
      : [])
  ];
  return lines.join("\n");
}

/** Receta solo con los datos (sin modelo): duración, rasgos y estructura genérica. Las ideas de vídeo, vacías. */
export function fallbackRecipe(r: ViralReport) {
  const dur = Math.round(r.durationViral ?? r.durationRest ?? 45);
  const hooks = r.lifts.filter((l) => l.trait.startsWith("gancho:")).map((l) => l.trait.replace("gancho: ", ""));
  return {
    claves: r.lifts.slice(0, 6).map((l) => ({
      que: l.trait,
      evidencia: `${pct(l.inViral)} de las que despegan frente a ${pct(l.inRest)} del resto`
    })),
    receta: {
      duracion_s: Math.max(10, Math.min(180, dur)),
      gancho: hooks.length
        ? `Abre con ${hooks.join(" o ")}, en la primera frase.`
        : "Abre con la idea más fuerte en la primera frase.",
      estructura: ["gancho", "contexto en una frase", "desarrollo con el dato clave", "cierre con pregunta"],
      cierre: "Pregunta a la audiencia relacionada con el tema.",
      ritmo: "Frases cortas; una idea por frase."
    },
    ideas: [] as { titulo: string; gancho: string; por_que: string }[],
    instruccion_guionista: `Duración objetivo: unos ${dur} segundos.${hooks.length ? ` Gancho: ${hooks.join(" o ")} en la primera frase.` : ""} Frases cortas, una idea por frase, y cierra con una pregunta.`,
    evitar: [] as string[]
  };
}
