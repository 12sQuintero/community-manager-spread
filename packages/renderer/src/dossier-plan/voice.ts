/**
 * EL DIRECTOR SIGUE A LA VOZ. Cada escena del dossier entra cuando la narración habla de lo suyo, no por un orden fijo: el gráfico de
 * un valor cuando se le nombra (o se dice una fecha suya), la reacción a un hecho cuando se nombra el hecho o su índice, el balance
 * cuando se cuenta su noticia y la comparativa cuando una frase nombra dos valores. Lo que la voz no nombra no desplaza a lo que sí:
 * un tramo largo sin dueño enseña una parte aún no vista o, si no queda ninguna, la frase literal. El veredicto solo cierra si queda
 * sitio al final. Antes las escenas iban por pesos (gancho → reacción → valores → comparativa → balance) y el gráfico de un valor
 * podía verse mientras la voz hablaba de otro.
 */
import { fold } from "@cms/domain/text";
import type { DossierIn, DossierSceneOpts, DossierTickerIn, Part, Scene } from "./types.js";
import { r3 } from "./kit.js";
import { spokenDates } from "./dates.js";
import { phraseScene } from "./closing.js";
import { tickerScene, zoomTicker } from "./ticker.js";
import { contextFor, contextScene, type ContextScene } from "./context.js";
import { dateMention } from "../native/domain/date-mention.js";

type Phrase = { start: number; end: number; text: string };
type Seg = { owner?: string; a: number; b: number; text: string; scene?: ContextScene };
/** Tramo que enseña una escena de contexto (calendario, fuente, iconos de lo dicho…). */
const CONTEXT = "voz:contexto";

/** Una escena necesita al menos esto; un tramo sin dueño, esto para merecer escena propia. */
const MIN = 2.5;
const CARD = 3;
/** El gancho dura como mucho esto aunque su frase siga. */
const HOOK_MAX = 6.5;

/** ¿El texto nombra este valor (por su nombre o su símbolo)? */
export function names(t: Pick<DossierTickerIn, "name" | "ticker">, text: string): boolean {
  const s = text.toLowerCase();
  // nombre, símbolo, nombre sin paréntesis («IPC (México)» → «IPC») y lo que va entre paréntesis («México»)
  const forms = [
    t.name,
    t.ticker,
    ...[t.name, t.ticker].flatMap((x) => [
      x.replace(/\s*\(.*?\)/g, ""),
      ...[...x.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]!)
    ])
  ];
  return forms.some((x) => x && x.length >= 3 && s.includes(x.trim().toLowerCase()));
}

/** Palabras con contenido (≥ 5 letras, sin tildes) de un texto. */
const keywords = (s: string) => new Set(fold(s).match(/[a-zñ]{5,}/g) ?? []);
/** ¿Comparten al menos dos palabras con contenido? (la frase habla de eso) */
const shares = (subject: string, said: string) => {
  const k = keywords(said);
  return [...keywords(subject)].filter((w) => k.has(w)).length >= 2;
};
const closes = (text: string) => /[.!?…]\s*$/.test(text.trim());

const bare = (t: DossierTickerIn) => ({
  name: t.name.replace(/\s*\(.*?\)/g, ""),
  ticker: t.ticker.replace(/\s*\(.*?\)/g, "")
});
const inParens = (t: DossierTickerIn) =>
  [...`${t.name} ${t.ticker}`.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]!.toLowerCase());

/** De qué parte habla una frase (undefined: de ninguna). `has`: partes que existen en este dossier. */
function ownerOf(p: Phrase, d: DossierIn, has: (name: string) => boolean): string | undefined {
  // lo que va entre paréntesis solo identifica si es de un único valor («Trigo (Chicago)» y «Maíz (Chicago)» comparten «Chicago»)
  const shared = (t: DossierTickerIn) =>
    inParens(t).some((x) => d.tickers.some((u) => u !== t && inParens(u).includes(x)));
  const named = d.tickers.filter((t) => has(`ticker:${t.ticker}`) && names(shared(t) ? bare(t) : t, p.text));
  if (named.length >= 2 && has("compare")) return "compare";
  if (named.length) return `ticker:${named[0]!.ticker}`;
  const c = d.comparison;
  if (has("events") && c && (names(c, p.text) || c.rows.some((r) => shares(r.label, p.text)))) return "events";
  if (has("balance") && d.balance.some((x) => x.kind === "news" && shares(x.text, p.text))) return "balance";
  return undefined;
}

