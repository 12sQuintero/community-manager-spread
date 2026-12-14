/** Escenas de las ilustraciones de país (ver scenes.cjs). */
const { B, R, P, C, tri, dome, arch, wins, block, hill, mountain } = require("./kit.cjs");

module.exports = [
  {
    iso: "ec",
    pais: "Ecuador",
    ciudad: "Quito",
    motivo: "Basílica del Voto Nacional",
    sky: "dia",
    ground: "#8d8f7a",
    draw: () =>
      hill(-60, 520, 330, "#4f8a5b", 0.45) +
      hill(560, 1160, 380, "#447a50", 0.6) +
      mountain(880, 420, 620, "#8a93b8", "#ffffff") +
      R(400, B - 430, 300, 430, "#9aa0a8") +
      arch(550, B, 96, 210, "#4a4f57") +
      C(550, B - 320, 44, "#cfe3f5") +
      [400, 610]
        .map(
          (x) =>
            R(x, B - 700, 90, 700, "#8a9099") +
            wins(x + 16, B - 660, 58, 420, 1, 5, "#4a4f57", 0.5, 0.6) +
            tri(x + 45, B - 700, 100, 260, "#6f757e")
        )
        .join("") +
      tri(550, B - 430, 120, 130, "#7d838c")
  },
  {
    iso: "pe",
    pais: "Perú",
    ciudad: "Lima",
    motivo: "Catedral de Lima",
    sky: "dia",
    ground: "#c9b08a",
    draw: () =>
      R(300, B - 420, 500, 420, "#e9d9a8") +
      arch(550, B, 120, 250, "#6b4f3a") +
      [400, 700].map((x) => arch(x, B, 70, 170, "#6b4f3a")).join("") +
      R(430, B - 520, 240, 110, "#e9d9a8") +
      tri(550, B - 520, 260, 70, "#d6c38c") +
      C(550, B - 340, 36, "#8fb8de") +
      [230, 710]
        .map(
          (x) =>
            R(x, B - 640, 140, 640, "#f0e2b6") +
            wins(x + 20, B - 600, 100, 380, 2, 4, "#6b4f3a", 0.45, 0.6) +
            R(x - 10, B - 660, 160, 26, "#d6c38c") +
            R(x + 26, B - 760, 88, 104, "#f0e2b6") +
            arch(x + 70, B - 660, 40, 80, "#6b4f3a") +
            dome(x + 70, B - 760, 50, "#8a9a5b", 1.3)
        )
        .join("") +
      [110, 970]
        .map(
          (x) =>
            R(x - 7, B - 260, 14, 260, "#7a5a3a") +
            Array.from({ length: 6 }, (_, i) =>
              P(
                `M${x},${B - 260} q${Math.cos((i * Math.PI) / 5) * 120},${-Math.sin((i * Math.PI) / 5) * 100 - 10} ${Math.cos((i * Math.PI) / 5) * 150},${-Math.sin((i * Math.PI) / 5) * 50 + 40}`,
                "none",
                `stroke="#2f7d4f" stroke-width="14" stroke-linecap="round"`
              )
            ).join("")
        )
        .join("")
  },
  {
    iso: "py",
    pais: "Paraguay",
    ciudad: "Asunción",
    motivo: "Palacio de los López",
    sky: "tarde",
    ground: "#7fa86a",
    draw: () =>
      R(150, B - 300, 780, 300, "#fbf6ea") +
      [0, 1]
        .map((r) =>
          Array.from({ length: 13 }, (_, i) => arch(196 + i * 57.5, B - 20 - r * 140, 36, 106, "#b9c4d0")).join("")
        )
        .join("") +
      R(130, B - 322, 820, 30, "#e9e1cf") +
      R(150, B - 380, 150, 70, "#fbf6ea") +
      R(780, B - 380, 150, 70, "#fbf6ea") +
      R(450, B - 560, 180, 250, "#fbf6ea") +
      arch(540, B - 322, 70, 170, "#b9c4d0") +
      R(436, B - 580, 208, 26, "#e9e1cf") +
      R(486, B - 700, 108, 124, "#fbf6ea") +
      tri(540, B - 700, 130, 110, "#c8553d") +
      R(537, B - 870, 6, 70, "#8a8f98") +
      [70, 1010].map((x) => R(x - 7, B - 240, 14, 240, "#6b4a2b") + C(x, B - 290, 86, "#3f7d58")).join("")
  },
  {
    iso: "uy",
    pais: "Uruguay",
    ciudad: "Montevideo",
    motivo: "Palacio Salvo",
    sky: "alba",
    ground: "#9aa5b1",
    draw: () =>
      block(80, 170, 330, "#d8c9b0", "#7a6a55", 4, 7) +
      block(830, 180, 380, "#d8c9b0", "#7a6a55", 4, 8) +
      R(320, B - 520, 440, 520, "#cdbfa8") +
      wins(340, B - 500, 400, 460, 8, 9, "#6b5d4a", 0.45, 0.55) +
      R(440, B - 900, 200, 400, "#d9ccb6") +
      wins(456, B - 880, 168, 340, 4, 7, "#6b5d4a", 0.45, 0.55) +
      [440, 640].map((x) => R(x - 22, B - 960, 44, 80, "#cdbfa8") + dome(x, B - 960, 26, "#8a7f6c", 1.6)).join("") +
      R(476, B - 1010, 128, 116, "#d9ccb6") +
      dome(540, B - 1010, 70, "#8a7f6c", 1.25) +
      R(536, B - 1150, 8, 60, "#8a7f6c")
  },
  {
    iso: "ve",
    pais: "Venezuela",
    ciudad: "Caracas",
    motivo: "Torres de Parque Central y el Ávila",
    sky: "alba",
    ground: "#c98b5a",
    draw: () =>
      P(`M-40,${B} Q240,${B - 760} 540,${B - 520} T1120,${B - 600} V${B} Z`, "#2f7d5b") +
      P(`M-40,${B} Q300,${B - 440} 640,${B - 300} T1120,${B - 340} V${B} Z`, "#256b4c") +
      block(70, 150, 300, "#3d4f7a", "#ffe9a8", 3, 6) +
      block(250, 130, 220, "#4a5d8c", "#ffe9a8", 3, 4) +
      block(860, 160, 330, "#3d4f7a", "#ffe9a8", 3, 6) +
      [470, 650]
        .map(
          (x) =>
            R(x, B - 820, 140, 820, "#3f7fb5") +
            wins(x + 10, B - 800, 120, 780, 4, 22, "#bfe3fb", 0.6, 0.5) +
            R(x + 20, B - 850, 100, 34, "#2f6594") +
            R(x + 66, B - 930, 8, 84, "#2f6594")
        )
        .join("")
  }
];
