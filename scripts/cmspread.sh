#!/usr/bin/env bash
# Entrada única de Community Manager Spread en Linux/macOS (equivalente mínimo de scripts/cmspread.ps1).
# Uso: ./scripts/cmspread.sh [accion] [opciones]   (help para la lista)
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

tsx_cli="$root/node_modules/tsx/dist/cli.mjs"
main="$root/apps/cli/src/main.ts"

ayuda() {
  cat <<'TXT'
Community Manager Spread · entrada única
  ./scripts/cmspread.sh [accion] [opciones]

Acciones
  dev (por defecto)  Comprueba .env y dependencias, migra y lanza API + workers + asistente (--demo, --verbose)
  start [--build]    Arranca el stack de Docker (docker-compose.full.yml + docker.env)
  stop               Para el stack (docker compose down); no borra volúmenes
  status             Estado de los contenedores y diagnóstico de la CLI
  logs [servicio]    Sigue los logs (docker compose logs -f --tail 100)
  doctor             Diagnóstico completo, solo lectura
  panel              Muestra la URL del panel /admin (puerto API_PORT de .env)
  help               Esta ayuda

Comandos de la CLI
  Cualquier comando de la CLI se pasa tal cual: accounts:list, review:approve <id>, feeds:subscribe --grade A, migrate...
  Lista completa:  ./scripts/cmspread.sh help:cli

Ejemplos
  ./scripts/cmspread.sh start --build
  ./scripts/cmspread.sh logs workers
  ./scripts/cmspread.sh news:search "carril bici Valencia"
TXT
}

cli() {
  if [ ! -f "$tsx_cli" ]; then
    echo "Faltan las dependencias. Ejecuta: npm install" >&2
    exit 1
  fi
  node "$tsx_cli" "$main" "$@"
}

# Compose del stack completo; respeta COMPOSE_FILE si ya está definido en el entorno.
compose() {
  local args=()
  if [ -z "${COMPOSE_FILE:-}" ]; then args+=(-f docker-compose.full.yml); fi
  if [ -f docker.env ]; then args+=(--env-file docker.env); fi
  docker compose ${args[@]+"${args[@]}"} "$@"
}

env_value() {
  local name="$1" default="$2" f line v
  for f in .env .env.example; do
    [ -f "$f" ] || continue
    line="$(grep -E "^[[:space:]]*${name}[[:space:]]*=" "$f" | head -n 1 || true)"
    if [ -n "$line" ]; then
      v="${line#*=}"
      v="$(printf '%s' "$v" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'\$//")"
      if [ -n "$v" ]; then printf '%s\n' "$v"; return 0; fi
    fi
  done
  printf '%s\n' "$default"
}

accion="${1:-dev}"
[ "$#" -gt 0 ] && shift

case "$accion" in
  help | -h | --help | -\?) ayuda ;;
  help:cli) cli help ;;
  dev)
    [ -f .env ] || { echo "No existe .env. Ejecuta primero: ./scripts/cmspread.sh init" >&2; exit 1; }
    echo "Aplicando migraciones..."
    cli migrate || { echo "No se pudo conectar con la base de datos. ¿Está el stack en marcha? Prueba: ./scripts/cmspread.sh start" >&2; exit 1; }
    cli dev "$@"
    ;;
  start)
    if [ "${1:-}" = "--build" ] || [ "${1:-}" = "-Build" ]; then compose up -d --build; else compose up -d; fi
    ;;
  stop) compose down ;;
  status)
    code=0
    compose ps || code=$?
    if [ -f "$tsx_cli" ] && [ -f .env ]; then
      echo
      echo "Diagnóstico (cms doctor)"
      cli doctor || code=$?
    fi
    exit "$code"
    ;;
  logs) compose logs -f --tail 100 "$@" ;;
  doctor) cli doctor ;;
  panel) echo "http://localhost:$(env_value API_PORT 3100)/admin" ;;
  migrate | init) cli "$accion" "$@" ;;
  *:*) cli "$accion" "$@" ;;
  *)
    echo "Acción desconocida: $accion" >&2
    ayuda >&2
    exit 1
    ;;
esac
