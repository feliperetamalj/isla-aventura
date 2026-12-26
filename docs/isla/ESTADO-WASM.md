# Isla · el runtime de wiiparty-recomp en WebAssembly: hilos, estado y determinismo

Encargo de isla-vm (ruta C, PLAN § 0). Build: isla-recomp (`~/isla-recomp-build/`). Parches: `pipeline/isla/recomp/fibras/`
(GPL-3.0 como el runtime que modifican). Mediciones con fecha en `isla-vm-BITACORA.md`.

## 1. Hilos sin fibras: «una sola pila»

### El problema
El C++ generado llama función a función como el PowerPC (`bl` = llamada de C++), así que la pila del anfitrión espeja la pila de
llamadas del hilo de la Wii. El runtime da a cada hilo de la Wii su propia fibra (ucontext en Linux) y cambia de fibra en
`OSLoadContext`, `longjmp` y las interrupciones. En wasm no hay ucontext: o JSPI (no existe en Safari/iPhone) o **Asyncify**, que
tiene que instrumentar **toda función que pueda estar en la pila durante un cambio de hilo**. Como una interrupción puede entrar en
cualquier `WP_POLL` (los saltos atrás de los bucles) y su manejador puede cambiar de hilo, eso es prácticamente todo el código
generado (DOL + 115 REL): Asyncify lo agranda y lo frena, y además deja pilas de fibras que habría que guardar en cada instantánea.

### La salida: el runtime ya sabe reconstruir la pila
Cada sitio de llamada del C++ generado tiene una etiqueta de reanudación `R_<dirección>` y la función puede volver a entrar ahí
(`g_resume_address`). `continue_at(c, dir)` sigue un hilo desde cualquier etiqueta: cuando esa función vuelve, sigue en el LR de la
Wii (que el epílogo recargó del marco de la pila de la Wii) entrando al llamador por su etiqueta, y así hacia arriba. Es el camino
de respaldo que el runtime ya usa cuando un contexto no tiene pila del anfitrión guardada.

Con eso, todos los hilos de la Wii corren en **una sola pila del anfitrión** (bandera `WP_SINGLE_STACK`):
- `OSLoadContext` (HLE): restaura los registros del OSContext, **desenrolla la pila hasta el despachador** (`run_single_stack`) y
  sigue con `continue_at(SRR0)` (una etiqueta, o la entrada de la función si el hilo es nuevo).
- `OSSaveContext`: guarda todo (con los FPR: el runtime no tiene el cambio perezoso de FPU del SDK), deja r3 = 1 para la vuelta y
  devuelve 0, como el del SDK; la «segunda vuelta» la da `continue_at` en la etiqueta que sigue a la llamada. Sin fibra ni setjmp.
- `longjmp` (HLE): restaura el búfer y sigue con `continue_at(LR)`.
- Interrupciones: solo se entregan en `WP_POLL_AT(c, destino)` (antes `WP_POLL`), cuyo destino ahora también es punto de
  reanudación. El estado interrumpido va al OSContext actual con SRR0 = ese destino y la **marca de excepción**, como el prólogo de
  excepción de la Wii; con esa marca el `SelectThread` del SDK cambia de hilo **sin** guardar encima (lo leímos en el OS del DOL), y
  el hilo interrumpido sigue más tarde desde su contexto. Si nadie cambia de hilo, se restaura y el sondeo vuelve al bucle sin
  desenrollar (salvo el decrementador, cuyo manejador termina en `OSLoadContext`).
- Desenrollar: `longjmp` a la cima. En wasm, el SjLj de Emscripten con excepciones de wasm (`-sSUPPORT_LONGJMP=wasm`, Safari ≥ 15.2):
  solo cuesta cuando hay cambio de hilo. Las funciones intermedias no necesitan nada.

### Lo que gana además
- **Una función por cuadro:** si en el retrazado se desenrolla y se vuelve a JS, el juego es `cuadro()` → corre hasta el próximo
  retrazado → vuelve. Sin bucle principal bloqueante ni Asyncify para el navegador.
