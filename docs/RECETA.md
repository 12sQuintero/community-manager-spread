# Rendimiento actual de un canal: la receta que sale de sus datos

Análisis de los datos de audiencia de un canal de vídeos cortos de bolsa y economía en español, en sus primeras semanas, y cómo se
aplica en el proyecto. Complementa a [VIRALIDAD.md](VIRALIDAD.md) (principios) con lo MEDIDO. Los datos están **anonimizados**: no se
publican el nombre del canal, los títulos de los vídeos, las fechas ni las cifras absolutas (vistas, horas, suscriptores); solo
proporciones redondeadas y patrones.

> Cautela: la muestra es pequeña (unas decenas de vídeos y pocos miles de vistas) y los vídeos hechos con el sistema nuevo llevaban
> días publicados. Son hipótesis probables, no certezas: se revisan con cada tanda de datos (panel → Análisis → Retención real y Ley
> de potencia). «Segundos vistos» aquí es horas vistas ÷ vistas: sirve para comparar vídeos entre sí, no como cifra oficial de la
> plataforma, que cuenta las vistas de los vídeos cortos de otro modo.

## Qué dicen los datos

| Dato | Valor (redondeado) | Qué implica |
| --- | --- | --- |
| Origen | Casi 9 de cada 10 vistas llegan del feed de vídeos cortos; todo orgánico; espectadores nuevos | Decide el primer segundo del vídeo, no la miniatura (muy pocos clics) |
| Edad | Unos 4 de cada 5 espectadores tienen más de 45 años; el tramo de 55-64 es el que más aguanta | Texto grande, ritmo claro, temas de ahorro y de su dinero |
| Países | España, algo más de un tercio; varios países de Latinoamérica suman cerca de otro tercio | Español neutro; divisas y bolsas latinoamericanas interesan |
| Compartidos | Pocos, y parte de ellos por mensajería | El cierre invita a enviarlo a alguien concreto |

Lo que funcionó:

- **Resumen o ranking** (ganadores y perdedores de un periodo): el vídeo más visto con diferencia y el que trajo casi la mitad de
  los suscriptores.
- **Divisas latinoamericanas:** el segundo más visto.
- **Nombre propio + transformación «de X a Y»:** la mejor retención (casi la mitad del vídeo visto).
- **Duración:** los vídeos de entre 50 y 80 s retienen varias veces más segundos que los de 20-30 s. Los largos (varios minutos)
  apenas tienen vistas.

Lo que no: los tutoriales «explicado fácil» (muy por debajo de la media) y los títulos sin protagonista ni cifra.

## La receta (y dónde está aplicada)

1. **50-75 s.** `SCRIPT_SECONDS=60` es la duración objetivo cuando el canal no tiene contexto propio (con contexto, manda el suyo;
   el valor por defecto de un contexto nuevo es 60 s).
2. **Gancho: nombre propio + cifra en la primera frase**, que es también el primer fotograma (portada de marca con la cifra grande).
   Regla del guionista: `CHANNEL_RECIPE` en `packages/ai/src/storytelling.ts` (modo rápido).
3. **«De X a Y»** cuando la fuente da el antes y el después; **ranking** cuando compara varios protagonistas (panel de empresas).
4. **Qué cambia para quien ahorra o invierte**, sin recomendar comprar, vender ni mantener (política de la plataforma y aviso legal).
5. **Cierre para mensajería:** la última frase antes del aviso invita a enviárselo a alguien concreto; el worker la lleva literal a
   la tarjeta final (`shareLine` → `viral.ask`).
6. **Legible para mayores de 45:** cifras con separador de miles («1.628»), rótulos de las cifras dichas más grandes, una etiqueta que
   pisaría la línea del gráfico no se pone, y el pie de un periodo de más de un año lleva mes y año en los dos extremos.
7. **Temas:** divisas, índices y empresas con nombre, resúmenes de la semana o del año. Los tutoriales, como serie aparte y no como
   grueso del canal.
8. **Marca constante:** misma portada, mismo narrador y misma firma en todos (feed uniforme).

## Qué medir en la siguiente tanda

- Retención a los 3 s y segundos vistos de los vídeos con la portada de marca frente a los anteriores.
- Si los vídeos de 50-75 s del sistema nuevo mantienen los segundos vistos.
- Compartidos por cada 1.000 vistas con el cierre «Envíaselo a…».
- Suscriptores por vídeo: si siguen concentrados en uno solo.

Para aplicar esto a otro canal: sustituye la tabla por sus datos (panel → Análisis) y revisa qué reglas se sostienen.
