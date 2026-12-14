# Instalación en un VPS Linux (n8n + bot de Telegram)

Guía para dejar el stack «todo en 1» (API, workers, Postgres, Redis, n8n y el bot de Telegram) en un VPS Linux con tres órdenes.
Los scripts están en `scripts/vps/` (bash). Todo lo de esta página usa nombres de ejemplo (`ejemplo.com`): sustituye los tuyos y no pegues
claves, tokens ni ids de chat en el repositorio.

## Requisitos

- Un VPS con Debian/Ubuntu (otras distribuciones sirven si ya tienen Docker Engine y el plugin Compose v2).
- **Mínimo razonable: 4 GB de RAM, 2 vCPU y 20 GB de disco.** El render de vídeo (FFmpeg) va justo con menos de 8 GB. Un modelo de lenguaje
  local no cabe en un VPS así: usa un endpoint externo compatible con OpenAI o tu equipo por una red privada (ver [NEXT_STEPS.md](NEXT_STEPS.md)).
- `docker` y `docker compose` v2. Si faltan, la orden oficial está en <https://docs.docker.com/engine/install/>. `install.sh --install-docker`
  instala en Debian/Ubuntu los **paquetes de la distro** (`docker.io` y `docker-compose-v2`) con apt; no descarga ni ejecuta scripts de terceros.
  Si tu distro no trae `docker-compose-v2`, sigue las instrucciones oficiales.
- `openssl` (para generar los secretos) y `git`.

## Instalación en 3 órdenes

```bash
git clone <url-de-tu-repositorio> community-manager-spread && cd community-manager-spread
scripts/vps/install.sh --llm-url http://<servidor-de-modelos>:11434     # modo recomendado: sin puertos abiertos
# o, con webhook HTTPS público:  scripts/vps/install.sh --domain n8n.ejemplo.com --email tu@ejemplo.com
```

`--llm-url` es opcional (por defecto se deja lo que haya en `docker.env`). Prueba antes con `scripts/vps/install.sh --dry-run`: imprime cada
paso sin ejecutar ni escribir nada. Otras opciones: `--no-build`, `--install-docker`, `--env-only` (solo crea `docker.env`), `--help`.

El script, de forma idempotente (puedes repetirlo):

1. comprueba Docker y Compose v2, y avisa si la RAM o el disco son escasos;
2. crea `docker.env` desde `docker.env.example` con secretos generados con `openssl rand` (`API_KEY` y `POSTGRES_PASSWORD` y `N8N_ENCRYPTION_KEY`
   de 64 hex; `CREDENTIALS_ENCRYPTION_KEY` base64 de 32 bytes), `chmod 600`. **Nunca imprime los secretos ni sobreescribe un `docker.env`
   existente**: solo completa las claves que falten o estén vacías;
3. levanta el stack, espera a `/health` de la API e importa la credencial «Media Factory API key» y los workflows (feeds + **una** variante del bot);
4. imprime los pasos manuales que quedan (abajo).

**Guarda una copia de `docker.env` fuera del VPS**: sin `CREDENTIALS_ENCRYPTION_KEY` y `N8N_ENCRYPTION_KEY` no se descifran ni las cuentas de redes
ni las credenciales de n8n.

## Los dos modos

```
MODO POR DEFECTO «sin puertos abiertos» (sondeo)           MODO --domain (webhook HTTPS)

 Internet                                                   Internet
    ▲  (solo SALIDA: n8n pregunta a Telegram)                  │ 80/443
    │                                                          ▼
 ┌──────────────── VPS ────────────────┐                    ┌──────────────── VPS ────────────────┐
 │ n8n (bot «local», sondeo)           │                    │ caddy-public ──/webhook/* ──▶ n8n    │
 │ API/panel 127.0.0.1:3100            │                    │   (todo lo demás: 404)              │
 │ n8n       127.0.0.1:5679            │                    │ API/panel 127.0.0.1:3100            │
 │ Postgres, Redis: sin puertos        │                    │ n8n       127.0.0.1:5679            │
 └─────────▲───────────────────────────┘                    │ Postgres, Redis: sin puertos        │
           │ túnel SSH (tu equipo)                          └─────────▲───────────────────────────┘
        tú ┘                                                           │ túnel SSH (tu equipo)
```