- **Rollback:** entre cuadros la pila del anfitrión está vacía; el estado completo es la memoria lineal del wasm (memoria de la Wii
  + montón y globales del runtime) + la `Cpu`. No hay pilas de fibras que guardar.

### Parches
- `1-emisor-sondeos.patch`: `recomp.py`/`recomp_rel.py` (destinos de saltos atrás → puntos de reanudación), `emit.py`
  (`WP_POLL_AT`), `cpu.h`. Compatible con el runtime de fibras (solo agrega casos al switch de reanudación y una escritura cuando el
  contador de sondeo llega a 0): un mismo C++ generado sirve para ambos runtimes.
- `2-runtime-una-pila.patch`: `threads.cpp`, `interrupts.cpp`, `main.cpp`, `threads.h`, todo bajo `#ifdef WP_SINGLE_STACK`.

### Medido (22-12, nativo x86, un hilo, `WP_DETERMINISTIC=1` turbo, huella de memoria cada 60 retrazados)
- isla-recomp armó la variante con los parches 1–3 (`u-nativo`, `u-wasm`, 10 REL). Fallos encontrados y corregidos: `g_page_stamp`
  nulo antes del primer punto (isla-recomp), sondeo en cada salto atrás (parche 3), presentación/huella saltadas si el manejador de VI
  cambia de hilo (parche 3, isla-re-astra), `g_poll_resume` pisado por los sondeos dentro de un manejador (parche 4, isla-re-astra).
- **Determinismo:** sin entrada grabada ni el runtime de fibras es determinista entre corridas (el camino de entrada sin grabación).
  Con la sesión grabada de la recomp (`WP_INPUT_REPLAY`): fibras 183/183 iguales; pila única 107/107 iguales, ~100 retrazados/s.
  Fibras y pila única dan huellas distintas entre sí (entregan las interrupciones en momentos distintos), cada una estable.
- Pila única con el parche 4: sin caídas (17 000 retrazados en 100 s) y determinista (221/221 huellas iguales entre corridas).
- **Rollback nativo correcto:** desde el cuadro 1200, 120 cuadros con punto por cuadro, vuelta y repetición: 120/120 huellas iguales;
  ~234 páginas de 4 KB por cuadro (~0,9 MB), runtime 89 KB por punto, marcar 0,29 ms, volver 120 cuadros 9,7 ms. Desde el 6000,
  240 cuadros: 240/240, 177 páginas/cuadro, volver 14,5 ms. (Parche 5: `frame_input` en la instantánea.)
- **wasm con pila única (parches 1–5, 10 REL, -O1, sin Asyncify): 84,4 MB.** En Node/V8 (Asus), con la sesión grabada: `wp_cuadro`
  vuelve a JS en cada retrazado, p50 12,6 ms/cuadro y p95 28 ms; **50/50 huellas iguales al nativo x86** en 3000 cuadros (GCC y
  clang/V8 dan la misma memoria); **rollback 120/120**, marcar 0,58 ms/cuadro, volver 120 cuadros 21,9 ms.
- **Node = Chromium = WebKit:** el mismo wasm enlazado para la web (`-sENVIRONMENT=web,worker -sFORCE_FILESYSTEM=1`, `FS`
  exportado, `estado/pre-web.js`; disco con `FS.createLazyFile` por rangos en un trabajador) corre la sesión grabada en Chromium y
  WebKit (Playwright, `estado/probar-navegador.mjs`): 1800 cuadros, **30/30 huellas iguales a Node en cada uno**; p50 10,3 ms
  (Chromium) y 10,0 ms (WebKit), p95 28 y 24 ms (Asus).
- Pendiente: el A18 (`jsc` del Neo; lo trae isla-recomp con su arnés).

