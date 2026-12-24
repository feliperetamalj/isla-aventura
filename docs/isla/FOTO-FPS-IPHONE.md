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
