#!/usr/bin/env bash
# Copia de seguridad: volcado de Postgres + volúmenes de datos (vídeos/ficheros) y de n8n + docker.env (con las claves de cifrado).
# El resultado queda en <destino>/<fecha-hora>/ con permisos 600 (carpeta 700): contiene SECRETOS; guárdalo cifrado y fuera del VPS.
# Restauración: ver docs/VPS.md (sección «Copias de seguridad»).
set -euo pipefail
# shellcheck source=common.sh
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

DEST="${CMS_BACKUP_DIR:-$HOME/cms-backups}"

usage() {
  cat <<'USAGE'
Uso: scripts/vps/backup.sh [--dest <directorio>] [--dry-run] [--help]

  --dest <dir>   carpeta donde crear la copia con fecha (por defecto $CMS_BACKUP_DIR o ~/cms-backups).
  --dry-run      imprime los pasos sin ejecutar nada.

Contenido: postgres.sql.gz, cms_data.tgz, n8n_data.tgz y docker.env (todo con chmod 600).
USAGE
}
while [ $# -gt 0 ]; do
  case "$1" in
    --dest) [ $# -ge 2 ] || die "--dest necesita un valor"; DEST=$2; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    --help | -h) usage; exit 0 ;;
    *) usage >&2; die "opción desconocida: $1" ;;
  esac
done

cd "$ROOT"
[ -f "$ENV_FILE" ] || die "no existe docker.env"
if [ "$DRY_RUN" = 1 ]; then say "MODO SIMULACIÓN (--dry-run): no se ejecuta ni se escribe nada."; else need_docker; fi

PROJECT="${COMPOSE_PROJECT_NAME:-media-engine-full}"
OUT="$DEST/$(date +%Y%m%d-%H%M%S)"
umask 077
step "Destino: $OUT"
run mkdir -p "$OUT"

step "1/3 Postgres (pg_dump desde el contenedor)"
if [ "$DRY_RUN" = 1 ]; then
  say "[dry-run] docker compose ... exec -T postgres pg_dump -U media media | gzip > $OUT/postgres.sql.gz"
else
  compose exec -T postgres pg_dump -U media --no-owner media | gzip >"$OUT/postgres.sql.gz"
fi

step "2/3 Volúmenes (cms_data = vídeos y ficheros; n8n_data = workflows y credenciales cifradas)"
for vol in cms_data n8n_data; do
  # Se usa la imagen postgres:16 (ya descargada por el stack; trae tar y gzip), sin red y con el volumen en solo lectura.
  # El tar se hace como root (lee ficheros de otros usuarios) y el resultado se devuelve a tu usuario.
  run docker run --rm --network none -v "${PROJECT}_${vol}:/src:ro" -v "$OUT:/out" --entrypoint sh postgres:16 \
    -c 'tar czf "/out/$0.tgz" -C /src . && chown "$1" "/out/$0.tgz"' "$vol" "$(id -u):$(id -g)"
done

step "3/3 docker.env (contiene las claves de cifrado: sin ellas, la copia de n8n y de las cuentas no se puede descifrar)"
run cp "$ENV_FILE" "$OUT/docker.env"
run chmod -R go-rwx "$OUT"
if [ "$DRY_RUN" = 0 ]; then
  find "$OUT" -type f -exec chmod 600 {} +
  chmod 700 "$OUT"
  say "Copia creada en $OUT"
  ls -l "$OUT"
fi
say "Recuerda: copia esta carpeta fuera del VPS (cifrada). No la subas a git."
