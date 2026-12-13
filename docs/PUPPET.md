# Marioneta 2D del canal (el «?»)

Personajes 2D con aspecto de «gominola» que parecen tener volumen, al estilo de los de Duolingo, dibujados por el **motor nativo**
(Rust) a partir de una **actuación en JSON**. Nadie escribe código: el guionista, o el modelo, solo dice qué pasa en cada momento.

## Cómo funciona (animación por recortes, como Rive sin deformar mallas)

| Pieza | Fichero |
| --- | --- |
| Piel (dibujo), separada de huesos y actuación: cada parte es un SVG propio (cuerpo, brillo, punto-pie, sombra, ojos, pupilas, ojos «^», cejas, mofletes, 9 bocas, brazos) | `puppet/skin.ts` (contrato) y `puppet/skins/` |
| Jerarquía (huesos): personaje → sombra + salto → aplastar/estirar → respiración → torso → brazos, cuerpo, brillo, cara → ojos | `puppet/rig.ts` |
| Expresiones, giro, mirada, parpadeo y boca | `puppet/face.ts` |
| Gestos con anticipación, aplastar/estirar y asentamiento elástico | `puppet/actions.ts` |
| Actuación → nodo del motor | `puppet/perform.ts` |
| Esquema que valida lo que llega de fuera | `packages/contracts/src/puppet.ts` (`PuppetPerformance`) |

El motor rasteriza cada SVG **una vez** y por fotograma solo mueve, escala, rota o funde las piezas: 13 s de vídeo
1080×1920 a 30 fps se renderizan en ≈ 7 s (≈ 18 ms por fotograma con la codificación), unas 7 veces menos que el 3D por CPU.

## Pieles

| Piel | Estilo | Particularidades |
| --- | --- | --- |
| `pixel` (por defecto) | El «?» del canal: la cuadrícula 9×14 del narrador (`X` blanco, `E` ojo, `M` boca) | Píxeles nítidos (`crispEdges`), sombreado pixel en el borde derecho, reflejo de 3 píxeles, ojos 2×2 con brillo de ½ celda y bocas en ¼ de celda. Nada gira (girar píxeles los rompe): inclinaciones y temblores pasan a desplazamientos (`tilt`), las cejas son variantes en escalón y los brazos solo giran durante un gesto. |
| `gummy` | Gominola ámbar con volumen | Degradado, brillo especular, ojos con reflejos; cejas y cuerpo giran. |

Cualquier piel nueva solo tiene que dibujar las mismas piezas (`Skin` en `puppet/skin.ts`) y hereda todos los trucos.

## Los trucos que venden volumen

- **Giro de cabeza:** la cara (ojos, cejas, boca, mofletes) se desplaza dentro de la silueta y el **brillo se desplaza al revés**;
  el ojo lejano se estrecha, la silueta casi no cambia y el brazo lejano queda tapado por el cuerpo.
- **Aplastar y estirar** desde los pies, con **anticipación** (se encoge antes de saltar), la sombra que se encoge en el aire y
  un asentamiento elástico al caer.
- **Vida de fondo** sin pedirla: respira y parpadea (a intervalos fijos, así el mismo guion da siempre el mismo vídeo).
- **Boca sincronizada** con los tiempos por palabra de la voz (Edge TTS): se abre en cada palabra («abierta» u «o» si es corta)
  y vuelve a la boca de la expresión vigente.

## Emociones, microexpresiones y patógrafos

