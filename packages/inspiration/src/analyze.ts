/**
 * Por qué funcionan los vídeos de unas cuentas de referencia: compara los que rinden muy por encima de lo normal EN SU CUENTA con el resto
 * y dice qué rasgos aparecen más en los primeros. Es estadística descriptiva con pocas publicaciones: son pistas, no leyes. Sin E/S.
 */
import { durationBucket, firstSentence, reaction, traits } from "./features.js";
import type { RefPost } from "./types.js";

/** Un vídeo «despega» si tiene al menos este múltiplo de las vistas medianas de su cuenta. */
export const VIRAL_FACTOR = 2;

export const median = (xs: number[]): number | undefined => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return undefined;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

export interface ScoredPost extends RefPost {
  /** Vistas / vistas medianas de su cuenta. */
  factor?: number;
  viral: boolean;
}

/** Marca cada publicación con su factor frente a su propia cuenta (una cuenta grande no tapa a una pequeña). */
export function scorePosts(posts: RefPost[]): ScoredPost[] {
  const byAcc = new Map<string, number | undefined>();
  for (const acc of new Set(posts.map((p) => p.account)))
    byAcc.set(acc, median(posts.filter((p) => p.account === acc && p.views !== undefined).map((p) => p.views!)));
  return posts.map((p) => {
    const m = byAcc.get(p.account);
    const factor = p.views !== undefined && m ? Math.round((p.views / m) * 10) / 10 : undefined;
    return { ...p, factor, viral: factor !== undefined && factor >= VIRAL_FACTOR };
  });
}

export interface TraitLift {
  trait: string;
  /** Proporción de los que despegan con este rasgo, y del resto. */
  inViral: number;
  inRest: number;
  viralCount: number;
}

/** Rasgos que aparecen bastante más en los que despegan que en el resto (≥ 2 vídeos y ≥ 20 puntos de diferencia). */
export function liftingTraits(scored: ScoredPost[]): TraitLift[] {
  const viral = scored.filter((p) => p.viral);
  const rest = scored.filter((p) => !p.viral && p.factor !== undefined);
  if (viral.length < 2 || !rest.length) return [];
  const share = (group: ScoredPost[], t: string) => group.filter((p) => traits(p).includes(t)).length / group.length;
  const all = new Set(viral.flatMap(traits));
  return [...all]
    .map((t) => ({
      trait: t,
      inViral: share(viral, t),
      inRest: share(rest, t),
      viralCount: viral.filter((p) => traits(p).includes(t)).length
    }))
    .filter((x) => x.viralCount >= 2 && x.inViral - x.inRest >= 0.2)
    .sort((a, b) => b.inViral - b.inRest - (a.inViral - a.inRest))
    .slice(0, 12)
    .map((x) => ({ ...x, inViral: Math.round(x.inViral * 100) / 100, inRest: Math.round(x.inRest * 100) / 100 }));
}

const top = (xs: string[], n: number) => {
  const c = new Map<string, number>();
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
  return [...c.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([value, count]) => ({ value, count }));
};

export interface AccountSummary {
  platform: string;
  account: string;
  posts: number;
  followers?: number;
  medianViews?: number;
  viral: number;
}

export interface ViralReport {
  posts: number;
  accounts: AccountSummary[];
  viral: number;
  /** Rasgos que más distinguen a los que despegan. */
  lifts: TraitLift[];
  /** Duración mediana (s) de los que despegan y del resto. */
  durationViral?: number;
  durationRest?: number;
  /** Los que más despegan: su gancho escrito, duración y reacción dominante. */
  examples: {
    account: string;
    url?: string;
    factor?: number;
    hook: string;
    durationSec?: number;
    reaction?: string;
    views?: number;
  }[];
  hashtags: { value: string; count: number }[];
  /** Lo que la plataforma sugiere buscar junto a estos vídeos (demanda de temas). */
  searches: { value: string; count: number }[];
  /** Sonidos que se repiten entre los que despegan. */
  sounds: { value: string; count: number }[];
}

function accountSummaries(scored: ScoredPost[]): AccountSummary[] {
  return [...new Set(scored.map((p) => `${p.platform}\u0000${p.account}`))].map((k) => {
    const [platform, account] = k.split("\u0000") as [string, string];
    const ps = scored.filter((p) => p.platform === platform && p.account === account);
    return {
      platform,
      account,
      posts: ps.length,
      followers: ps.find((p) => p.followers !== undefined)?.followers,
      medianViews: median(ps.filter((p) => p.views !== undefined).map((p) => p.views!)),
      viral: ps.filter((p) => p.viral).length
    };
  });
}

/** Duración mediana de un grupo. */
const durs = (g: ScoredPost[]) => median(g.filter((p) => p.durationSec !== undefined).map((p) => p.durationSec!));

/** El informe completo de unas publicaciones de referencia. */
export function viralReport(posts: RefPost[]): ViralReport {
  const scored = scorePosts(posts);
  const viral = scored.filter((p) => p.viral).sort((a, b) => (b.factor ?? 0) - (a.factor ?? 0));
  const rest = scored.filter((p) => !p.viral);
  return {
    posts: scored.length,
    accounts: accountSummaries(scored),
    viral: viral.length,
    lifts: liftingTraits(scored),
    durationViral: durs(viral),
    durationRest: durs(rest),
    examples: viral.slice(0, 6).map((p) => ({
      account: p.account,
      url: p.url,
      factor: p.factor,
      hook: firstSentence(p.text),
      durationSec: p.durationSec,
      reaction: reaction(p),
      views: p.views
    })),
    hashtags: top(
      (viral.length ? viral : scored).flatMap((p) => p.hashtags),
      12
    ),
    searches: top(
      scored.flatMap((p) => p.searches),
      12
    ),
    sounds: top(
      viral.filter((p) => p.sound && !p.sound.original).map((p) => p.sound!.title),
      5
    ).filter((s) => s.count >= 2)
  };
}

export { durationBucket };
