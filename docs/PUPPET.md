# Marioneta 2D del canal (el «?»)

Personajes 2D con aspecto de «gominola» que parecen tener volumen, al estilo de los de Duolingo, dibujados por el **motor nativo**
(Rust) a partir de una **actuación en JSON**. Nadie escribe código: el guionista, o el modelo, solo dice qué pasa en cada momento.

## Cómo funciona (animación por recortes, como Rive sin deformar mallas)

| Pieza | Fichero |
| --- | --- |
| Dibujo: cada parte es un SVG propio (cuerpo, brillo, punto-pie, sombra, ojos, pupilas, ojos «^», cejas, mofletes, 4 bocas, brazos) | `packages/renderer/src/puppet/art.ts` |
| Jerarquía (huesos): personaje → sombra + salto → aplastar/estirar → respiración → torso → brazos, cuerpo, brillo, cara → ojos | `puppet/rig.ts` |
| Expresiones, giro, mirada, parpadeo y boca | `puppet/face.ts` |
| Gestos con anticipación, aplastar/estirar y asentamiento elástico | `puppet/actions.ts` |
| Actuación → nodo del motor | `puppet/perform.ts` |
| Esquema que valida lo que llega de fuera | `packages/contracts/src/puppet.ts` (`PuppetPerformance`) |

El motor rasteriza cada SVG **una vez** y por fotograma solo mueve, escala, rota o funde las piezas: 13 s de vídeo
1080×1920 a 30 fps se renderizan en ≈ 7 s (≈ 18 ms por fotograma con la codificación), unas 7 veces menos que el 3D por CPU.

## Los trucos que venden volumen

- **Giro de cabeza:** la cara (ojos, cejas, boca, mofletes) se desplaza dentro de la silueta y el **brillo se desplaza al revés**;
  el ojo lejano se estrecha, la silueta casi no cambia y el brazo lejano queda tapado por el cuerpo.
- **Aplastar y estirar** desde los pies, con **anticipación** (se encoge antes de saltar), la sombra que se encoge en el aire y
  un asentamiento elástico al caer.
- **Vida de fondo** sin pedirla: respira y parpadea (a intervalos fijos, así el mismo guion da siempre el mismo vídeo).
- **Boca sincronizada** con los tiempos por palabra de la voz (Edge TTS): se abre en cada palabra («abierta» u «o» si es corta)
  y vuelve a la boca de la expresión vigente.

## Vocabulario de la actuación

```json
{ "duration": 13, "beats": [ { "t": 0.4, "mood": "happy", "action": "wave" }, { "t": 3.1, "turn": -0.45, "look": "up", "mood": "thinking" } ],
  "speech": [ { "start": 0.4, "end": 0.8 } ] }
```

- `mood`: `neutral`, `happy` (ojos «^»), `surprised`, `thinking`, `worried`. Se queda hasta el siguiente cambio.
- `turn`: de −1 a 1 (giro de la cabeza). `look`: `center`, `left`, `right`, `up`, `down`.
- `action` (gesto puntual): `jump`, `bounce`, `wave`, `point`, `shrug`, `nod`, `shake`.

Demo: `node --import tsx scripts/puppet/demo.mts` (`OUT=carpeta`; `SNAP=1` solo instantáneas). Los momentos se atan a palabras del
guion, así que se ajustan solos a la voz.

## Siguientes pasos

1. Que el modelo escriba la actuación a partir del guion (JSON corto y validado: encaja con un modelo local).
2. Usarla en los vídeos normales (narrador que reacciona a lo que dice) y en una sección del panel.
3. Más personajes con el mismo rig (otra forma y paleta) y vistas de perfil para giros completos.
