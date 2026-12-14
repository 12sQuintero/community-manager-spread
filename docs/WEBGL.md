# Sección «WebGL (creativo)» del panel

Idea visual en lenguaje natural → el modelo local escribe **una página HTML con su propio motor gráfico** (WebGL2 y/o Canvas 2D):
personajes, escenas, cámara, tipografía cinética… → vista previa en vivo → **«Grabar vídeo»** la convierte en un MP4 vertical 1080×1920.
A la izquierda, el historial de los últimos 40 prompts: abrir, **reutilizar** el texto o **iterar** sobre una versión («más rápido»,
«cambia el color»), que manda al modelo la página anterior como base.

## Excepción deliberada a una regla del proyecto

En el resto del sistema la IA **no** escribe código que se ejecute (produce planes JSON validados). En ESTA sección, por decisión del
propietario, el modelo tiene libertad creativa y su código se ejecuta, **siempre aislado**:

| Dónde corre | Aislamiento |
| --- | --- |
| Vista previa en el panel | `iframe` con `sandbox="allow-scripts"` servido por `/webgl-frame/:id` (enlace firmado, 1 h) con CSP `sandbox allow-scripts; connect-src 'none'; default-src 'none'`: origen opaco, sin red, sin acceso al panel, a su clave ni a sus cookies/almacenamiento. |
| Grabación a vídeo | Navegador sin cabeza (puppeteer-core) que **aborta toda petición** que no sea la propia página, con perfil temporal que se borra al terminar, tiempo máximo y una grabación a la vez. |

Lo que sale de aquí es un MP4 que se descarga; no entra en el pipeline de noticias ni se publica solo.

## Contrato que se le pide al modelo (`packages/ai/src/webgl.ts`)

`<canvas id="stage" width="1080" height="1920">` (y opcional `#overlay` para el texto), `window.__duration` (4–40 s) y
`window.__render(t)` **determinista**; sin recursos externos. La grabación congela el bucle (`window.__frozen = true`), pide cada
fotograma a 24 fps, funde las capas y FFmpeg monta el vídeo (`packages/renderer/src/webgl-capture.ts`). Si la página no cumple el
contrato, la grabación falla con un mensaje y basta con iterar pidiendo que lo corrija.

## Motor 3D: Three.js sobre WebGL 2

Las escenas son **3D auténtico** con Three.js (MIT, versión fijada en `packages/renderer`, hoy r187): mallas y geometrías reales,
materiales PBR, luces con **sombras dinámicas**, cámara con **perspectiva, profundidad y órbita**, «gravedad» calculada con fórmulas de t.
Como la escena corre aislada y sin red, Three.js no se carga de un CDN: lo empaqueta `esbuild` desde el paquete npm (≈ 730 KB, 0,13 s, una
vez por proceso) y se inyecta en la página (`withThree`) solo si la escena usa `THREE`. La plantilla del prompt trae el renderer, la escena,
la cámara, la luz con sombras, `voxel()`, el «?» del canal como personaje de vóxeles 3D (`mascot3d()`, con sus ojos para la mueca) y
`text2d()` para los textos en una capa 2D encima.

## Rendimiento (medido en el sandbox: 4 núcleos, sin GPU → WebGL por CPU con SwiftShader)

Escena de prueba (árbol, manzana con gravedad, rata articulada, «?» de vóxeles, órbita de cámara y sombras), 8 s a 24 fps:

| Ajuste | ms por fotograma |
| --- | --- |
| 1080×1920 con antialias y sombras suaves (punto de partida) | 173 |
| Sin antialias | ≈ 187 (dibujo) → la palanca no es esta |
| Dibujar a 720×1280 (FFmpeg escala a 1080×1920 con lanczos) | 114 (solo dibujo) |
| + 2 pestañas en paralelo (cada fotograma depende solo de t) | **126 total** con la composición de capas (−27 %) |

Lo que NO sirvió: componer los textos dentro de WebGL como textura (271 ms: subir la textura por CPU es más caro). Con GPU real (equipo
del usuario) el dibujo baja a unos pocos ms y el cuello de botella pasa a ser la codificación (≈ 16 ms/fotograma). La vista previa del panel
sigue a resolución completa y con antialias; solo la grabación usa el modo rápido (`__cmsCapture`).

