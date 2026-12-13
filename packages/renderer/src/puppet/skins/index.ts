/** Pieles disponibles: «pixel» es el estilo del canal (el «?» del narrador); «gummy», la versión gominola con volumen. */
import type { Skin } from "../skin.js";
import { GUMMY } from "./gummy.js";
import { PIXEL } from "./pixel.js";

export const SKINS = { pixel: PIXEL, gummy: GUMMY } satisfies Record<string, Skin>;
export type SkinName = keyof typeof SKINS;