### Cómo se compila y se prueba
Árbol: el de isla-recomp + `git apply pipeline/isla/recomp/fibras/1-emisor-sondeos.patch pipeline/isla/recomp/estado/2-runtime-una-pila-y-estado.patch`,
y regenerar el C++ (`recompiler/recomp.py`, `recompiler/recomp_rel.py --all`). Hecho en `~/isla-vm-recomp/src` (C++ generado incluido).
- Nativo de prueba: `cmake -G Ninja -DCMAKE_BUILD_TYPE=Release -DWP_CODE_OPT=-O0 -DWP_FETCH_SDL3=OFF -DWP_REQUIRE_SDL3=OFF
  -DCMAKE_CXX_FLAGS="-DWP_SINGLE_STACK -DWP_PAGE_LOG" <src>`; correr con `WP_DETERMINISTIC=1 WP_DETERMINISTIC_TURBO=1` y
  `WP_FRAME_STEP=1 WP_DETERMINISM_EVERY=60` (huellas) o `WP_ROLLBACK=600:60` (rollback).
- wasm: lo mismo con `emcmake`, `-sSUPPORT_LONGJMP=wasm` al compilar y enlazar, **sin** `-sASYNCIFY`, y al enlazar
  `-sMODULARIZE=1 -sEXPORT_ES6=1 -sINVOKE_RUN=0 -sNODERAWFS=1 -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=512MB -sMAXIMUM_MEMORY=4GB
  -sSTACK_SIZE=16MB -sEXPORTED_FUNCTIONS=_main,_wp_iniciar,_wp_cuadro,_wp_guardar,_wp_restaurar,_wp_olvidar_antes,_wp_huella
  -sEXPORTED_RUNTIME_METHODS=ccall`; probar con `node pipeline/isla/recomp/estado/probar-wasm.mjs build/wiiparty.js 600 60` (y
  `ROLLBACK=600:60`). Para el navegador, `-sENVIRONMENT=web,worker` y el disco por `fetch` en vez de `NODERAWFS`.

## 2. Guardar y restaurar (rollback)
Implementado (bandera `WP_PAGE_LOG`, parche `pipeline/isla/recomp/estado/`), sin medir todavía:
- **Puntos en la frontera del cuadro:** con una sola pila, `run_frame()` para al empezar el primer sondeo después del retrazado
  (fuera de manejadores de interrupción) y vuelve al que llama; la siguiente llamada repite ese sondeo entero, así el tiempo
  virtual no cambia por parar. Ahí no hay nada del juego en la pila del anfitrión.
- **Memoria de la Wii: registro de deshacer** como `fifa/net/memoria.js`. `state::mark()` abre un punto; antes de la primera
  escritura a cada página de 4 KB después del punto, su contenido viejo se copia al registro de ese punto
  (`g_page_stamp[página] != g_page_epoch`: una comparación por escritura en `wr8/16/32/64`, las versiones invertidas y `dcbz`, más
  `before_host_write()` en las ~20 escrituras directas del runtime: DMA del DSP y de la caché bloqueada, Bluetooth, disco, NAND,
  respuestas de IOS, registros de E/S que viven en la memoria, FIFO y copias del EFB). `state::rewind(id)` aplica los registros del
  más nuevo al más viejo. Sin copia completa de los 88 MB.
- **Runtime: serializado entero en cada punto** por subsistema (`state::Subsystem` en cada archivo): `Cpu`, caché bloqueada (16 KB),
  reloj virtual, retrazado y sondeo, decrementador, pausa por cuadro, IPC, IOS (descriptores), NAND (archivos abiertos y posición),
  Bluetooth (colas HCI/ACL y canales L2CAP), Wii Remote, EXI (IPL/SRAM), SI, Hollywood, audio (tiempo), DSP (registros, DMA y el núcleo
  por su `DoState` de Dolphin) y GX (registros CP/XF/BP/VAT, arreglos, texgen, proyección, FIFO pendiente y tubería). Las cachés del
  dibujo no entran: se derivan de esto y de la memoria.
