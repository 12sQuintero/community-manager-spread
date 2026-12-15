# Ilustraciones de país

Una ilustración propia por país: una ciudad reconocible con su bandera **oficial**. Sirven de fondo cuando un vídeo nombra el país.

![Las 29 ilustraciones, ordenadas por código de país](assets/paises.jpg)

## Dónde están y cómo se ordenan

- `packages/renderer/assets/countries/<iso>.jpg` (1080×1920): un fichero por país, con el nombre de su código ISO de dos letras, así
  quedan en orden alfabético.
- `packages/renderer/assets/countries/index.json`: el catálogo, en el mismo orden, con país, ciudad y qué se dibuja.

| Código | País | Ciudad | Qué se ve |
|---|---|---|---|
| `ar` | Argentina | Buenos Aires | Obelisco |
| `bo` | Bolivia | La Paz | Illimani y teleférico |
| `br` | Brasil | Río de Janeiro | Pan de Azúcar |
| `ca` | Canadá | Toronto | Torre CN |
| `ch` | Suiza | Zúrich | Grossmünster y los Alpes |
| `cl` | Chile | Santiago | Gran Torre y los Andes |
| `cn` | China | Shanghái | Perla de Oriente |
| `co` | Colombia | Bogotá | Monserrate |
| `cu` | Cuba | La Habana | Capitolio |
| `de` | Alemania | Berlín | Puerta de Brandeburgo y torre de televisión |
| `ec` | Ecuador | Quito | Basílica del Voto Nacional |
| `es` | España | Madrid | Puerta de Alcalá |
| `fr` | Francia | París | Torre Eiffel |
| `gb` | Reino Unido | Londres | Big Ben y el Parlamento |
| `gr` | Grecia | Atenas | Partenón |
| `in` | India | Nueva Delhi | Puerta de la India |
| `it` | Italia | Roma | Coliseo |
| `jp` | Japón | Tokio | Torre de Tokio y el monte Fuji |
| `mx` | México | Ciudad de México | Ángel de la Independencia |
| `nl` | Países Bajos | Ámsterdam | Casas del canal |
| `pe` | Perú | Lima | Catedral de Lima |
| `pt` | Portugal | Lisboa | Torre de Belém |
| `py` | Paraguay | Asunción | Palacio de los López |
| `ru` | Rusia | Moscú | Catedral de San Basilio |
| `tr` | Turquía | Estambul | Mezquita y minaretes |
| `ua` | Ucrania | Kiev | Cúpulas doradas y campanario |
| `us` | Estados Unidos | Nueva York | Empire State |
| `uy` | Uruguay | Montevideo | Palacio Salvo |
| `ve` | Venezuela | Caracas | Torres de Parque Central y el Ávila |

## Cuándo se usan

- Cuando el **título o el guion** nombra un país del catálogo. Se reconoce el nombre del país (con o sin tildes) y algunos alias
  («EE. UU.», «Holanda»); **no** los gentilicios ni las monedas («venezolano», «el bolívar»).
- Van de fondo, como las fotos: hasta tres por vídeo, por orden de mención. Con el motor nativo, cada una entra **cuando la voz dice el
  país**; la primera se ve desde el principio para que el vídeo no empiece sin fondo.
- También en los vídeos «sin imágenes de fondo»: son ilustraciones del proyecto, no fotos de una búsqueda. Si además hay búsqueda de
  fotos, las ilustraciones van primero y las fotos completan el resto.
- En el **dossier de bolsa** y en las **clases** (tutoriales) también salen, pero **tenues** sobre el fondo propio del formato (≈ 24 %
  y ≈ 32 % de opacidad), para que gráficos y conceptos se lean igual; ahí nunca se usan fotos de búsqueda ni fondos elegidos a mano.
- **No se usan** si eliges los fondos a mano en el editor (mandan los tuyos). Con el motor HyperFrames se usan, pero entran por turno y
  no con la voz.
- Se apagan con `COUNTRY_ART=false`. El pie del vídeo las acredita como «Ilustración propia».

## Cómo se hacen y cómo añadir un país

Son formas planas dibujadas en `scripts/countries/scenes.cjs` (sin texto y sin personas). La bandera no se dibuja a mano: es el SVG
oficial del paquete `flag-icons`, el mismo que usa el panel de empresas.

1. Añade el país en `scenes.cjs`: código ISO, país (tal como lo reconoce `packages/renderer/src/flags.ts`), ciudad, motivo, cielo y `draw()`.
2. `NODE_PATH=<playwright> node scripts/countries/build.cjs` regenera las imágenes, el índice y la hoja de arriba.
3. `npx vitest run packages/renderer/test/countries.test.ts` comprueba que escenas, ficheros e índice coinciden.

Son ilustraciones esquemáticas: evocan la ciudad, no la reproducen con exactitud.
