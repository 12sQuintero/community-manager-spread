/** Escenas de las ilustraciones de país (ver scenes.cjs). */
const { B, R, P, C, tri, dome, arch, block } = require("./kit.cjs");

module.exports = [
  {
    iso: "cn",
    pais: "China",
    ciudad: "Shanghái",
    motivo: "Perla de Oriente",
    sky: "malva",
    ground: "#4d6a9c",
    draw: () =>
      block(110, 150, 640, "#5669a8", "#ffe9a8", 3, 13) +
      block(820, 170, 760, "#465a9a", "#ffe9a8", 4, 15) +
      tri(905, B - 760, 120, 150, "#465a9a") +
      block(280, 130, 420, "#6276b3", "#ffe9a8", 3, 9) +
      P(`M520,${B} L585,${B - 300} M680,${B} L615,${B - 300}`, "none", `stroke="#d9d3e8" stroke-width="22"`) +
      R(588, B - 620, 24, 620, "#d9d3e8") +
      C(600, B - 330, 86, "#e85d9a") +
      C(600, B - 640, 62, "#e85d9a") +
      C(600, B - 800, 30, "#e85d9a") +
      R(596, B - 990, 8, 170, "#d9d3e8")
  },
  {
    iso: "in",
    pais: "India",
    ciudad: "Nueva Delhi",
    motivo: "Puerta de la India",
    sky: "tarde",
    ground: "#c98f5a",
    draw: () =>
      [130, 280, 820, 960].map((x) => R(x - 6, B - 130, 12, 130, "#6b4a2b") + C(x, B - 180, 74, "#5a8f52")).join("") +
      R(330, B - 700, 440, 700, "#e8c9a0") +
      arch(550, B, 200, 520, "#f9c784") +
      [380, 720].map((x) => arch(x, B, 54, 190, "#b98a5e")).join("") +
      R(310, B - 730, 480, 40, "#d9b68a") +
      R(360, B - 800, 380, 74, "#e8c9a0") +
      R(420, B - 850, 260, 54, "#d9b68a") +
      dome(550, B - 850, 70, "#e8c9a0", 0.5)
  },
  {
    iso: "jp",
    pais: "Japón",
    ciudad: "Tokio",
    motivo: "Torre de Tokio y el monte Fuji",
    sky: "alba",
    ground: "#7d8ca3",
    draw: () =>
      P(`M-60,${B} L300,${B - 640} Q380,${B - 690} 460,${B - 640} L820,${B} Z`, "#8f9cc4") +
      P(
        `M300,${B - 640} Q380,${B - 690} 460,${B - 640} L500,${B - 570} L440,${B - 600} L390,${B - 560} L330,${B - 600} L262,${B - 572} Z`,
        "#ffffff"
      ) +
      block(60, 150, 330, "#6c7fa8", "#dfe9f7", 3, 7) +
      block(230, 130, 250, "#7c8fb6", "#dfe9f7", 3, 5) +
      block(890, 150, 380, "#6c7fa8", "#dfe9f7", 3, 8) +
      P(
        `M560,${B} Q676,${B - 420} 704,${B - 900} H716 Q744,${B - 420} 860,${B} H800 Q760,${B - 190} 710,${B - 250} Q660,${B - 190} 620,${B} Z`,
        "#e4572e"
      ) +
      R(640, B - 300, 140, 34, "#ffffff") +
      R(672, B - 600, 76, 30, "#ffffff") +
      R(688, B - 780, 44, 40, "#ffffff") +
      R(706, B - 1040, 8, 150, "#e4572e")
  }
];