- **NAND (parche 8):** vive en archivos del anfitrión, fuera de la memoria de la Wii. Cada cambio (escribir, crear, crear carpeta,
  borrar, renombrar) sube una generación que nunca se reusa; cada punto guarda su generación y el contenido de la NAND se captura una
  vez por generación (las 64 últimas). Restaurar otra generación reescribe la carpeta y reabre los archivos abiertos en su posición.
  `wp_exportar` lleva la NAND entera; las rutas de los archivos abiertos van relativas a la raíz de la NAND.
  Parche 9: la generación es local a cada instancia (rehacer un cambio le da otro número), así que en el estado exportado va en 0 y
  quien importa le da una nueva; al importar se vacía el mapa de contenidos para que la NAND importada no sea la que se descarta.
- **Páginas del DSP (parche 9):** `g_dsp_pages` (páginas que escribe el DSP, fuera de la huella) solo crecía y no iba en el estado: una
  pantalla que importaba o que rehízo cuadros excluía otras páginas y su huella difería con la memoria igual. Ahora es una lista en
  orden de marca: cada punto guarda cuántas había, restaurar desmarca las posteriores y `wp_exportar` la lleva entera.
- **Estado exportado (`wp_exportar`/`wp_importar`):** runtime + MEM1 + MEM2 + los registros de E/S que viven en la memoria entre las
  dos (0x0C000000, 0x0D000000 y 0x0D800000, 64 KB cada uno: FIFO del PI, VI, DSP, DI/SI/EXI/AI, Hollywood, IPC). Sin ellos, una
  instancia nueva que importaba escribía el FIFO de GX en otro lado y divergía en el primer cuadro. El DSP crea su núcleo si la
  instancia aún no lo tenía, y el checksum del microcódigo viaja en el estado (código recompilado + análisis de idle skip).
- **El mismo estado por partes (parche 31, v5.14):** `wp_exportar_punto(id)` da el runtime de un punto guardado y `wp_exportar_memoria(id, desde)` su memoria de a 4 MB, sin volver a él:
  copia la memoria de ahora y le pone encima las páginas que el registro guardó desde ese punto. Entre parte y parte el juego puede avanzar o rehacer, mientras el punto siga vivo. Sale byte a byte lo de `wp_exportar`.
- Límite conocido: las copias del EFB a la RAM dependen de la GPU (ver § 3).
- Prueba nativa: `WP_ROLLBACK=N:K` (N cuadros, K con un punto por cuadro y la huella de memoria, vuelta al primero, los mismos K: las
  huellas deben coincidir), con tiempos de `mark`/`rewind` y páginas por cuadro.

