/**
 * Arreglo AUTOMÁTICO del plan por actos antes de validarlo: un modelo local suele fallar en detalles (7 hashtags, ids con
 * acentos, un acto de más, tiempos que no cuadran). Rechazar el plan entero por eso obliga a repetir la llamada más cara;
 * aquí se corrige con reglas fijas y solo se vuelve a preguntar si falta algo esencial.
 */
type Obj = Record<string, unknown>;
const MAX_ACTS = 6;
const MAX_SECONDS = 40;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number) => {
  if (v == null) return "";
  return (typeof v === "string" ? v.trim() : String(v)).slice(0, max);
};
const num = (v: unknown) => (typeof v === "number" ? v : Number.parseFloat(String(v)));
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);

/** Identificador JavaScript en minúsculas y sin acentos («La Rata» → «larata»). */
export function jsId(v: unknown): string {
  const words = str(v, 60)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  const id = words.map((w, i) => (i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1))).join("");
  if (!id) return ""; // sin nombre: el actor se descarta
  const out = (/^[a-z]/.test(id) ? id : `obj${id}`).slice(0, 31);
  // nombres que ya usa la plantilla (o JavaScript): redeclararlos rompería el mundo con un SyntaxError
  return RESERVED.has(out) ? `${out}Obj` : out;
}
const RESERVED = new Set([
  "scene",
  "camera",
  "renderer",
  "ctx",
  "sun",
  "W",
  "H",
  "THREE",
  "clamp",
  "lerp",
  "ease",
  "seg",
  "voxel",
  "mascot3d",
  "text2d",
  "drawScene",
  "window",
  "document",
  "obj",
  "let",
  "const",
  "var",
  "function",
  "class",
  "new",
  "this",
  "return"
]);

/** Une los dos actos seguidos más cortos hasta que quedan `MAX_ACTS`. */
function mergeActs(acts: Obj[]): Obj[] {
  const a = [...acts];
  while (a.length > MAX_ACTS) {
    let best = 0;
    for (let i = 1; i < a.length - 1; i++)
      if (num(a[i + 1]!.to) - num(a[i]!.from) < num(a[best + 1]!.to) - num(a[best]!.from)) best = i;
    const [x, y] = [a[best]!, a[best + 1]!];
    a.splice(best, 2, {
      title: `${str(x.title, 38)} / ${str(y.title, 38)}`,
      from: x.from,
      to: y.to,
      action: `${str(x.action, 340)} Después: ${str(y.action, 340)}`,
      camera: str(x.camera, 240)
    });
  }
  return a;
}

/** Actos ordenados y contiguos desde 0; la duración es el final del último; si pasa de 40 s, todo se escala. */
function retime(p: Obj, acts: Obj[]) {
  const sorted = [...acts].sort((x, y) => num(x.from) - num(y.from));
  let at = 0;
  const fixed = sorted.map((a) => {
    const len = num(a.to) - num(a.from);
    const from = at;
    at = from + (Number.isFinite(len) && len > 0.5 ? len : 3);
    return { ...a, from, to: at };
  });
  const k = at > MAX_SECONDS ? MAX_SECONDS / at : 1;
  const r = (v: number) => Math.round(v * k * 100) / 100;
  const end = r(at);
  const timed = (items: Obj[]) =>
    items
      .filter((x) => Number.isFinite(num(x.t)) && num(x.t) >= 0)
      .map((x): Obj & { t: number } => ({ ...x, t: r(num(x.t)) }))
      .filter((x) => x.t < end);
  return {
    acts: fixed.map((a) => ({ ...a, from: r(a.from), to: r(a.to) })),
    duration: end,
    lines: timed(list(p.lines)),
    sfx: timed(list(p.sfx))
  };
}

/** Plan corregido con reglas fijas (no inventa contenido: recorta, limpia, une y recoloca). */
export function normalizePlan(raw: unknown): unknown {
  if (!isObj(raw)) return raw;
  const acts = mergeActs(
    list(raw.acts).map((a) => ({
      title: str(a.title, 80),
      from: num(a.from),
      to: num(a.to),
      action: str(a.action, 700),
      camera: str(a.camera, 240)
    }))
  );
  const t = retime(raw, acts);
  const seen = new Set<string>();
  return {
    title: str(raw.title, 90),
    duration: t.duration,
    actors: list(raw.actors)
      .map((a) => ({ id: jsId(a.id ?? a.name), desc: str(a.desc ?? a.description, 400) }))
      .filter((a) => a.id && !seen.has(a.id) && seen.add(a.id))
      .slice(0, 12),
    acts: t.acts,
    lines: t.lines
      .map((l) => ({ t: l.t, who: str(l.who, 20) || "narrador", text: str(l.text, 220) }))
      .filter((l) => l.text)
      .slice(0, 24),
    sfx: t.sfx
      .map((s) => ({ t: s.t, k: str(s.k, 10).toLowerCase() }))
      .filter((s) => ["whoosh", "pop", "hit"].includes(s.k))
      .slice(0, 12),
    description: str(raw.description, 300),
    hashtags: (Array.isArray(raw.hashtags) ? raw.hashtags : [])
      .map((h) => str(h, 40).replace(/^#+/, ""))
      .filter(Boolean)
      .slice(0, 5)
  };
}
