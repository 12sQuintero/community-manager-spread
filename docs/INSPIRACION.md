# Inspirarse en referencias

En **Marca → Inspirarse en referencias** pegas enlaces de cuentas o vídeos que funcionan (hasta 3) y el tema de nuestro canal. El
sistema **no copia los vídeos**: averigua **por qué funcionan** y lo convierte en una receta y unas ideas **propias**.

## Qué hace

1. **Lee solo datos públicos** de las publicaciones (hasta 30 por enlace) con [gallery-dl](https://codeberg.org/mikf/gallery-dl),
   en modo «solo datos» (`-J`): texto, duración, fecha, vistas, me gusta, comentarios, veces compartido y guardado, seguidores de la
   cuenta, sonido, temas y las búsquedas que la plataforma sugiere. **Nunca descarga vídeos ni imágenes**, y se ejecuta sin cookies
   ni configuración del usuario (`--config-ignore`).
2. **Mide cada vídeo contra su propia cuenta**: un vídeo «despega» si tiene al menos el doble de las vistas medianas de su cuenta. Así
   una cuenta enorme no tapa a una pequeña, y lo que se estudia es lo que funciona *más de lo normal*.
3. **Compara los que despegan con el resto** y dice qué rasgos aparecen bastante más en ellos:
   - **gancho escrito** (primera frase): pregunta, cifra, contraste o negación, «cómo / por qué», lista, primera persona, situación;
   - **duración** (< 15, 15-30, 30-60, 60-90, > 90 s) y la duración mediana de cada grupo;
   - **reacción del público** por vista, ponderada: guardar (le sirve), compartir (se identifica), comentar (debate) o solo «me gusta»;
   - **sonido** propio o de otros (los que se repiten entre los que despegan son tendencia), longitud del texto, **día y franja horaria**
     (UTC) y **temas**.
   Con pocos vídeos son **pistas, no leyes**: el panel enseña las proporciones y cuántos vídeos hay detrás de cada una.
4. **Receta propia** con el modelo local (con esquema exacto, ver [MODELS.md](MODELS.md)): por qué funcionan (cada razón con su dato),
   duración, patrón de gancho, estructura, cierre, ritmo, qué evitar e **ideas de vídeo para nuestro tema**. Los textos de las
   referencias le llegan como datos no confiables. Sin modelo, una receta mínima solo con los datos.
5. **Control anti-copia**: ninguna idea, gancho o instrucción puede repetir 6 palabras seguidas de las referencias. Si el modelo copia,
   se le pide rehacerlo; si insiste, esa idea se quita y se avisa.

## Qué puedes hacer con el resultado

- **Crear marca con esta receta**: abre el formulario de marca con la instrucción del guionista y la duración de la receta (el resto,
  como la base calibrada). No se guarda hasta que pulsas «Guardar».
- **Crear vídeo con esta idea**: abre «Crear» en modo Tema con la idea escrita y la marca por defecto elegida.

## Qué funciona y qué no

| Web | Estado (probado el 15/12/2026 desde el contenedor de desarrollo) |
|---|---|
| TikTok (perfil o vídeo) | Funciona sin iniciar sesión: 20 publicaciones en ≈ 25 s |
| Instagram | Pide iniciar sesión: se avisa y no se usa |
| Reddit | Bloqueó la consulta (403): se avisa |
| Bluesky, X, Threads, Pinterest, Tumblr | Admitidas; sin probar |

Solo se aceptan enlaces `https` de esas webs. Un análisis a la vez.

## Límites, a propósito

- No se usan cookies ni cuentas: lo que exige iniciar sesión queda fuera (y no arriesga la cuenta del canal).
- Nada de terceros se guarda: ni vídeos, ni imágenes, ni sus textos (solo una línea de auditoría con cuántos enlaces y publicaciones).
- El texto de los vídeos no se publica nunca: solo se analiza. Los enlaces a los ejemplos se enseñan en el panel como referencia.
- gallery-dl es **GPL-2.0**: se instala en la imagen de Docker y se ejecuta como programa aparte; su código no se incluye en el
  repositorio. Fuera de Docker: `pip install gallery-dl` y, si no está en el PATH, `GALLERY_DL_PATH`.
- Lo que el vídeo **dice** (la voz) y su **ritmo de montaje** no se analizan: haría falta descargar el vídeo.
