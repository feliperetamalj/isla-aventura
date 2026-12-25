# Isla Aventura · la foto de `?fps=1` en el iPhone

## Texto para Felipe (lo manda isla-opus con el aviso de la publicación)

Para saber dónde se va el tiempo en tu iPhone necesitamos una foto del letrero de rendimiento:

1. Antes de abrir el sitio, revisa que el iPhone no esté en **Modo de bajo consumo** (Ajustes → Batería) y que no esté caliente.
2. Abre **wiisports.felipardo.cl/?fps=1** (así, con `?fps=1` al final), entra a Isla Aventura y empieza una partida en **Local**.
3. Cuando llegues al **tablero**, deja el juego quieto unos **10 segundos** sin tocar la pantalla.
4. Saca una **captura de pantalla** donde se vea entero el recuadro de texto negro de arriba a la derecha (tiene 7 líneas).
5. Si puedes, saca otra igual **dentro de un minijuego**, y una tercera después de **5 minutos jugando**.
6. Cuéntanos si en ese momento el **sonido se cortaba** o se oía bien.

## Cómo leer la foto (para las sesiones)

| Línea | Campo | Qué delata |
|---|---|---|
| 1 | `N FPS (dib M)` | cuadros del juego por segundo (60 = el juego a su ritmo); `dib` = los que se dibujaron (solo con `&saltar=1`) |
| 1 | `cuadro X ms (p95 Y)` | ida y vuelta de un cuadro; > 16,7 ms = no alcanza 60 |
| 1 | `rAF N Hz` | 120 ProMotion (normal), 60 normal, **30 = modo de bajo consumo o calor** |
| 2 | `botado N ms` | tiempo que el juego no alcanzó a correr (cámara lenta) |
| 3 | `wasm X (GL Y)` | CPU del juego + dibujo en el trabajador; GL = dentro de las llamadas WebGL |
| 3 | `msj X` | ida y vuelta − trabajo del trabajador = **espera a la GPU de Safari** (si es grande con `wasm` chico, el cuello es la GPU) |
| 3 | `audio … k/s (cortes N, cola A/B ms)` | ~32 k/s y **cortes 0** = audio sano; cortes > 0 con 32 k/s = el ritmo de cuadros; cola B sube de 60 a 160 si hubo cortes |
| 4 | `GL/cuadro …` o `planB …` | cuánto dibuja; si dice **planB**, Safari no dio WebGL2 en el trabajador |
| 5 | `sinc N` | llamadas WebGL que esperan a la GPU |
| 6 | `disco N/s … ms` | lecturas del disco durante el juego (debería ser 0 quieto en el tablero); `trabajador` o `pagina (motivo)` |
| 7 | `ancho×alto (×f, dpr 3)` | búfer de dibujo de la página (tope 1280 de ancho en táctiles) y la GPU |

## Qué cambia con la v5.4 del motor

Las fotos de versiones anteriores no se comparan directo con las de la v5.4:

- **Sonido.** Hasta la v5.3 el juego mezclaba solo ~20 % del sonido: aun a 60 FPS el letrero marcaba ~6 k/s, y se oía cortado. La v5.4 lo
  mezcla entero. El juego produce sonido por cada cuadro que corre, así que lo esperable es **k/s ≈ 32 × FPS ÷ 60**: 32 a 60 FPS, 16 a 30 FPS.
- **Dibujo.** La v5.4 presenta una imagen en cada cuadro, como el original; la v5.3 lo hacía cerca de la mitad de las veces. Se espera
  alrededor del doble de trabajo de dibujo, así que `cuadro`, `GL` y `msj` pueden subir. Cuánto en el iPhone: sin medir.

Qué hacer según la foto (tablero quieto, sin bajo consumo ni calor):

| Se ve | Significa | Sigue |
|---|---|---|
| 60 FPS, ~32 k/s, cortes 0 | objetivo cumplido | repetir en un minijuego y a los 5 minutos |
| 60 FPS, ~32 k/s, cortes > 0 | el sonido se produce entero, pero llega a destiempo | cola de audio (`cola A/B`) |
| 60 FPS, bastante menos de 32 k/s | el motor no mezcla todo | revisar que el sitio tenga la v5.4 |
| menos de 60 FPS, k/s en proporción | falta velocidad; el sonido cortado es consecuencia | la fila de abajo que calce |
| … con `wasm` alto y `GL` bajo | el cuello es la CPU del juego | costo del motor |
| … con `GL` alto | el cuello son las llamadas de dibujo | dibujo por pase, saltar dibujo |
| … con `2.º trabajador: dibujo` mayor que `wasm` | el cuello es el trabajador que dibuja | pedir otra foto con `/?fps=1&saltar=1`: es el único caso con dos trabajadores en que saltar dibujo puede ayudar |
| … con `wasm` bajo y `msj` alto | el cuello es la GPU de Safari | tamaño del búfer, saltar dibujo |
| `rAF 30 Hz` | bajo consumo o calor | la foto no sirve: repetir en frío |
| `planB` | Safari no dio WebGL2 en el trabajador | el motivo sale en la línea de `disco` |

## Novedades de la v5.4 para Felipe (borrador; se manda solo cuando pase sus pruebas)

> **Isla Aventura** *(En pruebas)* · El juego ahora produce todo su sonido (antes generaba más o menos un quinto y por eso se oía cortado) y
> dibuja una imagen en cada cuadro, como el original

Para acompañar el aviso, qué notará en el iPhone:

> La música y los efectos deberían oírse completos, y el movimiento más parejo. Lo que todavía no sabemos es la velocidad: esta versión dibuja más que
> la anterior y no la hemos medido en tu iPhone. Si va por debajo de 60 FPS, el sonido se puede seguir cortando. Por eso la foto de `?fps=1`
> nos sirve mucho esta vez.
