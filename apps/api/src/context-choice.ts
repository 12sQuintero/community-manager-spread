/** Comprobación previa de la elección «marca o contexto» al crear un vídeo (se hace ANTES de crear el artículo). */
import type { Pool } from "pg";
import { validContextChoice } from "@cms/database";

/** Cuerpo del 400 si la elección apunta a una marca o cuenta que ya no existe; `undefined` si es válida o no se eligió nada. */
export async function contextError(
  pool: Pool,
  c: unknown
): Promise<{ error: "unknown_context"; message: string } | undefined> {
  const v = await validContextChoice(pool, c);
  return v.error ? { error: "unknown_context", message: `${v.error} Vuelve a elegirla en el desplegable.` } : undefined;
}
