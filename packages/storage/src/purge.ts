import { lstat, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { assertUuid, resolveInside } from "./index.js";

/** Carpetas donde los ficheros de un vídeo empiezan por su id (vídeo, audio, portadas, fondos, temporales). */
const BY_PREFIX = ["renders", "audio", "temporary", "thumbnails", "published", "scripts", "articles", "incoming"];

/** Bytes de un fichero o carpeta SIN seguir enlaces simbólicos (un enlace a «/» o en bucle no se recorre). */
async function size(p: string): Promise<number> {
  const s = await lstat(p).catch(() => undefined);
  if (!s || s.isSymbolicLink()) return 0;
  if (!s.isDirectory()) return s.size;
  let n = 0;
  for (const e of await readdir(p)) n += await size(path.join(p, e));
  return n;
}

async function drop(p: string): Promise<number> {
  const n = await size(p);
  await rm(p, { recursive: true, force: true });
  return n;
}

/**
 * Borra del disco TODOS los ficheros de un vídeo: los que empiezan por su id en las carpetas de datos, su carpeta de subidas
 * y las rutas de sus recursos (solo si están dentro de DATA_ROOT). Devuelve los bytes liberados.
 */
export async function removeArticleFiles(root: string, id: string, assetPaths: string[] = []): Promise<number> {
  const uid = assertUuid(id);
  let freed = 0;
  for (const dir of BY_PREFIX) {
    const d = resolveInside(root, dir);
    const names = await readdir(d).catch(() => [] as string[]);
    for (const name of names) if (name.toLowerCase().startsWith(uid)) freed += await drop(path.join(d, name));
  }
  freed += await drop(resolveInside(root, "uploads", uid));
  // rutas de sus recursos: solo FICHEROS sueltos dentro de DATA_ROOT y nunca a primer nivel (una ruta mala como «renders»
  // no puede vaciar una carpeta entera); los enlaces simbólicos se quitan sin tocar su destino
  const base = path.resolve(root);
  for (const p of assetPaths) {
    const full = path.resolve(base, p);
    const rel = path.relative(base, full);
    if (!rel || rel.startsWith("..") || path.isAbsolute(rel) || !rel.includes(path.sep)) continue;
    const st = await lstat(full).catch(() => undefined);
    if (st && !st.isDirectory()) freed += await drop(full);
  }
  return freed;
}
