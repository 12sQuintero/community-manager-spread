/**
 * Banderas OFICIALES de los países (colección «flag-icons», licencia MIT, proporción 4:3): se leen del paquete instalado, nunca se
 * redibujan a mano. `countryFlag("España")` o `countryFlag("es")` → SVG; undefined si no es un país conocido.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

/** Países por su nombre en español (sin tildes, en minúsculas) → código ISO 3166-1 alfa-2. */
const ISO: Record<string, string> = {
  alemania: "de",
  argentina: "ar",
  austria: "at",
  belgica: "be",
  bolivia: "bo",
  brasil: "br",
  bulgaria: "bg",
  canada: "ca",
  chile: "cl",
  china: "cn",
  chipre: "cy",
  colombia: "co",
  croacia: "hr",
  cuba: "cu",
  dinamarca: "dk",
  ecuador: "ec",
  eslovaquia: "sk",
  eslovenia: "si",
  espana: "es",
  "estados unidos": "us",
  estonia: "ee",
  finlandia: "fi",
  francia: "fr",
  grecia: "gr",
  hungria: "hu",
  india: "in",
  irlanda: "ie",
  italia: "it",
  japon: "jp",
  letonia: "lv",
  lituania: "lt",
  luxemburgo: "lu",
  malta: "mt",
  mexico: "mx",
  noruega: "no",
  "paises bajos": "nl",
  paraguay: "py",
  peru: "pe",
  polonia: "pl",
  portugal: "pt",
  "reino unido": "gb",
  chequia: "cz",
  "republica checa": "cz",
  rumania: "ro",
  rusia: "ru",
  suecia: "se",
  suiza: "ch",
  turquia: "tr",
  ucrania: "ua",
  uruguay: "uy",
  venezuela: "ve"
};

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

/** Código ISO de un país por su nombre en español o por el propio código; undefined si no se conoce. */
export function countryIso(nameOrIso: string): string | undefined {
  const k = fold(nameOrIso);
  if (ISO[k]) return ISO[k];
  return /^[a-z]{2}$/.test(k) && Object.values(ISO).includes(k) ? k : undefined;
}

const cache = new Map<string, string | undefined>();

/** SVG de la bandera oficial (4:3) del país; undefined si no es un país conocido o el paquete no está instalado. */
export function countryFlag(nameOrIso: string): string | undefined {
  const iso = countryIso(nameOrIso);
  if (!iso) return undefined;
  if (!cache.has(iso)) {
    try {
      const root = path.dirname(createRequire(import.meta.url).resolve("flag-icons/package.json"));
      cache.set(iso, readFileSync(path.join(root, "flags", "4x3", `${iso}.svg`), "utf8"));
    } catch {
      cache.set(iso, undefined);
    }
  }
  return cache.get(iso);
}

/** Nombres de país conocidos (en español, sin tildes y en minúsculas) con su código ISO. */
export function countryNames(): [name: string, iso: string][] {
  return Object.entries(ISO);
}
