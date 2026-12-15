import { describe, expect, it } from "vitest";
import {
  checkRefUrl,
  collectRefs,
  copiedPhrase,
  fallbackRecipe,
  firstSentence,
  hookTypes,
  postsFromGalleryDl,
  reaction,
  reportSummary,
  scorePosts,
  viralReport,
  type RefPost
} from "../src/index.js";

/** Entrada de gallery-dl (-J) con la forma de TikTok, con datos inventados (nunca datos reales de terceros en el repo). */
const tiktok = (
  id: string,
  o: { desc: string; views: number; dur: number; date?: string; saves?: number; shares?: number; sound?: string }
) => [
  3,
  `https://cdn.example/${id}.mp4`,
  {
    category: "tiktok",
    id,
    desc: o.desc,
    date: o.date ?? "2026-12-12 13:00:00",
    duration: o.dur,
    author: { uniqueId: "cuenta_ejemplo" },
    authorStats: { followerCount: 50000 },
    stats: {
      playCount: o.views,
      diggCount: Math.round(o.views / 20),
      commentCount: 10,
      shareCount: o.shares ?? 5,
      collectCount: String(o.saves ?? 5)
    },
    music: {
      title: o.sound ?? "original sound - cuenta_ejemplo",
      authorName: o.sound ? "otro" : "cuenta_ejemplo",
      original: false
    },
    diversificationLabels: ["Finance"],
    suggestedWords: ["ahorro", "inflación"],
    video: { cover: `https://cdn.example/${id}.jpg` }
  }
];

const posts = (): RefPost[] =>
  postsFromGalleryDl([
    [6, "https://www.tiktok.com/@cuenta_ejemplo/posts", { category: "tiktok", subcategory: "user" }],
    [2, { category: "tiktok", id: "1", desc: "¿Por qué sube todo? #ahorro", author: { uniqueId: "cuenta_ejemplo" } }],
    tiktok("1", {
      desc: "¿Por qué sube todo? Te lo explico en 40 segundos #ahorro",
      views: 90000,
      dur: 40,
      saves: 2000,
      sound: "Ritmo de moda"
    }),
    tiktok("2", {
      desc: "¿Cuánto pierde tu dinero al año? Hagamos la cuenta #inflacion",
      views: 70000,
      dur: 45,
      saves: 1500,
      sound: "Ritmo de moda"
    }),
    tiktok("3", {
      desc: "Hoy hablamos de la bolsa y de varias cosas que pasaron esta semana en los mercados",
      views: 9000,
      dur: 120
    }),
    tiktok("4", { desc: "Repaso de la semana en los mercados con todo lo importante para ti", views: 11000, dur: 110 }),
    tiktok("5", {
      desc: "Una noticia económica más de las que salen cada día en los periódicos",
      views: 10000,
      dur: 95
    }),
    [3, "https://cdn.example/avatar.jpg", { category: "tiktok", id: "avatar", author: {} }]
  ]).posts;

describe("datos públicos de gallery-dl → publicaciones", () => {
  it("una por publicación (directorio y archivo se juntan), sin la foto de perfil, con métricas, sonido y temas", () => {
    const p = posts();
    expect(p.map((x) => x.id)).toEqual(["1", "2", "3", "4", "5"]);
    const first = p[0]!;
    expect(first).toMatchObject({
      account: "cuenta_ejemplo",
      durationSec: 40,
      views: 90000,
      saves: 2000,
      followers: 50000
    });
    expect(first.url).toBe("https://www.tiktok.com/@cuenta_ejemplo/video/1");
    expect(first.sound).toEqual({ title: "Ritmo de moda", original: false });
    expect(p[2]!.sound!.original).toBe(true); // «original sound - <la cuenta>» es propio aunque la plataforma diga lo contrario
    expect(first.hashtags).toEqual(["ahorro"]);
    expect(first.date).toBe("2026-12-12T13:00:00Z");
    expect(first.searches).toEqual(["ahorro", "inflación"]);
  });
  it("los errores de gallery-dl se devuelven aparte", () => {
    expect(postsFromGalleryDl([[-1, { error: "AuthRequired", message: "login required" }]]).errors).toEqual([
      "login required"
    ]);
  });
});

