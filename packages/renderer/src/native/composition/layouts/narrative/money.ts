import { R } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { anim } from "../../../../motion.js";
import { alpha, mixHex } from "../../paint.js";
import type { SceneLayout } from "../context.js";

/**
 * Escena «money»: la moneda de la que habla la voz. Una moneda grande con su símbolo, que gira sobre sí misma (se estrecha y
 * vuelve, el truco del canto), y billetes con el mismo símbolo que caen detrás, girando, en bucle escalonado.
 */
export const sceneMoney: SceneLayout = (x) => {
  const { pal, W, H, S, sc, c } = x;
  const symbol = sc.money ?? "$";
  const bill = pal.good,
    dark = mixHex(pal.good, "#000000", 0.55);
  // billetes: posiciones y ritmos fijos (el mismo vídeo sale siempre igual)
  const bw = S * 0.2,
    bh = bw * 0.48;
  for (let k = 0; k < 9; k++) {
    const bx = W * (0.08 + ((k * 0.37) % 0.84)),
      dur = 2.2 + (k % 4) * 0.35,
      delay = (k * 0.41) % dur;
    const note: N = {
      k: "group",
      x: bx - bw / 2,
      y: -bh * 1.5,
      w: bw,
      h: bh,
      ox: 0.5,
      oy: 0.5,
      kids: [
        { k: "rect", x: 0, y: 0, w: bw, h: bh, st: { fill: bill, bw: 4, bc: dark, radp: 8 } },
        {
          k: "rect",
          x: bw * 0.36,
          y: bh * 0.14,
          w: bw * 0.28,
          h: bh * 0.72,
          st: { fill: alpha(dark, "55"), radp: 50 }
        },
        {
          k: "text",
          x: bw / 2,
          y: bh / 2,
          w: 0,
          st: { text: symbol, fs: R(bh * 0.5), fw: 900, lh: 1, color: dark, ha: "center", va: "middle" }
        }
      ]
    };
    const rep = Math.max(0, Math.ceil((c.d - delay) / dur) - 1);
    anim(note, { opacity: 0 }, { opacity: 0, duration: 0 }, 0);
    anim(
      note,
      { y: 0, opacity: 0.85 },
      { y: H + bh * 3, opacity: 0.85, duration: dur, ease: "none", repeat: rep },
      c.at(delay)
    );
    anim(
      note,
      { rotation: k % 2 ? -25 : 20 },
      { rotation: k % 2 ? 30 : -35, duration: dur, ease: "sine.inOut", repeat: rep },
      c.at(delay)
    );
    c.add(note);
  }
  coinNode(x, symbol);
};

/** La moneda grande, delante: entra con un golpe y gira sobre su eje (se estrecha hasta el canto y vuelve). */
function coinNode(x: Parameters<SceneLayout>[0], symbol: string) {
  const { pal, mood, W, H, S, c } = x;
  // la moneda, delante
  const r = S * 0.2,
    cx = W / 2,
    cy = H * 0.44;
  const coin = c.add({
    k: "group",
    x: cx - r,
    y: cy - r,
    w: r * 2,
    h: r * 2,
    ox: 0.5,
    oy: 0.5,
    kids: [
      {
        k: "rect",
        x: 0,
        y: 0,
        w: r * 2,
        h: r * 2,
        st: { fill: pal.a, bw: 10, bc: mixHex(pal.a, "#000000", 0.35), radp: 50 }
      },
      {
        k: "rect",
        x: r * 0.22,
        y: r * 0.22,
        w: r * 1.56,
        h: r * 1.56,
        st: { fill: "#00000000", bw: 5, bc: alpha("#ffffff", "88"), radp: 50 }
      },
      {
        k: "text",
        x: r,
        y: r,
        w: 0,
        st: {
          text: symbol,
          fs: R(r * (symbol.length > 1 ? 0.8 : 1.2)),
          fw: 900,
          lh: 1,
          color: pal.bg0,
          ha: "center",
          va: "middle"
        }
      }
    ]
  });
  c.from(coin, { scale: 0.2, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.45), ease: mood.pop }, 0.1);
  // giro sobre su eje: se estrecha hasta el canto y vuelve
  anim(
    coin,
    undefined,
    {
      scaleX: 0.08,
      duration: 0.45,
      ease: "sine.inOut",
      yoyo: true,
      repeat: Math.max(1, Math.floor((c.d - 1) / 0.45 / 2) * 2 - 1)
    },
    c.at(0.9)
  );
}
