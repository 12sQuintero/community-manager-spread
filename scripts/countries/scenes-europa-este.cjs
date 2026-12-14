/** Escenas de las ilustraciones de país (ver scenes.cjs). */
const { B, R, P, tri, dome, arch, cols, wins, hill, onion } = require("./kit.cjs");

module.exports = [
  {
    iso: "gr",
    pais: "Grecia",
    ciudad: "Atenas",
    motivo: "Partenón",
    sky: "dia",
    ground: "#c9b48a",
    draw: () =>
      P(`M40,${B} L200,${B - 330} H900 L1050,${B} Z`, "#d9c7a3") +
      P(`M200,${B - 330} L230,${B - 392} H870 L900,${B - 330} Z`, "#c7b48c") +
      R(270, B - 420, 560, 28, "#f3ecdd") +
      cols(290, B - 700, 520, 280, 8, 40, "#f3ecdd") +
      R(262, B - 740, 576, 42, "#e6dcc8") +
      tri(550, B - 740, 576, 110, "#f3ecdd") +
      [120, 960]
        .map(
          (x) =>
            R(x - 6, B - 140, 12, 140, "#6b4a2b") + P(`M${x},${B - 380} q46,120 0,250 q-46,-130 0,-250 z`, "#3f6b4a")
        )
        .join("")
  },
  {
    iso: "it",
    pais: "Italia",
    ciudad: "Roma",
    motivo: "Coliseo",
    sky: "alba",
    ground: "#b99b77",
    draw: () =>
      P(`M140,${B} V${B - 430} Q550,${B - 520} 960,${B - 430} V${B} Z`, "#d9c2a0") +
      P(`M140,${B - 430} Q330,${B - 474} 520,${B - 490} V${B - 640} Q330,${B - 624} 140,${B - 580} Z`, "#cdb48f") +
      [0, 1, 2]
        .map((r) =>
          Array.from({ length: 11 }, (_, i) => arch(196 + i * 70.8, B - 16 - r * 142, 46, 112, "#7d6650")).join("")
        )
        .join("") +
      Array.from({ length: 5 }, (_, i) => R(180 + i * 70, B - 610, 26, 44, "#7d6650")).join("") +
      [80, 1010]
        .map((x) => R(x - 6, B - 300, 12, 300, "#6b4a2b") + P(`M${x - 70},${B - 300} q70,-90 140,0 z`, "#3f6b4a"))
        .join("")
  },
  {
    iso: "ru",
    pais: "Rusia",
    ciudad: "Moscú",
    motivo: "Catedral de San Basilio",
    sky: "frio",
    ground: "#a7adb8",
    draw: () =>
      R(300, B - 260, 500, 260, "#b5523f") +
      wins(320, B - 230, 460, 200, 7, 2, "#fff3d6", 0.4, 0.6) +
      [
        [330, 330, 58, "#2a9d8f"],
        [450, 430, 64, "#e9c46a"],
        [650, 430, 64, "#457b9d"],
        [770, 330, 58, "#e76f51"]
      ]
        .map(
          ([x, h, r, c]) =>
            R(x - 34, B - h, 68, h, "#c9634f") +
            onion(x, B - h, r, c) +
            R(x - 3, B - h - r * 2.3 - 40, 6, 44, "#e9c46a")
        )
        .join("") +
      R(505, B - 640, 90, 640, "#b5523f") +
      tri(550, B - 640, 130, 250, "#7fb069") +
      onion(550, B - 880, 34, "#e9c46a") +
      R(547, B - 1000, 6, 46, "#e9c46a")
  },
  {
    iso: "tr",
    pais: "Turquía",
    ciudad: "Estambul",
    motivo: "Mezquita y minaretes",
    sky: "malva",
    ground: "#4f7fa8",
    draw: () =>
      [150, 300, 800, 950]
        .map(
          (x, i) =>
            R(x - 13, B - (i % 3 ? 780 : 660), 26, i % 3 ? 780 : 660, "#e6e0d4") +
            tri(x, B - (i % 3 ? 780 : 660), 34, 110, "#6f7f95") +
            R(x - 20, B - (i % 3 ? 560 : 470), 40, 14, "#cfc7b6")
        )
        .join("") +
      R(330, B - 300, 440, 300, "#e6e0d4") +
      wins(350, B - 270, 400, 120, 8, 1, "#5d6b80", 0.35, 0.8) +
      dome(420, B - 300, 86, "#8fa3bd", 0.8) +
      dome(680, B - 300, 86, "#8fa3bd", 0.8) +
      R(430, B - 420, 240, 124, "#e6e0d4") +
      dome(550, B - 420, 150, "#7d93b0", 0.95) +
      R(546, B - 610, 8, 50, "#d9b44a") +
      P(`M0,${B} H1080 V${B + 60} H0 Z`, "#5f93bf")
  },
  {
    iso: "ua",
    pais: "Ucrania",
    ciudad: "Kiev",
    motivo: "Cúpulas doradas y campanario",
    sky: "dia",
    ground: "#7fae6a",
    draw: () =>
      hill(-80, 1160, 150, "#5c9450", 0.4) +
      R(300, B - 330, 420, 330, "#ffffff") +
      wins(320, B - 290, 380, 150, 5, 1, "#5c7a99", 0.3, 0.85) +
      R(280, B - 350, 460, 26, "#7fb39a") +
      [
        [360, 60],
        [510, 86],
        [660, 60]
      ]
        .map(
          ([x, r]) =>
            R(x - r * 0.6, B - 350 - r * 1.3, r * 1.2, r * 1.3, "#ffffff") +
            onion(x, B - 350 - r * 1.3, r, "#e9b949") +
            R(x - 3, B - 350 - r * 3.6 - 36, 6, 40, "#e9b949")
        )
        .join("") +
      R(800, B - 760, 120, 760, "#ffffff") +
      wins(820, B - 700, 80, 560, 1, 4, "#5c7a99", 0.45, 0.7) +
      [B - 250, B - 500].map((y) => R(790, y, 140, 18, "#7fb39a")).join("") +
      onion(860, B - 760, 56, "#e9b949") +
      R(857, B - 930, 6, 44, "#e9b949")
  }
];
