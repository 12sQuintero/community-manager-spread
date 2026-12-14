/**
 * MINI MONEDAS: cuando la voz nombra una moneda mientras se ve el gráfico de un valor («558 centavos de dólar», «cotiza a 41
 * dólares»), saltan unas monedas pequeñas con su símbolo desde la cifra del precio y caen girando. Es la versión en pequeño de la
 * escena «money» (billetes y moneda grande) para no tapar el gráfico. Solo decora: no añade ningún dato.
 */
import type { N } from "../native.js";
import type { Pal } from "../design.js";
import { mixHex } from "../native/composition/paint.js";
import { currencyMention } from "../native/domain/context-mention.js";
import { r3, tw } from "./kit.js";

/** Símbolo de lo que se dice: céntimos y centavos con «¢»; si no, el de la moneda nombrada. */
export function coinSymbol(text: string): string | undefined {
  const t = text.normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (/\b(centavos?|centimos?)\b/i.test(t)) return "¢";
  return currencyMention(text);
}

/** Trayectorias fijas (el mismo vídeo sale siempre igual): desplazamiento final en x, altura del salto y retraso. */
const PATHS = [
  [-230, 260, 0],
  [-120, 330, 0.06],
  [0, 360, 0.12],
  [120, 320, 0.04],
  [230, 250, 0.1],
  [-60, 290, 0.18],
  [70, 280, 0.22]
] as const;
const R_COIN = 26;
const FLIGHT = 1.5;

/** Monedas que saltan desde (`cx`, `cy`) en `at` s y caen girando; desaparecen antes de `until`. */
export function coinBurst(
  from: { cx: number; cy: number },
  symbol: string,
  span: { at: number; until: number },
  pal: Pal
): N[] {
  const { cx, cy } = from;
  const { at, until } = span;
  const edge = mixHex(pal.a, "#000000", 0.35);
  const end = Math.min(at + FLIGHT, until - 0.1);
  if (end - at < 0.6) return [];
  return PATHS.map(([dx, up, delay], k) => {
    const t0 = r3(at + delay),
      d = r3(end - t0);
    const coin: N = {
      k: "group",
      x: cx - R_COIN,
      y: cy - R_COIN,
      w: R_COIN * 2,
      h: R_COIN * 2,
      ox: 0.5,
      oy: 0.5,
      kids: [
        { k: "rect", x: 0, y: 0, w: R_COIN * 2, h: R_COIN * 2, st: { fill: pal.a, bw: 4, bc: edge, radp: 50 } },
        {
          k: "text",
          x: R_COIN,
          y: R_COIN,
          w: 0,
          st: { text: symbol, fs: R_COIN * 1.1, fw: 900, lh: 1, color: edge, ha: "center", va: "middle" }
        }
      ]
    };
    tw(coin, "op", 0, 1, t0, 0.08);
    // salto: sube rápido y cae más despacio (como lanzada), con el desplazamiento lateral a ritmo constante
    tw(coin, "y", 0, -up, t0, d * 0.4, "power2.out");
    tw(coin, "y", -up, 90, t0 + d * 0.4, d * 0.6, "power2.in");
    tw(coin, "x", 0, dx, t0, d);
    // gira sobre su canto (se estrecha y vuelve) dos veces
    for (const [f, to] of [
      [0, 0.1],
      [0.25, 1],
      [0.5, 0.1],
      [0.75, 1]
    ] as const)
      tw(coin, "sx", undefined, to, t0 + d * f, d * 0.25, "sine.inOut");
    tw(coin, "op", 1, 0, t0 + d - 0.25 - (k % 3) * 0.05, 0.25);
    return coin;
  });
}
