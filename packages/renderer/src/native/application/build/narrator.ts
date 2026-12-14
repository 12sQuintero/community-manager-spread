/** El narrador del canal (el «?» en pixel-art que habla). */
import { R } from "../../domain/plan.js";
import type { N } from "../../domain/plan.js";
import { narratorMark } from "../../composition/narrator-mark.js";
import { impactFx } from "../../composition/fx.js";
import { anim } from "../../../motion.js";
import type { BuildProjectInput } from "../../../project.js";
import type { resolveContext } from "./context.js";
import type { artDirection } from "./direction.js";
import type { paintBadge } from "./badge.js";
import { anchorBeats } from "../../../puppet/anchors.js";
import { performPuppet } from "../../../puppet/perform.js";
import { brandSpan, captionKeyIndex } from "../../domain/caption-key.js";
import type { alignVoice } from "./captions.js";

/** Alto de la marioneta en píxeles para cada tamaño. */
const PUPPET_SIZE = { s: 180, m: 250, l: 340 } as const;

/** Lo que necesita la marioneta del contexto del plan (lo tienen el formato de noticias y el de bolsa). */
export interface PuppetCtx {
  duration: number;
  K: N[];
  chunks: { words: { text: string; start: number }[] }[];
  /** Fin de la portada de marca (s); 0 sin portada. */
  INTRO: number;
  P: { pad: number };
  width: number;
  height: number;
  ov?: { shiftLoc?: number };
}

/** Narrador como marioneta: el «?» completo actúa (emociones, patógrafos, boca con la voz), por defecto arriba a la derecha.
 * Devuelve false si no se pidió (o no hay tiempos por palabra) y entonces se pinta el «?» pequeño de siempre. */
export function paintPuppet(i: BuildProjectInput, c: PuppetCtx): boolean {
  if (!i.puppet || !i.cues?.length) return false;
  const { duration, K } = c;
  const words = i.cues.map((q) => ({ text: q.text, start: q.start, end: q.end }));
  // las palabras que el subtítulo resalta (misma regla que los subtítulos): ahí la marioneta hace su mueca de énfasis
  const stress = c.chunks.flatMap((ch) => {
    const texts = ch.words.map((w) => w.text);
    const k = brandSpan(texts, i.brand)?.[1] ?? captionKeyIndex(texts);
    return k >= 0 ? [ch.words[k]!.start] : [];
  });
  // con portada de marca, el narrador no está hasta el RELEVO (el «?» grande vuela hasta aquí y se cambian de golpe al acabar la
  // portada): si se viera antes habría dos «?» a la vez
  const handoff = c.INTRO > 0 ? c.INTRO : 0;
  const n = performPuppet(
    { duration, beats: anchorBeats(words, i.puppet.anchors), speech: words, stress },
    { ...puppetSpot(i, c)!, skin: i.puppet.skin ?? "pixel", appear: !handoff }
  );
  if (handoff) {
    anim(n, { opacity: 0 }, { opacity: 0, duration: 0 }, 0);
    anim(n, { opacity: 0 }, { opacity: 1, duration: 0 }, handoff);
  }
  K.push(n);
  // golpe de luz (WebGL) justo cuando el «?» grande aterriza y releva al narrador; `viral.punch: false` lo quita
  const spot = puppetSpot(i, c)!;
  if (handoff && i.viral?.punch !== false)
    K.push(impactFx({ cx: spot.x, cy: spot.y - spot.height / 2, size: spot.height * 3.4, at: handoff - 0.08 }));
  return true;
}

/** Dónde va el narrador marioneta (pies y alto en el lienzo); undefined si no hay. Lo usa también la portada para el relevo. */
export function puppetSpot(
  i: BuildProjectInput,
  c: { P: { pad: number }; width: number; height: number; ov?: { shiftLoc?: number } }
): { x: number; y: number; height: number } | undefined {
  if (!i.puppet || !i.cues?.length) return undefined;
  const h = i.puppet.height ?? PUPPET_SIZE[i.puppet.size ?? "m"];
  const top = (i.puppet.position ?? "tr") === "tr";
  return {
    x: c.width - c.P.pad - h * 0.42 - (top ? (c.ov?.shiftLoc ?? 0) : 0),
    // arriba deja aire para los saltos (≈ 22 % de su alto) sin llegar a lo de debajo
    y: top ? c.P.pad + h * 1.22 : c.height - 20,
    height: h
  };
}

export function paintNarrator(
  i: BuildProjectInput,
  c: ReturnType<typeof resolveContext> &
    ReturnType<typeof artDirection> &
    ReturnType<typeof paintBadge> &
    ReturnType<typeof alignVoice> & { INTRO: number }
) {
  const { duration, P, width, ov, K } = c;
  if (paintPuppet(i, c)) return {};
  // SUBTOP (derecha): el «?» pequeño, en la misma fila que la etiqueta de categoría (alto ≈ fs·1,21 + 2·12 de relleno) y con el borde
  // derecho a la misma sangría que el resto de márgenes. En un tutorial, cuando la voz dice «ojo», hace una mueca
  const winks = i.tutorial ? (i.cues ?? []).filter((q) => /^ojo\W*$/i.test(q.text.trim())).map((q) => q.start) : [];
  K.push(
    narratorMark({
      duration,
      right: width - P.pad - (ov?.shiftLoc ?? 0),
      rowTop: P.pad,
      rowH: R(P.badge * 1.21) + 24,
      winks
    })
  );
  return {};
}
