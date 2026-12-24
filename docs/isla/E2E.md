# Isla Aventura · e2e de lo jugable (`scripts/e2e-isla-jugable.mjs`)

La prueba de punta a punta de la versión jugable: la puerta para publicar. Corre el sitio de verdad (pantalla, bucle de 60 Hz, `motor.js`,
`crearIsla`, trabajador, dibujo, sonido) con el juego real, en silencio. Dueña: isla-e2e.

## Uso
```
# Chrome con GPU de Windows (el motor es V8 + WebGL2 en el trabajador)
CHROME=~/wsr/chrome-win.mjs node scripts/e2e-isla-jugable.mjs chrome todo
# WebKit con perfil de iPhone apaisado (plan B del dibujo en la página); en el Asus, con la GPU por D3D12 de WSLg (sin eso dibuja por software: ~5 FPS)
GALLIUM_DRIVER=d3d12 MESA_D3D12_DEFAULT_ADAPTER_NAME=NVIDIA node scripts/e2e-isla-jugable.mjs webkit todo
# contra el sitio público con una cuenta de prueba
~/wsr/e2e-sitio.sh env CHROME=~/wsr/chrome-win.mjs node scripts/e2e-isla-jugable.mjs chrome jugable
# OJO: `env CHROME=…` va DESPUÉS de e2e-sitio.sh (un `~/.zshenv` que exporte CHROME lo pisa al arrancar el zsh interior y corre el Chrome de Linux, sin GPU)
```
Fases: `jugable` (teclado o dedo + 3 CPU, guion hasta el tablero, un minijuego y su resultado), `celular` (QR de lado), `todo`.
Dura ~11 min en Chrome y ~17–25 min en WebKit (el reloj del bucle corre 2× por omisión). Candado `asus-pesado`, de a una.

## Arranque directo (v5): es el modo por omisión (`E2E_DIRECTO=0` vuelve al recorrido viejo por el menú de Wii Party, solo con el wasm v4)
Con el motor v5 el juego entra solo al tablero de Isla (`wp_arranque`): no hay título ni menú de Wii Party, así que el guion de referencia no sirve.
En ese modo el e2e: comprueba que el mensaje `iniciar` lleve `arranque`; no usa el `.wpin`; desde el cuadro 400 aprieta A 6 cuadros de cada 120 (con la muestra en reposo del asiento 1);
corre 9000 cuadros por omisión; y compara con otras firmas (`E2E_REF`, por omisión `~/isla-e2e-ref-directo`; la primera vez `E2E_REF_ESCRIBIR=1` y mirar las capturas a ojo).
```
~/wsr/e2e-sitio.sh env CHROME=~/wsr/chrome-win.mjs E2E_DIRECTO=1 node scripts/e2e-isla-jugable.mjs chrome jugable
```

## Qué hace
1. Levanta `server/main.js` de la copia (cuenta nueva, Mii por omisión) con `ISLA_ASSETS` servido como `/assets/isla/…`, o usa `E2E_BASE` (sitio público).
2. Deportes → Isla Aventura → Local → preparación con 1 control (teclado y mouse en Chrome; táctil en el perfil de iPhone) y 3 CPU → Jugar.
3. **El menú del juego se maneja con un guion**: los primeros 120 cuadros la entrada es la real (se aprieta Z, X, ↑ y ← y se mira que lleguen como
   1, 2, arriba e izquierda a la muestra del asiento 1); desde el cuadro 121 el mensaje `cuadro` hacia el trabajador lleva la muestra de la
   partida de referencia (`.wpin` del canal 0, la misma de `pipeline/isla/recomp/guiones/isla.txt`). Lo demás no se toca.
4. Cada `E2E_CADA` (1500) cuadros (más los de `E2E_EXTRA`) detiene el juego, captura el lienzo y compara una firma de 16×9 de luminancia con la de
   la referencia; mira que no sea negra y que el juego no haya mostrado «No se pudo abrir Isla Aventura».
5. Al final: AudioContext del sitio en `running`, PCM del juego no nulo, `?fps=1` (FPS y ms por cuadro a velocidad real), sin errores de consola, sin
   excepciones, sin descargas de `/assets/isla/…` fallidas.
6. Fase celular: el celular (WebKit iPhone apaisado) se empareja por el QR del asiento 1, el juego corre con él como único control, la pantalla le manda
   su disposición, y se fuerza «de lado» para tocar 1, 2 y las cuatro flechas de la cruceta girada: cada toque llega a la muestra del asiento 1.

