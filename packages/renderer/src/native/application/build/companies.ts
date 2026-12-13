/**
 * Panel de EMPRESAS: cuando la voz nombra a una empresa de la noticia, entra su fila (logotipo o marca, minigráfico real y variación).
 * Regla de viralidad que cumple: nada desaparece antes de poder verse. Las filas se ACUMULAN (la anterior se atenúa un poco, no se va),
 * cada fila tiene al menos `ROW_GAP` s para ella sola y, tras la última, el panel completo aguanta `HOLD` s como comparación antes de
 * devolver la escena de debajo (o hasta que empiece el cierre).
 *
 * Aquí solo se orquesta: los tiempos son del dominio (`company-timing`) y el dibujo de la composición (`company-panel`).
 */
import { tw } from "../../../dossier-plan/kit.js";
import type { BuildProjectInput } from "../../../project.js";
import { companyTimes } from "../../domain/company-timing.js";
import { companyPanel } from "../../composition/company-panel.js";
import type { resolveContext } from "./context.js";
import type { artDirection } from "./direction.js";
import type { alignVoice } from "./captions.js";
import type { planTimeline } from "./timeline.js";
import type { planSound } from "./sound.js";
import type { frameScenes } from "./camera.js";

export function paintCompanies(
  i: BuildProjectInput,
  c: ReturnType<typeof resolveContext> &
    ReturnType<typeof artDirection> &
    ReturnType<typeof alignVoice> &
    ReturnType<typeof planTimeline> &
    ReturnType<typeof planSound> &
    ReturnType<typeof frameScenes>
) {
  const { K, P, pal, duration, directed, sfx, stage } = c;
  if (!i.companies?.length || !i.cues?.length) return {};
  const closing = Math.min(...Object.values(directed.closing).map((s) => s?.[0] ?? Infinity), duration - 0.5);
  const plan = companyTimes(i.companies, i.cues, closing);
  if (!plan) return {};
  const { rows, from, to } = plan;
  // mientras dura el panel, las escenas de debajo (el gráfico) se apartan y queda el FONDO del vídeo, igual que en el resto; al
  // acabar vuelven. Sin rectángulo propio: el panel no cambia el fondo
  tw(stage, "op", 1, 0, from, 0.25, "power2.out");
  tw(stage, "op", 0, 1, to - 0.3, 0.3, "power2.in");
  K.push(companyPanel(rows, { from, to }, P.stage, pal));
  for (const r of rows) sfx.push({ t: r.at, k: "pop" });
  return { companiesShown: rows.map((r) => ({ name: r.card.name, at: r.at })) };
}
