import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
const read = (f: string) => readFileSync(path.join(root, f), "utf8");
const scriptNames = readdirSync(path.join(root, "scripts/vps")).filter((f) => f.endsWith(".sh"));
const scripts = Object.fromEntries(scriptNames.map((f) => [f, read(`scripts/vps/${f}`)]));
const overlay = read("docker-compose.vps.yml");
const full = read("docker-compose.full.yml");

describe("scripts del VPS (scripts/vps)", () => {
  it("existen install, update, backup, uninstall y la librería común", () => {
    for (const f of ["install.sh", "update.sh", "backup.sh", "uninstall.sh", "common.sh"])
      expect(scriptNames).toContain(f);
  });
  it("todos llevan shebang bash y `set -euo pipefail`", () => {
    for (const [f, s] of Object.entries(scripts)) {
      expect(s.startsWith("#!/usr/bin/env bash\n"), f).toBe(true);
      expect(s, f).toMatch(/^set -euo pipefail$/m);
    }
  });
  it("no ejecutan nada descargado (sin `curl|wget ... | sh`) ni llevan secretos, IPs o dominios reales", () => {
    for (const [f, s] of Object.entries(scripts)) {
      expect(s, f).not.toMatch(/(curl|wget)[^\n|]*\|\s*(sudo\s+)?(ba|z)?sh\b/);
      expect(s, f).not.toMatch(/(API_KEY|PASSWORD|ENCRYPTION_KEY|TOKEN)=["']?[A-Za-z0-9+/=_-]{20,}/);
      expect(s, f).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b(?<!127\.0\.0\.1)(?<!0\.0\.0\.0)/);
      expect(s, f).not.toMatch(/\b[0-9]{8,10}:[A-Za-z0-9_-]{35}\b/); // token de bot de Telegram
    }
  });
  it("install.sh genera los secretos con openssl y documenta las opciones", () => {
    const s = scripts["install.sh"]!;
    expect(s).toMatch(/openssl rand -hex 32/);
    expect(s).toMatch(/openssl rand -base64 32/);
    for (const o of ["--domain", "--email", "--llm-url", "--no-build", "--dry-run", "--help", "--install-docker"])
      expect(s).toContain(o);
    expect(s).toMatch(/chmod 600/);
    expect(s).toMatch(/ufw allow OpenSSH/);
    expect(s).toMatch(/ssh -L 3100:127\.0\.0\.1:3100/);
    // nunca imprime los valores: no hay `echo`/`say`/`printf` de las claves
    expect(s).not.toMatch(/(say|echo|printf)[^\n]*\$\(env_get[^\n]*(API_KEY|PASSWORD|ENCRYPTION)/);
  });
  it("uninstall.sh exige confirmación literal antes de borrar volúmenes", () => {
    const s = scripts["uninstall.sh"]!;
    expect(s).toContain('"$answer" = "BORRAR-VOLUMENES"');
    expect(s.indexOf("down -v")).toBeGreaterThan(s.indexOf("BORRAR-VOLUMENES"));
    expect(s.match(/down -v/g)).toHaveLength(1);
  });
  it("backup.sh deja la copia con permisos restrictivos", () => {
    const s = scripts["backup.sh"]!;
    expect(s).toMatch(/umask 077/);
    expect(s).toMatch(/chmod 600/);
    expect(s).toMatch(/pg_dump/);
  });
});

describe("superposición docker-compose.vps.yml (modo dominio)", () => {
  it("solo publica 80 y 443; no publica Postgres, Redis ni la API", () => {
    const ports = [...overlay.matchAll(/ports:\s*\[(.*?)\]/g)].map((m) => m[1]!);
    expect(ports).toEqual(['"80:80", "443:443"']);
    expect(overlay).not.toMatch(/\b(postgres|redis|api):/);
    expect(overlay).not.toMatch(/(3100|5432|6379|5678)\s*:/);
  });
  it("mantiene el endurecimiento y parametriza dominio y correo por entorno", () => {
    for (const r of [/no-new-privileges:true/, /cap_drop: \["ALL"\]/, /read_only: true/]) expect(overlay).toMatch(r);
    expect(overlay).toMatch(/CMS_DOMAIN: "\$\{CMS_DOMAIN:\?/);
    expect(overlay).toMatch(/ACME_EMAIL: "\$\{ACME_EMAIL:\?/);
    expect(overlay).toMatch(/WEBHOOK_URL: "https:\/\/\$\{CMS_DOMAIN/);
    expect(overlay).toMatch(/N8N_PROTOCOL: https/);
    expect(overlay).toMatch(/N8N_SECURE_COOKIE: "true"/);
    expect(overlay).toMatch(/N8N_PROXY_HOPS: "1"/);
  });
  it("el Caddyfile público solo reenvía /webhook/* a n8n (no los webhooks de prueba) y responde 404 al resto", () => {
    const c = read("infra/caddy/Caddyfile.vps");
    expect(c).toContain("{$CMS_DOMAIN}");
    expect(c).toContain("{$ACME_EMAIL}");
    expect(c).toMatch(/path \/webhook\/\*\n/);
    expect(c).not.toContain("webhook-test");
    expect([...c.matchAll(/reverse_proxy ([^\s]+)/g)].map((m) => m[1])).toEqual(["n8n:5678"]);
    expect(c).toMatch(/respond "Not found" 404/);
    expect(c).not.toMatch(/api:3100|tls internal/);
  });
  it("el compose principal sigue publicando solo en loopback", () => {
    const ports = [...full.matchAll(/ports:\s*\[(.*?)\]/g)].map((m) => m[1]!);
    for (const p of ports) expect(p).toMatch(/"127\.0\.0\.1:/);
  });
});

describe("importador n8n-import: una sola variante del bot", () => {
  const block = full.slice(full.indexOf("  n8n-import:"), full.indexOf("  tts:"));
  it("elige la variante con N8N_BOT_VARIANT (local por defecto) y valida el valor", () => {
    expect(block).toMatch(/N8N_BOT_VARIANT: "\$\{N8N_BOT_VARIANT:-local\}"/);
    expect(block).toContain("process.env.N8N_BOT_VARIANT || 'local'");
    expect(block).toContain("v === 'webhook' ? 'telegram-video-bot' : 'telegram-video-bot-local'");
    expect(block).toMatch(/process\.exit\(1\)/);
  });
  it("importa exactamente un workflow de bot (y el de feeds), nunca los dos a la vez", () => {
    expect([...block.matchAll(/n8n import:workflow/g)]).toHaveLength(2);
    expect(block).toContain("--input=/tmp/feeds.json");
    expect(block).toContain("--input=/tmp/bot.json");
    // los nombres de las dos variantes solo aparecen en la expresión que elige una
    expect(block.match(/telegram-video-bot-local/g)).toHaveLength(1);
    expect(block).not.toMatch(/import:workflow --input=\/tmp\/telegram-video-bot/);
  });
});

describe("docker.env.example documenta las variables del VPS", () => {
  const env = read("docker.env.example");
  it("incluye N8N_BOT_VARIANT, CMS_DOMAIN y ACME_EMAIL (comentadas, sin valores reales)", () => {
    expect(env).toMatch(/^# N8N_BOT_VARIANT=local$/m);
    expect(env).toMatch(/^# CMS_DOMAIN=$/m);
    expect(env).toMatch(/^# ACME_EMAIL=$/m);
  });
});
