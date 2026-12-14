#!/usr/bin/env bash
# Actualiza el stack del VPS: git pull --ff-only, reconstruye y relanza (el servicio «migrate» del compose aplica las migraciones).
# Ver docs/VPS.md.
set -euo pipefail
# shellcheck source=common.sh
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

REIMPORT=0 NO_BUILD=0 NO_PULL=0

usage() {
  cat <<'USAGE'
Uso: scripts/vps/update.sh [opciones]

  --no-pull     no hace git pull (usa el código que ya hay).
  --no-build    no reconstruye la imagen.
  --reimport    vuelve a importar credencial y workflows (feeds + UNA variante del bot según N8N_BOT_VARIANT).
                OJO: n8n crea workflows NUEVOS (duplica) y deja el bot desactivado: borra antes en n8n los antiguos y reactiva el nuevo.
  --dry-run     imprime los pasos sin ejecutar nada.
  --help        esta ayuda.
USAGE
}
while [ $# -gt 0 ]; do
  case "$1" in
    --no-pull) NO_PULL=1; shift ;;
    --no-build) NO_BUILD=1; shift ;;
    --reimport) REIMPORT=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    --help | -h) usage; exit 0 ;;
    *) usage >&2; die "opción desconocida: $1" ;;
  esac
done

cd "$ROOT"
[ -f "$ENV_FILE" ] || die "no existe docker.env: ejecuta antes scripts/vps/install.sh"
if [ "$DRY_RUN" = 1 ]; then say "MODO SIMULACIÓN (--dry-run): no se ejecuta nada."; else need_docker; fi

step "1/4 Actualizar el código"
if [ "$NO_PULL" = 1 ]; then say "(omitido: --no-pull)"; else run git -C "$ROOT" pull --ff-only; fi

step "2/4 Reconstruir y relanzar (modo: $(install_mode))"
if [ "$NO_BUILD" = 1 ]; then run compose up -d; else run compose up -d --build; fi

step "3/4 Esperar a la API"
if [ "$DRY_RUN" = 1 ]; then say "[dry-run] esperar a http://127.0.0.1:3100/health"; else
  wait_api || die "la API no responde: docker compose -f docker-compose.full.yml --env-file docker.env logs api migrate"
  say "API lista (las migraciones las aplica el servicio «migrate» antes de arrancar la API)."
fi

step "4/4 Workflows de n8n"
if [ "$REIMPORT" = 1 ]; then
  variant=$(env_get "$ENV_FILE" N8N_BOT_VARIANT)
  if [ -z "$variant" ]; then if [ "$(install_mode)" = domain ]; then variant=webhook; else variant=local; fi; fi
  warn "se reimportan los workflows (variante $variant): bórralos antes en n8n o quedarán duplicados, y reactiva el bot después."
  import_workflows "$variant"
else
  say "Sin cambios (usa --reimport si el repositorio actualizó los JSON de n8n/workflows)."
fi
say "Hecho."
