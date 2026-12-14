/** Escenas de las ilustraciones de país (ver scenes.cjs). */
const { B, R, P, C, tri, dome, cols, wins, block } = require("./kit.cjs");

module.exports = [
  {
    iso: "ca",
    pais: "Canadá",
    ciudad: "Toronto",
    motivo: "Torre CN",
    sky: "frio",
    ground: "#7c8da3",
    draw: () =>
      block(120, 170, 520, "#5d7fa3", "#cfe3f5", 4, 10) +
      block(310, 150, 380, "#6f93b8", "#cfe3f5", 3, 8) +
      block(820, 180, 600, "#5d7fa3", "#cfe3f5", 4, 12) +
      block(720, 110, 330, "#6f93b8", "#cfe3f5", 2, 7) +
      P(`M574,${B} L592,${B - 760} L608,${B - 760} L626,${B} Z`, "#d9dee5") +
      P(`M540,${B - 760} h120 l-18,-58 h-84 z`, "#b8c0cc") +
      R(556, B - 800, 88, 16, "#39424e") +
      R(592, B - 1010, 16, 200, "#d9dee5") +
      R(597, B - 1150, 6, 150, "#b8c0cc")
  },
  {
    iso: "cu",
    pais: "Cuba",
    ciudad: "La Habana",
    motivo: "Capitolio",
    sky: "tarde",
    ground: "#c9a27e",
    draw: () =>
      R(170, B - 300, 760, 300, "#f1e7d0") +
      cols(190, B - 250, 720, 220, 14, 22, "#d9cbb0") +
      R(150, B - 320, 800, 30, "#e2d6ba") +
      R(410, B - 420, 280, 120, "#f1e7d0") +
      cols(424, B - 410, 252, 100, 6, 20, "#d9cbb0") +
      tri(550, B - 420, 300, 70, "#e2d6ba") +
      R(470, B - 640, 160, 170, "#f1e7d0") +
      cols(478, B - 630, 144, 150, 6, 12, "#d9cbb0") +
      dome(550, B - 640, 96, "#c9b68f", 1.25) +
      R(538, B - 810, 24, 60, "#f1e7d0") +
      dome(550, B - 810, 20, "#c9b68f", 1.4) +
      [90, 990]
        .map(
          (x) =>
            R(x - 8, B - 330, 16, 330, "#7a5a3a") +
            Array.from({ length: 7 }, (_, i) =>
              P(
                `M${x},${B - 330} q${Math.cos((i * Math.PI) / 6) * 150},${-Math.sin((i * Math.PI) / 6) * 120 - 10} ${Math.cos((i * Math.PI) / 6) * 190},${-Math.sin((i * Math.PI) / 6) * 60 + 50}`,
                "none",
                `stroke="#2f7d4f" stroke-width="16" stroke-linecap="round"`
              )
            ).join("")
        )
        .join("")
  },
  {
    iso: "mx",
    pais: "México",
    ciudad: "Ciudad de México",
    motivo: "Ángel de la Independencia",
    sky: "tarde",
    ground: "#a89a8a",
    draw: () =>
      block(80, 170, 430, "#8fa3b8", "#dbe7f3", 4, 9) +
      block(270, 140, 300, "#a3b5c7", "#dbe7f3", 3, 6) +
      block(810, 190, 520, "#8fa3b8", "#dbe7f3", 4, 11) +
      block(700, 120, 300, "#a3b5c7", "#dbe7f3", 3, 6) +
      R(440, B - 70, 220, 70, "#d9d2c5") +
      R(476, B - 170, 148, 100, "#e7e1d6") +
      R(520, B - 720, 60, 550, "#efe9de") +
      R(500, B - 760, 100, 40, "#d9d2c5") +
      C(550, B - 790, 34, "#e9b949") +
      P(`M550,${B - 880} l-90,-70 q40,70 70,150 z M550,${B - 880} l90,-70 q-40,70 -70,150 z`, "#e9b949") +
      P(`M528,${B - 800} L550,${B - 930} L572,${B - 800} Z`, "#f2c94c") +
      C(550, B - 940, 20, "#f2c94c")
  },
  {
    iso: "us",
    pais: "Estados Unidos",
    ciudad: "Nueva York",
    motivo: "Empire State",
    sky: "malva",
    ground: "#5d6f93",
    draw: () =>
      block(70, 150, 520, "#5b6ea3", "#ffe9a8", 3, 11) +
      block(240, 140, 400, "#6d80b3", "#ffe9a8", 3, 8) +
      block(730, 150, 620, "#5b6ea3", "#ffe9a8", 3, 13) +
      block(890, 150, 440, "#6d80b3", "#ffe9a8", 3, 9) +
      R(440, B - 620, 240, 620, "#8f9cc0") +
      wins(456, B - 600, 208, 580, 6, 16, "#ffe9a8", 0.45, 0.5) +
      R(476, B - 800, 168, 190, "#9aa7c9") +
      wins(488, B - 790, 144, 170, 4, 5, "#ffe9a8", 0.45, 0.5) +
      R(510, B - 900, 100, 104, "#a8b4d3") +
      R(536, B - 960, 48, 64, "#b8c2dc") +
      tri(560, B - 960, 48, 50, "#b8c2dc") +
      R(557, B - 1150, 6, 150, "#d7dcea")
  }
];
