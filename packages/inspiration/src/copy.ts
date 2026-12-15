/**
 * Control anti-copia: una idea nuestra no puede repetir frases de los vídeos de referencia. Se comparan secuencias de `n` palabras
 * seguidas (sin tildes, mayúsculas ni signos). Sin E/S.
 */
const words = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/#[\p{L}\p{N}_]+/gu, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter(Boolean);

/** Primer trozo de `n` palabras de `text` que también está en alguna fuente; undefined si no copia nada. */
export function copiedPhrase(text: string, sources: string[], n = 6): string | undefined {
  const grams = new Set<string>();
  for (const s of sources) {
    const w = words(s);
    for (let i = 0; i + n <= w.length; i++) grams.add(w.slice(i, i + n).join(" "));
  }
  const w = words(text);
  for (let i = 0; i + n <= w.length; i++) {
    const g = w.slice(i, i + n).join(" ");
    if (grams.has(g)) return g;
  }
  return undefined;
}