/** Dueño de cada frase: el gancho al principio, lo que nombra, o lo anterior si la oración sigue abierta o dice una fecha de su gráfico. */
function owners(ph: Phrase[], d: DossierIn, parts: Part[]): (string | undefined)[] {
  const has = (name: string) => parts.some((p) => p.name === name);
  const firstStop = ph.find((p) => closes(p.text))?.end ?? 0;
  const hookEnd = has("hook") ? Math.min(HOOK_MAX, Math.max(3, firstStop)) : 0;
  let prev: string | undefined;
  let open = false;
  return ph.map((p) => {
    const tick = d.tickers.find((t) => `ticker:${t.ticker}` === prev);
    const keeps = open || (!!tick && spokenDates(tick, [p]).length > 0);
    const own = p.start < hookEnd - 0.5 ? "hook" : (ownerOf(p, d, has) ?? (keeps ? prev : undefined));
    prev = own;
    open = !closes(p.text);
    return own;
  });
}

/**
 * La FECHA de un hecho se ve en su calendario: la frase que abre la reacción a un hecho diciendo su fecha («El 30 de noviembre, día
 * de la reunión…») queda libre para el calendario si la reacción sigue en la frase siguiente (así no se pierde su escena).
 */
function dated(own: (string | undefined)[], ph: Phrase[], ref: string): (string | undefined)[] {
  return own.map((x, k) =>
    x === "events" && own[k - 1] !== "events" && own[k + 1] === "events" && dateMention(ph[k]!.text, ref)
      ? undefined
      : x
  );
}

/** Tramos seguidos con el mismo dueño; el primero empieza en 0 y el último acaba con el vídeo. */
function runs(ph: Phrase[], own: (string | undefined)[], duration: number): Seg[] {
  const out: Seg[] = [];
  ph.forEach((p, k) => {
    const last = out.at(-1);
    if (last && last.owner === own[k]) last.text = `${last.text} ${p.text}`;
    else out.push({ owner: own[k], a: out.length ? p.start : 0, b: duration, text: p.text });
  });
  out.forEach((s, k) => (s.b = out[k + 1]?.a ?? duration));
  return out;
}

/** Une cada tramo demasiado corto (o sin dueño y breve) al anterior; el primero, al siguiente. */
function absorb(segs: Seg[], short: (s: Seg) => boolean): Seg[] {
  const out: Seg[] = [];
  for (const s of segs) {
    const last = out.at(-1);
    if (last && (short(s) || last.owner === s.owner)) last.b = s.b;
    else out.push({ ...s });
  }
  if (out.length > 1 && short(out[0]!)) {
    out[1]!.a = out[0]!.a;
    out.shift();
  }
  return out;
}

/** Frases enteras del tramo, hasta ≈ 150 caracteres (para la tarjeta de frase). */
function quote(text: string): string {
  let acc = "";
  for (const s of text.match(/[^.!?…]+[.!?…]*/g) ?? [text]) {
    const next = `${acc} ${s}`.replace(/\s+/g, " ").trim();
    if (acc && next.length > 150) break;
    acc = next;
  }
  return acc;
}

