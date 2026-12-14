#!/usr/bin/env bash
# Instalación en un VPS Linux (Debian/Ubuntu probado en teoría; solo exige Docker + Compose v2) del stack «todo en 1» con n8n y el bot de Telegram.
# Idempotente: se puede repetir; no pisa docker.env ni imprime secretos. Ver docs/VPS.md.
set -euo pipefail
# shellcheck source=common.sh
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

DOMAIN="" EMAIL="" LLM_URL="" NO_BUILD=0 INSTALL_DOCKER=0 ENV_ONLY=0

usage() {
  cat <<'USAGE'
Uso: scripts/vps/install.sh [opciones]

Modo por defecto («sin puertos abiertos», recomendado): el bot de Telegram usa SONDEO; no hace falta dominio, TLS ni puertos de
entrada. Todo queda en 127.0.0.1 y el panel/n8n se abren por túnel SSH.

Opciones:
  --domain <host>     modo webhook con HTTPS público (p. ej. n8n.ejemplo.com): publica 80/443 SOLO para /webhook/* de n8n.
  --email <correo>    correo de la cuenta ACME (obligatorio con --domain; avisos de caducidad de Let's Encrypt).
  --llm-url <url>     URL del servidor de modelos (Ollama u OpenAI-compatible) vista desde Docker; se guarda en OLLAMA_BASE_URL.
                      Por defecto se deja lo que haya en docker.env.
  --no-build          no reconstruye la imagen (usa la existente).
  --install-docker    en Debian/Ubuntu instala Docker con los PAQUETES DE LA DISTRO (apt: docker.io + docker-compose-v2). Necesita root/sudo.
                      Si tu distro no los trae, sigue las instrucciones oficiales: https://docs.docker.com/engine/install/
  --env-only          solo crea/completa docker.env y termina (no toca Docker).
  --dry-run           imprime cada paso sin ejecutar ni escribir nada.
  --help              esta ayuda.

Variable opcional: CMS_ENV_FILE = ruta de docker.env (por defecto <repo>/docker.env).
USAGE
}

while [ $# -gt 0 ]; do
  case "$1" in
    --domain) [ $# -ge 2 ] || die "--domain necesita un valor"; DOMAIN=$2; shift 2 ;;
    --email) [ $# -ge 2 ] || die "--email necesita un valor"; EMAIL=$2; shift 2 ;;
    --llm-url) [ $# -ge 2 ] || die "--llm-url necesita un valor"; LLM_URL=$2; shift 2 ;;
    --no-build) NO_BUILD=1; shift ;;
    --install-docker) INSTALL_DOCKER=1; shift ;;
    --env-only) ENV_ONLY=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    --help | -h) usage; exit 0 ;;
    *) usage >&2; die "opción desconocida: $1" ;;
  esac
done

# ---- validación de opciones ----
if [ -n "$DOMAIN" ]; then
  [[ "$DOMAIN" =~ ^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$ ]] || die "--domain no parece un nombre de host válido: $DOMAIN"
  [ -n "$EMAIL" ] || [ -n "$(env_get "$ENV_FILE" ACME_EMAIL)" ] || die "--domain necesita --email <correo> (cuenta ACME)"
fi
[ -z "$EMAIL" ] || [[ "$EMAIL" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]] || die "--email no parece un correo válido"
if [ -n "$LLM_URL" ]; then
  [[ "$LLM_URL" =~ ^https?://[^[:space:]]+$ ]] || die "--llm-url debe empezar por http:// o https://"
  LLM_URL=${LLM_URL%/}
  LLM_URL=${LLM_URL%/v1/chat/completions}   # se guarda la base; el nodo «Configuración» de n8n lleva la ruta completa
fi

if [ "$DRY_RUN" = 1 ]; then say "MODO SIMULACIÓN (--dry-run): no se ejecuta ni se escribe nada."; fi
cd "$ROOT"

# ---- 1. Docker ----
step "1/6 Comprobar Docker y Compose v2"
if [ "$INSTALL_DOCKER" = 1 ] && ! { command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; }; then
  command -v apt-get >/dev/null 2>&1 || die "--install-docker solo funciona con apt (Debian/Ubuntu). Instala Docker según https://docs.docker.com/engine/install/"
  say "Instalando Docker con los paquetes de la distro (docker.io, docker-compose-v2), NO con un script de terceros."
  SUDO=""; [ "$(id -u)" = 0 ] || SUDO="sudo"
  run $SUDO apt-get update
  run $SUDO apt-get install -y docker.io docker-compose-v2
  run $SUDO systemctl enable --now docker
  say "Para usar docker sin sudo: sudo usermod -aG docker \$USER (y vuelve a entrar en la sesión)."
fi
if [ "$ENV_ONLY" = 1 ]; then
  say "--env-only: no se comprueba Docker."
elif [ "$DRY_RUN" = 1 ]; then
  if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then say "docker y docker compose v2: presentes."; else
    warn "docker o «docker compose» v2 no están. Instálalos con https://docs.docker.com/engine/install/ o usa --install-docker (Debian/Ubuntu)."; fi
else
  need_docker
  say "docker $(docker --version | awk '{print $3}' | tr -d ,) y $(docker compose version --short): correctos."
fi

# ---- 2. Recursos ----
step "2/6 Comprobar RAM y disco"
mem_mb=$(awk '/^MemTotal:/ { printf "%d", $2 / 1024 }' /proc/meminfo 2>/dev/null || echo 0)
disk_gb=$(df -Pk "$ROOT" 2>/dev/null | awk 'NR == 2 { printf "%d", $4 / 1048576 }' || echo 0)
say "RAM: ${mem_mb} MB · disco libre en el repositorio: ${disk_gb} GB"
[ "${mem_mb:-0}" -ge 4000 ] || warn "menos de 4 GB de RAM: no basta para el stack (postgres, redis, API, workers, n8n)."
{ [ "${mem_mb:-0}" -lt 4000 ] || [ "${mem_mb:-0}" -ge 8000 ]; } || say "Con 4-8 GB de RAM el panel y n8n van bien, pero el render de vídeo irá justo; un modelo de lenguaje local no cabe (usa un endpoint externo o tu equipo)."
[ "${disk_gb:-0}" -ge 20 ] || warn "menos de 20 GB libres: las imágenes de Docker y los vídeos necesitan sitio."

# ---- 3. docker.env ----
step "3/6 Preparar docker.env (secretos generados con openssl; nunca se muestran)"
command -v openssl >/dev/null 2>&1 || die "falta openssl (necesario para generar los secretos)"
gen_hex() { openssl rand -hex 32; }
gen_b64() { openssl rand -base64 32; }
if [ "$DRY_RUN" = 1 ]; then
  if [ -f "$ENV_FILE" ]; then say "[dry-run] docker.env existe: solo se añadirían las claves que falten o estén vacías."; else
    say "[dry-run] se crearía docker.env desde docker.env.example con chmod 600."; fi
  say "[dry-run] claves generadas si faltan: API_KEY, POSTGRES_PASSWORD, N8N_ENCRYPTION_KEY, CREDENTIALS_ENCRYPTION_KEY."
else
  if [ ! -f "$ENV_FILE" ]; then
    [ -f "$ROOT/docker.env.example" ] || die "falta docker.env.example"
    (umask 077; cp "$ROOT/docker.env.example" "$ENV_FILE")
    chmod 600 "$ENV_FILE"
    say "docker.env creado desde docker.env.example."
  else
    say "docker.env ya existe: no se sobreescribe; solo se completan las claves que falten."
  fi
  for key in API_KEY POSTGRES_PASSWORD N8N_ENCRYPTION_KEY CREDENTIALS_ENCRYPTION_KEY; do
    if [ -n "$(env_get "$ENV_FILE" "$key")" ]; then
      say "  $key: ya definida (se conserva)."
    else
      if [ "$key" = CREDENTIALS_ENCRYPTION_KEY ]; then env_set "$ENV_FILE" "$key" "$(gen_b64)"; else env_set "$ENV_FILE" "$key" "$(gen_hex)"; fi
      say "  $key: generada."
    fi
  done
  api_key_now=$(env_get "$ENV_FILE" API_KEY)
  [ "${#api_key_now}" -ge 32 ] || warn "API_KEY de docker.env tiene menos de 32 caracteres: cámbiala (openssl rand -hex 32), la API la exige larga."
  chmod 600 "$ENV_FILE"
  say "Guarda una copia de docker.env en un sitio seguro: sin CREDENTIALS_ENCRYPTION_KEY y N8N_ENCRYPTION_KEY los datos cifrados no se recuperan."
fi

# Modo y variante (no son secretos): las opciones explícitas mandan sobre lo que haya.
if [ -n "$DOMAIN" ]; then
  MODE=domain
else
  MODE=$(install_mode)
  if [ "$MODE" = domain ]; then DOMAIN=$(env_get "$ENV_FILE" CMS_DOMAIN); fi
fi
if [ "$MODE" = domain ]; then VARIANT=webhook; else VARIANT=local; fi
if [ "$DRY_RUN" = 1 ]; then
  say "[dry-run] modo: $MODE · variante del bot: $VARIANT${DOMAIN:+ · dominio: $DOMAIN}"
  [ -z "$LLM_URL" ] || say "[dry-run] OLLAMA_BASE_URL=$LLM_URL en docker.env"
else
  env_set "$ENV_FILE" N8N_BOT_VARIANT "$VARIANT"
  if [ "$MODE" = domain ]; then
    env_set "$ENV_FILE" CMS_DOMAIN "$DOMAIN"
    [ -z "$EMAIL" ] || env_set "$ENV_FILE" ACME_EMAIL "$EMAIL"
  fi
  [ -z "$LLM_URL" ] || env_set "$ENV_FILE" OLLAMA_BASE_URL "$LLM_URL"
  say "Modo: $MODE · variante del bot: $VARIANT${DOMAIN:+ · dominio: $DOMAIN}"
fi
if [ "$ENV_ONLY" = 1 ]; then say "--env-only: listo."; exit 0; fi

# ---- 4. Stack ----
step "4/6 Levantar el stack"
if [ "$NO_BUILD" = 1 ]; then BUILD=(); else BUILD=(--build); fi
if [ "$DRY_RUN" = 1 ]; then
  if [ "$MODE" = domain ]; then say "[dry-run] docker compose -f docker-compose.full.yml -f docker-compose.vps.yml --env-file docker.env up -d ${BUILD[*]:-}"
  else say "[dry-run] docker compose -f docker-compose.full.yml --env-file docker.env up -d ${BUILD[*]:-}"; fi
else
  compose up -d "${BUILD[@]}"
fi

# ---- 5. Esperar la API ----
step "5/6 Esperar a la API (/health)"
if [ "$DRY_RUN" = 1 ]; then say "[dry-run] esperar a http://127.0.0.1:3100/health (hasta ~5 min)"; else
  wait_api || die "la API no responde en 5 min. Mira: docker compose -f docker-compose.full.yml --env-file docker.env logs api migrate"
  say "API lista."
fi

# ---- 6. Importar workflows ----
step "6/6 Importar la credencial y los workflows (feeds + bot: variante «$VARIANT»)"
if [ "$DRY_RUN" = 1 ]; then
  say "[dry-run] si n8n aún no tiene el workflow de feeds: docker compose ... --profile import run --rm -e N8N_BOT_VARIANT=$VARIANT n8n-import"
else
  sleep 5
  if compose exec -T n8n n8n list:workflow 2>/dev/null | grep -qF "feeds RSS"; then
    say "n8n ya tiene los workflows importados: no se vuelve a importar (duplicaría y desactivaría el bot)."
    say "Para reimportar: bórralos en n8n y ejecuta scripts/vps/update.sh --reimport."
    # cambio de modo (local <-> dominio): el bot importado puede ser la otra variante
    if ! compose exec -T n8n n8n list:workflow 2>/dev/null | grep -qF "$(bot_name_fragment "$VARIANT")"; then
      say "AVISO: n8n no tiene el bot de la variante «$VARIANT» (¿cambiaste de modo?). Desactiva en n8n el bot antiguo"
      say "       e importa el nuevo con: scripts/vps/update.sh --reimport   (no dejes los dos activos con el mismo bot)."
    fi
  else
    import_workflows "$VARIANT"
  fi
fi


# ---- Pasos manuales ----
if [ "$DRY_RUN" = 1 ]; then say; say "SIMULACIÓN TERMINADA (no se ha hecho nada). Tras una instalación real quedarían estos pasos manuales:"; else say; say "INSTALACIÓN TERMINADA. Quedan estos pasos, que no se pueden automatizar:"; fi
cat <<'TXT'
========================================================================

1) Cortafuegos del VPS (si usas ufw):
     sudo ufw allow OpenSSH
TXT
if [ "$MODE" = domain ]; then
  say "     sudo ufw allow 80/tcp"
  say "     sudo ufw allow 443/tcp"
  say "     (y que el DNS de ${DOMAIN} apunte a la IP de este VPS antes de que Caddy pida el certificado)"
else
  say "     (no abras ningún otro puerto: en este modo no hace falta ninguno más)"
fi
cat <<'TXT'
     sudo ufw enable

2) Abre el panel y n8n por túnel SSH, desde TU equipo (cambia usuario y host):
     ssh -L 3100:127.0.0.1:3100 -L 5679:127.0.0.1:5679 usuario@vps.ejemplo.com
   Panel:  http://127.0.0.1:3100/admin     n8n:  http://127.0.0.1:5679
   (la API_KEY del panel está en docker.env; léela en el VPS, no la pegues en chats ni repositorios)

3) En Telegram, habla con @BotFather: /newbot y copia el token. Consigue tu id de chat (p. ej. con @userinfobot).

4) En n8n: crea el usuario propietario y, en Credentials, «Telegram bot» (el token) y «LLM key»
   (Header Auth «Authorization» = «Bearer <clave>»; con Ollama sin clave, cualquier valor).
   La credencial «Media Factory API key» ya la creó el importador.

5) Abre el workflow importado del bot y, en el nodo «Configuración», pon ownerChat (tu id de chat; vacío = el bot no atiende a nadie),
   llmUrl y llmModel. IMPORTANTE: llmUrl lo usa n8n DESDE DENTRO de Docker, así que 127.0.0.1 NO sirve: pon la URL de tu servidor de
   modelos alcanzable desde el contenedor (endpoint externo, o la IP privada de tu equipo por VPN) terminada en /v1/chat/completions.
   Asigna la credencial «Telegram bot» al nodo disparador y a los nodos de Telegram.

6) Activa el workflow (interruptor «Active»).
TXT
if [ "$MODE" = domain ]; then
  say "   Al activarlo, n8n registra el webhook en Telegram con https://${DOMAIN}/webhook/... (necesita el certificado ya emitido)."
  say "   El editor de n8n NO está en Internet: solo /webhook/* responde; el resto da 404."
  say "   Si el editor no te deja entrar por http://127.0.0.1:5679 (cookie segura), añade al túnel -L 18443:127.0.0.1:18443 y abre https://localhost:18443 (certificado local: aviso del navegador)."
else
  say "   Con sondeo no se abre ningún puerto de entrada: el bot pregunta a Telegram cada pocos segundos."
fi
say "========================================================================"