## 2b. El en línea con el juego real
`pipeline/isla/recomp/estado/simwasm.mjs` pone el wasm detrás de la interfaz de `net/simfalso.js` (la que usan `net/rollback.js` y
`net/red.js`). Parche 6: `wp_entrada` (igual que el 0007 de isla-recomp), `wp_leer`/`wp_escribir8` (la escritura va por `wr8` y entra
al registro de páginas) y `wp_exportar`/`wp_importar` (runtime + MEM1 + MEM2). Medido en Node: la entrada inyectada por cuadro da las
mismas huellas que la reproducción del runtime (30/30), rollback por el adaptador 60/60, exportar 92,4 MB en 214 ms (19,6 MB con
zlib nivel 1: para resincronizar por red conviene una diferencia contra un estado común o bajarla del servidor, no subirla entera).
`cpu(s)` aplica el relevo seguro del MAPA § 7.1 en el primer cuadro sin veto. 
**Rollback en línea con el juego real** (`estado/red-real.mjs`: 2 pantallas, `net/rollback.js`, latencia 6 cuadros + vaivén 0…3, bot que
mueve puntero y acelerómetro en cada cuadro, 600 cuadros): converge (huellas confirmadas iguales), pero rehace 5,5 cuadros por cuadro
(máx. 13): ~115 ms por cuadro en el Asus con carga, contra ~15 ms de un cuadro solo. El costo del rollback es (1 + cuadros rehechos) ×
el cuadro del juego: con entrada analógica que cambia siempre, la predicción falla siempre, así que la profundidad ≈ la latencia en
cuadros. Para que quepa en 16 ms hace falta retardo de entrada (la latencia que queda sin cubrir es la que se rehace) y/o cuantizar
puntero y acelerómetro en la entrada de red. Con **retardo de entrada** (`RETARDO=D`, misma red): D = 4 → 3,4 cuadros
rehechos por cuadro, ~67 ms; D = 8 → 0,76, ~19 ms (Asus con carga 13–20; convergen las dos). **Abandono → CPU** (`ABANDONO=f`): converge, también con un punto cada 5 cuadros desde el parche 8. Antes divergía ~55 cuadros
después del abandono, con relevo y sin él. La causa la halló isla-re-astra: el guardado del juego crea un temporal en la NAND, lo
escribe, lo cierra y lo renombra en pocos cuadros. `rewind` no devolvía los archivos, así que al rehacer Create/Rename fallaban y la
respuesta de IPC (MEM2 0x935e00e4) cambiaba. Con la NAND en el rollback (22-12 23:24, 400 cuadros, latencia 6 + vaivén 0…3,
retardo 8, puntos cada 5): sin relevo 36/36, ~30 ms/cuadro; con relevo 36/36, 0,56–0,81 cuadros rehechos por cuadro, ~23 ms/cuadro
(Asus con carga ~16). El adaptador manda «presente y quieto» a un asiento que tomó la CPU. Los logros y la persistencia del sitio
deben esperar a que el cuadro quede confirmado: un cuadro rehecho puede volver a escribir el guardado. **2 a 4 pantallas y una que entra** (`PANTALLAS=n`, `ENTRA=J`: en J entra una pantalla nueva, en frío, sin el preludio, con el estado
confirmado que exporta la pantalla 0 y `reiniciar()` de `rollback.js`, como una reconexión). Medido el 22-12 a las 23:50 con el Asus
cargado (~16), 480 cuadros, latencia 6 + 0…3, retardo 8, puntos cada 5 y abandono en 300. 4 pantallas: 108/108, 1,6 cuadros rehechos
por cuadro, ~40 ms/cuadro por pantalla. Entrar en 420 (estado del 399): 51/51. Entrar en 380 (estado del 359, en pleno guardado en
la NAND): 59/59 con 2 pantallas y 131/131 con 4 más la que entra. Parche 7: los
instantes del reloj virtual viajan como ns desde su origen (con `time_point` absolutos, importar el estado de otra pantalla rompía los
tiempos), y `wp_estado_mapa` para leer diffs. El acumulado vigente es `9-acumulado-4a9.patch` (4–8 + páginas del DSP, `time_point`
crudos en cero dentro del estado y NAND canónica): pantalla que entra en frío en el 380 con 3 pantallas, huella en cada cuadro,
279/279 iguales, y el estado exportado en el cuadro 420 es igual byte a byte entre las pantallas (23-12 08:50). **fin()** (`finIsla` en `simwasm.mjs`, receta del MAPA § 6.2) probado con una partida entera
del juego real en Node: build web v4 con los 115 REL enlazado para Node (`estado/enlazar-node.sh`), preludio `isla.wpin` hasta el
tablero y los 4 asientos a la CPU (`partida-cpu.mjs`, ~8 ms/cuadro): 21 minijuegos y resultado en el cuadro 349 157,
`{puestos:[0,3,2,1], puesto:[1,4,3,2], distancia:[0,7,3,0]}`, estable; null antes. La partida se cortó en dos cupos con
`exportar`/`importar` en frío (los REL dinámicos se cargan solos por firma al importar). Pendiente: la partida virtual completa de isla-red (servidor) y medir sin carga.

