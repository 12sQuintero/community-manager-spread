/** Escenas de las ilustraciones de país (ver scenes.cjs). */
const { B, R, P, L, tri, wins, block, mountain } = require("./kit.cjs");

module.exports = [
  {
    iso: "ar",
    pais: "Argentina",
    ciudad: "Buenos Aires",
    motivo: "Obelisco",
    sky: "dia",
    ground: "#9aa5b1",
    draw: () =>
      block(150, 170, 420, "#c9d3df", "#7f93ad", 4, 8) +
      block(330, 150, 300, "#b7c3d1", "#7f93ad", 3, 6) +
      block(770, 190, 460, "#c9d3df", "#7f93ad", 4, 9) +
      P(`M560,${B} L582,${B - 760} L618,${B - 760} L640,${B} Z`, "#f4f1ea") +
      tri(600, B - 760, 36, 60, "#e3ded2") +
      R(594, B - 700, 12, 18, "#7a8794")
  },
  {
    iso: "bo",
    pais: "Bolivia",
    ciudad: "La Paz",
    motivo: "Illimani y teleférico",
    sky: "frio",
    ground: "#b98a62",
    draw: () =>
      mountain(420, 620, 780, "#8b93b5", "#ffffff") +
      mountain(640, 560, 700, "#7c85aa", "#ffffff") +
      mountain(840, 520, 640, "#8b93b5", "#ffffff") +
      Array.from(
        { length: 26 },
        (_, i) =>
          R(
            80 + ((i * 97) % 940),
            B - 60 - ((i * 53) % 230),
            74,
            60 + ((i * 53) % 230),
            ["#d98a5f", "#c97a52", "#e0a078", "#b96b47"][i % 4]
          ) + R(96 + ((i * 97) % 940), B - 44 - ((i * 53) % 230), 16, 18, "#5b3a2a")
      ).join("") +
      L(60, 900, 1040, 640, "#3b3f52", 6) +
      [
        [300, 838],
        [560, 768],
        [820, 698]
      ]
        .map(
          ([x, y]) =>
            L(x, y, x, y + 44, "#3b3f52", 5) +
            R(x - 34, y + 40, 68, 56, "#e63946", 12) +
            R(x - 24, y + 50, 48, 22, "#cfe8f7", 4)
        )
        .join("")
  },
  {
    iso: "br",
    pais: "Brasil",
    ciudad: "Río de Janeiro",
    motivo: "Pan de Azúcar",
    sky: "tarde",
    ground: "#2a9d8f",
    draw: () =>
      P(`M560,${B} C580,${B - 760} 800,${B - 820} 880,${B} Z`, "#5b6b57") +
      P(`M250,${B} C270,${B - 330} 480,${B - 360} 540,${B} Z`, "#6b7c66") +
      L(395, B - 262, 716, B - 606, "#2f3b2f", 5) +
      R(520, B - 470, 60, 38, "#f4d35e", 8) +
      block(60, 110, 150, "#f1e3c8", "#b08968", 3, 4) +
      block(940, 110, 190, "#f1e3c8", "#b08968", 3, 5) +
      P(`M0,${B} q135,-26 270,0 t270,0 t270,0 t270,0 V${B + 40} H0 Z`, "#43b7a8")
  },
  {
    iso: "cl",
    pais: "Chile",
    ciudad: "Santiago",
    motivo: "Gran Torre y los Andes",
    sky: "dia",
    ground: "#8d99ae",
    draw: () =>
      mountain(230, 620, 700, "#8e9ac0", "#ffffff") +
      mountain(560, 700, 820, "#7f8cb5", "#ffffff") +
      mountain(900, 560, 660, "#8e9ac0", "#ffffff") +
      block(110, 170, 300, "#aebdcc", "#5c7088", 4, 6) +
      block(300, 150, 420, "#bccbd9", "#5c7088", 3, 8) +
      block(820, 190, 360, "#aebdcc", "#5c7088", 4, 7) +
      P(`M560,${B} L590,${B - 900} L650,${B - 900} L680,${B} Z`, "#7fb7d9") +
      wins(575, B - 860, 90, 840, 3, 20, "#d7efff", 0.7, 0.5) +
      tri(620, B - 900, 60, 70, "#5a9bc4")
  },
  {
    iso: "co",
    pais: "Colombia",
    ciudad: "Bogotá",
    motivo: "Monserrate",
    sky: "dia",
    ground: "#7f8f7a",
    draw: () =>
      P(
        `M-40,${B} C200,${B - 620} 460,${B - 900} 620,${B - 900} C800,${B - 900} 960,${B - 560} 1120,${B} Z`,
        "#3f7d58"
      ) +
      P(`M-40,${B} C160,${B - 360} 360,${B - 420} 520,${B} Z`, "#34694a") +
      R(560, B - 990, 130, 92, "#ffffff") +
      tri(625, B - 990, 150, 46, "#c8553d") +
      R(604, B - 1080, 42, 96, "#ffffff") +
      tri(625, B - 1080, 50, 60, "#c8553d") +
      L(200, B - 250, 600, B - 900, "#2c3e35", 5) +
      R(360, B - 560, 56, 40, "#f4d35e", 8) +
      block(90, 150, 240, "#d8b08c", "#7a5c48", 3, 5) +
      block(260, 130, 330, "#c99a72", "#7a5c48", 3, 7) +
      block(830, 170, 280, "#d8b08c", "#7a5c48", 4, 6)
  }
];
