/**
 * Escenas de CONTEXTO dentro del dossier: cuando la voz dice algo que no es de ninguna parte del dossier (una fecha, una fuente, una
 * moneda, un porcentaje, el riesgo, «déjame un comentario», «esto es información»…), se ve su escena del catálogo general (calendario,
 * periódico, billetes, medidor, iconos de lo que se dice) en vez de una tarjeta con la frase. Son las mismas escenas que en el formato
 * de noticias: aquí solo se colocan en el lienzo del dossier.
 */
import { inferScenes } from "@cms/icons";
import type { N } from "../native.js";
import { pickMood } from "../design.js";
import { normalizeScene } from "../project.js";
import type { PlannedScene } from "../scenes.js";
import { scenesToNodes } from "../native/application/scenes.js";
import { mentionScenes } from "../native/domain/mentions.js";
import type { DossierSceneOpts, Scene } from "./types.js";
import { sceneGroup } from "./layout.js";

export type ContextScene = Omit<PlannedScene, "start" | "end">;

/** La escena de contexto de un texto: lo que MENCIONA (fecha, fuente, moneda…) o, si no, los iconos de lo que dice. `ref`: fecha de los datos. */
export function contextFor(text: string, ref: string): ContextScene | undefined {
  const said = mentionScenes(text, ref)[0]?.scene;
  if (said) return said;
  const icons = inferScenes(text, { language: "es", category: "economy" })
    .map((x) => normalizeScene(x))
    .find((x) => !!x && x.icons.length > 0);
  return icons as ContextScene | undefined;
}

/** Zona del lienzo vertical donde va la escena: entre el titular del dossier y los subtítulos. */
const AREA = { left: 72, top: 0.17, width: 936, height: 0.46 };

/** Dibuja la escena de contexto entre `a` y `b` s. */
export function contextScene(o: DossierSceneOpts, a: number, b: number, scene: ContextScene): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const w = Math.min(AREA.width, W - 2 * AREA.left),
    h = Math.round(H * AREA.height);
  const stage: N = {
    k: "group",
    x: (W - w) / 2,
    y: Math.round(H * AREA.top),
    w,
    h,
    kids: scenesToNodes(
      [{ ...scene, start: a, end: b } as PlannedScene],
      { w, h },
      pal,
      pickMood(undefined, "economy", 0),
      "fade",
      "es",
      50
    )
  };
  g.kids!.push(stage);
  return { group: g, start: a, end: b };
}
