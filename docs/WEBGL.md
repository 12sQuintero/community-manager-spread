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

`<canvas id="stage" width="1080" height="1920">` (y opcional `#overlay` para el texto), `window.__duration` (4–20 s) y
`window.__render(t)` **determinista**; sin recursos externos. La grabación congela el bucle (`window.__frozen = true`), pide cada
fotograma a 24 fps, funde las capas y FFmpeg monta el vídeo (`packages/renderer/src/webgl-capture.ts`). Si la página no cumple el
contrato, la grabación falla con un mensaje y basta con iterar pidiendo que lo corrija.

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
