/**
 * Destinos de un vídeo automático (Telegram): a qué cuentas conectadas se envía al aceptarlo.
 *
 *   GET  /v1/auto/videos/:id/targets  → todas las cuentas ACTIVAS ahora, numeradas 1..N (platform, label) y cuáles están marcadas
 *   POST /v1/auto/videos/:id/targets  → exactamente uno de {open:true} (fija las cuentas OFRECIDAS), {toggle:<prefijo del id>} o {all:bool}, bajo bloqueo
 *
 * La selección vive en `system_settings` (`auto_targets:<id>`): cuentas DESMARCADAS por id y, tras `open`, las OFRECIDAS. «Seleccionadas» publica
 * en marcadas ∩ ofrecidas; `accounts:"all"` en todas las activas ahora. Al decidir el vídeo se borra.
 * `acceptVideo` publica en las marcadas (o en `accounts` explícito) con `decideVideo`: en UNA transacción pasa el vídeo de
 * AWAITING_VIDEO_REVIEW a RENDERED, crea el envío de las cuentas nuevas (idempotente), encola solo las elegidas y CANCELA el resto de envíos
 * PENDING (los de cuentas deseleccionadas). Una segunda aceptación ya no encuentra el estado y devuelve 409: no duplica nada.
 */
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { decideVideo, getSetting, withTx } from "@cms/database";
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

interface Sel {
  /** Cuentas desmarcadas (por id). */
  off: string[];
  /** Cuentas que la persona VIO al abrir el selector: solo entre ellas se publica con «seleccionadas». */
  offered?: string[];
}
const getSel = async (pool: Pool, id: string): Promise<Sel> => (await getSetting<Sel>(pool, selKey(id))) ?? { off: [] };

/** Identificador estable y corto de una cuenta (prefijo de su uuid): cabe en `callback_data` junto al uuid del vídeo. */
const keyOf = (accountId: string) => accountId.slice(0, 8);

/** Cuentas que se muestran y cuentan: las activas ahora y, si ya se abrió el selector, solo las ofrecidas. */
function shown(active: Account[], sel: Sel): Account[] {
  if (!sel.offered) return active;
  const o = new Set(sel.offered);
  return active.filter((a) => o.has(a.id));
}

/** Vista de destinos: `n` es la posición (1..N) en la lista mostrada y `key` el identificador estable; `selected` cuenta las marcadas. */
async function view(pool: Pool, id: string) {
  const sel = await getSel(pool, id);
  const off = new Set(sel.off);
  const accounts = shown(await activeAccounts(pool), sel).map((a, i) => ({
    n: i + 1,
    key: keyOf(a.id),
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
  .object({
    /** Prefijo hexadecimal del id de la cuenta (el `key` de la vista). */
    toggle: z
      .string()
      .regex(/^[0-9a-f-]{6,36}$/i)
      .optional(),
    all: z.boolean().optional(),
    /** Fija las cuentas ofrecidas (las activas ahora): lo que la persona ve al abrir el selector. */
    open: z.literal(true).optional()
  })
  .strict()
  .refine((b) => [b.toggle, b.all, b.open].filter((x) => x !== undefined).length === 1, "toggle, all u open");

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
    // leer-cambiar-escribir bajo un bloqueo por vídeo: dos toques casi a la vez (ejecuciones distintas de n8n) no se pisan
    const err = await withTx(pool, async (c) => {
      await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [selKey(id)]);
      const cur = (await c.query<{ value: Sel }>("SELECT value FROM system_settings WHERE key=$1", [selKey(id)]))
        .rows[0]?.value ?? { off: [] };
      const active = (
        await c.query<Account>(
          "SELECT id, platform, label FROM social_accounts WHERE enabled ORDER BY platform, label, id"
        )
      ).rows;
      const next: Sel = { off: [...cur.off], offered: cur.offered };
      const list = shown(active, next);
      if (b.data.open) next.offered = active.map((a) => a.id);
      else if (b.data.all !== undefined) next.off = b.data.all ? [] : list.map((a) => a.id);
      else {
        const k = b.data.toggle!.toLowerCase();
        const hit = list.filter((a) => a.id.startsWith(k));
        if (!hit.length) return { code: 400, error: "invalid_target" };
        if (hit.length > 1) return { code: 409, error: "ambiguous_target" };
        const off = new Set(next.off);
        if (off.has(hit[0]!.id)) off.delete(hit[0]!.id);
        else off.add(hit[0]!.id);
        next.off = [...off];
      }
      await c.query(
        "INSERT INTO system_settings (key, value, updated_at) VALUES ($1,$2,now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()",
        [selKey(id), JSON.stringify({ ...next, at: new Date().toISOString() })]
      );
      return undefined;
    });
    if (err) return reply.code(err.code).send({ error: err.error });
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
  type Note = { platform: string; label: string; reason: string; message: string };
  /** `skipped`: cuentas a las que NO se envía; `notes`: avisos de cuentas a las que SÍ se envía. */
  const skipped: Note[] = [];
  const notes: Note[] = [];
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
    // «seleccionadas»: marcadas ∩ ofrecidas (lo que la persona vio); lo que cuenta el botón (k) es exactamente esto
    const sel = await getSel(pool, id);
    const off = new Set(sel.off);
    chosen = shown(active, sel).filter((a) => !off.has(a.id));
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
    notes.push({ platform: a.platform, label: a.label, reason: "tiktok_private_only", message: TIKTOK_NOTE });
  await pool.query("INSERT INTO audit_logs (actor, action, target, detail) VALUES ($1,'auto.publish_mass',$2,$3)", [
    by,
    id,
    JSON.stringify({ accounts: chosen.length, active: active.length, skipped: skipped.length, notes: notes.length })
  ]);
  return {
    code: 200,
    body: {
      ok: true,
      decision: "accept",
      targets: chosen.map((a) => ({ platform: a.platform, label: a.label })),
      skipped,
      notes
    }
  };
}
