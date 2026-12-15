/** Lo que devuelve gallery-dl (`-J`, sin descargar) → publicaciones normalizadas. Sin E/S. */
import type { RefPost } from "./types.js";

type Kw = Record<string, unknown>;

/** Número ≥ 0 de un valor (las plataformas a veces mandan los contadores como texto). */
const toNum = (v: unknown): number => {
  if (typeof v === "number") return v;
  if (typeof v === "string") return Number(v.replace(/[^\d.]/g, ""));
  return NaN;
};
const num = (...vals: unknown[]): number | undefined => {
  for (const v of vals) {
    const n = toNum(v);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return undefined;
};
const str = (...vals: unknown[]): string => {
  for (const v of vals) if (typeof v === "string" && v.trim()) return v.replace(/\s+/g, " ").trim();
  return "";
};
const obj = (v: unknown): Kw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Kw) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** «2026-12-14 15:15:10» (gallery-dl, UTC) → ISO. */
function isoDate(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/.exec(v);
  return m ? `${m[1]}T${m[2]}Z` : undefined;
}

const HASHTAG = /#([\p{L}\p{N}_]{2,40})/gu;

function hashtags(text: string, kw: Kw): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(HASHTAG)) out.add(m[1]!.toLowerCase());
  for (const c of list(kw.challenges)) {
    const t = str(obj(c).title);
    if (t) out.add(t.toLowerCase());
  }
  for (const t of list(kw.hashtags)) if (typeof t === "string") out.add(t.replace(/^#/, "").toLowerCase());
  return [...out];
}

/** Métricas con los nombres de cada plataforma (TikTok: stats; otras: *_count). */
function metrics(kw: Kw) {
  const s = { ...obj(kw.statsV2), ...obj(kw.stats) };
  return {
    views: num(s.playCount, kw.view_count, kw.play_count, kw.views),
    likes: num(s.diggCount, kw.like_count, kw.likes, kw.favorite_count, kw.score),
    comments: num(s.commentCount, kw.comment_count, kw.num_comments, kw.reply_count),
    shares: num(s.shareCount, kw.share_count, kw.repost_count, kw.reblog_count),
    saves: num(s.collectCount, kw.save_count, kw.bookmark_count)
  };
}

function account(kw: Kw): string {
  const a = obj(kw.author);
  const u = obj(kw.user);
  return str(a.uniqueId, a.handle, u.username, u.name, kw.username, kw.author, kw.uploader, kw.owner_username);
}

function postUrl(platform: string, acc: string, id: string, kw: Kw): string | undefined {
  if (platform === "tiktok" && acc && id) return `https://www.tiktok.com/@${acc}/video/${id}`;
  const u = str(kw.post_url, kw.permalink, kw.webpage_url);
  return u.startsWith("https://") ? u : undefined;
}

/** Una entrada de gallery-dl (palabras clave de un archivo o de un directorio) → publicación, o undefined si no es una publicación. */
export function postFromKeywords(kw: Kw): RefPost | undefined {
  const platform = str(kw.category);
  const id = str(String(kw.id ?? kw.post_id ?? ""));
  if (!platform || !id) return undefined;
  const v = obj(kw.video);
  const text = str(kw.desc, kw.description, kw.content, kw.text, kw.title, kw.caption);
  const acc = account(kw);
  const music = obj(kw.music);
  // el sonido es propio si la plataforma lo marca así o si es el «sonido original» de la misma cuenta
  const soundTitle = str(music.title);
  const ownSound =
    music.original === true ||
    (!!acc &&
      (str(music.authorName).toLowerCase() === acc.toLowerCase() ||
        /^(original sound|sonido original)\b/i.test(soundTitle)));
  const followers = num(obj(kw.authorStats).followerCount, obj(kw.authorStatsV2).followerCount, kw.followers);
  return {
    platform,
    account: acc,
    id,
    url: postUrl(platform, acc, id, kw),
    text,
    hashtags: hashtags(text, kw),
    date: isoDate(kw.date),
    durationSec: num(kw.duration, v.duration),
    ...metrics(kw),
    followers,
    sound: soundTitle ? { title: soundTitle, original: ownSound } : undefined,
    topics: list(kw.diversificationLabels).filter((x): x is string => typeof x === "string"),
    searches: list(kw.suggestedWords)
      .filter((x): x is string => typeof x === "string")
      .slice(0, 10),
    cover: str(v.cover, v.originCover, kw.thumbnail) || undefined
  };
}

/**
 * Salida de `gallery-dl -J` → publicaciones únicas (una plataforma repite cada publicación como directorio y como archivo).
 * Devuelve también los errores que avisó gallery-dl (p. ej. «hace falta iniciar sesión»).
 */
export function postsFromGalleryDl(entries: unknown): { posts: RefPost[]; errors: string[] } {
  const posts = new Map<string, RefPost>();
  const errors: string[] = [];
  for (const e of list(entries)) {
    const row = list(e);
    const kw = obj(row.at(-1));
    if (row[0] === -1) {
      errors.push(str(kw.message, kw.error) || "error de extracción");
      continue;
    }
    const p = postFromKeywords(kw);
    // sin cuenta o sin nada que analizar (p. ej. la foto de perfil): fuera
    if (!p || !p.account || (!p.text && p.views === undefined)) continue;
    const key = `${p.platform}:${p.id}`;
    const prev = posts.get(key);
    // la entrada más completa gana (la de archivo trae duración y miniatura)
    if (!prev || JSON.stringify(p).length > JSON.stringify(prev).length) posts.set(key, p);
  }
  return { posts: [...posts.values()], errors };
}
