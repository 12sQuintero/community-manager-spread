/**
 * Destinos de un vídeo automático (Telegram): a qué cuentas conectadas se envía al aceptarlo.
 *
 *   GET  /v1/auto/videos/:id/targets  → todas las cuentas ACTIVAS ahora, numeradas 1..N (platform, label) y cuáles están marcadas
 *   POST /v1/auto/videos/:id/targets  → {toggle: n} conmuta una cuenta; {all: true|false} marca o desmarca todas
 *
 * La selección vive en `system_settings` (`auto_targets:<id>`) y guarda las cuentas DESMARCADAS por id (no por posición): así es estable si la
 * lista cambia y una cuenta conectada después del render nace marcada. Al decidir el vídeo se borra.
 * `acceptVideo` publica en las marcadas (o en `accounts` explícito) con `decideVideo`: en UNA transacción pasa el vídeo de
 * AWAITING_VIDEO_REVIEW a RENDERED, crea el envío de las cuentas nuevas (idempotente), encola solo las elegidas y CANCELA el resto de envíos
 * PENDING (los de cuentas deseleccionadas). Una segunda aceptación ya no encuentra el estado y devuelve 409: no duplica nada.
 */
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { decideVideo, getSetting, setSetting } from "@cms/database";
import type { AutoMeta } from "./auto.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const selKey = (id: string) => `auto_targets:${id}`;

interface Account {
  id: string;
  platform: string;
  label: string;
}

/** Cuentas activas AHORA en orden estable. Nunca se leen credenciales. */
export async function activeAccounts(pool: Pool): Promise<Account[]> {
  return (
    await pool.query<Account>(
      "SELECT id, platform, label FROM social_accounts WHERE enabled ORDER BY platform, label, id"
    )
  ).rows;
}

const getOff = async (pool: Pool, id: string): Promise<Set<string>> =>
  new Set((await getSetting<{ off?: string[] }>(pool, selKey(id)))?.off ?? []);

/** Vista de destinos: `n` es la posición (1..N) en la lista actual; `selected` cuenta las marcadas. */
async function view(pool: Pool, id: string) {
  const accs = await activeAccounts(pool);
  const off = await getOff(pool, id);
  const accounts = accs.map((a, i) => ({
    n: i + 1,
    id: a.id,
    platform: a.platform,
    label: a.label,
    selected: !off.has(a.id)
  }));
  return { accounts, selected: accounts.filter((a) => a.selected).length, total: accounts.length };
}

/** Nº de cuentas activas (para el botón «Publicar en todas (N)»). */
export async function countActive(pool: Pool): Promise<number> {
  return (await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM social_accounts WHERE enabled")).rows[0]!.n;
}

const TargetsBody = z
  .object({ toggle: z.number().int().min(1).max(1000).optional(), all: z.boolean().optional() })
  .strict()
  .refine((b) => (b.toggle === undefined) !== (b.all === undefined), "toggle o all");

export const AcceptBody = z.union([z.literal("all"), z.array(z.string().regex(UUID_RE)).min(1).max(200)]);

const TIKTOK_NOTE =
  "TikTok: por esta vía se publica en privado (solo tú) y sin comentarios; para otra visibilidad usa el panel.";

export function registerAutoTargets(app: FastifyInstance, pool: Pool): void {
  const meta = (id: string) => getSetting<AutoMeta>(pool, `auto:${id}`);

  app.get<{ Params: { id: string } }>("/v1/auto/videos/:id/targets", async (req, reply) => {
    const id = req.params.id;
    if (!UUID_RE.test(id)) return reply.code(400).send({ error: "invalid_id" });
    if (!(await meta(id))) return reply.code(404).send({ error: "not_found" });
    return view(pool, id);
  });

  app.post<{ Params: { id: string }; Body: unknown }>("/v1/auto/videos/:id/targets", async (req, reply) => {
    const id = req.params.id;
    if (!UUID_RE.test(id)) return reply.code(400).send({ error: "invalid_id" });
    const b = TargetsBody.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "invalid_body" });
    if (!(await meta(id))) return reply.code(404).send({ error: "not_found" });
    const st = (await pool.query<{ status: string }>("SELECT status FROM articles WHERE id=$1", [id])).rows[0]?.status;
    if (st !== "AWAITING_VIDEO_REVIEW") return reply.code(409).send({ error: "not_awaiting_video_review" });
    const cur = await view(pool, id);
    const off = await getOff(pool, id);
    if (b.data.all !== undefined) {
      off.clear();
      if (!b.data.all) for (const a of cur.accounts) off.add(a.id);
    } else {
      const a = cur.accounts.find((x) => x.n === b.data.toggle);
      if (!a) return reply.code(400).send({ error: "invalid_target", total: cur.total });
      if (off.has(a.id)) off.delete(a.id);
      else off.add(a.id);
    }
    await setSetting(pool, selKey(id), { off: [...off], at: new Date().toISOString() });
    return view(pool, id);
  });
}

type Reply = { code: number; body: Record<string, unknown> };

/**
 * «Aceptar y publicar» desde Telegram. `accounts`: «all», una lista de ids, o `undefined` = la selección guardada (por defecto, todas).
 */
export async function acceptVideo(pool: Pool, id: string, by: string, accounts: unknown): Promise<Reply> {
  const parsed = accounts === undefined ? undefined : AcceptBody.safeParse(accounts);
  if (parsed && !parsed.success) return { code: 400, body: { error: "invalid_accounts" } };
  const active = await activeAccounts(pool);
  if (!active.length)
    return {
      code: 409,
      body: {
        error: "no_active_accounts",
        message: "No hay ninguna cuenta activa donde publicar: conecta o activa una en el panel."
      }
    };
  const skipped: { platform: string; label: string; reason: string; message: string }[] = [];
  let chosen: Account[];
  if (parsed?.success && Array.isArray(parsed.data)) {
    const want = new Set(parsed.data);
    chosen = active.filter((a) => want.has(a.id));
    const known = new Set(active.map((a) => a.id));
    const unknown = [...want].filter((x) => !known.has(x)).length;
    if (unknown)
      skipped.push({
        platform: "-",
        label: `${unknown} cuenta(s)`,
        reason: "account_unavailable",
        message: "Cuentas desconocidas o desactivadas: se han ignorado."
      });
  } else if (parsed?.success) chosen = active;
  else {
    const off = await getOff(pool, id);
    chosen = active.filter((a) => !off.has(a.id));
  }
  if (!chosen.length)
    return {
      code: 409,
      body: { error: "no_accounts_selected", message: "No hay ninguna cuenta seleccionada para publicar." }
    };
  const ok = await decideVideo(
    pool,
    id,
    "approve",
    by,
    chosen.map((a) => a.id)
  );
  if (!ok) return { code: 409, body: { error: "not_awaiting_video_review" } };
  await pool.query("DELETE FROM system_settings WHERE key=$1", [selKey(id)]);
  for (const a of chosen.filter((x) => x.platform === "tiktok"))
    skipped.push({ platform: a.platform, label: a.label, reason: "tiktok_private_only", message: TIKTOK_NOTE });
  await pool.query("INSERT INTO audit_logs (actor, action, target, detail) VALUES ($1,'auto.publish_mass',$2,$3)", [
    by,
    id,
    JSON.stringify({ accounts: chosen.length, active: active.length, skipped: skipped.length })
  ]);
  return {
    code: 200,
    body: {
      ok: true,
      decision: "accept",
      targets: chosen.map((a) => ({ platform: a.platform, label: a.label })),
      skipped
    }
  };
}
