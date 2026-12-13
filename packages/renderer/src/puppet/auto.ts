/**
 * Actuación AUTOMÁTICA del narrador a partir del guion, para cualquier vídeo (sin que nadie escriba anclas): una emoción por frase,
 * anclada a su primera palabra, según lo que dice:
 *  - bajadas y alarma («cae», «pierde», «se hundió», «crisis»…): preocupación (la primera, con mueca de dolor);
 *  - subidas y alivio («sube», «gana», «voló», «récord»…): alegría (si es fuerte, con botes);
 *  - caída y RESCATE en la misma frase («se hundió… y lo salvó», «rebota»): sorpresa, con un salto; si sube una cosa y cae otra
 *    («el dólar sube y el peso pierde»), sigue siendo preocupación;
 *  - preguntas: pensativo, mirando arriba;
 *  - llamada a comentar o compartir: alegre, señalando o saludando;
 *  - aviso legal: neutral, asintiendo.
 * Nunca dos frases seguidas con la misma emoción y sin gesto (no aporta nada y parece un tic).
 */
import type { Anchor } from "./anchors.js";

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

const DOWN =
  /\b(peor|cae|caen|cayo|caida|pierde|pierden|perdio|hunde|hundio|baja|bajo|bajan|deja|dejo|desploma|desplomo|retrocede|recorta|crisis|panico|miedo|riesgo|susto|alarma)\b/;
const UP =
  /\b(sube|suben|subio|subira|subiran|gana|ganan|gano|vuela|volo|record|maximo|maximos|dispara|disparo|rebota|rebote|repunta|salva|salvo)\b/;
/** Rescate: cae y se salva en la misma frase (giro que sorprende). */
const RESCUE = /\b(salva|salvo|rebota|rebote|repunta|recupera|recupero)\b/;
const STRONG_UP = /\b(vuela|volo|record|dispara|disparo)\b/;
const ASK = /\b(comentarios|comenta|comentame|dime|leo)\b/;
const SHARE = /\b(envialo|enviaselo|comparte|compartelo|suscribete)\b/;
const LEGAL = /\b(asesoramiento|recomendacion de inversion|no es consejo)\b/;

/** Primera palabra «de verdad» de la frase (sin signos), que es donde se ancla su emoción. */
const firstWord = (sentence: string) =>
  sentence
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .split(/\s+/)[0]
    ?.replace(/[^\p{L}\p{N}]+$/u, "") ?? "";

export function autoAnchors(script: string): Anchor[] {
  const out: Anchor[] = [];
  let prevMood = "";
  let winced = false;
  for (const sentence of script.split(/(?<=[.!?…])\s+/).filter((x) => x.trim())) {
    const f = fold(sentence);
    const word = firstWord(sentence);
    if (!word) continue;
    let beat: Anchor[1];
    if (LEGAL.test(f)) beat = { mood: "neutral", look: "center", turn: 0, action: "nod" };
    else if (SHARE.test(f)) beat = { mood: "happy", action: "wave" };
    else if (ASK.test(f)) beat = { mood: "happy", look: "center", turn: 0, action: "point" };
    else if (/[?¿]/.test(sentence)) beat = { mood: "thinking", look: "up", turn: 0.3 };
    else if (DOWN.test(f) && !UP.test(f)) {
      beat = winced ? { mood: "worried" } : { mood: "worried", action: "wince" };
      winced = true;
    } else if (UP.test(f) && !DOWN.test(f))
      beat = STRONG_UP.test(f) ? { mood: "happy", action: "bounce" } : { mood: "happy" };
    // se hunde y se salva en la misma frase: el giro sorprende
    else if (RESCUE.test(f) && DOWN.test(f)) beat = { mood: "surprised", action: "jump" };
    // sube una cosa y cae otra («el dólar sube y el peso pierde»): sigue siendo mala noticia
    else if (DOWN.test(f)) beat = { mood: "worried" };
    else beat = { mood: "neutral", look: "center", turn: 0 };
    if (beat.mood === prevMood && !beat.action) continue;
    prevMood = beat.mood!;
    out.push([word, beat]);
  }
  return out;
}
