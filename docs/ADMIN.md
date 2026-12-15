# Panel `/admin`: mapa de secciones, acciones y accesibilidad

`http://127.0.0.1:3100/admin` (la clave es tu `API_KEY`). Las páginas son públicas pero inertes; los datos pasan siempre por la API key.

## Menú (9 entradas, 4 grupos) y pestañas

Las secciones afines son **pestañas** dentro de una entrada: la tira de pestañas va sobre la vista (`role="tablist"`, flechas ← →, Inicio/Fin), el menú marca la **entrada padre** y el `h1`/título del documento son los de la sección concreta. Cada pestaña sigue teniendo su URL (`#/producto`, `#/webgl`, `#/feeds`, `#/retencion`, `#/auditoria`). El modelo vive en `core/router.js` (`NAV`, `SECTIONS`, `LABEL`, `parentOf`, `tabsOf`); la paleta `Ctrl K` lista todas las rutas con «Grupo › Entrada» como pista; `tests/admin-nav.test.ts` exige que toda vista sea alcanzable y toda pestaña tenga padre.

| Grupo | Entrada (pestañas) | Para qué sirve | Acciones principales |
|---|---|---|---|
| **Trabajo** | **Revisión** | La cola de decisiones humanas: guiones y vídeos por aprobar, de uno en uno | Aprobar (`A`), rechazar (`R` dos veces), editor completo (`E`), saltar (`→`); editar el guion en el sitio; **corregir los avisos con Ollama**; elegir en qué redes publicar y el texto/etiquetas |
| | **Crear** · *Publicación* | El flujo de la terminal: feed, URL, tema o texto propio → noticia → Ollama → render → aprobación → publicar | Elegir fuente (los feeds se **filtran y ordenan por categoría**, nota, nombre o país) y noticia, confirmar, crear, seguir el proceso en la misma pantalla. En el modo **Tema**: *Buscar noticias*, *Bolsa: analizar tema*, *Tema verificado* y **Tutorial de bolsa** (elegir 2-3 conceptos, hasta 4, de 39; tema libre sin contraste, sin fotos de fondo; ver [MARKET.md](MARKET.md#tutoriales-de-conceptos-de-bolsa-tema-libre)) |
| | · *Guion de producto* (`#/producto`) | Documento de rodaje (escenas, ganchos, CTA, tomas) para grabar a mano; no crea ni publica nada | Rellenar producto, público, transformación, objetivo, duración y tono → «Generar guion» |
| | · *WebGL (creativo)* (`#/webgl`) | Sección creativa aislada, ver [WEBGL.md](WEBGL.md) | |
| **Contenido** | **Vídeos** | Biblioteca y editor de cada vídeo | Cambiar título, texto, categoría, iconos de cada escena y fondos (búsqueda en Openverse/Pixabay); **reordenar iconos y fondos arrastrando o con botones ‹ ›**; **subir una imagen propia** como fondo o **superpuesta** (logotipo/marca, posición, tamaño y transparencia); guardar y **regenerar** |
| | **Noticias** · *Noticias* | El pipeline completo de noticias | Filtrar por estado, buscar, abrir en Revisión o en el editor |
| | · *Feeds* (`#/feeds`) | Catálogo de feeds validados (A/B/C/X) | Buscar (`/`), filtrar, ordenar, suscribir a n8n en bloque, validar una selección |
| | **Clips de vídeo** | Biblioteca de clips para las escenas, ver [CLIPS.md](CLIPS.md) | |
| **Canal** | **Marca** | Perfiles de marca del canal (aspecto, narrador, ritmo y guion de cada vídeo) | |
| | **Cuentas** | Redes conectadas | «Conectar una cuenta»: asistente con pasos y enlaces oficiales por red (YouTube, Facebook/Instagram, LinkedIn, X, TikTok, Telegram); Reconectar, Desconectar y Activar/Desactivar (con confirmación). Las cuentas nuevas nacen desactivadas. Requiere `CREDENTIALS_ENCRYPTION_KEY`; la redirección es `http://127.0.0.1:3100/oauth/callback/<red>` (cambiable con `OAUTH_REDIRECT_BASE`) |
| | **Publicaciones** | Resultado de cada envío por red (vista Lista o Calendario) | Reintentar, reconciliar, resolver a mano (publicaciones en duda); filtrar por estado y red |
| **Análisis** | **Análisis** · *Panorama 360°* | Embudo SPREAD, rendimiento por plataforma, actividad, fuentes y errores | Solo lectura; los avisos llevan a la sección que los resuelve |
| | · *Retención real* (`#/retencion`) | Vistas, retención y me gusta de cada red | Solo lectura |
| | · *Auditoría* (`#/auditoria`) | Quién hizo qué y cuándo | Filtrar por actor, acción u objetivo |

**Qué se sintetizó respecto a la fase 1:** «Resumen» se eliminó (lo cubre Panorama), «Guiones» también (era una copia de Revisión, que además permite editar y corregir) y «Calendario» pasó a ser una vista de Publicaciones. Después, 13 secciones en 6 grupos pasaron a 9 entradas en 4 grupos (las afines son pestañas) y se añadió **Marca**. Las que requieren acción llevan un contador (Revisión: pendientes; Publicaciones: fallidas o en duda).

## Arquitectura del código (módulos ES por dominio)

El panel ya no es un único `app.js`: son módulos ES en `apps/api/src/admin/`, cargados desde `index.html` con
`<script type="module" src="/admin/main.js">` (la CSP sigue siendo `script-src 'self'`; el servidor solo sirve los módulos que
lista al arrancar). Las dependencias van hacia dentro y lo exige `tests/admin-architecture.test.ts`:

| Capa | Ficheros | Qué hace |
| ---- | -------- | -------- |
| `core/` | `dom`, `format`, `state`, `api`, `net`, `prefs`, `router` | DOM seguro (solo `textContent`), formato, estado de la sesión (`ui`), cliente de la API, red, preferencias y rutas |
| `features/` | `editorial`, `sources`, `dashboard`, `videos`, `articles`, `product`, `clips`, `publishing`, `accounts`, `brand`, `analytics`, `audit`, `shared` | Una sección (contexto) por fichero; lo que usan varias, en `shared` |
| `shell/` | `navigation`, `tabs`, `views` | Menú, tira de pestañas, paleta, ayuda, pintado de la sección y registro de vistas |
| `main.js` | | Arranque (avisos de red, ruta inicial, atajos y primer pintado) |

- **Estado:** lo que antes eran variables globales (clave, sección, ruta…) vive en `ui` (`core/state.js`).
- **Sin ciclos hacia `shell`:** `core/router.js` exporta `render`, que delega en la función que registra `shell/navigation.js` al cargar;
  así `core` y `features` navegan sin depender de `shell`.
- **Una sección no importa otra** (solo `features/shared`); dentro de una sección grande sus módulos sí se importan entre sí.
- **Secciones grandes, por responsabilidades:** `features/editorial/` = `create/` («Crear › Publicación»: `view`, pasos `source-step`,
  `pick-step`, `confirm-step`, `feeds`, `context` y `modes/` con una estrategia por modo de entrada: `feeds`, `url`, `sports`, `text`
  y `topic` con `topic-literal`, `topic-dossier`, `topic-verify`, `topic-tutorial`) y `review/` («Revisión»: `view`, `queue`, `head`,
  `actions`, `cards`, `body`, `keys`). Cada pieza recibe el **contexto de su vista** como primer parámetro (`NV`, `SB`, `TB`, `RV`): lo
  que usa de la vista, explícito; las `let` compartidas van con *getter/setter*.
- **Refactorizar sin cambiar la interfaz:** `node scripts/dev/panel-snapshot.cjs . antes.json` (y lo mismo después) guarda el DOM de las
  12 secciones, la paleta y la ayuda con la API simulada de la demo y el reloj fijo, y los errores de consola; `cmp` debe dar igual.

## Teclado

`Ctrl K` paleta «Ir a…» · `?` ayuda · `/` buscar (Noticias › Feeds) · `A` `R` `E` `→` en Revisión · `Esc` cierra diálogos y paneles · `Tab` / `Mayús+Tab` navegan · «Saltar al contenido» con el primer `Tab`.
Los atajos de **una sola tecla** se pueden desactivar con el botón «Atajos» de la cabecera (WCAG 2.1.4); `Ctrl K` y la navegación normal no dependen de eso.

## Accesibilidad

Objetivo: **WCAG 2.2 nivel AA**. Lo que se hizo:

- Estructura: regiones (`banner`, `nav`, `main`), un `h1` por sección (el foco va a él al cambiar de sección y el título de la pestaña lo refleja), `aria-current` en la sección activa, enlace «Saltar al contenido».
- Contraste: paleta calculada (texto ≥ 4,5:1, bordes de controles ≥ 3:1) en tema **claro y oscuro**; tema automático (el del sistema) o manual; soporta `forced-colors` y `prefers-reduced-motion`.
- Teclado y foco: contorno de foco visible en todo, diálogos nativos (`<dialog>`: foco atrapado, `Esc`, el foco vuelve a quien lo abrió) en lugar de `confirm()`/`prompt()`, tablas desplazables con foco.
- Información no solo por color: los estados llevan texto en español («Vídeo por aprobar», «En duda»…); los avisos correctos duran 6 s en una región `status` y los errores se quedan hasta cerrarlos en una región `alert`.
- Tablas con título y cabeceras `scope`; controles con nombre accesible; objetivos táctiles ≥ 24 px (≥ 44 px en móvil); sin desbordamiento horizontal desde 320 px.

### Cómo se comprueba

```powershell
npm test                                           # tests/admin-a11y.test.ts: paleta, estructura y reglas estáticas (sin navegador)
$env:CMS_URL="http://127.0.0.1:3100"; $env:CMS_KEY="<tu API_KEY>"
npm run a11y:audit                                 # 9 secciones: nombres, encabezados, contraste real, tamaño, foco, reflow
npm run a11y:audit -- --theme dark --width 375     # oscuro y móvil
node tools/ui-tour.cjs                             # recorrido funcional de las 10 secciones (estados vacíos, filtros, tutorial, móvil)
npm run a11y:flows                                 # 19 flujos con teclado (saltar, paleta, diálogos, atajos, tema, clave incorrecta…)
```
(Las dos últimas usan Playwright, que no es dependencia del proyecto: instálalo globalmente y exporta `NODE_PATH`.)

### Límites conocidos

- Las comprobaciones automáticas detectan lo mecánico; **no se ha revisado con un lector de pantalla** (NVDA/JAWS/VoiceOver) ni con usuarios con discapacidad. Es lo siguiente a hacer.
- La paleta de comandos y el panel lateral de Feeds usan roles básicos, no el patrón completo de *combobox*/*listbox* de WAI-ARIA.
- El contraste de texto sobre fotos o sobre el reproductor de vídeo no se evalúa; los vídeos generados no llevan subtítulos incrustados accesibles aparte (los subtítulos están quemados en la imagen) ni descripción de audio.
- Solo español; los textos no están preparados para traducirse.


## Diseño y navegación (v3)

- **Estilo:** colores del logotipo (cian → magenta sobre negro), esquinas rectas, sombras duras y tipografía monoespaciada del sistema (sin fuentes externas: la CSP no las permite). Tema oscuro por defecto; el botón «Tema» cicla oscuro → auto → claro.
- **Botones:** todos con la misma altura (34 px), relleno y tipografía; solo cambian de color según su función (acento, correcto, peligro).
- **Movimiento:** entrada de cada página con pasos (`steps()`), pulsación de botones y cursor parpadeante en el título. Se desactiva con «reducir movimiento» del sistema.
- **Rutas:** cada sección tiene URL (`/admin#/videos`, `#/cuentas`…; las pestañas también: `#/feeds`) y el editor de un vídeo también (`#/videos/<id>`): Atrás/Adelante funcionan y se puede guardar o compartir el enlace (siempre pide la clave).

- **Búsqueda de feeds (Crear › Publicación):** escribir no repinta la pantalla: el campo conserva el foco y lo escrito, solo se rehace la lista (pausa de 250 ms, `Intro` busca ya), aparece «Buscando…» y las respuestas que llegan fuera de orden se descartan. Categoría y orden también actualizan solo la lista.
- **Si Ollama no responde:** el guion hace **3 intentos como máximo** (pausas de 3 y 6 s, ≈ 10 s en total) y se para. Antes de crear un vídeo, el panel comprueba Ollama; si no responde (o falta el modelo) **no crea nada** y te lo explica con los comandos para copiar (`ollama serve`, `ollama list`, `ollama pull <modelo>`, el perfil `ollama` de Docker). Si falla durante el guion, el paso **«Guion IA»** se marca con «!» y aparece el mismo aviso con **Comprobar de nuevo** (también se comprueba solo cada 4 s) y **Reintentar el guion**, que no gasta otro intento si Ollama sigue apagado. El panel **no puede arrancar programas de tu equipo**: lo arrancas tú y él lo detecta. Lo que escribías (URL, tema o texto propio) se conserva.
- **El paso que parpadea** en el indicador es el que trabaja de verdad: «P» mientras Ollama escribe el guion y «E» mientras se renderiza (antes parpadeaba siempre «E»).
- **Vistas previas de fondos (Openverse, Flickr, Pixabay):** el servidor las descarga con **como mucho 3 a la vez** (el navegador pide muchas de golpe y las APIs limitan por ráfaga), reintenta una vez los fallos pasajeros (429, 5xx, tiempo agotado) y, si la miniatura falla, **prueba con la imagen original**. Si no hay forma, la tarjeta muestra «Sin vista previa» con el motivo (`miniatura: HTTP 424 · original: HTTP 403`) y se puede elegir igualmente. Un rechazo de una API de miniaturas ya no pone ese servidor en pausa para el resto de imágenes.
- **Publicaciones → Fallidas:** incluye también las **noticias que no llegaron a publicarse** porque su guion o vídeo no se pudo generar (p. ej. Ollama apagado), con el motivo y un botón **Reintentar** para las de Ollama. El contador de la sección las suma.
- **Publicaciones → Calendario:** un **mes navegable** (‹ ›, datos de los últimos 120 días, fechas en UTC) con, por día, las publicaciones por red (verde = publicadas, rojo = fallidas, «✕» = noticias sin generar); al pulsar un día se ve su detalle. Debajo, el gráfico **Aportación por red**: una cuadrícula tipo «contribuciones» (17 semanas, de lunes a domingo) para todas las redes y para cada una, con 5 niveles de verde y contorno rojo en los días con fallos.
- **Panorama 360° → «Requiere tu atención»:** cada aviso tiene **Ver (filtradas)**, que abre la sección con el filtro ya puesto (p. ej. Noticias → Fallidas, Publicaciones → Fallidas) y, en los fallos, **Marcar como vistas**: ya los has revisado y dejan de contar en Panorama y en el contador del menú. Siguen en su lista con la etiqueta **Visto** (con «Quitar “visto”» por si te arrepientes) y **reaparecen solos si cambian de estado** (por ejemplo, si reintentas y vuelve a fallar). Panorama indica cuántos fallos vistos hay. Es un cambio de base de datos (migración `0005`, se aplica sola al arrancar).
- **Progreso de una publicación:** el seguimiento muestra una **barra** con la fase, el porcentaje, el tiempo transcurrido y los segundos que se estiman restantes. Es una **estimación**: se calcula con lo que tardaron los últimos guiones y renders de tu equipo (por defecto 45 s y 90 s si aún no hay historial) y nunca llega al final de su tramo hasta que la fase termina de verdad. Las fases que esperan a una persona (revisar el guion, aprobar el vídeo) no llevan tiempo.
- **Menos peticiones:** el seguimiento hace **una sola petición** (`/v1/admin/follow/<id>`: noticia + cola filtrada + progreso) cada 2,5 s, en vez de dos; se **detiene con la pestaña oculta** y baja a una cada ~7 s cuando espera a una persona. Los promedios se guardan 5 minutos.
- **¿HTTP/2?** No es un cuello de botella aquí: el panel se sirve en `127.0.0.1` (sin latencia de red) y las peticiones son pocas y pequeñas. Los navegadores solo usan HTTP/2 sobre TLS (HTTPS); activarlo exigiría un certificado local o un proxy inverso (Caddy/Nginx) delante, a cambio de una mejora que en un panel local no se nota. Lo que sí pesaba eran los **sondeos repetidos**, que es lo que se ha reducido. Si algún día expones el panel por Internet, ponlo detrás de un proxy con HTTPS: ahí HTTP/2 viene incluido.
- **Del editor a la revisión:** «Editor completo» / «Editar y regenerar» guarda antes lo que hayas escrito en la revisión y, en el editor, el botón **← Volver a la revisión** te lleva de nuevo a ese mismo vídeo para aprobarlo, sin pasar por la cola de pendientes.
- **Feeds → ⬆ Importar lista:** trae un OPML o una lista de URLs, comprueba cada feed de forma segura desde el servidor (notas A/B/C/X) y guarda solo lo que sirve; ver [FEEDS.md](FEEDS.md#importar-tu-propia-lista-opml-o-urls).

## Contexto del canal por vídeo y editor compacto

- **Contexto («plantilla» del canal):** se define en **Cuentas → Contexto** (instrucción para el guion + duración objetivo; una cuenta puede ser la predeterminada). Al **crear** un vídeo (noticia, texto propio o dossier de bolsa) aparece el selector **«Contexto del canal»**: *Predeterminado*, *Sin contexto* o cualquier cuenta con contexto. Se guarda por vídeo y el análisis lo usa al escribir el guion. En **Vídeos → editar** la cabecera muestra cuál se aplicó («Contexto: bolsa · 40 s») o «Sin contexto de canal».
- **Editor:** las **fotos del último render** están junto al vídeo (un clic las añade a «Fondos»); en «Fondos», **↻** cambia solo ese fondo por otra foto (de la búsqueda o del último render); los controles de las tarjetas quedan alineados; la **noticia original** completa está al lado del texto del vídeo, con buscador y «＋ al texto» por párrafo; junto a la categoría se ve la **paleta** que usará el vídeo; la **portada** está plegada; las **cuentas** pendientes de publicar aparecen marcadas.


## Editor de vídeo: orden de las cajas y portada

«Avisos y datos» va plegado con un contador (⚠ avisos, ✗ cifras corregidas). Bajo «Contenido» está la «Noticia original» plegada. «Portada» e «Iconos» van lado a lado. En la portada se elige la imagen de fondo entre las fotos del render, las elegidas a mano, las propias y las de la búsqueda abierta (también sirve si el vídeo no lleva fotos): se baja el original con la misma protección SSRF y solo se usa para la portada.

## Móvil

El panel se usa en pantallas desde 320 px: sin desbordes horizontales en ninguna sección (revisado en Chromium a 320, 360, 390 y 768 px), cabecera compacta (sin versión, atajos ni ayuda), menú en tira con scroll que deja la sección activa centrada, columnas del editor que se apilan, y en pantallas táctiles se ocultan los atajos de una tecla y los controles tienen al menos 40 px de alto.

## Cortes y microcortes de conexión

- **Servidor → internet:** cada petición a noticias, Yahoo, Wikipedia… se anota como «llegó» o «no llegó» (`@cms/netwatch`). Un error HTTP (429, 500) cuenta como «llegó»; solo son corte los fallos de red (DNS, conexión cortada, tiempo agotado, rechazo, TLS). Éxitos y fallos mezclados en pocos minutos = **microcortes**.
- **Al analizar un tema o buscar noticias**, si fallaron peticiones durante la operación el panel avisa: «⚠ Conexión inestable: 1 de 2 peticiones fallaron (conexión cortada). Lo encontrado puede estar incompleto» con **«Recrear informe»** / **«Repetir búsqueda»** para cuando creas que vuelve la conexión, y **«Comprobar conexión»** (sondea ahora Noticias, Mercado y Referencia y dice cuál falla y por qué).
- **Navegador → panel:** si el navegador pierde la red o el servidor del panel no responde, aparece un aviso fijo («Sin conexión con el servidor del panel»); al volver cambia a «La conexión parece haber vuelto» con **«Reintentar»**. Nada se reintenta solo en bucle: decides tú.
- **Vídeos fallidos por la red** (el último error menciona `fetch failed`, `ENOTFOUND`, tiempo agotado…): el editor ofrece **«Recrear ahora»** (vuelve a generar voz y vídeo).
- API: `GET /v1/admin/net/status[?probe=1]`.

## Estado de los modelos
En la cabecera hay un indicador (`Modelo conectado` / `Modelo desconectado` / `Modelo: clave rechazada` / `Modelo sin configurar`) que se comprueba solo cada 20 s mientras la pestaña está visible (como la comprobación de `cmspread.ps1`). Al pulsarlo se abre el detalle: modelo de lenguaje (Ollama, llama-server, LM Studio o Strata: servidor, dirección, latencia y si hay clave de API; nunca se muestra su valor) y modelo de profundidad del «parallax» (opcional; solo el nombre del archivo). La consulta es ligera: lista los modelos del servidor, no carga nada ni gasta tokens. Ruta: `GET /v1/admin/models/status`.

Junto al indicador del modelo, **uso de recursos** (cada 5 s con la pestaña visible; `GET /v1/admin/system/usage`, en caché
2 s): CPU, RAM (la del contenedor si tiene límite) y, si existe `nvidia-smi`, uso de GPU y VRAM. Sin `nvidia-smi` (p. ej. en
Docker), la VRAM que muestra es la del modelo cargado según Ollama (`/api/ps`: cuánto del modelo está en la GPU). Colores:
verde < 70 %, ámbar < 90 %, rojo desde 90 %. Se oculta en pantallas de menos de 900 px.

Un `401/403` se distingue de «caído»: significa que `LLM_API_KEY` de `docker.env`/`.env` no coincide con la que pide el servidor del modelo; el aviso explica cómo corregirla y recrear los contenedores (`scripts\start-system.ps1`).


## Fondos al crear un vídeo

En «Crear › Publicación», junto al contexto del canal, hay dos casillas:
- **Sin imágenes de fondo**, marcada por defecto: solo el fondo animado y las escenas.
- **Parallax**, desmarcada y solo disponible si hay imágenes.

La elección se guarda con el vídeo (`article_visuals:<id>`) y el worker la aplica al análisis (`imagesMode: "none"` / `parallax`). Después se puede cambiar en el editor (Fondos). Un tutorial nunca lleva fotos de fondo, así que en su tarjeta no aparecen las casillas.

## Tutorial: requisitos previos, ejemplo real y plan de curso

- **Requisitos previos:** si un concepto elegido da por sabido otro que no está en la selección (por ejemplo, el MACD da por sabida la media exponencial), sale un aviso con el botón «Añadir». No bloquea: el guionista recibe «SE DA POR SABIDO…» y solo lo menciona.
- **Ejemplo real:** se puede elegir un valor del catálogo (IBEX y sus valores, acciones de EE. UU. o cripto). Los indicadores que se calculan de los precios (medias, bandas, MACD, RSI, estocástico y volumen) se dibujan entonces con velas diarias reales, con el rótulo «EJEMPLO REAL · NOMBRE» y la fuente y fecha debajo. Las figuras y las velas sueltas siguen siendo ilustración, porque un tramo real no tiene por qué mostrarlas.
- **Plan de curso:** todos los conceptos en 18 episodios de hasta 3, de menos a más nivel, y cada uno apoyado solo en los anteriores. Los episodios ya creados salen tachados como «hechos». «Usar» rellena la selección con ese episodio.

## Guion completo en «Tema» (ingesta directa)

Si en «Tema» escribes el **guion completo** y pulsas «Usar como guion», ese texto es el que se locuta y se monta, **sin modelo**: ni se reescribe, ni se resume, ni se contrasta. La tarjeta muestra las palabras y los segundos aproximados y permite cambiar el título. Si nombra conceptos de bolsa, ofrece el «Vídeo de clase» (escenas ilustradas de esos conceptos, sin fotos de fondo). Las cifras, los lugares y las escenas salen del propio guion. Funciona aunque Ollama esté apagado. Con un texto de 40 palabras o más con frases, el panel lo sugiere solo.

## Avisos del montaje

Al renderizar, el worker revisa el vídeo con su línea de tiempo real (`lintVideo`): escenas que no da tiempo a leer, tramos de más de 14 s sin cambios, huecos sin escena, subtítulos de más de 21 caracteres por segundo, un cierre sin tiempo y, en las clases, el guion visual de cada concepto. Salen en «Avisos y datos» como «🎬 Montaje» y no bloquean nada. Para probar un guion antes de crearlo: `npm run video:sim -- --file guion.txt` (o `tutorial:sim` para una clase).

## Eliminar vídeos rechazados (liberar el volumen de Docker)

Los vídeos rechazados o fallidos ocupan el volumen `cms_data` (MP4, audio, portadas, fondos, subidas, temporales). Se borran
**por completo** de tres formas:

| Forma | Dónde | Qué borra |
| --- | --- | --- |
| Uno | Pantalla del vídeo rechazado o fallido → «Eliminar definitivamente» | Ese vídeo |
| Todos | «Vídeos» → «Eliminar rechazados y fallidos (N)» | Todos los rechazados y fallidos |
| Automático | Worker, al arrancar y cada 6 h | Rechazados hace más de `REJECTED_RETENTION_DAYS` días (0 por defecto = solo a mano; p. ej. 7 para activarlo: es irreversible) |

Garantías (`packages/database/src/repo/purge.ts`, probadas contra PostgreSQL real): una sola transacción con el artículo
bloqueado (`FOR UPDATE`); solo estados `REJECTED`/`FAILED`; si alguna publicación llegó a salir (`remote_id` o
`published_at`) no se borra nada; se borran en orden de claves foráneas publicaciones (y sus métricas en cascada), envíos,
recursos, renders, guiones, análisis, imágenes, fuentes, mensajes pendientes de la cola y los ajustes `prefijo:<id>`; las
cuentas, otros vídeos y el registro de auditoría no se tocan, y queda una entrada `article.purged`. Los ficheros
(`packages/storage/src/purge.ts`) solo se borran dentro de `DATA_ROOT`: los que empiezan por el id, `uploads/<id>/` y las rutas
de sus recursos.

## Demo en línea

`docs/demo/` es una copia **estática y de solo lectura** del panel para GitHub Pages: `https://xpl0siv.github.io/community-manager-spread/demo/`
(requiere activar Pages sobre la carpeta `docs/` en los ajustes del repositorio; el mismo Pages que usa el relé OAuth de TikTok).

- Sin servidor: `demo-shim.js` sustituye `fetch()` por respuestas grabadas (`fixtures.json`) y rechaza cualquier acción que escriba
  («Modo demo…»). Entra directo, sin clave.
- Los datos son **inventados** (cuentas «de ejemplo», sin credenciales). Se graban de la API real sembrando una BD local desechable,
  así que tienen las mismas formas que en producción: `DEMO_DATABASE_URL=postgresql://…/media_demo_test node --import tsx scripts/demo/build.mts`
  (la BD debe ser local y acabar en `_test`).
- los módulos del panel (`main.js`, `core/`, `shell/`, `features/`) y `app.css` son copias exactas del panel real; `tests/demo.test.ts` falla si dejan de coincidir (hay que regenerar) y vigila que la demo
  no incluya claves, rutas privadas ni URL firmadas.
- Sin vídeos ni miniaturas (no se publican ficheros de medios); las secciones que dependen de un servidor (modelos, conexión de cuentas) se
  ven vacías o sin conectar.

## Revisor de fotogramas

Tras cada render, el vídeo definitivo se mira fotograma a fotograma (uno por segundo, sin ningún modelo: `packages/renderer/src/frame-review.ts`)
y se avisa de lo que solo se nota en la imagen: tramos en los que no cambia nada, la zona de escena casi vacía, imagen muy oscura o quemada
y un primer fotograma (la miniatura) sin contenido. Los avisos salen en **Vídeos → editor → «Avisos y datos»** con el prefijo «Fotogramas:»,
junto a la **hoja de fotogramas** (24 capturas repartidas por toda la duración) para revisar el vídeo de un vistazo. No bloquea nada.

## Historias de bolsa (de una idea a un caso real)

En **Crear › Publicación → Tema**, el botón **«Historias de bolsa»** convierte una idea genérica («la operación que arruinó a un inversor»,
«cómo nació una burbuja») en dos o tres casos reales entre los que elegir:

1. El modelo local propone los casos: título, por qué encaja, su artículo de Wikipedia, el activo cuyo gráfico cuenta la historia y los
   años que abarca. No escribe cifras ni fechas.
2. El servidor comprueba cada uno: busca su artículo (sin artículo, el caso se descarta y se dice cuántos) y descarga la serie real del
   activo en esos años (sin serie, se ofrece avisando de que saldría sin gráfico).
3. Eliges un caso. Se crea el artículo con Wikipedia como fuente (el guion solo puede contar lo que dice) y se guardan el activo y los
   años: el guionista recibe los cierres reales de los días que cita la fuente y el render usa el gráfico de ese periodo.

El guion pasa por la autocorrección analítica y por tu revisión, como cualquier otro. Código: `packages/ai/src/stories.ts`,
`apps/api/src/admin-stories.ts`, `packages/market/src/historic.ts` (`storyWindow`, `storyChart`).

## Marca (perfiles de marca)

La sección **Marca** (`#/marca`) crea perfiles de marca: cada uno fija cómo se ve y suena un vídeo sin tocar las variables de entorno.

- **Base calibrada**: perfil de solo lectura que sale de la configuración actual (`CHANNEL_BRAND`, `CHANNEL_PALETTE`, `PUPPET_*`, `VIRAL_*`,
  `PROGRESS_BAR`, `RENDER_CAMERA`, `SCRIPT_SECONDS`). Sin ningún perfil propio todo funciona exactamente como antes. Se puede **duplicar**
  para partir de ella.
- **Identidad**: nombre del perfil (solo para ti) y nombre del canal, que se ve en la cabecera de la portada y en el cierre.
- **Aspecto**: paleta (automática o una fija, con muestra de color) y narrador (sí/no y tamaño).
- **Ritmo**: gancho, zoom, sonido, tarjeta final, barra de progreso y cámara.
- **Guion**: instrucción para el guionista (hasta 1500 caracteres) y duración objetivo (20-90 s). Vacía, el guionista actúa como siempre.
- **Usar por defecto**: solo un perfil lo es; se aplica a los vídeos nuevos si al crearlos no eliges otra marca.

Al crear un vídeo, el selector «Marca o contexto de este vídeo» ofrece las marcas (`brand:<id>`, o `brand:base` para la configuración tal
cual), las cuentas con contexto y «Sin contexto». Un perfil **solo sobrescribe los campos que declara**: el render resuelve la marca del
artículo una vez, aplica `applyBrand(config, marca)` (`packages/domain/src/brand.ts`) y lo anota en `brand_used:<id>`, que el editor del
vídeo muestra como «Marca: …». Si la resolución falla se usa la base y se avisa en el registro. Los perfiles se guardan en
`system_settings` (`brand:<uuid>`; sin migración), máximo 30. API: `GET/POST /v1/admin/brands`, `PUT/DELETE /v1/admin/brands/:id`,
`POST /v1/admin/brands/:id/duplicate` (`admin-brands.ts`); la base no se edita ni se borra (409). Ejemplos y pruebas usan «Canal de Ejemplo».

### Marca: precedencia del guion

- **`brand:base` (Base calibrada)**: el guion lleva exactamente lo de antes de las marcas: el contexto predeterminado de cuenta (si lo hay) y `SCRIPT_SECONDS`; ninguna marca, tampoco la predeterminada, interviene.
- **Marca elegida o predeterminada con instrucción de texto**: su texto y sus segundos.
- **Marca sin instrucción de texto**: sus segundos mandan igualmente (también al escribir el guion, no solo al renderizar). Si hay un contexto predeterminado de cuenta, se conserva su texto con los segundos de la marca; nunca se toma el texto de otra marca.
- **Cuenta elegida explícitamente** o «Sin contexto»: mandan tal cual (texto y segundos de la cuenta). Sin ninguna marca, nada cambia.
- Si la marca elegida se borra entre cargar el formulario y crear el vídeo, la creación responde 400 («Esa marca no existe…») y no se crea nada.

### Marca: inspirarse en referencias

La tarjeta «Inspirarse en referencias» de la sección Marca analiza hasta 3 enlaces de cuentas o vídeos que funcionan (solo sus datos
públicos) y propone una receta e ideas propias; desde ahí se crea una marca o un vídeo. Detalle, límites y webs que funcionan:
[INSPIRACION.md](INSPIRACION.md).