Navegador «caliente» (`webgl-browser.ts`): un solo Chrome reutilizado, cada prueba o grabación en un contexto de incógnito nuevo
(sin compartir almacenamiento) y cierre tras 5 min sin uso. Prueba de escena: 4,1 s → 2,2 s (lo nota sobre todo el modo por
actos, que prueba cada parte). Fotogramas en JPEG 0,95 en vez de PNG (511 → 109 KB): misma calidad (PSNR medio 51,8 dB) pero
sin ganancia de tiempo medible (129–132 ms/fotograma): el 85 % del fotograma es el dibujo WebGL por CPU. Pestañas de grabación:
la mitad de los núcleos (2–6). Ojo: en Docker Chrome tampoco usa la GPU del equipo, así que allí también dibuja por CPU.

Resolución del 3D al grabar (`WEBGL_CAPTURE_WIDTH`, 720 por defecto): aislado, 720 → 540 parecía −30 %, pero de punta a
punta (35 s, 840 fotogramas, 2 pestañas con la CPU saturada) fue 131 → 123 ms/fotograma (−6 %), así que se queda en 720 por
nitidez. **GPU real** (`WEBGL_GPU=true`, instalación sin Docker con GPU): no se fuerza SwiftShader; al arrancar se comprueba
qué dibuja WebGL 2 y, si es por software o no hay WebGL 2, vuelve a CPU sola con un aviso (comprobado sin GPU: +2 s la primera
vez). No medido con GPU real.

Mascota «?» con `InstancedMesh` (4 mallas en vez de 75 cubos): las llamadas de dibujo de la escena de prueba bajan de 119 a 26
por fotograma, con la imagen igual (PSNR medio 50 dB), pero el tiempo de grabación no cambia (132/140 → 133/138 ms en dos rondas):
sin GPU manda el rasterizado de píxeles, no el número de mallas. Se mantiene porque no cuesta nada y con GPU real (o con muchas
mascotas en escena) sí reduce trabajo de CPU.

**WAMR3D** (motor Rust→Wasm con la API de Three.js, MIT, 0.9.5): evaluado y **no adoptado** por ahora. Su ventaja es la CPU con
miles de mallas (lo mismo que ataca `InstancedMesh`, que ya no ganó aquí); solo dibuja en navegador (no sirve al motor Rust nativo),
cubre la API de Three.js solo en parte (más errores → más rondas de corrección del modelo) y exigiría abrir la CSP a
`wasm-unsafe-eval`. Pendiente si interesa: A/B medido con la misma escena.

## El modelo es el cuello de botella: dónde no molestarlo

| Proceso | ¿Llama al LLM? |
| --- | --- |
| Misma idea otra vez | **No**: reutiliza la escena (caché por prompt normalizado); «Generar de nuevo» fuerza otra versión. No consume el límite de 6/min. |
| Voz, efectos y mezcla | No: el guion de sonido sale en la MISMA respuesta (`__audio`); la voz es Edge TTS y los efectos, FFmpeg. |
| Título, descripción y hashtags para publicar | No: van en la misma respuesta (`__meta`). |
| Vista previa, grabación, cambiar voz o efectos y volver a grabar | No. |
| Respuesta cortada por longitud (historias largas) | Solo lo que falta: se le pide continuar donde lo dejó (máx. 2) en vez de repetir la escena entera; el prompt pide código compacto (≤ 450 líneas, una escena y una línea de tiempo). |
| Probar la escena | No: navegador aislado (`probeWebgl`); solo si falla se pide corrección (máx. 2). |
| Errores de JavaScript | Se evitan con la plantilla (renderer, cámara, luces y ayudas ya escritas: el modelo solo escribe la escena) y las reglas de programación. |
| Contexto del prompt | ≈ 2 700 tokens fijos (reglas + plantilla), idénticos en cada llamada: Ollama/llama.cpp reutilizan su caché de prefijo y el modelo se queda cargado 30 min (TTL). |

## Historias largas: modo «por actos» (`packages/ai/src/webgl-acts.ts`, `apps/api/src/admin-webgl-acts.ts`)

Un guion de 30–40 s con varios actos es demasiado para un modelo local de una sola vez: se corta por longitud o pierde la
coherencia. En vez de pedirle «trocea y envía las partes» con texto libre, el sistema impone la estructura:

