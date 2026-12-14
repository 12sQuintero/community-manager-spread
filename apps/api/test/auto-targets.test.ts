import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, getSetting, migrate } from "@cms/database";
import { idempotencyKey } from "@cms/domain";
import { buildServer } from "../src/server.js";

/** Destinos del vídeo en Telegram: qué cuentas reciben «Aceptar y publicar». Filas propias con sufijo único, se borran al final. */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };
const ROOT = `/tmp/cms-auto-targets-${Date.now()}`;
const SUF = `${Date.now()}`.slice(-8);
const NOID = "0f8b4c2e-1d3a-4b5c-8d9e-0a1b2c3d4e5f";

describe.skipIf(!DB)("destinos del vídeo (publicar en masa desde Telegram)", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  let app: ReturnType<typeof buildServer>;
  const articles: string[] = [];
  const accounts: string[] = [];
  const req = (method: "GET" | "POST", url: string, payload?: unknown, headers: Record<string, string> = h) =>
    app.inject({ method, url, headers, payload: payload as object });
  const SCRIPT = `¿Sabías que el tranvía de Valencia suma líneas nuevas esta semana ${SUF}? El pleno lo aprobó ayer por mayoría. Las obras empiezan en septiembre y costarán 1,2 millones de euros. Los comercios piden más zonas de carga. ¿Lo usarías cada día?`;
  let n = 0;
  const account = async (platform: string, label: string, enabled = true, fixedId?: string) => {
    const id = (
      await pool.query<{ id: string }>(
        "INSERT INTO social_accounts (id, platform, label, credentials_encrypted, enabled) VALUES (COALESCE($4::uuid, gen_random_uuid()),$1,$2,'\\x00',$3) RETURNING id",
        [platform, `${label}-${SUF}`, enabled, fixedId ?? null]
      )
    ).rows[0]!.id;
    accounts.push(id);
    return id;
  };
  /** Vídeo automático ya renderizado y a la espera de revisión; devuelve su id y el del MP4. */
  const video = async () => {
    const r = await req("POST", "/v1/auto/videos", {
      script: `${SCRIPT} Variante ${++n}.`,
      origin: "telegram",
      chat: "1"
    });
    const id = r.json().id as string;
    articles.push(id);
    await pool.query("UPDATE articles SET status='AWAITING_VIDEO_REVIEW' WHERE id=$1", [id]);
    const vid = (
      await pool.query<{ id: string }>(
        "INSERT INTO media_assets (article_id, kind, path, sha256, duration_ms, validated) VALUES ($1,'video','x','x',1000,true) RETURNING id",
        [id]
      )
    ).rows[0]!.id;
    return { id, vid };
  };
  const mine = (b: { accounts: { id: string }[] }) => b.accounts.filter((a) => accounts.includes(a.id));
  const queuedJobs = async (articleId: string) =>
    (
      await pool.query<{ account_id: string; status: string }>(
        "SELECT j.account_id, j.status FROM publication_jobs j JOIN media_assets m ON m.id=j.media_asset_id WHERE m.article_id=$1",
        [articleId]
      )
    ).rows;
  const outboxFor = async (articleId: string) =>
    (
      await pool.query<{ account_id: string }>(
        `SELECT j.account_id FROM outbox o JOIN publication_jobs j ON j.id = (o.payload->>'jobId')::uuid
         JOIN media_assets m ON m.id=j.media_asset_id WHERE o.queue='publish' AND m.article_id=$1`,
        [articleId]
      )
    ).rows.map((r) => r.account_id);

  beforeAll(async () => {
    await migrate(pool, migrations);
    mkdirSync(ROOT, { recursive: true });
    writeFileSync(path.join(ROOT, ".keep"), "");
    app = buildServer(
      loadConfig({ APP_ENV: "test", API_KEY: "k".repeat(32), DATABASE_URL: "x", REDIS_URL: "y", DATA_ROOT: ROOT }),
      pool
    );
  });
  afterAll(async () => {
    for (const id of articles) {
      await pool.query(
        "DELETE FROM outbox WHERE payload->>'articleId'=$1::text OR (payload->>'jobId')::uuid IN (SELECT j.id FROM publication_jobs j JOIN media_assets m ON m.id=j.media_asset_id WHERE m.article_id=$1::uuid)",
        [id]
      );
      await pool.query(
        "DELETE FROM publication_jobs WHERE media_asset_id IN (SELECT id FROM media_assets WHERE article_id=$1)",
        [id]
      );
      await pool.query("DELETE FROM media_assets WHERE article_id=$1", [id]);
      await pool.query("DELETE FROM system_settings WHERE key = ANY($1)", [
        [`auto:${id}`, `auto_approve_script:${id}`, `auto_targets:${id}`, `article_visuals:${id}`]
      ]);
      await pool.query("DELETE FROM scripts WHERE article_id=$1", [id]);
      await pool.query("DELETE FROM editorial_reviews WHERE article_id=$1", [id]);
      await pool.query("DELETE FROM audit_logs WHERE target=$1", [id]);
      await pool.query("DELETE FROM article_sources WHERE article_id=$1", [id]);
      await pool.query("DELETE FROM articles WHERE id=$1", [id]);
    }
    await pool.query("DELETE FROM publication_jobs WHERE account_id = ANY($1)", [accounts]);
    await pool.query("DELETE FROM social_accounts WHERE id = ANY($1)", [accounts]);
    await app.close();
    await pool.end();
  });

  it("exige la clave, valida los ids y el cuerpo y no inventa vídeos", async () => {
    expect((await req("GET", `/v1/auto/videos/${NOID}/targets`, undefined, {})).statusCode).toBe(401);
    expect((await req("POST", `/v1/auto/videos/${NOID}/targets`, { all: true }, {})).statusCode).toBe(401);
    expect((await req("GET", "/v1/auto/videos/0000/targets")).statusCode).toBe(400);
    expect((await req("POST", "/v1/auto/videos/no-uuid/targets", { all: true })).statusCode).toBe(400);
    expect((await req("GET", `/v1/auto/videos/${NOID}/targets`)).statusCode).toBe(404);
    const { id } = await video();
    for (const body of [
      {},
      { toggle: 0 },
      { toggle: 1 },
      { toggle: "1" },
      { toggle: "zzzzzzzz" },
      { toggle: "aaaaaaaa", all: true },
      { open: false },
      { all: "si" },
      { otro: 1 }
    ])
      expect((await req("POST", `/v1/auto/videos/${id}/targets`, body)).statusCode, JSON.stringify(body)).toBe(400);
    // fuera de rango: 400 y sin tocar nada
    expect((await req("POST", `/v1/auto/videos/${id}/targets`, { toggle: "ffffffff" })).statusCode).toBe(400);
    expect(
      (await req("POST", `/v1/auto/videos/${id}/decision`, { decision: "accept", accounts: ["no-uuid"] })).statusCode
    ).toBe(400);
    expect((await req("POST", `/v1/auto/videos/${id}/decision`, { decision: "accept", accounts: [] })).statusCode).toBe(
      400
    );
    expect((await req("POST", `/v1/auto/videos/${NOID}/decision`, { decision: "accept" })).statusCode).toBe(404);
    expect((await pool.query("SELECT status FROM articles WHERE id=$1", [id])).rows[0].status).toBe(
      "AWAITING_VIDEO_REVIEW"
    );
  });

  it("por defecto van todas las cuentas ACTIVAS ahora, numeradas en orden estable y sin credenciales; conmutar y marcar/desmarcar todas", async () => {
    const a = await account("youtube", "canal-a");
    const b = await account("telegram", "canal-b");
    await account("x", "canal-off", false);
    const { id } = await video();
    const g = (await req("GET", `/v1/auto/videos/${id}/targets`)).json();
    expect(g.total).toBe(g.accounts.length);
    expect(g.selected).toBe(g.total);
    expect(g.accounts.map((x: { n: number }) => x.n)).toEqual(g.accounts.map((_: unknown, i: number) => i + 1));
    expect(mine(g).map((x) => x.id)).toEqual(
      [a, b].sort((x, y) => (mine(g).findIndex((m) => m.id === x) < mine(g).findIndex((m) => m.id === y) ? -1 : 1))
    );
    expect(mine(g)).toHaveLength(2); // la inactiva no sale
    expect(JSON.stringify(g)).not.toMatch(/credential|secret|token/i);
    expect(g.accounts[0]).toEqual({
      n: 1,
      key: expect.stringMatching(/^[0-9a-f]{8}$/),
      id: expect.any(String),
      platform: expect.any(String),
      label: expect.any(String),
      selected: true
    });
    // orden estable: (platform, label)
    const keys = g.accounts.map((x: { platform: string; label: string }) => `${x.platform}\u0000${x.label}`);
    expect([...keys].sort((p, q) => (p < q ? -1 : p > q ? 1 : 0))).toEqual(keys);
    // conmutar una
    const nA = g.accounts.find((x: { id: string }) => x.id === a).key as string;
    const t1 = (await req("POST", `/v1/auto/videos/${id}/targets`, { toggle: nA })).json();
    expect(t1.selected).toBe(g.total - 1);
    expect(t1.accounts.find((x: { id: string }) => x.id === a).selected).toBe(false);
    expect((await req("GET", `/v1/auto/videos/${id}/targets`)).json().selected).toBe(g.total - 1);
    expect((await req("POST", `/v1/auto/videos/${id}/targets`, { toggle: nA })).json().selected).toBe(g.total);
    // ninguna / todas
    expect((await req("POST", `/v1/auto/videos/${id}/targets`, { all: false })).json().selected).toBe(0);
    expect((await req("POST", `/v1/auto/videos/${id}/targets`, { all: true })).json().selected).toBe(g.total);
    // la selección guarda ids, no posiciones: una cuenta nueva nace marcada y no mueve las elecciones anteriores
    await req("POST", `/v1/auto/videos/${id}/targets`, { all: false });
    const c = await account("youtube", "canal-0-nuevo");
    const after = (await req("GET", `/v1/auto/videos/${id}/targets`)).json();
    expect(after.accounts.find((x: { id: string }) => x.id === c).selected).toBe(true);
    expect(after.accounts.find((x: { id: string }) => x.id === a).selected).toBe(false);
  });

  it("al aceptar sin campos nuevos: publica en TODAS las activas ahora (también la activada DESPUÉS del render) y una segunda aceptación no duplica", async () => {
    const a = await account("youtube", "pub-a");
    const b = await account("telegram", "pub-b");
    const { id, vid } = await video();
    // el render solo creó envíos para las cuentas que ya había entonces
    for (const [acc, plat] of [
      [a, "youtube"],
      [b, "telegram"]
    ] as const)
      await pool.query("INSERT INTO publication_jobs (media_asset_id, account_id, idempotency_key) VALUES ($1,$2,$3)", [
        vid,
        acc,
        idempotencyKey(vid, plat, acc)
      ]);
    const late = await account("telegram", "pub-tarde"); // activada después del render: sin envío
    expect((await queuedJobs(id)).map((j) => j.account_id)).not.toContain(late);
    const r = await req("POST", `/v1/auto/videos/${id}/decision`, { decision: "accept" });
    expect(r.statusCode).toBe(200);
    const body = r.json();
    expect(body).toMatchObject({ ok: true, decision: "accept" });
    expect(body.targets).toContainEqual({ platform: "telegram", label: `pub-tarde-${SUF}` });
    expect(body.targets).toContainEqual({ platform: "youtube", label: `pub-a-${SUF}` });
    expect(body.skipped.filter((x: { label: string }) => x.label.endsWith(SUF))).toEqual([]);
    expect(body.notes.filter((x: { label: string }) => x.label.endsWith(SUF))).toEqual([]);
    expect((await pool.query("SELECT status FROM articles WHERE id=$1", [id])).rows[0].status).toBe("RENDERED");
    const q = await outboxFor(id);
    for (const acc of [a, b, late]) expect(q.filter((x) => x === acc)).toHaveLength(1);
    const jobs = await queuedJobs(id);
    expect(jobs.filter((j) => j.account_id === late)).toHaveLength(1);
    // segunda aceptación (doble toque): 409 y nada nuevo
    const before = (await outboxFor(id)).length;
    expect((await req("POST", `/v1/auto/videos/${id}/decision`, { decision: "accept" })).statusCode).toBe(409);
    expect((await outboxFor(id)).length).toBe(before);
    expect((await queuedJobs(id)).length).toBe(jobs.length);
    const aud = (await pool.query("SELECT detail FROM audit_logs WHERE target=$1 AND action='auto.publish_mass'", [id]))
      .rows;
    expect(aud).toHaveLength(1);
    expect(aud[0].detail.accounts).toBeGreaterThanOrEqual(3);
    expect(aud[0].detail.skipped).toBe(0); // ninguna omitida
    expect(JSON.stringify(aud[0].detail)).not.toMatch(/credential|token/i);
  });

  it("una cuenta deseleccionada no recibe nada y su envío PENDING se cancela; la selección se limpia al decidir", async () => {
    const a = await account("youtube", "sel-a");
    const b = await account("telegram", "sel-b");
    const { id, vid } = await video();
    for (const [acc, plat] of [
      [a, "youtube"],
      [b, "telegram"]
    ] as const)
      await pool.query("INSERT INTO publication_jobs (media_asset_id, account_id, idempotency_key) VALUES ($1,$2,$3)", [
        vid,
        acc,
        idempotencyKey(vid, plat, acc)
      ]);
    const c = await account("telegram", "sel-c-tarde");
    const g = (await req("GET", `/v1/auto/videos/${id}/targets`)).json();
    // deja marcadas solo a y c
    await req("POST", `/v1/auto/videos/${id}/targets`, { all: false });
    for (const acc of [a, c])
      await req("POST", `/v1/auto/videos/${id}/targets`, {
        toggle: g.accounts.find((x: { id: string }) => x.id === acc).key
      });
    const r = await req("POST", `/v1/auto/videos/${id}/decision`, { decision: "accept" });
    expect(r.statusCode).toBe(200);
    expect(r.json().targets).toEqual(
      expect.arrayContaining([
        { platform: "youtube", label: `sel-a-${SUF}` },
        { platform: "telegram", label: `sel-c-tarde-${SUF}` }
      ])
    );
    expect(r.json().targets).toHaveLength(2);
    const q = await outboxFor(id);
    expect(q.sort()).toEqual([a, c].sort());
    const jobs = await queuedJobs(id);
    expect(jobs.find((j) => j.account_id === b)?.status).toBe("CANCELLED"); // no se publica y no queda PENDING huérfano
    // lo único PENDING son los envíos encolados (a y c): ninguno huérfano
    expect(
      jobs
        .filter((j) => j.status === "PENDING")
        .map((j) => j.account_id)
        .sort()
    ).toEqual([a, c].sort());
    expect(await getSetting(pool, `auto_targets:${id}`)).toBeUndefined();
  });

  it("`accounts` explícito (lista de ids o «all»), con TikTok avisado en `skipped`; ids desconocidos se ignoran", async () => {
    const a = await account("youtube", "exp-a");
    const t = await account("tiktok", "exp-tt");
    await account("telegram", "exp-b");
    const v1 = await video();
    const r = await req("POST", `/v1/auto/videos/${v1.id}/decision`, { decision: "accept", accounts: [a, t, NOID] });
    expect(r.statusCode).toBe(200);
    expect(r.json().targets).toHaveLength(2);
    // TikTok SÍ se publica (en privado): va en `notes`, no en `skipped` (que son las cuentas a las que no se envía)
    expect(r.json().skipped.some((s: { platform: string }) => s.platform === "tiktok")).toBe(false);
    const tt = r.json().notes.find((s: { platform: string }) => s.platform === "tiktok");
    expect(tt).toMatchObject({ label: `exp-tt-${SUF}`, reason: "tiktok_private_only" });
    expect(tt.message).toMatch(/privado/);
    expect(r.json().skipped.some((s: { reason: string }) => s.reason === "account_unavailable")).toBe(true);
    expect((await outboxFor(v1.id)).sort()).toEqual([a, t].sort());
    const v2 = await video();
    const all = await req("POST", `/v1/auto/videos/${v2.id}/decision`, { decision: "accept", accounts: "all" });
    expect(all.statusCode).toBe(200);
    expect(all.json().targets.length).toBeGreaterThanOrEqual(3);
  });

  it("dos toques casi simultáneos (ejecuciones distintas de n8n) no pierden ninguno: la selección se cambia bajo bloqueo", async () => {
    const ids = [
      await account("youtube", "car-a"),
      await account("youtube", "car-b"),
      await account("youtube", "car-c")
    ];
    const { id } = await video();
    for (let round = 0; round < 5; round++) {
      await req("POST", `/v1/auto/videos/${id}/targets`, { all: true });
      const keys = ids.map((x) => x.slice(0, 8));
      await Promise.all(keys.map((k) => req("POST", `/v1/auto/videos/${id}/targets`, { toggle: k })));
      const g = (await req("GET", `/v1/auto/videos/${id}/targets`)).json();
      expect(
        mine(g).filter((x) => ids.includes(x.id) && (x as { selected?: boolean }).selected),
        `ronda ${round}`
      ).toHaveLength(0);
    }
  });

  it("el toque identifica la cuenta por un id estable (no por posición) y un prefijo ambiguo da 409", async () => {
    const a = await account("youtube", "est-a");
    const { id } = await video();
    const g = (await req("GET", `/v1/auto/videos/${id}/targets`)).json();
    const ka = g.accounts.find((x: { id: string }) => x.id === a);
    expect(ka.key).toBe(a.slice(0, 8));
    // se activa otra cuenta que se ordena ANTES (la posición de «a» se desplaza), pero su key sigue valiendo
    const first = await account("facebook", "est-0-antes");
    const g2 = (await req("GET", `/v1/auto/videos/${id}/targets`)).json();
    expect(g2.accounts.find((x: { id: string }) => x.id === a).n).toBeGreaterThan(ka.n);
    const t = (await req("POST", `/v1/auto/videos/${id}/targets`, { toggle: ka.key })).json();
    expect(t.accounts.find((x: { id: string }) => x.id === a).selected).toBe(false);
    expect(t.accounts.find((x: { id: string }) => x.id === first).selected).toBe(true);
    // prefijo ambiguo
    await account("youtube", "amb-1", true, `deadbeef-0000-4000-8000-${SUF}0001`);
    await account("youtube", "amb-2", true, `deadbeef-0000-4000-8000-${SUF}0002`);
    const amb = await req("POST", `/v1/auto/videos/${id}/targets`, { toggle: "deadbeef" });
    expect(amb.statusCode).toBe(409);
    expect(amb.json().error).toBe("ambiguous_target");
    expect(
      (await req("POST", `/v1/auto/videos/${id}/targets`, { toggle: `deadbeef-0000-4000-8000-${SUF}0001` })).statusCode
    ).toBe(200);
  });

  it("una cuenta que aparece DESPUÉS de abrir el selector no entra en «seleccionadas» (y el contador coincide), pero sí en «todas»", async () => {
    const a = await account("youtube", "of-a");
    const v1 = await video();
    const opened = (await req("POST", `/v1/auto/videos/${v1.id}/targets`, { open: true })).json();
    expect(mine(opened).map((x) => x.id)).toContain(a);
    const late = await account("telegram", "of-tarde");
    const g = (await req("GET", `/v1/auto/videos/${v1.id}/targets`)).json();
    expect(g.accounts.some((x: { id: string }) => x.id === late)).toBe(false); // no se ofrece
    expect(g.total).toBe(opened.total);
    const r = await req("POST", `/v1/auto/videos/${v1.id}/decision`, { decision: "accept" });
    expect(r.statusCode).toBe(200);
    expect(r.json().targets).toHaveLength(g.selected); // (k) = lo que se publica
    expect(r.json().targets).not.toContainEqual({ platform: "telegram", label: `of-tarde-${SUF}` });
    expect(await outboxFor(v1.id)).not.toContain(late);
    // con «todas» sí entra
    const v2 = await video();
    await req("POST", `/v1/auto/videos/${v2.id}/targets`, { open: true });
    const late2 = await account("telegram", "of-tarde2");
    const all = await req("POST", `/v1/auto/videos/${v2.id}/decision`, { decision: "accept", accounts: "all" });
    expect(all.json().targets).toContainEqual({ platform: "telegram", label: `of-tarde2-${SUF}` });
    expect(await outboxFor(v2.id)).toContain(late2);
    // reabrir el selector sí la ofrece
    const v3 = await video();
    await req("POST", `/v1/auto/videos/${v3.id}/targets`, { open: true });
    const late3 = await account("telegram", "of-tarde3");
    expect(
      mine((await req("POST", `/v1/auto/videos/${v3.id}/targets`, { open: true })).json()).map((x) => x.id)
    ).toContain(late3);
  });

  it("sin cuentas activas (o ninguna elegida) devuelve 409 con mensaje y el vídeo sigue pendiente de revisión", async () => {
    const x = await account("youtube", "solo-x");
    const { id } = await video();
    // «ninguna» elegida
    await req("POST", `/v1/auto/videos/${id}/targets`, { all: false });
    const none = await req("POST", `/v1/auto/videos/${id}/decision`, { decision: "accept" });
    expect(none.statusCode).toBe(409);
    expect(none.json().error).toBe("no_accounts_selected");
    expect((await pool.query("SELECT status FROM articles WHERE id=$1", [id])).rows[0].status).toBe(
      "AWAITING_VIDEO_REVIEW"
    );
    // ninguna cuenta activa en toda la instalación: se desactivan un momento (en una transacción de prueba no se puede: la API usa su pool)
    const was = (await pool.query<{ id: string }>("SELECT id FROM social_accounts WHERE enabled")).rows.map(
      (r) => r.id
    );
    await pool.query("UPDATE social_accounts SET enabled=false WHERE id = ANY($1)", [was]);
    try {
      const r = await req("POST", `/v1/auto/videos/${id}/decision`, { decision: "accept", accounts: "all" });
      expect(r.statusCode).toBe(409);
      expect(r.json()).toMatchObject({ error: "no_active_accounts" });
      expect(r.json().message).toMatch(/cuenta activa/);
      expect((await req("GET", `/v1/auto/videos/${id}/targets`)).json()).toMatchObject({
        total: 0,
        selected: 0,
        accounts: []
      });
    } finally {
      await pool.query("UPDATE social_accounts SET enabled=true WHERE id = ANY($1)", [was]);
    }
    expect(x).toBeTruthy();
  });

  it("/pending trae el nº de cuentas activas (targets) y el tamaño del MP4 (bytes) para el bot", async () => {
    const { id } = await video();
    mkdirSync(path.join(ROOT, "renders"), { recursive: true });
    writeFileSync(path.join(ROOT, "renders", `${id}.mp4`), "x".repeat(2048));
    const item = (await req("GET", "/v1/auto/pending")).json().items.find((x: { id: string }) => x.id === id);
    expect(item.bytes).toBe(2048);
    const total = (await req("GET", `/v1/auto/videos/${id}/targets`)).json().total;
    expect(item.targets).toBe(total);
  });
});
