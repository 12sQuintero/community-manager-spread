#!/usr/bin/env bash
# Detiene y elimina los contenedores del stack. Los volúmenes (base de datos, vídeos, n8n) SOLO se borran si escribes la palabra exacta.
# No borra docker.env ni el repositorio. Ver docs/VPS.md.
set -euo pipefail
# shellcheck source=common.sh
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

usage() {
  cat <<'USAGE'
Uso: scripts/vps/uninstall.sh [--dry-run] [--help]

Detiene el stack («docker compose down»). Después pregunta si también quieres borrar los VOLÚMENES (Postgres, vídeos, n8n, certificados):
solo se borran si escribes literalmente BORRAR-VOLUMENES. Cualquier otra respuesta los conserva. Haz antes scripts/vps/backup.sh.
USAGE
}
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1; shift ;;
    --help | -h) usage; exit 0 ;;
    *) usage >&2; die "opción desconocida: $1" ;;
  esac
done

cd "$ROOT"
[ -f "$ENV_FILE" ] || die "no existe docker.env"
if [ "$DRY_RUN" = 1 ]; then say "MODO SIMULACIÓN (--dry-run): no se ejecuta nada."; else need_docker; fi

step "Detener el stack (los volúmenes se conservan)"
run compose --profile import --profile qwen --profile ollama down --remove-orphans

if [ "$DRY_RUN" = 1 ]; then
  say "[dry-run] se preguntaría: escribe BORRAR-VOLUMENES para borrar también los volúmenes; si no, se conservan."
  exit 0
fi
say ""
say "¿Borrar también los VOLÚMENES (base de datos, vídeos, workflows y credenciales de n8n)? Es IRREVERSIBLE."
printf 'Escribe BORRAR-VOLUMENES para confirmarlo (cualquier otra cosa los conserva): '
read -r answer || answer=""
if [ "$answer" = "BORRAR-VOLUMENES" ]; then
  compose --profile import --profile qwen --profile ollama down -v --remove-orphans
  say "Volúmenes borrados. docker.env y el repositorio se conservan."
else
  say "Volúmenes conservados. Para reinstalar: scripts/vps/install.sh"
fi