| Capa | Qué es | Cómo lo hace la marioneta (`expressions.ts`, `face.ts`, `pathographs.ts`) |
| --- | --- | --- |
| **Emociones básicas** (Paul Ekman: alegría, tristeza, ira, miedo, sorpresa, asco y desprecio; reconocibles en cualquier cultura) | La expresión que se mantiene | Rasgos de su codificación facial (FACS): Duchenne con mofletes que suben; tristeza con el interior de las cejas arriba, párpados caídos, comisuras abajo y cuerpo hundido; ira con cejas bajas y juntas, ojos entornados y labios apretados; miedo con ojos muy abiertos y labios estirados; asco con labio superior levantado de un lado; desprecio con una sola comisura arriba (la única asimétrica). Más neutral, pensativo y preocupado. |
| **Microexpresiones** (≈ 1/20 s, involuntarias, delatan lo que se siente de verdad) | `"micro": "afraid"` en un momento | Destello de 0,06 s (2 fotogramas a 30 fps) de esa emoción, cara y boca, y vuelta a la vigente. |
| **Patógrafos** (movimientos involuntarios, con mesura) | Automáticos según la emoción | Ansiedad (miedo, preocupación): un temblor fino (≤ 0,4 s) solo en las palabras de concepto y nunca dos a menos de 3 s; parpadeos de más y mirada que huye en las pausas largas. Tensión (ira, asco): sacudida seca en las palabras de concepto (cada 2 s como mucho). Tristeza: balanceo lento en las pausas. Alegría y sorpresa: botecito cada tres palabras. Dolor (`wince`) y triunfo (`cheer`) como gestos. Palabras de concepto: las resaltadas del subtítulo (`stress`); sin ellas, las largas (≥ 0,45 s). |
| **Énfasis** (la mueca que sigue al texto) | `stress`: momentos de las palabras resaltadas; el narrador los saca de los subtítulos con la misma regla (`captionKeyIndex`: la cifra o la palabra de tesis) | En cada palabra resaltada, un gesto corto del signo de la emoción vigente: en las negativas se hunde un poco y entorna los ojos; en el resto, botecito con estirón y ojos que se abren. Grupo propio (`accent`), nunca dos a menos de 0,9 s ni encima de un cambio de expresión o de un gesto. |

Las capas van en grupos separados del rig (postura, tics, párpados), así que se suman sin pisarse con los gestos ni el giro.

## Vocabulario de la actuación

```json
{ "duration": 13, "beats": [ { "t": 0.4, "mood": "happy", "action": "wave" }, { "t": 3.1, "turn": -0.45, "look": "up", "mood": "thinking" } ],
  "speech": [ { "start": 0.4, "end": 0.8 } ] }
```

- `mood`: `neutral`, `happy` (ojos «^»), `sad`, `angry`, `afraid`, `surprised`, `disgusted`, `contempt`, `thinking`, `worried`. Se queda hasta el siguiente cambio.
- `micro`: una emoción que se escapa ≈ 1/20 s (microexpresión).
- `turn`: de −1 a 1 (giro de la cabeza). `look`: `center`, `left`, `right`, `up`, `down`.
- `action` (gesto puntual): `jump`, `bounce`, `wave`, `point`, `shrug`, `nod`, `shake`, `cheer` (triunfo), `wince` (dolor).

Demo: `node --import tsx scripts/puppet/demo.mts` (`DEMO=emociones` (por defecto) o `saludo`; `SKIN=pixel` (por defecto) o `gummy`; `OUT=carpeta`; `SNAP=1` solo instantáneas). Los momentos se atan a palabras del
guion, así que se ajustan solos a la voz.

## En los vídeos del canal

`BuildProjectInput.puppet = { anchors, skin?, height? }` sustituye el «?» pequeño de la esquina por la marioneta completa
(abajo a la derecha, bajo los subtítulos) con la boca sincronizada a la voz. `anchors` son pares `[palabra, momento]`
(`anchorBeats`): cada momento se ata a su palabra en orden y se adelanta 0,12 s (anticipación), así que se ajusta solo a
la voz. Es el formato pensado para que lo escriba el modelo. En `scripts/course/short-market.mts`: `PUPPET=anclas.json`,
y `VIRAL=1` (+ `ASK=`) activa gancho cinético, zoom de golpe, efectos y tarjeta final.

## Siguientes pasos

1. Que el modelo escriba la actuación a partir del guion (JSON corto y validado: encaja con un modelo local).
2. Usarla en los vídeos normales (narrador que reacciona a lo que dice) y en una sección del panel.
3. Más personajes con el mismo rig (otra forma y paleta) y vistas de perfil para giros completos.

## Narrador automático (cualquier vídeo)

`autoAnchors(guion)` (`puppet/auto.ts`) da una emoción por frase, anclada a su primera palabra: bajadas → preocupación (la primera con
mueca de dolor), subidas → alegría (fuertes, con botes), caída y rebote en la misma frase → sorpresa con salto, preguntas → pensativo
mirando arriba, «comentarios» → señala, «envíaselo/comparte» → saluda, aviso legal → asiente. Nunca dos frases seguidas con la misma
emoción y sin gesto. El worker lo usa en todos los vídeos con `PUPPET_NARRATOR=true` (por defecto) y `PUPPET_SIZE` (s por defecto).
