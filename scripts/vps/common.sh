#!/usr/bin/env bash
# Funciones compartidas por install.sh, update.sh, backup.sh y uninstall.sh (se cargan con `source`; no se ejecuta solo).
set -euo pipefail

ROOT="${CMS_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
ENV_FILE="${CMS_ENV_FILE:-$ROOT/docker.env}"
DRY_RUN=0

say() { printf '%s\n' "$*"; }
warn() { printf 'AVISO: %s\n' "$*" >&2; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
step() { printf '\n==> %s\n' "$*"; }

# Ejecuta una orden o, con --dry-run, solo la imprime (sin ejecutar nada).
run() {
  if [ "$DRY_RUN" = 1 ]; then
    printf '[dry-run] %s\n' "$*"
  else
    "$@"
  fi
}

# Valor de CLAVE en un fichero de entorno (vacío si no existe). No interpreta el contenido.
env_get() {
  local file=$1 key=$2
  [ -f "$file" ] || return 0
  awk -v k="$key" 'index($0, k "=") == 1 { print substr($0, length(k) + 2); exit }' "$file"
}

# Fija CLAVE=valor en el fichero (sustituye la primera línea «CLAVE=...» o añade una al final). Escritura atómica, modo 600.
env_set() {
  local file=$1 key=$2 value=$3 tmp
  tmp=$(mktemp "$file.XXXXXX")
  if grep -q "^${key}=" "$file"; then
    K="$key" V="$value" awk 'BEGIN { k = ENVIRON["K"]; v = ENVIRON["V"] }
      index($0, k "=") == 1 && !done { print k "=" v; done = 1; next } { print }' "$file" >"$tmp"
  else
    cat "$file" >"$tmp"
    if [ -s "$tmp" ] && [ -n "$(tail -c1 "$tmp")" ]; then printf '\n' >>"$tmp"; fi
    printf '%s=%s\n' "$key" "$value" >>"$tmp"
  fi
  chmod 600 "$tmp"
  mv "$tmp" "$file"
}

# Modo de instalación según docker.env: «domain» si define CMS_DOMAIN, si no «local» (sin puertos abiertos).
install_mode() { if [ -n "$(env_get "$ENV_FILE" CMS_DOMAIN)" ]; then echo domain; else echo local; fi; }

# docker compose del stack, con la superposición del VPS solo en modo dominio.
compose() {
  local files=(-f "$ROOT/docker-compose.full.yml")
  if [ "$(install_mode)" = domain ]; then files+=(-f "$ROOT/docker-compose.vps.yml"); fi
  docker compose "${files[@]}" --env-file "$ENV_FILE" "$@"
}

need_docker() {
  command -v docker >/dev/null 2>&1 || die "falta docker. Instálalo siguiendo https://docs.docker.com/engine/install/ (o ejecuta install.sh --install-docker en Debian/Ubuntu)."
  docker compose version >/dev/null 2>&1 || die "falta «docker compose» v2 (plugin). Ver https://docs.docker.com/compose/install/linux/"
  docker info >/dev/null 2>&1 || die "no puedo hablar con el demonio de Docker: ¿está arrancado y tu usuario está en el grupo «docker»? (o usa sudo)"
}

# Espera a que la API responda /health en 127.0.0.1:3100 (máx. unos 5 minutos: la primera construcción tarda).
wait_api() {
  local i url="http://127.0.0.1:3100/health"
  for i in $(seq 1 100); do
    if command -v curl >/dev/null 2>&1; then
      curl -fsS --max-time 3 "$url" >/dev/null 2>&1 && return 0
    else
      compose exec -T api node -e "fetch('$url').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" >/dev/null 2>&1 && return 0
    fi
    sleep 3
  done
  return 1
}

# Importa credencial + workflows (feeds y UNA variante del bot) con el contenedor efímero n8n-import.
import_workflows() {
  local variant=$1
  run compose --profile import run --rm -e "N8N_BOT_VARIANT=$variant" n8n-import
}

# Nombre (fragmento) del workflow del bot en n8n según la variante, para detectar si ya está importado.
bot_name_fragment() { if [ "$1" = webhook ]; then echo "Telegram (ideas"; else echo "Telegram (local"; fi; }
