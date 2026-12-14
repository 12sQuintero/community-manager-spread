/** Escenas de las ilustraciones de país (ver scenes.cjs). */
const { B, R, P, C, L, tri, dome, arch, cols, wins, block, mountain } = require("./kit.cjs");

module.exports = [
  {
    iso: "ch",
    pais: "Suiza",
    ciudad: "Zúrich",
    motivo: "Grossmünster y los Alpes",
    sky: "frio",
    ground: "#5fa8d3",
    draw: () =>
      mountain(260, 560, 620, "#9aa7c7", "#ffffff") +
      mountain(620, 640, 720, "#8a98bb", "#ffffff") +
      mountain(900, 520, 560, "#9aa7c7", "#ffffff") +
      Array.from(
        { length: 7 },
        (_, i) =>
          R(90 + i * 135, B - 190, 125, 190, ["#f3e9d2", "#e9d8b4", "#f7efe0"][i % 3]) +
          tri(152 + i * 135, B - 190, 135, 70, "#a8573f") +
          wins(100 + i * 135, B - 170, 105, 150, 3, 3, "#6b7c93")
      ).join("") +
      [470, 610]
        .map(
          (x) =>
            R(x, B - 560, 110, 560, "#d8cdb8") +
            wins(x + 14, B - 520, 82, 300, 2, 4, "#5d6b80") +
            dome(x + 55, B - 560, 55, "#6a8f7b", 1.5) +
            R(x + 51, B - 690, 8, 60, "#6a8f7b")
        )
        .join("")
  },
  {
    iso: "de",
    pais: "Alemania",
    ciudad: "Berlín",
    motivo: "Puerta de Brandeburgo y torre de televisión",
    sky: "alba",
    ground: "#a7a199",
    draw: () =>
      R(862, B - 880, 16, 880, "#b9c0c8") +
      C(870, B - 760, 56, "#cfd6de") +
      R(866, B - 1040, 8, 230, "#d64545") +
      block(90, 140, 260, "#c9bfae", "#7b6f5e", 3, 5) +
      R(230, B - 470, 620, 90, "#e7dcc3") +
      R(250, B - 500, 580, 34, "#d8ccb1") +
      cols(250, B - 380, 580, 380, 6, 56, "#e7dcc3") +
      R(230, B - 26, 620, 26, "#d8ccb1") +
      R(470, B - 560, 140, 60, "#6f9a86") +
      P(`M480,${B - 560} l30,-50 l25,40 l25,-46 l25,46 l25,-40 l10,50 z`, "#5f8a76")
  },
  {
    iso: "es",
    pais: "España",
    ciudad: "Madrid",
    motivo: "Puerta de Alcalá",
    sky: "alba",
    ground: "#b9a58a",
    draw: () =>
      block(60, 150, 240, "#e2c9a6", "#8a6f52", 3, 5) +
      block(880, 150, 280, "#e2c9a6", "#8a6f52", 3, 6) +
      [150, 300, 800, 940].map((x) => R(x - 7, B - 150, 14, 150, "#6b4a2b") + C(x, B - 190, 70, "#4f8a5b")).join("") +
      R(250, B - 400, 600, 400, "#e9e2d3") +
      R(232, B - 430, 636, 34, "#d6cdb9") +
      R(440, B - 520, 220, 94, "#e9e2d3") +
      tri(550, B - 520, 250, 60, "#d6cdb9") +
      [430, 550, 670].map((x) => arch(x, B, 92, 290, "#7c8a99")).join("") +
      [300, 800].map((x) => R(x - 36, B - 220, 72, 220, "#7c8a99")).join("") +
      cols(262, B - 396, 576, 396, 8, 12, "#d6cdb9")
  },
  {
    iso: "fr",
    pais: "Francia",
    ciudad: "París",
    motivo: "Torre Eiffel",
    sky: "malva",
    ground: "#8fae7c",
    draw: () =>
      [120, 250, 860, 970].map((x) => R(x - 6, B - 120, 12, 120, "#6b4a2b") + C(x, B - 170, 76, "#4f8a5b")).join("") +
      P(
        `M380,${B} C470,${B - 240} 520,${B - 520} 586,${B - 1010} H614 C680,${B - 520} 730,${B - 240} 820,${B} H720 C690,${B - 150} 640,${B - 250} 600,${B - 250} C560,${B - 250} 510,${B - 150} 480,${B} Z`,
        "#6b5a4a"
      ) +
      R(470, B - 300, 260, 26, "#57483a") +
      R(520, B - 590, 160, 22, "#57483a") +
      R(595, B - 1130, 10, 130, "#57483a") +
      P(`M500,${B - 274} L600,${B - 560} L700,${B - 274}`, "none", `stroke="#8a7866" stroke-width="8"`)
  },
  {
    iso: "gb",
    pais: "Reino Unido",
    ciudad: "Londres",
    motivo: "Big Ben y el Parlamento",
    sky: "frio",
    ground: "#5f7d95",
    draw: () =>
      R(140, B - 300, 520, 300, "#c9b48a") +
      wins(156, B - 280, 488, 250, 12, 3, "#6b5a3a", 0.45, 0.7) +
      Array.from({ length: 7 }, (_, i) => tri(170 + i * 80, B - 300, 34, 90, "#b39d72")).join("") +
      R(700, B - 820, 130, 820, "#c9b48a") +
      wins(716, B - 560, 98, 520, 3, 6, "#6b5a3a", 0.4, 0.7) +
      R(690, B - 840, 150, 150, "#b39d72") +
      C(765, B - 765, 54, "#fff8e1") +
      L(765, B - 765, 765, B - 800, "#3b2f1e", 6) +
      L(765, B - 765, 790, B - 760, "#3b2f1e", 6) +
      tri(765, B - 840, 150, 200, "#5c5246") +
      R(761, B - 1100, 8, 70, "#5c5246")
  },
  {
    iso: "nl",
    pais: "Países Bajos",
    ciudad: "Ámsterdam",
    motivo: "Casas del canal",
    sky: "frio",
    ground: "#4f86a8",
    draw: () =>
      Array.from({ length: 7 }, (_, i) => {
        const x = 62 + i * 138,
          h = 470 + ((i * 67) % 160),
          c = ["#a44a3f", "#d9a05b", "#6b4f3a", "#c8553d", "#8a5a44", "#e0b376", "#7a3f35"][i];
        return (
          R(x, B - h, 130, h, c) +
          (i % 2
            ? P(`M${x},${B - h} h130 l-20,-46 h-20 l-12,-44 h-26 l-12,44 h-20 z`, c)
            : P(`M${x},${B - h} h130 q-10,-70 -65,-120 q-55,50 -65,120 z`, c)) +
          wins(x + 12, B - h + 20, 106, h - 130, 3, 4, "#fff3d6", 0.55, 0.62) +
          R(x + 44, B - 100, 42, 100, "#3b2a20")
        );
      }).join("") +
      P(`M0,${B} H1080 V${B + 60} H0 Z`, "#5f9cc0") +
      P(`M0,${B + 14} q90,-14 180,0 t180,0 t180,0 t180,0 t180,0 t180,0`, "none", `stroke="#a9d3ea" stroke-width="6"`)
  },
  {
    iso: "pt",
    pais: "Portugal",
    ciudad: "Lisboa",
    motivo: "Torre de Belém",
    sky: "alba",
    ground: "#4f93b8",
    draw: () =>
      R(260, B - 330, 420, 330, "#efe6cf") +
      Array.from({ length: 9 }, (_, i) => R(262 + i * 47, B - 366, 28, 40, "#efe6cf")).join("") +
      wins(290, B - 280, 360, 110, 5, 1, "#6b6250", 0.3, 0.7) +
      R(560, B - 800, 220, 800, "#f5eddb") +
      wins(590, B - 720, 160, 420, 2, 4, "#6b6250", 0.3, 0.55) +
      R(540, B - 830, 260, 36, "#e3d8bd") +
      Array.from({ length: 6 }, (_, i) => R(544 + i * 46, B - 866, 26, 40, "#f5eddb")).join("") +
      R(610, B - 960, 120, 132, "#f5eddb") +
      [560, 780].map((x) => R(x - 18, B - 900, 36, 70, "#e3d8bd") + dome(x, B - 900, 22, "#b9ad8f", 1.5)).join("") +
      dome(670, B - 960, 40, "#b9ad8f", 1.3) +
      P(`M0,${B} H1080 V${B + 60} H0 Z`, "#5fa6cc")
  }
];
