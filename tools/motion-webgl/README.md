# Demo: motion graphics con Rust → Wasm sobre WebGL2 + Canvas 2D

Prueba de concepto del cambio de pila (no sustituye a `native/cms-render`, que sigue renderizando los MP4 en el servidor).

- `src/lib.rs`: motor sin dependencias (`no_std`). Cada fotograma genera triángulos coloreados en píxeles de 1080×1920:
  fondo, rejilla, línea y área del gráfico (se dibuja de izquierda a derecha), cámara que va al mínimo y al último cierre,
  ondas al nombrarlos y la firma final del «?» (mueca → enderezado). Expone la cámara para que el texto se coloque igual.
- `template.html`: WebGL2 dibuja los triángulos del Wasm; Canvas 2D pinta el texto (titular, rótulos, subtítulos con la
  palabra clave que golpea y el nombre del canal). Controles de pausa y línea de tiempo.
- `build.mjs`: incrusta el `.wasm` y una serie de cierres en `demo.html` (un solo fichero). La serie no se guarda en el repo.

```
rustup target add wasm32-unknown-unknown
cargo build --release --target wasm32-unknown-unknown
node build.mjs serie.json
```