describe("por qué despegan", () => {
  it("el gancho escrito es la primera frase sin hashtags; sus tipos", () => {
    expect(firstSentence("¿Por qué sube todo? Te lo explico #ahorro")).toBe("¿Por qué sube todo?");
    expect(hookTypes("¿Por qué sube todo?")).toEqual(expect.arrayContaining(["pregunta", "cómo / por qué"]));
    expect(hookTypes("3 errores que te cuestan dinero")).toEqual(expect.arrayContaining(["cifra", "lista"]));
    expect(hookTypes("Hoy toca bolsa")).toEqual(["afirmación"]);
  });
  it("cada vídeo se mide contra SU cuenta; los que doblan la mediana despegan", () => {
    const s = scorePosts(posts());
    expect(s.filter((x) => x.viral).map((x) => x.id)).toEqual(["1", "2"]);
    expect(s[0]!.factor).toBe(8.2); // 90.000 / 11.000
  });
  it("la reacción dominante pondera guardar y compartir por encima del «me gusta»", () => {
    expect(reaction(posts()[0]!)).toBe("guardar (le sirve)");
  });
  it("el informe dice qué distingue a los que despegan: pregunta, 30-60 s, se guardan, sonido de tendencia", () => {
    const r = viralReport(posts());
    expect(r.viral).toBe(2);
    expect(r.durationViral).toBe(42.5);
    expect(r.durationRest).toBe(110);
    const traits = r.lifts.map((l) => l.trait);
    expect(traits).toEqual(
      expect.arrayContaining([
        "gancho: pregunta",
        "duración: 30-60 s",
        "reacción: guardar (le sirve)",
        "sonido: de otros (tendencia o biblioteca)"
      ])
    );
    expect(r.sounds).toEqual([{ value: "Ritmo de moda", count: 2 }]);
    expect(r.examples[0]).toMatchObject({ factor: 8.2, hook: "¿Por qué sube todo?" });
    const text = reportSummary(r);
    expect(text).toContain("Despegan (≥ 2 veces las vistas medianas de su cuenta): 2.");
    expect(text).toContain("gancho: pregunta: 100 % → 0 %");
  });
  it("sin modelo, una receta mínima con los datos: duración y tipo de gancho", () => {
    const f = fallbackRecipe(viralReport(posts()));
    expect(f.receta.duracion_s).toBe(43);
    expect(f.receta.gancho).toContain("pregunta");
    expect(f.ideas).toEqual([]);
  });
});

describe("control anti-copia y enlaces", () => {
  it("detecta 6 palabras seguidas de una referencia (sin tildes ni signos); lo propio pasa", () => {
    const src = ["¿Por qué sube todo? Te lo explico en 40 segundos #ahorro"];
    expect(copiedPhrase("Hoy: por que sube todo, te lo explico ya", src)).toBe("por que sube todo te lo");
    expect(copiedPhrase("¿Tu sueldo rinde menos cada año? Vamos a medirlo", src)).toBeUndefined();
  });
  it("solo https y webs de vídeo admitidas", () => {
    expect(checkRefUrl("https://www.tiktok.com/@x")).toEqual({ url: "https://www.tiktok.com/@x" });
    expect(checkRefUrl("http://www.tiktok.com/@x")).toEqual({ error: "solo https: www.tiktok.com" });
    expect("error" in checkRefUrl("https://intranet.local/x")).toBe(true);
    expect("error" in checkRefUrl("https://tiktok.com.evil.example/x")).toBe(true);
  });
  it("gallery-dl se llama sin configuración ni cookies, solo para leer datos, con un tope; los fallos son avisos", async () => {
    let args: string[] = [];
    const ok = await collectRefs("https://www.tiktok.com/@cuenta_ejemplo", {
      limit: 5,
      run: async (_b, a) => ((args = a), JSON.stringify([tiktok("9", { desc: "Hola", views: 10, dur: 20 })]))
    });
    expect(args).toEqual([
      "--config-ignore",
      "-J",
      "--post-range",
      "1-5",
      "--sleep-request",
      "0.5",
      "https://www.tiktok.com/@cuenta_ejemplo"
    ]);
    expect(ok.posts).toHaveLength(1);
    const login = await collectRefs("https://www.instagram.com/x/", {
      run: async () => JSON.stringify([[-1, { message: "login required" }]])
    });
    expect(login).toEqual({ posts: [], warning: "www.instagram.com: pide iniciar sesión: no se usa" });
    const missing = await collectRefs("https://www.tiktok.com/@x", {
      run: async () => Promise.reject(Object.assign(new Error("spawn"), { code: "ENOENT" }))
    });
    expect(missing.warning).toBe("www.tiktok.com: gallery-dl no está instalado");
  });
});