| Paso | Llamada | Qué devuelve | Qué hace nuestro código |
| --- | --- | --- | --- |
| 1. Plan | 1 (JSON; 2.ª solo si falta lo esencial) | actores con id, 2–6 actos contiguos con tiempos, acción y cámara, frases y efectos, datos para publicar | Lo **arregla con reglas** (`normalizePlan`: recorta listas, ids a camelCase sin acentos, une los actos seguidos más cortos si hay más de 6, recoloca tiempos contiguos y escala a 40 s) y lo valida; solo si faltan actores o actos vuelve a preguntar UNA vez diciendo qué falló. |
| 2. Mundo | 1 | Fragmento JS que crea UNA vez todos los actores | Lo monta con la plantilla y lo prueba; si falla, corrige solo el mundo. |
| 3. Actos | 1 por acto, en orden | `function actN(t, k)` (k = 0→1 en el acto) con el plan, el mundo y el acto anterior como contexto | Monta mundo + actos hechos y prueba; si falla, corrige **solo ese acto** (máx. 2). |

La página final la monta `assembleActs`: `__duration`, `__audio`, `__meta`, subtítulos y `drawScene` son nuestros. En cada
fotograma se ejecutan los actos pasados en su final (`k = 1`) y el actual en su progreso: la continuidad entre actos es
determinista (cada acto arranca donde terminó el anterior) y `__render(t)` puede saltar a cualquier instante. Ventajas frente
a enviar el guion entero: respuestas cortas (no se cortan), errores localizados (se corrige un acto, no la escena), el prefijo
de sistema es el mismo en todas las llamadas (caché KV) y el progreso se ve por partes en el panel. Se activa con la casilla
«Por actos» (se marca sola con guiones de ≥ 1500 caracteres); iterar sobre una versión ya montada usa el modo normal.

Aprendido al escribir la escena de referencia «De la manzana al agujero negro» (35 s, 6 actos): `visible = 0` NO oculta en
Three.js (solo `false` exacto), ahora es la regla 8 del prompt; y el guion de sonido aceptaba frases solo hasta el segundo 30
(corregido a 40).

## Sonido, vídeos creados y publicación

- **Guion de sonido**: el modelo declara en la página `window.__audio = { lines: [{ t, who, text }], sfx: [{ t, k }] }`, sincronizado con
  su animación, y `window.__meta = { title, description, hashtags }` para publicar.
- **Al grabar** eliges: «Voz en off (narrador)» (todo con la voz del canal, `TTS_VOICE`), «Voces de los personajes» (el narrador con la
  del canal y cada personaje con una voz distinta: Elvira, Jorge, Dalia, Tomás) o «Sin voz»; y «Efectos de sonido (sin música)»:
  whoosh, pop y hit sintetizados por FFmpeg (sin ficheros ni licencias). **Nunca hay música ambiente.** La voz es Edge TTS: el texto
  de las frases se envía al servicio de Microsoft.
- **Vídeos creados** (columna derecha): tarjetas con el vídeo, título, duración y sonido usado; «Abrir escena», «Descargar» y
  **«Publicar en redes»**, que lo pasa a «Vídeos» como vídeo aprobado (`importExternalVideo`, idempotente) para publicarlo con las cuentas
  y opciones de siempre; después la tarjeta muestra «Ver en Vídeos».

## Requisitos

- Modelo local configurado (`OLLAMA_MODEL`). Cuanto más capaz, mejor código: con modelos pequeños la página puede salir en blanco.
- Para **grabar**, un Chrome: en Docker, construir con `HYPERFRAMES=true` (`docker.env`) y `up -d --build`; fuera de Docker, `CHROME_PATH`.
  Sin él, la vista previa funciona y el botón avisa.

## Efectos de luz WebGL en el motor nativo (no es esta sección)

El motor nativo (Rust) no ejecuta WebGL, pero sí superpone clips. Para dar un golpe de luz en los momentos clave hay efectos escritos
por nosotros (no por el modelo) como shaders WebGL 2 en `tools/webgl-fx/*.html`, grabados una vez sobre negro a
`packages/renderer/assets/fx/*.mp4` (`node tools/webgl-fx/build.cjs impact`, con Playwright y ffmpeg) y superpuestos con mezcla
«screen» (`native/composition/fx.ts`): el negro desaparece y queda solo la luz. Hoy hay uno, **impact** (anillo de energía con franja
cromática, chispas y fogonazo, 1,2 s), que salta cuando el «?» grande de la portada aterriza y releva al narrador. `VIRAL_PUNCH=false`
lo quita. Los clips se reproducen a 15 fps.
