/** Fondo animado, fotos con movimiento y velo de contraste. */
import { r3 } from "../../domain/plan.js";
import type { N } from "../../domain/plan.js";
import { backdrop } from "../../composition/effects.js";
import { anim } from "../../../motion.js";
import type { BuildProjectInput } from "../../../project.js";
import { SpeechTimeline } from "../../../speech.js";
import { photoSlots } from "../../domain/photo-slots.js";
import type { resolveContext } from "./context.js";
import type { artDirection } from "./direction.js";

/** Segundo en que la voz dice lo que ilustra cada foto (`mention`); undefined en las que van por turno. */
function mentionTimes(i: BuildProjectInput, imgs: NonNullable<BuildProjectInput["images"]>): (number | undefined)[] {
  if (!imgs.some((im) => im.mention)) return [];
  const voice = new SpeechTimeline(i.script, i.cues ?? [], i.audioDurationSec);
  return imgs.map((im) => (im.mention ? voice.find([im.mention]) : undefined));
}

/** Cómo se pintan las fotos de fondo: `opacity` < 1 las deja tenues sobre el fondo propio del formato (clase, dossier). */
export interface PhotoStyle {
  opacity?: number;
  /** Segundos que se retrasa la voz respecto al vídeo (p. ej. una apertura antes de que empiece a hablar). */
  shift?: number;
}

/**
 * Las fotos de fondo con su movimiento, cada una en su turno o cuando la voz dice lo que ilustra (`mention`). Hasta 3.
 * Devuelve los nodos y las fotos usadas.
 */
export function photoLayers(
  i: BuildProjectInput,
  g: { width: number; height: number; duration: number },
  style: PhotoStyle = {}
): { nodes: N[]; imgs: NonNullable<BuildProjectInput["images"]> } {
  const { width, height, duration } = g;
  const imgs = (i.images ?? []).slice(0, 3);
  const at = mentionTimes(i, imgs).map((t) => (t === undefined ? t : t + (style.shift ?? 0)));
  const nodes = photoSlots(imgs.length, duration, at).map((sl, n) =>
    photoNode(
      imgs[sl.index]!,
      { start: r3(sl.start), dur: r3(sl.dur), dir: n % 2 === 0 ? 1 : -1, first: n === 0 },
      width,
      height,
      style
    )
  );
  return { nodes, imgs };
}

/** Una foto a pantalla completa: «cristal esmerilado» (o parallax si tiene mapa de profundidad) con entrada en fundido. */
function photoNode(
  im: NonNullable<BuildProjectInput["images"]>[number],
  t: { start: number; dur: number; dir: number; first: boolean },
  width: number,
  height: number,
  style: PhotoStyle
): N {
  const { start, dur, dir } = t;
  const ph: N = {
    k: "group",
    x: 0,
    y: 0,
    w: width,
    h: height,
    vis: [start, r3(start + dur)],
    st: { clip: true },
    kids: []
  };
  // Con mapa de profundidad (parallax): la foto se mueve por capas y se ilumina con una luz que se desplaza (nodo «par», en CPU); el
  // zoom es más suave porque el movimiento lo pone el propio parallax. Sin mapa: el movimiento de siempre.
  const pic: N = im.depthPath
    ? {
        k: "par",
        x: 0,
        y: 0,
        w: width,
        h: height,
        st: {
          path: im.path,
          depth: im.depthPath,
          amp: Math.round(width * 0.026),
          cam: dir > 0 ? [-1, -0.4, 1, 0.4] : [1, -0.4, -1, 0.4],
          light: dir > 0 ? [-0.7, -0.6, 0.7, -0.2] : [0.7, -0.6, -0.7, -0.2],
          lit: 0.5,
          fog: 0.25
        }
      }
    : { k: "img", x: 0, y: 0, w: width, h: height, st: { path: im.path, blur: 6 } };
  const op = style.opacity ?? 1;
  anim(ph, { opacity: 0 }, { opacity: op, duration: t.first && op === 1 ? 0.01 : 0.6, ease: "none" }, start);
  if (im.depthPath) {
    anim(pic, { val: 0 }, { val: 1, duration: dur, ease: "none" }, start);
    anim(pic, { scale: 1.06 }, { scale: 1.14, duration: dur, ease: "none" }, start);
  } else
    anim(
      pic,
      { scale: 1.02, x: -20 * dir, y: 0 },
      { scale: 1.16, x: 28 * dir, y: -18, duration: dur, ease: "none" },
      start
    );
  ph.kids!.push(pic);
  return ph;
}

/** En la clase las fotos van tenues sobre su fondo tranquilo, para que el concepto se lea igual que sin foto. */
const QUIET_OPACITY = 0.32;

export function paintBackdrop(
  i: BuildProjectInput,
  c: ReturnType<typeof resolveContext> & ReturnType<typeof artDirection>
) {
  const { width, height, backdropName, pal, duration, K } = c;
  const bgGroup: N = {
    k: "group",
    x: 0,
    y: 0,
    w: width,
    h: height,
    kids: backdrop(backdropName, pal, width, height, duration)
  };
  K.push(bgGroup);
  const quiet = !!i.tutorial;
  const { nodes, imgs } = photoLayers(i, c, quiet ? { opacity: QUIET_OPACITY } : {});
  // Rendimiento: con fotos a pantalla completa (opacas, y cada una se solapa con la siguiente) el fondo animado nunca se ve; solo se dibuja en el
  // primer instante, mientras entra la primera foto. Ahorra ≈ 15 % por fotograma (el fondo era el segundo nodo más caro tras la foto).
  // En la clase las fotos son tenues: el fondo se sigue viendo.
  if (imgs.length && !quiet) bgGroup.vis = [0, 0.1];
  K.push(...nodes);
  // Contraste (accesibilidad): sobre una foto, la banda central —donde van iconos, cifras y lugares— necesita ≥ 3:1 frente a cualquier fondo,
  // y los subtítulos ≥ 4,5:1. Velo vertical más denso en el centro + «escenario» elíptico oscuro bajo los iconos (coste: 1 nodo estático).
  K.push({
    k: "darken",
    x: 0,
    y: 0,
    w: width,
    h: height,
    st: {
      stops: imgs.length
        ? [
            [0, 0.5],
            [0.3, 0.3],
            [0.56, 0.3],
            [1, 0.72]
          ]
        : [
            [0, 0.4],
            [0.34, 0.05],
            [0.52, 0.05],
            [1, 0.6]
          ]
    }
  });
  if (imgs.length)
    K.push({
      k: "radial",
      x: -width * 0.15,
      y: height * 0.2,
      w: width * 1.3,
      h: height * 0.42,
      st: {
        fill: {
          rad: {
            s: [
              [0, "rgba(4,8,18,0.36)"],
              [0.75, "rgba(4,8,18,0.2)"],
              [1, "rgba(4,8,18,0)"]
            ]
          }
        }
      }
    });
  return { bgGroup, imgs };
}
