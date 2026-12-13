import { describe, expect, it } from "vitest";
import { autoAnchors } from "../src/puppet/auto.js";

describe("narrador automático: emociones sacadas del guion", () => {
  it("bajadas, giros, preguntas, llamada a comentar/compartir y aviso legal, cada uno con su emoción y gesto", () => {
    const a = autoAnchors(
      "El Ibex cae un 2 %. El viernes se hundió y lo salvó por los pelos. ¿Por qué baja? IAG voló por encima del resto. Te leo en comentarios. Envíaselo a quien quieras. Esto es información, no asesoramiento financiero."
    );
    expect(a).toEqual([
      ["El", { mood: "worried", action: "wince" }],
      ["El", { mood: "surprised", action: "jump" }],
      ["Por", { mood: "thinking", look: "up", turn: 0.3 }],
      ["IAG", { mood: "happy", action: "bounce" }],
      ["Te", { mood: "happy", look: "center", turn: 0, action: "point" }],
      ["Envíaselo", { mood: "happy", action: "wave" }],
      ["Esto", { mood: "neutral", look: "center", turn: 0, action: "nod" }]
    ]);
  });
  it("la mueca de dolor solo en la primera bajada y sin repetir la misma emoción sin gesto (parecería un tic)", () => {
    const a = autoAnchors("Repsol cae. Sabadell pierde. Telefónica baja también.");
    expect(a).toEqual([["Repsol", { mood: "worried", action: "wince" }]]);
  });
});

describe("narrador automático: noticias con dos movimientos", () => {
  it("sube una cosa y cae otra (el dólar sube, el peso pierde) es mala noticia, no un giro; «peor nivel» es bajada", () => {
    expect(autoAnchors("El peso toca su peor nivel del año. El dólar sube un 13 % y el peso pierde un 12 %.")).toEqual([
      ["El", { mood: "worried", action: "wince" }]
    ]);
  });
  it("«salario mínimo» no es una bajada (mínimo es el nombre, no una caída); «subirá» es subida", () => {
    expect(autoAnchors("El salario mínimo pasó de 21,6 euros a 1.221. En 2027 subirá un 5,3 por ciento.")).toEqual([
      ["El", { mood: "neutral", look: "center", turn: 0 }],
      ["En", { mood: "happy" }]
    ]);
  });
});