## Controles del minijuego (en ampliación)
- Hecho: un observador del DOM anota los textos de `.isla-indicacion` (indicación corta de controles de teclado/mando al empezar cada minijuego); el e2e los imprime y lo marca PENDIENTE si no vio ninguno (con el táctil de WebKit no hay).
- Hecho (isla-verif56, main 42a402e1): un observador anota el texto de `.isla-guia` (la guía de controles sobre la pantalla de instrucciones de cada minijuego, `shell/guia.js`) cuando se muestra; PENDIENTE si no aparece. Y en la fase `cuatro` el mando Xbox simulado comprueba la regla fija por posición: el botón de abajo llega como A (0x800) y el de la derecha como B (0x400).
- Falta: leer la guía por control (táctil, mando con íconos de su familia, teclado, celular) y compararla con la tabla de entrada.

## Qué mira y qué no
- Es una prueba de funcionamiento, no de rendimiento: el ritmo real se mide con el candado `neo-iphone` en el Neo o con `?fps=1` en el teléfono de Felipe.
- Sin eventos de escena del runtime, las escenas se reconocen por la imagen del cuadro (firma). Las firmas de referencia salen de una corrida mirada a
  ojo (`E2E_REF_ESCRIBIR=1`) y viven fuera de git en `E2E_REF`; si el build o el guion cambian, se regeneran.
- Mii: se comprueba que la base RFL se arma con el Mii de la cuenta y que **viaja al trabajador** (mensaje `iniciar`, `archivos`: base RFL y guardado `wiiparty.bin`).
  Con el Mii de la cuenta las firmas del «Invitado A» ya no valen: se regeneran con `E2E_REF_ESCRIBIR=1` tras mirar las capturas.
- «PENDIENTE» = algo que todavía no existe pero está encargado (no corta el código de salida): memoria en `?fps=1`, ritmo ≥ 45 FPS.

## Entorno
`ISLA_ASSETS` (assets instalados en el Pro: `recomp/`, `disco/`, `input/`, …), `ISLA_GUION` (`.wpin` de referencia), `E2E_CUADROS` (31500),
`E2E_CADA`, `E2E_EXTRA` (lista), `E2E_VEL` (2; 1 = tiempo real), `E2E_REF`, `E2E_REF_ESCRIBIR`, `E2E_OUT`, `E2E_PUERTO`, `PW_CORE`.
`E2E_GUIA=<cuadros>` (p. ej. 300): en la pantalla de instrucciones de un minijuego (escena `inst`) el guion deja de apretar A ese número de cuadros, para que se vea la guía de controles (`.isla-guia`); entonces la guía es comprobación dura y las capturas ya no se comparan con la referencia (otro ritmo). Con `E2E_GUIA` también guarda `paginaNNNNN.png` (la página entera, con la guía encima del lienzo) en cada parada; `E2E_EXTRA=1900,2000` añade paradas dentro de la pantalla de instrucciones. El script siempre imprime «escenas (cuadro:escena)» para saber en qué cuadro entra cada minijuego.
## Fases `trabas` y `fin`
- `trabas`: «Cancelar» en la carga y volver a entrar, el dedo en los bordes del lienzo (puntero x simétrico), el celular vertical («Gira el celular») y, en Chrome, un mando que se apaga en plena partida (pausa con el aviso y sigue al volver).
- `fin` (no entra en `todo`): el final de una partida y lo que sigue, sin jugar una hora. `E2E_ESTADO=<.estado>` es el estado deflatado que escribe `pipeline/isla/recomp/estado/partida-humanos.mjs` (con `PUERTA=1`: los cuatro en la puerta) y tiene que ser del MISMO build que se sirve en `ISLA_ASSETS`.
  La página corre el juego hasta el cuadro 300, el trabajador recibe el estado (un parche solo de esta página le agrega las acciones `e2e.importar` y `e2e.tablero`; el sitio no cambia) y el resto es el sitio real: tablero hasta la meta, resultados, gráfica, avisos de desbloqueo, diálogo final.
  `E2E_DESPUES=otra|menu`: «otra partida» (el motor avisa `nueva` y entra a un minijuego) o «menú» (el sitio vuelve a la pantalla de Isla). Cada vuelta del diálogo deja una captura `fin-ciclo-NN.png`.
`E2E_MANDO=1|xbox|ps|nintendo` (Chrome, fase `jugable`): el asiento 1 es un mando simulado de esa familia (nintendo = Joy-Con; el Pro Controller de Switch el sitio lo ignora) en vez del teclado; con `E2E_GUIA` comprueba que la guía de controles muestre botones del mando y ninguna tecla.
Nada del juego (guion, firmas, capturas) queda en git.