| | Por defecto (sondeo) | `--domain` (webhook) |
| --- | --- | --- |
| Bot importado | `telegram-video-bot-local.json` | `telegram-video-bot.json` |
| Dominio / TLS | no hace falta | dominio propio apuntando al VPS; certificado ACME (Let's Encrypt) |
| Puertos entrantes | ninguno salvo SSH | SSH + 80 y 443 |
| Fichero de compose | `docker-compose.full.yml` | `docker-compose.full.yml` + `docker-compose.vps.yml` |
| Quién ve Internet | nadie | solo `/webhook/*` y `/webhook-test/*` de n8n |

El importador (`n8n-import`) toma `N8N_BOT_VARIANT=local|webhook` (por defecto `local`; el instalador lo fija según el modo) e importa **solo una**
variante: activar las dos duplicaría el procesamiento de cada mensaje. Con `--domain` se añade `CMS_DOMAIN` y `ACME_EMAIL` a `docker.env`
(el correo es obligatorio) y n8n arranca con `WEBHOOK_URL`, `N8N_PROTOCOL=https`, `N8N_SECURE_COOKIE=true` y `N8N_PROXY_HOPS=1`.
El editor de n8n, la API y el panel **no** se publican en el modo dominio: n8n no separa el webhook del editor en un mismo puerto, así que
el Caddy público (`infra/caddy/Caddyfile.vps`) solo deja pasar esas dos rutas y responde 404 a todo lo demás.

## Pasos manuales (no se pueden automatizar)

1. **Cortafuegos:** `sudo ufw allow OpenSSH`; en modo dominio, además `sudo ufw allow 80/tcp` y `sudo ufw allow 443/tcp`; luego `sudo ufw enable`.
   El DNS de tu dominio debe apuntar ya al VPS antes de arrancar el modo dominio (si no, Caddy no consigue el certificado).
2. **Bot:** en Telegram, con @BotFather, `/newbot` y copia el token. Obtén tu id de chat (p. ej. con @userinfobot).
3. **n8n:** crea el usuario propietario; en Credentials añade «Telegram bot» (el token) y «LLM key» (Header Auth `Authorization` = `Bearer <clave>`).
4. **Nodo «Configuración»** del workflow del bot: `ownerChat` (tu id de chat; vacío = el bot no atiende a nadie), `llmUrl`, `llmModel`.
   `llmUrl` lo usa n8n desde dentro de Docker: `127.0.0.1` apunta al propio contenedor y **no** sirve; pon una URL alcanzable desde el contenedor
   (endpoint externo o IP privada de tu equipo por VPN) acabada en `/v1/chat/completions`. Asigna la credencial «Telegram bot» a los nodos de Telegram.
5. **Activa** el workflow.

## Abrir el panel y n8n por túnel SSH

Desde tu equipo (usuario y host de ejemplo):

```bash
ssh -L 3100:127.0.0.1:3100 -L 5679:127.0.0.1:5679 usuario@vps.ejemplo.com
```

Panel: `http://127.0.0.1:3100/admin` (la `API_KEY` está en `docker.env`). n8n: `http://127.0.0.1:5679`. En modo dominio, si el editor
rechaza la cookie segura por HTTP, añade `-L 18443:127.0.0.1:18443` y abre `https://localhost:18443` (certificado de la CA interna de Caddy).

## Copias de seguridad

```bash
scripts/vps/backup.sh                 # → ~/cms-backups/<fecha-hora>/ (o --dest <dir>, o CMS_BACKUP_DIR)
```

Crea `postgres.sql.gz` (`pg_dump` desde el contenedor), `cms_data.tgz` (vídeos y ficheros), `n8n_data.tgz` (workflows y credenciales cifradas) y una copia de
`docker.env`, todo con `chmod 600` en una carpeta `700`. **Contiene secretos**: cífrala y guárdala fuera del VPS.

Restauración manual, con el stack parado (`docker compose -f docker-compose.full.yml --env-file docker.env down`) y sobre una instalación limpia:

```bash
cp <copia>/docker.env docker.env && chmod 600 docker.env
docker compose -f docker-compose.full.yml --env-file docker.env up -d postgres          # solo la base de datos
gunzip -c <copia>/postgres.sql.gz | docker compose -f docker-compose.full.yml --env-file docker.env exec -T postgres psql -U media media
for v in cms_data n8n_data; do   # el nombre del volumen lleva el prefijo del proyecto: media-engine-full_
  docker run --rm --network none -v media-engine-full_$v:/dst -v <copia>:/in:ro --entrypoint tar postgres:16 xzf /in/$v.tgz -C /dst
done
docker compose -f docker-compose.full.yml --env-file docker.env up -d                  # (en modo dominio, añade -f docker-compose.vps.yml)
```

## Actualizar

```bash
scripts/vps/update.sh            # git pull --ff-only, reconstruye, relanza; el servicio «migrate» aplica las migraciones
scripts/vps/update.sh --reimport # además reimporta credencial y workflows (variante según N8N_BOT_VARIANT)
```

`--reimport` crea workflows **nuevos** en n8n (duplicaría los existentes) y los deja desactivados: borra antes los antiguos y reactiva el bot. Usa
`--no-pull`, `--no-build` o `--dry-run` si lo necesitas. Antes de actualizar, haz una copia.

## Desinstalar

```bash
scripts/vps/uninstall.sh
```

Detiene y elimina los contenedores y luego pregunta si borrar también los **volúmenes** (Postgres, vídeos, n8n, certificados). Solo los borra si escribes
literalmente `BORRAR-VOLUMENES`; cualquier otra respuesta los conserva. No borra `docker.env` ni el repositorio.

## Seguridad: qué queda expuesto

| Componente | Modo por defecto | Modo `--domain` |
| --- | --- | --- |
| SSH | el que ya tengas | el que ya tengas |
| API y panel (3100) | solo `127.0.0.1` | solo `127.0.0.1` |
| n8n editor (5679) | solo `127.0.0.1` | solo `127.0.0.1`; por Internet, 404 |
| HTTPS de loopback (18443, 8444) | solo `127.0.0.1` | solo `127.0.0.1` |
| Postgres, Redis, SearXNG | sin puertos publicados | sin puertos publicados |
| 80/443 | cerrados | Caddy: solo `/webhook/*` y `/webhook-test/*` hacia n8n; el resto 404 |

Se mantienen `no-new-privileges`, `cap_drop`, `read_only` y los límites del compose principal; el Caddy público añade solo `NET_BIND_SERVICE`.
`docker.env` queda en `chmod 600`, está en `.gitignore` y nunca se imprime. Solo el chat definido en `ownerChat` manda al bot.
El webhook de Telegram es un punto de entrada público (aunque `/webhook/<id>/webhook` lleva un identificador largo): si no necesitas HTTPS público, usa
el modo por defecto. Con el sondeo, n8n guarda unas 28.000 ejecuciones al día; el compose ya las poda a 24 h.

## Qué NO se ha probado

Verificado en el contenedor de desarrollo: sintaxis de los scripts, `--help`, `--dry-run`, la generación real de `docker.env` (permisos 600, longitudes,
idempotencia, sin secretos por pantalla), `docker compose config` con y sin la superposición y la lógica de elección de variante del importador.
**No se ha ejecutado** en un VPS real: el arranque del stack con `install.sh`, `--install-docker`, la importación real en n8n, la emisión ACME
de Caddy ni la validación de `Caddyfile.vps` con `caddy validate`, el webhook de Telegram con HTTPS, `backup.sh`/restauración, `update.sh` ni `uninstall.sh`.