## 3. Determinismo Node = Chrome = WebKit
Medido (ver § 1 «Medido»): nativo x86 = Node = Chromium = WebKit con la sesión grabada. La entrada debe entrar siempre por el camino de
reproducción/inyección por cuadro (sin grabación, ni el runtime de fibras es determinista entre corridas). Plan original: el modo determinista del runtime (`WP_DETERMINISTIC=1`, reloj virtual, hash de memoria por página) en los tres motores con
las mismas entradas; la coma flotante del wasm es IEEE estricta (sin FMA implícito), así que debería dar lo mismo que el nativo
salvo `std::` de matemática (sin, cos, pow: de musl en wasm, de glibc en nativo): el hash nativo y el wasm pueden diferir entre sí,
pero los tres motores de wasm deben coincidir.

## 4. Arranque directo en Isla Aventura (parche 11)
Pedido de Felipe (23-12 10:03): al entrar, el juego arranca ya dentro del modo, sin aviso, título ni menú de Wii Party, con los
jugadores, Mii y nivel que preparó el sitio. Secuencia hallada por isla-astra en el código del menú (`RELEVO-RE.md` § Arranque directo);
el runtime la ejecuta con las propias rutinas del juego (`engine/src/core/arranque.cpp`, `estado/11-acumulado-4a11.patch`; contrato de
cuatro argumentos de isla-astra, decisión de isla-opus 13:11; reemplaza al parche 10).

**Interfaz del wasm**
- `wp_arranque(humanos, nivel, mii, nueva)` una vez, antes del primer `wp_cuadro`. `humanos` 1–4 ocupan los asientos 0…h−1 (el sitio pone
  primero a los humanos y usa la misma permutación en canales, Mii, resultados y red); `nivel` 0–4 de la CPU; `mii` = 4 × u32 en la
  memoria del wasm, uno por humano: `0x10000 + j` = invitado j (0–5), o `0x80000000 | ranura` = Mii de la base RFL del sitio
  (`baseMiis`, la ranura de su `slots`; el runtime busca el índice compacto en 0x80246eb0).
- `wp_arranque_estado()`: 0 sin pedido, 1 esperando, 2 hecho; 3 llegó fuera de lugar, 4 nivel no habilitado en el guardado,
  5 Mii o humanos inválidos (en 3–5 el juego sigue al título normal: el sitio debe avisar y no esperar el tablero).
- Guardado: cuenta existente → sembrar su archivo (`WP_NAND_SEMILLA`) y `nueva = 0`: el menú lo lee como siempre (desbloqueos y
  niveles de la CPU). Cuenta nueva confirmada por el sitio → sin archivo y `nueva = 1`: el menú crea el guardado como en la consola
  y el aviso del alta se confirma solo. Los avisos de error (guardado dañado, sin espacio) no se tocan: el pedido no pasa a 2.
- Dibujo y sonido: el menú y el fundido corren sin verse (~290 cuadros); conviene no dibujar ni sonar hasta que `mr001` esté
  enlazado (escena `mr001`, o el evento `escena` de isla-recomp/isla-mandos).
- `wp_arranque_mg(mg, solo)` (desde la v5.10, parche 0025), justo después de `wp_arranque`: en vez del tablero, un solo minijuego con el
  modo Juego libre del original: instrucciones → `mgNNN` → resultados. `solo` = asiento (0–3) que juega solo en los de 1 contra 3; en
  los de 1 contra 1 juegan los asientos 0 y 1. En los resultados, la primera opción repite sin salir; con las otras el juego vuelve a su
  menú y el estado pasa a 6 en ese mismo cuadro (escena `menu`): la página se va con eso, no hay otro aviso. No escribe el guardado de
  Isla Aventura. Prueba en Node: `estado/minijuego.mjs`.
- El pedido va en el estado del rollback: una pantalla que entra con un estado exportado ya trae el arranque hecho.