/** Los tramos sin dueño: una parte del cuerpo que la voz no nombra (por orden) o, si no queda, la frase literal; el último, el cierre. */
function fillGaps(segs: Seg[], parts: Part[], o: { duration: number; spoken: number; ref: string }) {
  const { duration, spoken, ref } = o;
  const used = new Set(segs.map((s) => s.owner));
  const spare = parts.filter((p) => /^(events|ticker:|compare$)/.test(p.name) && !used.has(p.name)).map((p) => p.name);
  const lastSeg = segs.at(-1)!;
  for (const s of segs) {
    if (s.owner) continue;
    s.scene = contextFor(s.text, ref);
    // lo que la voz dice al final también tiene su escena (el icono de «esto es información»): el veredicto va después, en su hueco
    if (s.scene) s.owner = CONTEXT;
    else if (s === lastSeg) s.owner = "verdict";
    else s.owner = spare.shift() ?? "voz:frase";
  }
  // si la voz acaba nombrando algo y tras su última palabra (`spoken`) aún queda sitio, el veredicto cierra en ese hueco
  const from = Math.max(spoken + 0.2, lastSeg.a + MIN);
  if (lastSeg.owner !== "verdict" && duration - from >= MIN)
    segs.push({ owner: "verdict", a: from, b: duration, text: "" });
  segs.forEach((s, k) => (s.b = segs[k + 1]?.a ?? duration));
  // un cierre largo sin balance visto: balance y, después, veredicto
  const end = segs.at(-1)!;
  if (
    end.owner === "verdict" &&
    end.b - end.a >= 2 * CARD &&
    !used.has("balance") &&
    parts.some((p) => p.name === "balance")
  ) {
    const mid = r3((end.a + end.b) / 2);
    segs.splice(segs.length - 1, 1, { ...end, owner: "balance", b: mid }, { ...end, a: mid });
  }
}

const mk = (name: string, build: (a: number, b: number) => Scene): Part => ({ name, weight: 1, build });

/**
 * Escenas y duraciones siguiendo a la voz; undefined si no hay frases o ninguna nombra nada del dossier (entonces reparte por pesos).
 */
export function voiceDirect(
  parts: Part[],
  d: DossierIn,
  o: DossierSceneOpts
): { parts: Part[]; spans: number[] } | undefined {
  const ph = [...(o.phrases ?? [])].filter((p) => p.start < o.duration).sort((x, y) => x.start - y.start);
  // rankings y velas tienen su propio orden (no se anclan a un nombre)
  if (!ph.length || parts.some((p) => /^(ranking|up|down|candles)/.test(p.name))) return undefined;
  const ref = d.tickers[0]?.dates.at(-1) ?? new Date().toISOString().slice(0, 10);
  const own = dated(owners(ph, d, parts), ph, ref);
  if (!own.some((x) => x && x !== "hook")) return undefined;
  const segs = absorb(runs(ph, own, o.duration), (s) => !s.owner && s.b - s.a < CARD);
  fillGaps(segs, parts, {
    duration: o.duration,
    spoken: o.spokenEnd ?? Math.max(...ph.map((p) => p.end)),
    ref
  });
  const final = absorb(segs, (s) => s.b - s.a < MIN);
  const max = o.maxScene ?? 9.5;
  const seen = new Set<string>();
  const out: { part: Part; span: number }[] = [];
  let cards = 0;
  const total = final.filter((s) => s.owner === "voz:frase").length;
  for (const s of final) {
    const span = s.b - s.a;
    if (s.owner === CONTEXT && s.scene) {
      const { scene } = s;
      out.push({ part: mk(CONTEXT, (a, b) => contextScene(o, a, b, scene)), span });
      continue;
    }
    if (s.owner === "voz:frase") {
      const idx = ++cards;
      out.push({ part: mk("voz:frase", (a, b) => phraseScene(o, a, b, quote(s.text), idx, total)), span });
      continue;
    }
    const base = parts.find((p) => p.name === s.owner)!;
    const part = seen.has(base.name) ? mk(`${base.name}:sigue`, base.build) : base;
    seen.add(base.name);
    const tick = d.tickers.find((t) => `ticker:${t.ticker}` === base.name);
    const zoom = tick && span > max ? zoomTicker(tick) : undefined;
    if (!zoom) out.push({ part, span });
    else
      out.push(
        { part, span: span / 2 },
        { part: mk(`${base.name}:zoom`, (a, b) => tickerScene(zoom, 0, o, a, b)), span: span / 2 }
      );
  }
  return { parts: out.map((x) => x.part), spans: out.map((x) => r3(x.span)) };
}
