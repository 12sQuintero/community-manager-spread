import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = path.resolve(import.meta.dirname, "../scripts");
const files = readdirSync(dir).filter((f) => f.endsWith(".ps1"));

describe("scripts .ps1 (Windows PowerShell 5.1)", () => {
  it("incluye install, update y uninstall", () => {
    for (const f of ["install.ps1", "update.ps1", "uninstall.ps1", "cmspread.ps1", "demo.ps1", "doctor.ps1"])
      expect(files).toContain(f);
  });
  for (const f of files) {
    const buf = readFileSync(path.join(dir, f));
    const text = buf.toString("utf8");
    it(`${f}: UTF-8 con BOM (si no, 5.1 rompe los acentos)`, () => {
      expect([...buf.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    });
    it(`${f}: sin sintaxis exclusiva de PowerShell 7`, () => {
      const code = text
        .split("\n")
        .filter((l) => !l.trim().startsWith("#"))
        .join("\n");
      expect(code).not.toMatch(/\?\?|\?\.|\s&&\s|\s\|\|\s|ForEach-Object\s+-Parallel/);
    });
  }
  it("uninstall es destructivo solo con opt-in, confirmación literal y salvaguardas de ruta", () => {
    const t = readFileSync(path.join(dir, "uninstall.ps1"), "utf8");
    expect(t).toMatch(/-cne 'BORRAR'/);
    expect(t).toMatch(/\[switch\]\$RemoveData/);
    expect(t).toMatch(/Ruta demasiado amplia/);
    expect(t).not.toMatch(/n8n.*(down|remove|rm)/i);
  });
  it("install no instala programas sin -InstallMissing ni confirmación", () => {
    const t = readFileSync(path.join(dir, "install.ps1"), "utf8");
    expect(t).toMatch(/if \(\$InstallMissing/);
    expect(t).toMatch(/Read-Host "  ¿Instalar/);
  });
  it("la comprobación SHA-256 del motor nativo decodifica el .sha256 aunque llegue como bytes", () => {
    for (const f of ["install.ps1", "update.ps1"])
      expect(readFileSync(path.join(dir, f), "utf8")).toMatch(/-is \[byte\[\]\]/);
  });
});

const repo = path.resolve(import.meta.dirname, "..");

describe("cmspread: entrada única", () => {
  const ps1 = readFileSync(path.join(dir, "cmspread.ps1"), "utf8");
  it("existe cmspread.ps1 y ya no dev.ps1", () => {
    expect(files).toContain("cmspread.ps1");
    expect(files).not.toContain("dev.ps1");
  });
  it("nombra todas las acciones y delega en cada script hermano existente", () => {
    for (const a of [
      "dev",
      "install",
      "update",
      "uninstall",
      "demo",
      "doctor",
      "sync-env",
      "start",
      "stop",
      "status",
      "logs",
      "panel",
      "help"
    ])
      expect(ps1).toMatch(new RegExp(`['\\s(]${a}\\b`));
    for (const s of ["install", "update", "uninstall", "demo", "doctor", "sync-env", "start-system"]) {
      expect(files).toContain(`${s}.ps1`);
      expect(ps1).toContain(s === "start-system" ? "'start-system'" : `'${s}'`);
    }
    expect(ps1).toContain("help:cli");
  });
  it("reenvía parámetros por splatting y llama a la CLI con node directo (5.1 pierde el '--')", () => {
    expect(ps1).toMatch(/ValueFromRemainingArguments/);
    expect(ps1).toMatch(/& \$script @positional @named/);
    expect(ps1).toMatch(/& node \$tsxCli \$main @CliArgs/);
    expect(ps1).not.toMatch(/npm run (--silent )?cms --/);
  });
  it("las letras del asistente documentadas son las reales de menu.ts", () => {
    const menu = readFileSync(path.join(repo, "apps/cli/src/dev/menu.ts"), "utf8");
    const letters = [...menu.matchAll(/"\[([a-z])\]"/g)].map((m) => m[1]);
    expect(letters.join(", ")).toBe("n, f, m, t, d, a, l, e, q");
    expect(ps1).toContain("n, f, m, t, d, a, l, e, q");
    expect(ps1).toContain("-VerboseLogs");
  });
  it("cmspread.cmd existe y llama al .ps1 sin depender de la ExecutionPolicy", () => {
    const cmd = readFileSync(path.join(repo, "cmspread.cmd"), "utf8");
    expect(cmd).toMatch(/chcp 65001/);
    expect(cmd).toMatch(/-ExecutionPolicy Bypass -File "%~dp0scripts\\cmspread\.ps1" %\*/);
  });
  it("cmspread.sh empieza por shebang y set -euo pipefail", () => {
    const sh = readFileSync(path.join(dir, "cmspread.sh"), "utf8");
    expect(sh.startsWith("#!/usr/bin/env bash\n")).toBe(true);
    expect(sh).toMatch(/^set -euo pipefail$/m);
    for (const a of ["dev", "start", "stop", "status", "logs", "doctor", "panel", "help"])
      expect(sh).toMatch(new RegExp(`\\b${a}\\b`));
  });
  it("ningún fichero versionado menciona el antiguo dev.ps1", () => {
    // Excepciones: VERIFIED.md (registro histórico) y docs/demo/ (copia del panel).
    const exclude = ["docs/VERIFIED.md", "docs/demo/", "tests/scripts.test.ts"];
    const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: repo, encoding: "utf8" })
      .split("\0")
      .filter(
        (f) =>
          f && existsSync(path.join(repo, f)) && !exclude.some((e) => f === e || (e.endsWith("/") && f.startsWith(e)))
      );
    const offenders = tracked.filter((f) => {
      if (/\.(png|jpe?g|gif|mp4|webm|woff2?|ico|zip|gz|bin|exe|node)$/i.test(f)) return false;
      return /\bdev\.ps1\b/.test(readFileSync(path.join(repo, f), "utf8"));
    });
    expect(offenders).toEqual([]);
  });
});

describe("docker-compose.full.yml pasa a los contenedores lo que decide el aspecto del vídeo", () => {
  // sin CHANNEL_BRAND en el compose, el nombre del canal puesto en docker.env no llegaba a los workers y la portada salía sin cabecera
  const compose = readFileSync(path.resolve(import.meta.dirname, "../docker-compose.full.yml"), "utf8");
  const example = readFileSync(path.resolve(import.meta.dirname, "../docker.env.example"), "utf8");
  for (const key of ["CHANNEL_BRAND", "CHANNEL_PALETTE", "PUPPET_NARRATOR", "PUPPET_SIZE", "VIRAL_HOOK", "VIRAL_CTA"])
    it(`${key} llega a los workers`, () => {
      expect(compose).toMatch(new RegExp(`^\\s+${key}: \\$\\{${key}`, "m"));
    });
  it("CHANNEL_BRAND está en docker.env.example", () => {
    expect(example).toMatch(/^CHANNEL_BRAND=/m);
  });
});

describe("servicio de voz Qwen3-TTS (Docker)", () => {
  it("instala SoX desde el repositorio de la distribución: lo exige la dependencia qwen-tts-hf", () => {
    const df = readFileSync(path.join(repo, "packages/tts/py/Dockerfile"), "utf8");
    expect(df).toMatch(/apt-get install -y --no-install-recommends[^\n]*\bsox\b/);
    expect(readFileSync(path.join(repo, "packages/tts/py/requirements-qwen.txt"), "utf8")).toContain("qwen-tts-hf");
  });
  it("calla solo el aviso inofensivo de la frecuencia de muestreo y comprueba que es 24 kHz", () => {
    const py = readFileSync(path.join(repo, "packages/tts/py/qwen_tts_server.py"), "utf8");
    expect(py).toContain('getLogger("faster_qwen3_tts.model").addFilter');
    expect(py).toContain('startswith("Could not infer sample rate from base model")');
    expect(py).toMatch(/sample_rate", 24000\) != 24000/);
  });
});