**Cómo lo hace**
1. Aviso de la correa (`boot.rel`): en cada límite de cuadro mientras el pedido espera, con la tarea del aviso validada como en
   `leerArranque` de isla-astra, `tarea+0x1b8 = 1` una vez: la pulsación ya hecha, sin botones en WPAD. Conserva el segundo inicial.
2. En `call_module_function` (las llamadas virtuales pasan por `wp::call(c, ctr)`): la primera llamada a `menu@8030e5c0` con la tarea
   de carga en fase 3, vuelta al despachador, `ptr(BSS+0x40) = 0x80231b18` y la pila solo con `menu`. En vez de su cuerpo, que
   encolaría el título, hace con `wp::call`: modo 0 y categoría, `802fe550(0)`, total 4, humanos y canales, `8006c680` + `800100d0`
   por humano (8 bytes temporales en un marco propio de la pila del hilo), nivel, marca del nivel 3/4 y sorteo de los Mii de la CPU.
   Termina en `802fe0c0` con el LR del despachador: espera el fundido cediendo el hilo, la pila única lo reanuda y al terminar sigue
   en el despachador. La tarea exterior del menú empuja `mr001`. En el código de un REL el LR es «sección << 24 | desplazamiento».
   Mientras hace los pasos 1–4 el contador de sondeo queda alto (los sondeos no entregan interrupciones ni cortan el cuadro): un
   cambio de hilo desenrollaría la pila y el hilo seguiría en la vuelta del despachador sin los pasos que faltan.
3. Alta (`nueva = 1`, NAND sin guardado): el menú crea el guardado (`80351630`) y espera la confirmación del aviso `save_telop`
   (`8030e630`, tabla sección 5 + 0x2798); con la cuenta vacía, la escritura correcta y el guardado activo se pone su elección
   (+0x33c) en 0, como un A, y el original sigue.
4. Sin título no existe la transición del gestor de pantallas (`gestor+0x210`, la crea el título): al entrar al destructor del
   gestor, con la pantalla de carga aún puesta y sin transición, se la suelta una vez con la rutina del juego antes de seguir.
   (Con el cuerpo original además, el título queda vivo con su música y `802fe0c0` no termina de esperar.)

**Medido** (23-12 13:01, Node, wasm u2 -O1, NAND sembrada, sin botones): tablero (`mr001`, estado 0) en el **cuadro 287** con
1 humano nivel 2 y con 3 humanos nivel 2 (2,6–3,8 s en el Asus con carga). Al salir: modo 0, categoría 2, totales 4 y 4, humanos H,
nivel 2 en 0x80231d78 y 0x802f5d50, `*0x802f5d4c & 0xe01 = 0x800`, fichas con canal y grupo i, CPU en los asientos ≥ H, Mii de los
humanos los pedidos y los de la CPU sorteados de la fuente 2. Dos corridas iguales: huellas 4/4. Antes, el guion de isla-recomp
llegaba al tablero hacia el cuadro 24 000.
Con la base de Mii del sitio (`baseMiis` → `RFL_DB.dat`, humanos pedidos por su ranura) y guardado sembrado, 13:13: **las 12
combinaciones de 1–4 humanos × niveles 0–2 llegan al tablero en el cuadro 319**, con los Mii pedidos en los humanos (índices 0–3)
y los sorteados en la CPU; nivel 4 con un guardado que no lo tiene: estado 4 (título normal); **NAND nueva**: alta automática y
tablero en el cuadro 365. Misma huella en dos corridas (5/5; la prueba fija el id de creación del Mii, que lleva la hora).
Tras entrar, con los asientos a la CPU, el tablero sigue (2 → 5 → 6 → 7 → 8, sorteo de minijuego, `inst`).
Parche 11 (13:22, mismo banco): 12/12 al tablero en el cuadro 319, nivel 4 → estado 4, NAND nueva con `nueva = 1` → 365,
huellas 5/5 entre corridas. isla-astra, con los archivos de la web y A en los mandos tras la introducción: ronda 1, estados 6–8 e
`inst` del primer minijuego.
