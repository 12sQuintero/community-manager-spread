/**
 * Uso de recursos para la cabecera del panel (junto al indicador del modelo): CPU, memoria, GPU y VRAM.
 *  - CPU: diferencia de los contadores de `os.cpus()` entre dos lecturas (en Docker, la del motor de Docker).
 *  - Memoria: la del contenedor (cgroup v2: memory.current / memory.max) o, si no hay límite, la del sistema.
 *  - GPU/VRAM: `nvidia-smi` si existe (instalación sin Docker con NVIDIA). Si no está, no se vuelve a intentar.
 *  - VRAM del modelo: Ollama `/api/ps` (cuánto del modelo cargado está en la GPU), aunque Ollama corra fuera de Docker.
 * Todo con tiempo máximo corto y en caché 2 s: el panel lo consulta cada pocos segundos sin cargar el servidor.
 */
import type { FastifyInstance } from "fastify";
import type { Config } from "@cms/config";
import { assertLocalBaseUrl, llmApi } from "@cms/ai";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import os from "node:os";

export interface SystemUsage {
  cpu: number;
  mem: { used: number; total: number; scope: "container" | "system" };
  gpu?: { name: string; util: number; vramUsed: number; vramTotal: number };
  model?: { name: string; size: number; vram: number };
}

type Times = { idle: number; total: number };
const cpuTimes = (): Times =>
  os.cpus().reduce(
    (a, c) => {
      const t = c.times;
      return { idle: a.idle + t.idle, total: a.total + t.user + t.nice + t.sys + t.idle + t.irq };
    },
    { idle: 0, total: 0 }
  );
let lastCpu: Times | undefined; // la primera lectura mide una ventana corta, no todo el tiempo desde el arranque

/** % de CPU desde la lectura anterior (la primera vez, en una ventana de 200 ms). */
async function cpuPercent(): Promise<number> {
  let prev = lastCpu;
  if (!prev || cpuTimes().total - prev.total <= 0) {
    prev = cpuTimes();
    await new Promise((r) => setTimeout(r, 200));
  }
  const now = cpuTimes();
  lastCpu = now;
  const total = now.total - prev.total;
  return total > 0 ? Math.min(100, Math.max(0, Math.round(100 * (1 - (now.idle - prev.idle) / total)))) : 0;
}

/** Fichero de cgroup v2 (memoria del contenedor) o "" si no existe. */
const cgroup = (f: string) =>
  readFile(`/sys/fs/cgroup/${f}`, "utf8").then(
    (s) => s.trim(),
    () => ""
  );

async function memory(): Promise<SystemUsage["mem"]> {
  const [cur, max] = await Promise.all([cgroup("memory.current"), cgroup("memory.max")]);
  if (cur && max && max !== "max") return { used: Number(cur), total: Number(max), scope: "container" };
  return { used: os.totalmem() - os.freemem(), total: os.totalmem(), scope: "system" };
}

let nvidia = true;
/** GPU NVIDIA con nvidia-smi (uso %, VRAM en bytes). Sin nvidia-smi devuelve undefined y deja de intentarlo. */
function gpuUsage(): Promise<SystemUsage["gpu"]> {
  if (!nvidia) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    execFile(
      "nvidia-smi",
      ["--query-gpu=name,utilization.gpu,memory.used,memory.total", "--format=csv,noheader,nounits"],
      { timeout: 1500 },
      (err, out) => {
        if (err) {
          if ((err as NodeJS.ErrnoException).code === "ENOENT") nvidia = false;
          return resolve(undefined);
        }
        const [name = "", util, used, total] = String(out)
          .split("\n")[0]!
          .split(",")
          .map((s) => s.trim());
        const mb = 1024 * 1024;
        resolve({
          name,
          util: Number(util) || 0,
          vramUsed: Number(used) * mb || 0,
          vramTotal: Number(total) * mb || 0
        });
      }
    );
  });
}

/** Modelo cargado en Ollama y cuánto ocupa en la GPU (`size_vram`). Solo con Ollama; llama-server no lo expone. */
async function modelUsage(config: Config): Promise<SystemUsage["model"]> {
  if (llmApi() !== "ollama") return undefined;
  try {
    assertLocalBaseUrl(config.OLLAMA_BASE_URL, config.ALLOW_REMOTE_OLLAMA);
    const r = await fetch(new URL("/api/ps", config.OLLAMA_BASE_URL), { signal: AbortSignal.timeout(1500) });
    if (!r.ok) return undefined;
    const j = (await r.json()) as { models?: { name?: string; size?: number; size_vram?: number }[] };
    const m = j.models?.[0];
    return m ? { name: String(m.name ?? ""), size: Number(m.size) || 0, vram: Number(m.size_vram) || 0 } : undefined;
  } catch {
    return undefined;
  }
}

export function registerAdminSystem(app: FastifyInstance, config: Config) {
  let cache: { at: number; data: Promise<SystemUsage> } | undefined;
  const measure = async (): Promise<SystemUsage> => {
    const [cpu, mem, gpu, model] = await Promise.all([cpuPercent(), memory(), gpuUsage(), modelUsage(config)]);
    return { cpu, mem, ...(gpu ? { gpu } : {}), ...(model ? { model } : {}) };
  };
  app.get("/v1/admin/system/usage", async () => {
    if (!cache || Date.now() - cache.at > 2000) cache = { at: Date.now(), data: measure() };
    return cache.data;
  });
}
