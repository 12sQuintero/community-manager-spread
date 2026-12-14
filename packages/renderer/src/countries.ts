/**
 * Ilustraciones propias de país: una ciudad por país con su bandera oficial (assets/countries/<iso>.jpg, ordenadas por código ISO; el
 * índice `index.json` dice país, ciudad y qué se dibuja). Las genera scripts/countries/build.cjs. Aquí se resuelve qué países nombra un
 * texto y dónde está su ilustración; quien las usa de fondo es el worker (cuando la voz nombra el país).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { countryNames } from "./flags.js";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../assets/countries");

export interface CountryArt {
  iso: string;
  pais: string;
  ciudad: string;
  motivo: string;
}

let index: CountryArt[] | undefined;

/** Catálogo de ilustraciones (ordenado por código ISO); vacío si faltan los ficheros. */
export function countryArtIndex(): CountryArt[] {
  if (!index) {
    try {
      index = JSON.parse(readFileSync(path.join(DIR, "index.json"), "utf8")) as CountryArt[];
    } catch {
      index = [];
    }
  }
  return index;
}

/** Ruta de la ilustración de un país por su código ISO; undefined si no hay. */
export function countryArtPath(iso: string): string | undefined {
  if (!countryArtIndex().some((c) => c.iso === iso)) return undefined;
  const file = path.join(DIR, `${iso}.jpg`);
  return existsSync(file) ? file : undefined;
}

/** Otras formas habituales de nombrar un país (sin tildes y en minúsculas). */
const ALIASES: [string, string][] = [
  ["ee. uu.", "us"],
  ["ee.uu.", "us"],
  ["eeuu", "us"],
  ["holanda", "nl"],
  ["gran bretana", "gb"]
];

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
const LETTER = /[a-z0-9]/;

export interface CountryMention {
  iso: string;
  /** El nombre tal como aparece en el texto (sirve para saber cuándo lo dice la voz). */
  mention: string;
  /** Posición de la primera mención. */
  pos: number;
}

/** Primera posición de `name` en `folded` como palabra completa («india» no casa dentro de «indiana»); -1 si no está. */
function wordIndex(folded: string, name: string): number {
  for (let at = folded.indexOf(name); at >= 0; at = folded.indexOf(name, at + 1)) {
    const before = folded[at - 1] ?? " ",
      after = folded[at + name.length] ?? " ";
    if (!LETTER.test(before) && !LETTER.test(after)) return at;
  }
  return -1;
}

/**
 * Países CON ilustración que nombra un texto, por orden de primera mención (uno por país). Solo nombres de país: ni gentilicios ni
 * monedas. El texto se compara sin tildes; la mención devuelta es la literal.
 */
export function mentionedCountries(text: string): CountryMention[] {
  const nfc = text.normalize("NFC");
  const folded = fold(nfc);
  // el plegado conserva la longitud solo si cada letra acentuada era un único carácter: si no, no se puede recuperar la mención literal
  const sameLength = folded.length === nfc.length;
  const have = new Set(countryArtIndex().map((c) => c.iso));
  const first = new Map<string, CountryMention>();
  for (const [name, iso] of [...countryNames(), ...ALIASES]) {
    if (!have.has(iso)) continue;
    const pos = wordIndex(folded, name);
    if (pos < 0) continue;
    const prev = first.get(iso);
    if (!prev || pos < prev.pos)
      first.set(iso, { iso, pos, mention: sameLength ? nfc.slice(pos, pos + name.length) : name });
  }
  return [...first.values()].sort((a, b) => a.pos - b.pos);
}
