# Isla · rendimiento del wasm en el iPhone (isla-rend)

Meta (isla-opus): **CPU del juego ≤ 8 ms p50 y ≤ 12 ms p95 por cuadro en el A18** en el tablero y en los minijuegos del guion, con
rollback de 8 cuadros dentro del presupuesto de 16,7 ms (juego + GX + audio + red). El A18 se mide con el `jsc` del Neo (mismo chip,
candado `neo-iphone`); V8 del Asus sirve para iterar. Detalle con horas en `isla-rend-BITACORA.md`.

## Cómo se mide
- **Arnés:** `pipeline/isla/recomp/rend/correr.mjs` (Node y jsc, el mismo binario). El wasm se enlaza con `rend/pre-memfs.js`
  (`-sENVIRONMENT=node,shell -sFORCE_FILESYSTEM=1`, sin `NODERAWFS`): el arnés carga en MEMFS solo los archivos del disco que lee la
  sesión y la sesión `.wpin`; imprime la huella y p50/p95/máx por tramo, y qué REL se abrió en qué cuadro. `PERFIL=desde:hasta:archivo`
  (Node) saca un perfil de V8 de esa ventana de cuadros. En jsc se corre desde la carpeta del build:
  `jsc -m correr.mjs -- <build> <lista> [cuadros] [cada] [rollback N:K] [WP_X=1,…]`.
- **Sesiones:** `session1.wpin` de la recomp (menú → mg100, 1800 cuadros, 151 archivos, 82 MB) y el guion de Isla de isla-recomp en
  inglés (`guiones-i3.wpin`: menú → preparación → tablero mr001/mr011 → mg446 → tablero; con pila única entra a mg302 cerca del cuadro
  39 000, fuera de los 10 REL del build de prueba; 341 archivos, 108 MB).
- **Condiciones:** los ms dependen mucho de la carga. En el Asus, solo con carga < 8 y de a una corrida (con carga 20 los ms se
  duplican). El Neo tiene 2 núcleos de rendimiento y 4 de eficiencia: con el Neo ocupado (navegador, indexado) también se duplican.
- Huellas: cada medición compara la huella de memoria con la de referencia; un cambio que altera una sola huella no va.

## Resultados
| Build | Motor | Sesión / tramo | p50 | p95 | Nota |
|---|---|---|---|---|---|
| u2-wasm (isla-vm: pila única, -O1, wasm-opt -O3) | V8, Asus carga < 8 | session1 | 4,5 | 10–11 | el 12,6/28 de las 19:19 era carga (~25) |
| ídem, enlace -O1 (sin wasm-opt -O3) | V8 | session1 | +8–10 % | | wasm-opt -O3 del enlace sí aporta |
| ídem, MEMFS, enlace -O1 | **jsc A18** (Neo en carga ~3) | session1 | **2,60** | **6,22** | p99 15,2; 6/6 huellas = V8 = nativo |
| ídem | V8, carga 4–6 | guion: preparación (16 500–24 000) | 13–15 | 22–29 | |
| ídem | V8 | guion: tablero mr001/mr011 (24 000–26 700) | 18,7–19 | 51–60 | GX por software 35 % |
| ídem | V8 | guion: mg446 (26 835–33 800) | 19 → 12 | 35 → 19 | GX por software 42 % |
| ídem, enlace -O1 | **jsc A18** (carga ~5) | guion hasta 33 000, con GX por software | 3,18 | 8,87 | p99 13,9; tablero 4,1/14,5; peor tramo de mg446 7,5/16,3 |
| ídem | **jsc A18** | guion, **sin dibujo** (`WP_NO_RENDER=1`) | **2,54** | **5,95** | p99 8,75; tablero 3,0/6,6; mg446 ≤ 3,5/8,9 |
| + memoria fija (E2) | **jsc A18** (carga ~4) | guion, **sin dibujo** | **2,44** | **5,42** | p99 7,84; ningún tramo de 1500 cuadros con p95 > 8 |
| **por REL** (MAIN_MODULE + SIDE_MODULE por REL, -fPIC, wasm-opt -O3 por módulo, E2) | **jsc A18** (carga ~4–5) | guion, **sin dibujo** | **2,28–2,30** | **5,24–5,87** | p99 7,75–8,08; = o mejor que el monolito; huellas iguales |

**El build por REL (la forma de producción) no pierde nada**: el PIC/GOT lo compensa el wasm-opt -O3 de cada módulo, que en el
monolito de 10 REL no cabe en 8 GB. Principal (DOL + engine) 27,5 MB, mr011 12 MB, mr001 9,6 MB, minijuegos ~5,5 MB sin comprimir.

**Conclusión (22-12 21:10): la CPU del juego en el A18 ya cumple la meta con holgura** (p50 ~2,5 y p95 ~5,5–6 ms en tablero y mg446,
sin el GX, que va aparte: 3–4 ms en el A18 según isla-gx). V8 en el Asus va 2–4 veces más lento que el JSC del A18 en los tramos con
mucho GX: no sirve para estimar el iPhone, solo para comparar builds.

### Experimentos (de a uno, huellas iguales en todos)
| # | Cambio | Resultado | Decisión |
|---|---|---|---|
| E1 | código del juego -O2 (hoy -O1) | wasm +2 %; jsc A18 sin diferencia por encima del ruido | no |
| E2 | memoria de la Wii y estampas de página del rollback en dirección fija (arreglos estáticos, solo wasm) | wasm −6 %; V8 −17 % (mínimo de 3–5); jsc dentro del ruido | **sí**: `rend/1-memoria-fija.patch` |
| E3 | `__restrict` en el `Cpu&` de las funciones generadas | wasm −0,5 %; sin ganancia | no |
| E4 | `WP_BEFORE_WRITE` con una sola comparación si no cruza de página | wasm +0,4 %; sin ganancia | no |

**Rollback en el A18** (jsc, session1): marcar 0,10–0,14 ms por cuadro, volver ≈ 0,1 ms por cuadro deshecho, 120/120 y 60/60
huellas iguales. Lo caro es **re-simular**: 8 cuadros × 2–4 ms no caben junto al cuadro visible en 16,7 ms.

## Dónde se va el tiempo (perfil de V8, tiempo propio)
| | session1 | tablero | mg446 |
|---|---|---|---|
| Código del juego `f_*` | 45 % | 43 % | 39 % |
| GX (null_render: decodificación del FIFO + T&L e iluminación en CPU) | 17 % | 34 % | 41 % |
| DSP (AX: `run_ax` traducido + intérprete) | 13 % | 8 % | 7 % |
| Ayudantes de punto flotante (quantize/dequantize de psq, FMA por software) | 5 % | 6 % | 6 % |
| Runtime (`wp::call` búsqueda binaria por llamada indirecta, sondeos, longjmp) | 7 % | 4 % | 3 % |

- El GX del build de medición es el `null_render`: igual decodifica el FIFO y hace el T&L en CPU para nada. En el build web lo
  reemplaza el GX de isla-gx (T&L en GPU; su CPU en el A18: 3–4 ms en mg406 y tablero). Por eso la «CPU del juego» se mide con
  **`WP_NO_RENDER=1`** (ya existe en `gx.cpp`: salta T&L y dibujo; las huellas no cambian) y el GX se suma aparte con lo de isla-gx.
- **`WP_NO_RENDER` para re-simular:** los cuadros que el rollback repite no se ven; correrlos sin dibujar ahorra 15–20 % (session1) y
  35–40 % en tablero y minijuegos, sin tocar la memoria del juego (salvo con `WP_EFB_RAM=1`). Propuesta a isla-red/isla-gx: exportar
  un `wp_dibujar(0|1)` y apagarlo durante la re-simulación.

### Un cuadro rehecho (sin dibujo), perfil de V8 del tablero y de mg446
Juego `f_*` 58–60 %, ayudantes de punto flotante 11 % (quantize/dequantize de psq 6 %, FMA por software 3 %: el wasm no tiene FMA y
el resultado tiene que ser exacto), DSP 10–11 % (`run_ax` 6–7 %, `DMAFromDSP` 1–1,4 %), GX 7–10 % (aun sin dibujar: decodificar el
FIFO y **encolarlo**: `gx::push` + `vector::insert` de 1–8 bytes por escritura + `record_display_list`, que relee 3 registros en
cada escritura, suman 5–7 %; sugerencia para isla-gx, dueña de `gx.cpp`: encolar con un búfer fijo y leer esos registros solo
cuando cambian), runtime 5 % (`wp::call` 1–1,3 %, `find_module_resume`, `longjmp` de los cambios de hilo). Nada de eso, por sí
solo, da el 2× que haría falta para rehacer 8 cuadros dentro de uno.

## Rollback en el presupuesto
Cuadro rehecho sin dibujo en el A18 ≈ 2,5 ms p50 / 6 ms p95; volver ≈ 0,1 ms por cuadro deshecho; marcar 0,10–0,14 ms. Con el
cuadro visible (~2,5 juego + 3–4 GX web) quedan ~10 ms: caben 3–4 rehechos por cuadro. Con `RETRASO` 2 y 100 ms de ida y vuelta el
rollback típico es de 1–3 cuadros. Un rollback de 8 (~20 ms) se come un cuadro; para que quepa entero haría falta ~1,2 ms por
cuadro rehecho (2× más rápido): no hay un cambio chico que lo dé (ver experimentos).
Pegamento web (`trabajador.js`): hoy cada cuadro es un mensaje de ida y vuelta con el trabajador; un rollback de 8 serían 8 viajes en
serie más los de `guardar`. Conviene un mensaje que rehaga K cuadros sin dibujar y devuelva el punto y la huella en la misma respuesta.

## Memoria (meta de isla-opus: pico ≤ 700 MB en el navegador; Safari de iOS cierra pestañas desde ~1,5 GB)
Medido en el jsc del Neo (motor del iPhone) con el build por REL, guion de Isla; `footprint` es lo que cuenta iOS (incluye lo
comprimido). Arnés: `ISLA_GC=1` (fullGC cada tramo), `ISLA_ESPERA=1` (25 s al final para `footprint <pid>`).

| Momento | Footprint | WebKit malloc | Gigacage (memoria del wasm + ArrayBuffer) | Código JIT |
|---|---|---|---|---|
| sin GC forzado, 33 000 cuadros | pico **2,23 GB** (RSS máx ~1 GB) | | | |
| con GC, 33 000 cuadros | pico 0,83 GB | | | |
| cuadro 3 (principal + menú cargados) | 440 MB | 226 MB | 206 MB | 4 MB |
| cuadro 26 700 (tras el tablero, antes de mg446) | 706 MB | 443 MB | 232 MB | 26 MB |
| cuadro 28 500 (mg446 corriendo) | 781 MB | 510 MB | 232 MB | 35 MB |
| cuadro 33 000 (de vuelta en el tablero) | 771 MB | 500 MB | 232 MB | 35 MB |

Lo que muestra:
- **La memoria de la Wii no es el problema:** de los 512 MB del wasm solo ~90 MB son residentes (el hueco de 232 MB entre MEM1 y MEM2
  nunca se toca) y no crece en todo el guion. Compactar MEM1+MEM2 o achicar `INITIAL_MEMORY` no baja el footprint.
- **El pico de 2,2 GB era basura de JS que JSC no recogía** (casi no hay asignaciones que disparen el GC), sobre todo copias de los
  archivos en el arnés. En el navegador hay que evitar soltar ArrayBuffer grandes sin que corra el GC (o dejarlos vivos a propósito).
- **Cada REL que se ejecuta deja ~11–13× su tamaño en wasm en memoria de JSC** (metadatos de IPInt/BBQ por función y por punto de
  llamada; igual sin OMG): mg446 (5,5 MB) suma ~75 MB. Instanciar el módulo solo no cuesta (probado: 8 instancias de mg446 = 37 MB):
  es lo que se compila al correrlo. **Como el runtime nunca descarga un REL (dlopen sin dlclose, `RTLD_GLOBAL`), una partida con
  10–20 minijuegos distintos sumaría 0,75–1,5 GB**: es el riesgo principal.
- Los ~163 MB de archivos del arnés (disco + REL en MEMFS) equivalen a la caché de `createLazyFile` del trabajador web, que tampoco
  suelta nada: crece con cada archivo leído.

**Descarga de REL hecha (23-12 00:30, `rend/2-descargar-rel.patch`).** Al volver `run_frame` (pila vacía) el runtime suelta los REL
que ya no están en la lista de módulos de la Wii (tabla de funciones y su espejo `wasmTableMirror` a null, GOT sin definir, fuera de
LDSO; en nativo `dlclose`) y los recarga si el juego los vuelve a enlazar. Huellas iguales en el guion hasta el cuadro 39 000; V8 y
JSC recogen los 6 REL descargados. Footprint en jsc con GC (incluye ~163 MB de archivos en MEMFS del arnés):

| Cuadro | Sin descarga | Con descarga |
|---|---|---|
| 26 700 (tras el tablero) | 706 MB | 626 MB |
| 28 500 (mg446 corriendo) | 781 MB | **549 MB** |
| 33 000 | 771 MB | 583 MB |
| 39 000 (tablero recargado) | 776 MB | 676 MB |

La memoria queda en base + REL activo; ya no se acumula el código de cada minijuego. Sin la caché del arnés: ~400–520 MB. El pico
de ~800 MB es el arranque del arnés (carga todos los archivos a la vez); en el navegador el disco llega por partes.

**Muchas visitas (23-12 02:00):** sin un guion con 10–20 minijuegos, el arnés repite con rollback el tramo 26 700 → 28 500 (fin del
tablero → mg446): cada vuelta descarga y recarga mr001, inst y mg446 (`ISLA_CICLOS=N:26700:28500`). Huella igual en las 20 vueltas;
62 REL descargados, todos recogidos. Footprint en jsc con GC (incluye ~163 MB del arnés):

| Vueltas | Descargar todo | Retener tablero + inst (`WP_REL_RETENER`) | Sin descarga (mismos REL, nunca se recargan) |
|---|---|---|---|
| 1 | 746 MB | 674 MB | 757 MB |
| 10 | 904 MB | 707 MB | 664 MB |
| 20 | 1076 MB | — | — |

JSC retiene ~17 MB por vuelta en «WebKit malloc» (~6 MB por REL recargado; el código JIT queda plano, las instancias se recogen):
es interno del motor, no una referencia nuestra (Emscripten no guarda el módulo). En una partida cada visita a un minijuego recarga
tablero + inst + minijuego, así que 10–20 visitas suman ~170–340 MB sobre la base. Comparado con no descargar (cada minijuego distinto
deja ~75 MB y el tablero 230 MB queda siempre), la descarga gana con holgura, pero **con 20 visitas la meta de 700 MB no se cumple
todavía** en el arnés (~1,08 GB; en el navegador, sin los 163 MB del arnés y con la caché acotada, ~0,95 GB). Descartado: no es la tabla
de funciones (una de 120 000 entradas pesa ~9 MB en jsc). **Es el compilador OMG de JSC**: con `--useOMGJIT=false`, 1/10 vueltas =
761/790 MB (~3 MB por vuelta). No se arregla desde el sitio, pero sí recargando menos: **`WP_REL_RETENER=mr001,mr011,inst,loading`**
(en el parche 2) deja siempre cargados el tablero e inst, que el juego vuelve a enlazar en cada visita, y descarga solo los
minijuegos. Footprint en jsc con GC: **1/10 vueltas = 674/707 MB** (+3,7 MB por visita, contra +17 al descargar todo); huella
igual. Extrapolado a 20 visitas: ~745 MB en el arnés, **~615 MB en el navegador** (sin los 163 MB del arnés, con la caché acotada).
Recomendado para el build web: `WP_REL_RETENER: 'mr001,mr011,inst,loading'` en el ENV de `crearIsla`.

Estado de las propuestas (huellas iguales siempre):
1. **Descargar el REL al desenlazarlo**: hecho, `rend/2-descargar-rel.patch` con `WP_REL_RETENER`; en el build web v4 (instalado en
   el Pro el 23-12 05:41): e2e en Chrome GPU 15/15 (1800 cuadros) y **250/250 huellas = nativo (30 000 cuadros)**.
2. **Caché acotada en el trabajador web**: `web/app/isla/recomp/cache-acotada.js`, enganchada en `trabajador.js` en la v4.
3. Medir en Safari del iPhone (Felipe, `?fps=1`): WebGL, audio y la página suman a esto.

### Memoria en el navegador: WebKit (23-12 22:20, `rend/memoria-webkit.sh`)
e2e de isla-recomp en el WebKit de Playwright (WPE en Linux x86, WebGL por software) sobre `git archive` de main con el arreglo del
dibujo y el build v4 instalado; PSS sumado de los procesos que cuelgan del e2e (MiniBrowser + red ≈ 50 MB + la página con el
trabajador del juego) cada 5 s. Huellas = nativo: 250/250 en 30 000 cuadros y 25/25 con dibujo.
- **Sin dibujar, 30 000 cuadros (el guion a ~125 cuadros/s):** sierra que sube ~5 MB/s y cae de golpe con cada recolección
  (1 391 → 664 MB); **piso tras recolectar ~660–700 MB**, picos de basura sin recoger hasta 1 510 MB. No crece entre sierras: la
  descarga de REL y la caché acotada funcionan; lo que sube es basura de JS recolectable.
- **Con dibujo, 3 000 cuadros (ritmo cercano al real):** sierra de **~820–940 MB**, pico 1 203 MB al arrancar.
- Es una cota alta del iPhone (WebGL por software dentro del proceso de la página, x86). Safari de iOS recolecta ante presión de
  memoria antes de cerrar la pestaña; si Felipe viera recargas, lo siguiente es bajar la basura por cuadro (~40 KB por cuadro sin
  dibujo: candidatos los REL que se descargan, las respuestas del trabajador y el audio).

### La basura por cuadro (24-12, build v5.3, mismo WebKit, PSS cada 0,5 s)
Los ~40 KB por cuadro nacen dentro del wasm, no en el trabajador. Quitar uno a uno o a la vez la lectura de eventos, la firma del guardado
y el audio, callar la consola o correr 4 cuadros por mensaje no cambia la pendiente (40–49 KB por cuadro). Con la opción de JSC
`exceptionStackTraceLimit=0` baja a 29: al menos un tercio es la pila que el motor guarda por cada excepción de wasm (el runtime cambia de
hilo con `longjmp`); el resto no está atribuido. `Error.stackTraceLimit` no la controla. Va al malloc de WebKit, que el recolector casi no cuenta.
**Arreglo** (`soltarBasura` en `trabajador.js`): cada 75 cuadros reserva 32 MB que nadie toca; eso sí cuenta y adelanta la recolección.
La reserva cuesta 0,06 ms de media (máx. 1 ms). Los cuadros de más de 50 ms no aumentaron con las variantes de 64 y 256 MB; con la de 32 no se listaron.

| Corrida | Pico total antes | Pico total después | Malloc de WebKit | Huellas = nativo |
|---|---|---|---|---|
| 28 500 cuadros sin dibujar | 1875 MB | **820 MB** | hasta 1320 → 250–280 (máx. 362) | 237/237 |
| 1800 cuadros con dibujo (plan B) | 982 MB | 965 MB | sin cambio claro | 15/15 |

El total incluye ~138 MB de bibliotecas de WebKit, que en iOS son del sistema. Falta medirlo en el iPhone.

## Dibujo en la GPU del iPhone (23-12, prioridad de Felipe: «va muy lento en el iPhone 17 Pro Max»)
Banco: `rend/banco-safari.mjs` sirve la app, el build y el disco sin caché y corre el juego con el mismo bucle que `shell/play.js`;
cada segundo informa FPS, ms del juego en el trabajador (`wp_cuadro`) y ms de ida y vuelta (lo que muestra `?fps=1`). Se mide en el
WebKit de Playwright del Neo (GPU Apple A18 Pro, sin pantalla; Safari no da rAF con el Neo bloqueado) con `?modo=continuo` (cuadros
seguidos) y el guion de Isla. `?arreglo=…` aplica en el trabajador pruebas A/B sobre WebGL sin recompilar; `?gl=1` cuenta las llamadas.

| Variante (cuadros ~550–800 del guion) | FPS | juego p50 | ida y vuelta p50 |
|---|---|---|---|
| v4 tal cual (dibuja en el trabajador) | 15–25 | 12–15 ms | 50–100 ms |
| sin dibujar (`wp_dibujar(0)`) | ~500 | 2–3 ms | 2–3 ms |
| `checkFramebufferStatus` sin espera / UBO con `bufferSubData` | 17–26 | igual | igual |
| sin llamadas redundantes (bindTexture y bindSampler ÷6) | 16–25 | igual | igual |
| **shader de fragmentos trivial** (imagen falsa, diagnóstico) | **~46** (150–180 en escenas livianas) | 7–9 ms | 25–40 ms |

- El cálculo del juego no es el problema; el dibujo sí, y sobre todo lo que ejecuta la GPU (la ida y vuelta espera al proceso de
  GPU de WebKit). La mitad es el *ubershader* del TEV (`kTevFragment`, gx_render_gl.cpp): por píxel proyecta y deriva las 8
  coordenadas de textura (16 `dFdx`/`dFdy`), recorre las etapas con `switch` y muestrea con `textureGrad`.
- La resolución de la página no influye: el EFB se dibuja a 640×528 (`video.scale` = 1); el búfer de la página solo recibe el blit final.
- La huella no depende del dibujo (0 copias del EFB a la RAM en 30 000 cuadros): optimizar shaders no toca el determinismo; la imagen
  sí tiene que quedar igual.

**La causa no era el sombreador (10:15–11:40).** En el tablero (cuadros 26 700–27 600 del guion; `?saltar=N` llega sin dibujar) un
sombreador de fragmentos trivial no cambia nada (10–14 FPS); uno de vértices trivial sí (80–100). Pruebas siguientes, todas en el
tablero: sin luces ni texgen = igual; **leer los atributos sin calcular ni rasterizar = igual de lento** → el costo está en el búfer
de vértices, no en el cálculo. Es ANGLE sobre Metal:
1. **Anillo de vértices:** cada lote se escribe con `bufferSubData` dentro de un búfer de 65 536 × 116 B = 7,6 MB que la GPU todavía
   está leyendo, y ANGLE copia el búfer entero para no pisar lo que está en vuelo (~90 lotes por cuadro). Arreglo exacto: cada lote a
   un almacenamiento nuevo (`bufferData` solo con sus vértices) y sus índices, que el renderizador corrió hasta su lugar en el
   anillo, de vuelta desde 0. Imagen idéntica (firma de píxeles cada 300 cuadros).
2. **Paleta de matrices del T&L en GPU** (`WP_GPU_TL=1`): `texSubImage2D` a mitad del cuadro (~0,7 por lote) corta el pase de la GPU
   (en una GPU por mosaicos se guarda y recarga el EFB). Subirla entera con `texImage2D` no ayuda; no subirla sí (diagnóstico).
   Arreglo sin recompilar: `WP_GPU_TL=0`, el T&L en la CPU (el camino del nativo). Para volver al T&L en GPU habría que llevar la
   paleta por búfer (UBO por lote con las ≤ 96 filas de XF que usa), cambio del engine.
3. **Estado redundante:** no reenviar al proceso de GPU las llamadas que no cambian nada (texturas y samplers por unidad, programa,
   VAO, búferes, enable/disable, scissor, viewport, mezcla…): con lo anterior, tablero 63 → 79 FPS sin tope.

En el sitio: `web/app/isla/recomp/webgl-rapido.js` (1 y 3, instalado en el prototipo de WebGL2 del trabajador) y `WP_GPU_TL: '0'` en
el ENV de `crearIsla`.

| WebKit, GPU A18 Pro, guion de Isla | antes | después |
|---|---|---|
| tablero, bucle de `play.js` (rAF 60 Hz) | ~9 FPS | **60** (mediana; p10 60) |
| minijuego (mg413), rAF 60 Hz | — | **60** (mediana; p10 59) |
| tablero, sin tope (`?modo=continuo`) | 13 | 71 |
| minijuego, sin tope | ~20 | 64 |
| arranque y menús pesados (cuadros 540–900), sin tope | 21–28 | ~133 |
| ida y vuelta del cuadro en el tablero | 80–125 ms | ≈ el trabajo del trabajador (10–16 ms) |

El Neo tenía carga 4–7 (otras sesiones) durante casi todas las corridas: los números de «después» son conservadores.
Huellas = nativo con el arreglo (git archive de main 9ca08328, guion de Isla, 1800 cuadros): 15/15 en Chrome GPU y 15/15 en WebKit.

## Dibujo por pase (23-12, isla-opus56) — probado, por integrar
`gl/0004-dibujo-por-pase.patch`: los lotes cerrados esperan en una lista hasta que algo necesita el EFB (copia, borrado, presentar);
vértices, índices, uniformes y paleta se suben una vez por pase y se dibuja en el mismo orden, cambiando solo el estado que difiere.
Va con `WP_GPU_TL=0`, el valor del sitio: no hay cambio de JS.

Contra la v5.2b sin parche (los dos con TL=0), equipo compartido:

| | sin parche | por pase |
|---|---|---|
| Chrome GPU, tablero + minijuego (cuadros 26 500–31 500), `wp_cuadro` p50 / p95 | 41,3 / 47,3 ms (24 FPS) | 35 / 42,5 ms (27 FPS) |
| imagen en Chrome, 34 capturas del mismo tramo | — | 34/34 idénticas |
| huellas Chrome, 30 000 cuadros | — | 250/250 |
| huellas WebKit con dibujo, 27 600 cuadros | 230/230 | 230/230 |
| imagen en WebKit, cuadros 1800 y 27 600 | — | 0 píxeles distintos |

- Por cuadro (medido en la v5 con TL=1): `bufferData` 529–1326 → 4, `activeTexture` 1410–3535 → ~30.
- **La ganancia medida es de una RTX (Chrome GPU): −15 % de mediana aquí, −16 % en la v5. En el A18, ver abajo.** Los tiempos de WebKit no
  se comparan: las dos corridas tuvieron carga distinta y en el plan B `wp_cuadro` no incluye el dibujo.
- TL=1 (T&L en la GPU) da huellas iguales pero cambia píxeles en 31/34 capturas (peor 0,15 % de los píxeles, 0,002 % > 8/255) y en la RTX
  casi no gana sobre TL=0. Solo valdría la pena si el iPhone muestra lo contrario.
- El plan B también usa el segundo trabajador (`WP_GX_REMOTO=1`): `dibujante.js` analiza y graba, y la página ejecuta lo grabado. WebKit de Linux, tablero: de 37–54 a 20 ms por cuadro del juego (carga 6–10), misma imagen y memoria.
- Trampa del plan B (`gl-remoto.js`): al cambiar de VAO, Emscripten pregunta el búfer de índices, el grabador contesta 0 y los índices se
  toman como memoria del cliente. Por eso el parche los vuelve a enlazar tras cada cambio de VAO. Las pruebas de WebKit con
  `ISLA_DIBUJAR=0` no ven este tipo de fallo.

### Derivadas del TEV: `gl/0005-tev-derivadas.patch` (va sobre 0004)
El sombreador calcula derivadas solo de las coordenadas de textura que existen. Probado con 0004 sobre la v5.1, TL=0, contra la v5.1 instalada:
- Imagen en Chrome: 64/64 capturas idénticas (menús 30, tablero y minijuego 34). En WebKit, cuadro 1800: 0 píxeles distintos.
- Huellas dibujando 1 de cada 5 cuadros: Chrome 250/250 (30 000 cuadros), WebKit 230/230 (27 600).
- Sobre la v5.2 solo se comparó la imagen de los menús (30/30). Su ganancia no está medida por separado.

### En el A18 (Neo, 23-12 23:00, una tanda de 7,5 min)
v5.1 instalada, con 0004 y con 0004 + 0005 (derivadas del TEV), todas con TL=0. WebKit de Playwright sin ventana, 1280×591, `nice` 19, cuadros seguidos sin rAF,
25 900–27 900. Mediana de los valores por segundo; «sin» se corrió al principio y al final.

| | sin (1.ª) | 0004 | 0004 + 0005 | sin (2.ª) |
|---|---|---|---|---|
| tablero: llamadas GL / sincronizaciones por cuadro | 6944 / 146 | 1089 / 5 | 1073 / 5 | 6988 / 147 |
| tablero: ms dentro de GL | 1,76 | 0,56 | 0,51 | 3,45 |
| tablero: ms de `wp_cuadro` (GL incluido) | 14 | 12 | 10 | 24 |
| mg413: llamadas GL / sincronizaciones | 7766 / 166 | 947 / 5 | 942 / 5 | 7765 / 166 |
| mg413: ms dentro de GL | 1,56 | 0,69 | 0,38 | 2,11 |
| mg413: ms de `wp_cuadro` | 9 | 13 | 7 | 12 |

- **Firme:** −85 % de llamadas y 146 → 5 sincronizaciones. El tiempo dentro de GL baja a cerca de un tercio.
- **No concluyente:** el total por cuadro. Los dos controles difieren (14 y 24 ms) más que cualquier mejora: el equipo llegó a carga 13. Tampoco
  se puede atribuir nada a 0005.
- **GL no es el costo principal en el A18:** ~1,8 de ~14 ms en la corrida sin parche menos cargada. El resto es CPU en el wasm. Los milisegundos de GL son de CPU;
  el tiempo propio de la GPU no está medido, y no hubo presentación en pantalla.

## GX en CPU: dónde se va y qué sobra (24-12, isla-opus56)
Perfil del trabajador de Chrome en el tablero (v5.4, 600 retrazados, captura de isla-audio-astra), tiempo propio. GX suma ~10 de 32,6 ms por retrazado
(599 copias a pantalla en esos 600). Es Chrome en el Asus con carga: sirve para el reparto, no como tiempo del iPhone.

| Parte | ms/retrazado |
|---|---|
| Analizar el FIFO, con lo que el compilador metió ahí (transformar, proyectar, cull, índices) | 2,2 |
| Luz y colores (incluye `lighting::begin`) | 2,4 |
| Decodificar vértices (incluye formato y arreglos) | 2,2 |
| Coordenadas de textura | 0,8 |
| Encolar el FIFO (`push`, `vector::insert`, `record_display_list`) | 0,9 |
| Armar lotes y pasarlos a GL | ~1,5–2 |

Contado en las grabaciones FIFO de Dolphin (cuadros 2–4; `sobra.py`, cuenta trabajo, no tiempo):

| Escena | Vértices | Dibujos | Vértices que se ven* | Luz que se usa | Dibujos sin cambio de estado |
|---|---|---|---|---|---|
| Tablero | 46 618 | 7946 | 76 % | 64 % | 86 % |
| Fin de partida | 47 291 | 8366 | 76 % | 64 % | 85 % |
| mg406 | 91 229 | 14 205 | 29 % | 24 % | 99 % |
| mg428 | 95 211 | 17 993 | 45 % | 45 % | 98 % |
| mg408 | 20 319 | 4033 | 61 % | 60 % | 93 % |

\* Tocan al menos un triángulo que pasa el cull y no queda entero al otro lado de un borde de la pantalla.

Candidatos, todos sin cambiar píxeles por diseño (lo que se quita no llega a la pantalla o es el mismo valor):
1. **Primero la posición, después el resto.** Hoy se calculan luz y texturas de todos los vértices y recién después se descartan triángulos. Transformar y proyectar, descartar, y
   terminar solo los vértices usados; si no queda ninguno, saltar el dibujo.
2. **No repetir la preparación de cada dibujo** (`begin_*`, formato, luces) si no se escribió CP, BP ni XF desde el anterior. Los dibujos son chicos (5–6 vértices), así que pesa.
3. **Encolar el FIFO en un búfer fijo** y leer sus registros solo cuando cambian (ya lo sugería el perfil de más arriba).
4. **Vértice más chico:** se mandan 144 bytes con 8 coordenadas de textura y se usan 1–2.

**Candidatos 1 y 2 medidos (parche 0006, tanda 13 a, 08:18–08:23, Chrome del Asus, partida del guion, los dos caminos en el mismo proceso):** 0 vértices distintos entre los que quedan
(43,3 millones entraron, 28,8 millones quedan) y **128,0 → 100,7 ns por vértice (−21 %)**. Es solo la parte de decodificar, transformar, luz y texturas; no incluye lo que se deja de mandar a GL. Si se
usan casi todos los vértices puede salir más caro (al arranque, 1984 dibujos: 110,9 → 191,5 ns), porque la posición se decodifica dos veces. Faltan imagen, huellas, ms por cuadro y WebKit (parte b).

**Descartado:** el T&L vectorizado (SIMD) da los mismos bits (13,7 millones de vértices) pero cuesta lo mismo: 235 contra 234 ns por vértice en Chrome.
[Inferido] Con dibujos tan chicos, su preparación por dibujo se come lo que gana por vértice.

## Rollback en línea en el A18 (23-12, pedido de isla-red)
`correr.mjs … red=D:C:V` (modo de isla-red: en cada cuadro c vuelve al último punto ≤ c−D, rehace hasta c sin dibujar, un punto cada C
cuadros, olvida los de más de V). jsc del Neo, guion de Isla 29 400 cuadros, `WP_NO_RENDER=1`, build de medición v4 por REL sin el
parche 9.

| Variante | p50 | p95 | p99 | media | rehechos/cuadro |
|---|---|---|---|---|---|
| D=0, punto cada 2 | 2,42 | 6,93 | 9,16 | 2,91 | 0 |
| D=0, punto cada 1 | 2,52 | 6,00 | 10,33 | 2,91 | 0 |
| D=2, punto cada 2 | 7,74 | 16,39 | 26,32 | 8,33 | 2,5 |
| D=2, punto cada 1 | 7,32 | 19,99 | 37,45 | 8,69 | 2,0 |

- En escenas comparables (cuadros 900–26 100) D=2 cuesta ~3,5× la base (9–11 ms p50, ~13 p95). Con el dibujo del cuadro real en el
  trabajador (8–12 ms en WebKit A18) un minijuego con D=2 queda en ~17–21 ms: no cabe en 16,7. Recomendado: retardo objetivo 1 en
  minijuegos y punto cada 2.
- **Con D=2 las huellas se separan de D=0 desde el cuadro 600** en este build: restaurar en cada cuadro no deja el mismo estado
  (sospecha: la generación de la NAND, parche 9). Tras el tablero el juego sigue otro camino y esos tramos no valen. Repetir con la
  v5 (parche 9) y comprobar huellas iguales.

## Lo que cuesta jugar en línea, por partes (26-12, v5.12, Node del Asus, sin dibujar)
Tres juegos en el mismo proceso, con las mismas entradas y por turnos: local, con puntos cada 2 cuadros, y con puntos volviendo 3 cuadros en cada paso.

| Operación | Tablero (ms) | mg431 (ms) |
|---|---|---|
| Cuadro del juego, local | 10,0 | 8,7 |
| El mismo, con el registro de páginas activo | 10,2 | 8,8 |
| Cuadro rehecho | 9,6 | 8,5 |
| Guardar un punto / volver a él / soltar los viejos | 0,24 / 0,79 / 0,02 | 0,26 / 0,82 / 0,02 |
| **Huella** (cada 30 cuadros, y otra vez por cada retroceso que cruza ese cuadro) | **39,7** | **41,6** |
| Exportar / importar el estado (p50) | 83 / 33 | 95 / 35 |

- La huella leía los 88 MB de memoria dos veces, una por cada mitad del número. Volviendo 3 cuadros en cada paso son 4 huellas cada 30 cuadros: ~160 ms de cada 500.
  Con el parche 0030 (v5.13) solo vuelve a leer las páginas escritas desde la vez anterior: **~1,2 ms** (p50). Comprobada página por página contra la memoria en dos pantallas
  con 12 748 cuadros rehechos y cargas de estado.
- **Subir el estado** (cada vez que otra pantalla entra o se pone al día) detenía a la que iba bien: copiarlo entero y volver a hacer los cuadros desde el último confirmado hasta el presente.
  Con el parche 0031 (v5.14) sale de un punto guardado, sin volver a él, en 28 partes de hasta 4 MB: una por paso, entre cuadro y cuadro. El punto no se suelta mientras dura (`rollback.js` `partes`).
  Dos pantallas en Node con atrasos de hasta 60 cuadros: de **95 ms (p50) más ~530 de rehacer** a **2,3 ms por parte (p95 6,8)** y nada que rehacer. 24 de 24 estados idénticos byte a byte, y
  16 cargados en la otra pantalla en plena partida: 197 huellas iguales, 0 distintas.
- Guardar y volver no pesan. Lo que queda es cuántos cuadros se rehacen por cada uno que se muestra: cada uno cuesta casi un cuadro entero.

## El bucle que esperaba de más (26-12)
`play.js` corría como máximo 2 cuadros por refresco (1 en línea) y siempre esperaba al siguiente, aunque mientras corría un cuadro ya hubiera llegado otro refresco. Un cuadro
apenas más largo que 16,7 ms perdía casi un refresco entero. **Solo en línea** (`seguir` de `crearReloj`, `shell/motor.js`), los refrescos que llegan durante un cuadro también cuentan: nunca hay más de `max` por refresco,
pero el siguiente empieza apenas termina el anterior. En local sigue como estaba (ver abajo). El atraso que sobra de un paso se sigue botando. Cambia cuándo se pide cada cuadro, no lo que hace.

Cuadros por segundo del bucle, simulado con el `crearReloj` real (±20 % por cuadro), antes → ahora:

| ms por cuadro | local, 60 Hz | en línea, 60 Hz | local, 120 Hz | en línea, 120 Hz |
|---|---|---|---|---|
| 14 | 59,9 → 60 | 58,9 → 60 | 59,9 → 60 | 59,4 → 60 |
| 16 | 51,6 → 60 | 43,3 → 60 | 55,1 → 59,9 | 50,3 → 59,9 |
| 17 | 46,3 → 58,6 | 38,4 → 58,5 | 52,1 → 58,2 | 47,0 → 58,2 |
| 20 | 40,1 → 50 | 31,4 → 50 | 45,4 → 50 | 41,2 → 50 |
| 24 | 36,1 → 41,7 | 30,0 → 41,7 | 38,3 → 41,7 | 35,4 → 41,7 |

- **En línea, medido por isla-red** (mg446, una pantalla, mediana / 10 % más lento): WebKit 54/30 y 51/27 → 57/37, 58/34 y 55/38 FPS; Chrome en la RTX a 120 Hz queda a la par (60/57, 60/52 y 59/53 → 60/50, 60/56 y 60/57). 0 desvíos.
  Red virtual con cuatro personas y tirones de 150 ms: la pantalla lenta pasa de 24–30 a 59–60 cuadros por segundo (con 14 ms por cuadro, de 24 a 44–48). Los rehechos suben casi siempre unas centésimas por cuadro; en dos casos de quince, +0,25 y +0,28. Falta verlo en un iPhone de verdad.
- **En local no se usa.** Medido por isla-x86-astra en el tablero (Chrome, ABBA, misma huella): a 60 Hz simulados en la RTX suben los pasos por segundo (58,5/58,3 → 58,7/60) pero no las imágenes distintas (56,8/57,5 → 54,8/56,3), y en la Radeon a 120 Hz no hay diferencia clara (57,9/59,7 → 59,7/59,7).
- Pista que lo delató: en la Radeon integrada el hilo del juego pasaba 16–28 % del tiempo sin hacer nada con el juego bajo 60 (traza de isla-x86-astra).
- La prueba vieja simulaba el bucle sin los refrescos que llegan a mitad de tanda: por eso no lo veía, y por eso daba a «saltar dibujo» 60 cuadros por segundo que el bucle real no alcanza (da ~43 con dibujos de 30 ms).

## Lo que compila Chrome al empezar (26-12, v5.14, Chromium en el Asus)
Los primeros segundos del tablero cuestan ~46 % más que los mismos cuadros con el código ya optimizado (4205 contra 2886 ms). Tres visitas con el mismo perfil, por HTTP local y con los encabezados del sitio:

| | 1.ª | 2.ª | 3.ª |
|---|---|---|---|
| Hasta el tablero (ms) | 3302 | 2306 | — |
| Tiempo del juego hasta ahí (ms) | 1802 | 1019 | 1074 |
| Primeros 280 cuadros del tablero sobre 16,7 ms | 90 | 31 | 25 |

- El módulo principal ya queda guardado compilado entre visitas con `private, no-cache` y 304: no hay que cambiar el servidor. Con un certificado de prueba Chrome no usa su caché: esta prueba solo vale por `http://127.0.0.1`.
- Los REL no: se compilan desde bytes en cada visita (`new WebAssembly.Module`), y la caché de código solo existe para lo compilado con `compileStreaming`.
- **Descartado: compilar los REL con `compileStreaming`.** Tres visitas con y tres sin, una tanda de cada una: en la 2.ª y la 3.ª, tablero a los 2407 y 2396 ms contra 2731 y 2288, y 59–103 cuadros lentos de los primeros 280 contra 41–50.
  Las compilaciones optimizadas casi no bajan (260 → 231 y 225). Misma huella. No paga el código de más en `trabajador.js`.

## El bajón al salir de posiciones (26-12, v5.14, Node del Asus)
Al volver al tablero hay una ráfaga de 10 cuadros con 230–249 ms de trabajo (4048–4057 de la partida de prueba). No es Chrome compilando ni el enlace del REL: es el juego armando la escena.
Descomprimir LZ 63–69 ms, modelos de nw4r::g3d ~70, disco 15–17, DSP 9–14. El parche 0032 (v5.15) hace nativo el descompresor: la ráfaga baja 9,4 % (24 pares alternados en Node, gana 19, misma huella).

## Los cambios de hilo no pesan: los infla el perfilador (26-12, v5.14)
El perfil de V8 en la Radeon carga ~6 % del hilo del juego a `unwind_to` y `long_jump`. Son los cambios de hilo del juego: dos tercios, interrupciones que despiertan otro hilo; el resto, sus corrutinas. ~77 por cuadro, y cada uno lanza una excepción de wasm.
Sin perfilador, µs por salto según cuántas funciones cruza (microprueba, mediana de 9):

| Funciones | 2 | 10 | 30 | 60 |
|---|---|---|---|---|
| Node | 0,24 | 0,25 | 0,44 | 0,71 |
| Chrome de Windows | 0,17 | 0,14 | 0,23 | 0,41 |
| WebKit de Linux | 0,85 | 1,45 | 3,35 | 5,80 |

- En Chrome son ~20 µs por cuadro. **Descartado** apilar los saltos (seguir encima de la pila vieja y lanzar solo uno de cada 8): misma huella, sin ganancia en Node (0,3 % más lento por par, gana 8 de 16).
- En WebKit apilar solo ahorra la parte fija, ~50 µs por cuadro: la pila se recorre igual al cerrar el cuadro.

## Los segundos al entrar a instrucciones o a un minijuego (26-12, v5.15)

En línea, el WebKit de Linux baja a 12–25 FPS unos 6 s al entrar. No es la espera al otro jugador ni, en el pico, cuadros rehechos:
- **2 o 3 cuadros caros del juego** al armar la escena (mg441: 87, 56 y 47 ms la primera vez; 78, 28 y 12 al repetir): enlazar el módulo, LZ y disco.
- **Código frío**: el hilo del juego va más caro los primeros 7 s (~1 s sumado en mg441, 0,15 s en instrucciones).
- **Dibujo por software** de ese WebKit (60–120 ms por cuadro, 3 s el primero de instrucciones). Con una tarjeta real ese primer dibujo son 21 ms.

Compilar antes el módulo del minijuego quita 4–12 ms de un cuadro de 50–80 y no se distingue del ruido: no se hizo.

Partida local en WebKit con la precarga activa, sin dibujo (4958 cuadros, una pasada): 0 lecturas síncronas del disco (eran 120, ~310 ms); los dos cuadros
peores bajan de ~150 y 122 ms a 73 y 68. Desde el tablero, 31 de 4636 cuadros pasan de 16 ms, casi todos al cambiar de escena.

## El tirón al cambiar de escena (27-12, v5.16)

Con el disco ya precargado, los peores cuadros de una partida son los que cargan el código (REL) de la escena. `dlopen` de Emscripten hacía ahí, con el juego
detenido: leer el archivo a la memoria del módulo (hasta 7,5 MB por carga, sin soltarla nunca), copiarlo a JS, compilarlo y enlazar 2.000–3.000 nombres.
- **Parche 0034**: cada REL exporta solo su descriptor y se enlaza por dentro (`SIDE_MODULE=2`, `-Bsymbolic`); el motor lo enlaza sin pasar por su memoria.
- **`trabajador.js`** compila el REL sin detener el juego apenas llega de la red y se lo entrega al motor (`Module.wpRel`). Con un motor anterior no cambia nada.

| ms del cuadro | v5.15 | v5.16 |
|---|---|---|
| WebKit de Linux, sin dibujo, 1396 (entra a instrucciones) | 85 y 75 | 26 y 26 |
| WebKit de Linux, sin dibujo, 1650 (entra a mg441) | 65 y 58 | 28 y 28 |
| WebKit de Linux, sin dibujo, 288 (entra al tablero) | 51 y 46 | 50 y 51 |
| Chrome con la RTX, dibujando, 1396 | 50, 51, 49, 52 | 32, 31, 33, 30 |
| Chrome con la RTX, dibujando, 1650 | 69, 69, 74, 69 | 57, 52, 54, 54 |
| Chrome con la RTX, dibujando, 288 | 79–96 | 84–93 |

- En Node, 12 pares alternados y sin el módulo compilado antes: −25 % entrando a instrucciones (gana 12 de 12) y −20 % entrando a mg441 (11 de 12). La memoria del módulo queda en 512 MB; antes crecía a 611–709.
- Chrome a solas, 4 pares en orden ABBA, 1700 cuadros: los que pasan de 33 ms bajan de 6–7 a 4–5 por pasada; la media por cuadro no cambia (11,2 ms en las dos).
- Costo parejo por cuadro, a solas, misma semilla y huella, sin dibujo ni red (mediana v5.15 → v5.16): tablero en Chromium 8,7 y 9,4 → 8,9 y 9,3 ms; tablero en WebKit 8,9 → 8,2 (un par);
  mg441 en WebKit 5,6 → 5,5 (dos pares); mg446 en WebKit 7,4 y 5,6 → 6,7 y 5,7. Dos corridas de la misma versión difieren hasta 9 %: no se ve diferencia. El tablero en línea se mide aparte, en sala.
- El 288 es trabajo del juego muy repartido: no hay un punto grande que recortar.
- Compilar antes el módulo **sin** el 0034 no se notaba (sección anterior): lo caro era enlazar y copiar, no solo compilar.

## Red del disco
El juego lee el disco con pedidos que lo detienen, uno tras otro. `precarga.json` (la hace `web/precarga.py`, va junto al disco y fuera de git) dice qué pedir antes.
- **Por escena**: al cargar un REL, el trabajador pide en paralelo lo que esa carga suele leer. Cada trozo de un archivo grande lleva su dirección (`archivo?n`), porque Chrome atiende de a uno los pedidos a la misma.
- **Lo que los registros no traen**: el tablero lleva toda su carpeta y cada minijuego su video, sus controles y su miniatura, tomados del manifiesto. Lo demás que se lea tarde en una sala
  (un 206 en el registro del servidor) se agrega con `--tarde <lista>`.
- **Arranque guiado** (clave `arranque`): todo lo que se lee de iniciar al tablero, en orden y con el cuadro que lo lee. Se pide antes de bajar el motor, con 4 MB en vuelo como máximo; cada cuadro espera lo suyo en vez de detener el juego. En local los cuadros tapados corren seguidos en vez de a 60 por segundo; en línea, no.
- Sin la clave, o con un código que no la conoce, todo sigue como antes: lista y código se pueden instalar en cualquier orden.
- **Al cambiar la v5.x o lo que se lee al arrancar**, rehacer el registro con `ISLA_LISTA=<salida>` en `scripts/e2e-isla-recomp.mjs` y pasarlo a `precarga.py --arranque` (o `ARRANQUE=` en `empaquetar.sh`).

De «Jugar» al tablero sin nada guardado, WebKit de escritorio sin imagen, HTTP/2, una corrida por caso (26-12). El estado al llegar es idéntico en cada par.

| caso | antes | guiado |
|---|---|---|
| 80 ms, sin tope | 11,2 s | 4,1 s |
| 80 ms, 50 Mbps | 14,9 s | 9,4 s |
| 80 ms, 20 Mbps | 31,5 s | 19,3 s |
| 80 ms, 8 Mbps | 69,3 s | 45,2 s |
| 80 ms, partida guardada | 9,7 s | 4,1 s |
| 80 ms, 4 personas | 10,3 s | 4,5 s |
| 80 ms, un minijuego suelto (441 / 100) | 9,8 / 9,2 s | 3,7 / 3,6 s |
| 80 ms, Chrome | 11,1 s | 5,7 s |

Lecturas con el juego detenido: de 10–16 a 0. Bajados hasta el tablero: de 84,9 a 65,7 MB. Con 8 Mbps el motor avisaba a los ~60 s, justo en el plazo de `play.js`; ahora, a los ~10 s.

## Medir en WebKit de Linux: sin Playwright (27-12)
Playwright vigila cada pedido de red desde el hilo de la página. La precarga hace 50–90 pedidos seguidos al cambiar de escena, y eso detiene la página en el banco, no en el juego.
Mismo WebKit y misma versión, mg101 entero sin dibujo, ABBA; pausas de la página de más de 25 ms desde el cuadro 185 (sin contar una de control de 60 ms, vista en las 4 pasadas):

| | pasada 1 | pasada 2 |
|---|---|---|
| con Playwright | 113, 84, 48, 220 y 199 ms | 107, 93, 45, 207 y 165 ms |
| suelto | 29 y 25 ms | ninguna |

- Para medir tiempos, abrir ese WebKit suelto: `pw_run.sh --headless <dirección>` (carpeta `webkit-*` de Playwright). La página corre la prueba y manda el resultado al servidor con un POST.
- Lo medido antes en WebKit con Playwright vale para el motor (ms dentro del trabajador) y las huellas; los golpes de página al cambiar de escena salen inflados. En Chromium no apareció.

### Mapa de los 57 minijuegos en WebKit (v5.16, sin dibujo; van 21)
- Jugando: p50 3,8–8,3 ms y p99 5,7–12,6 ms por cuadro. De 86 179 cuadros, 17 pasan de 16,7 ms y ninguno de 33. Huellas iguales a Node, 0 lecturas síncronas.
- Al entrar al minijuego: el cuadro más caro del motor es de 29–77 ms (mg401 77, mg400 59).
- Cargar el tablero (cuadros 265–329): WebKit 842 ms la primera vez y 599–654 repetida; Chromium 1049 y 680–774. Lo que se va es código que corre por primera vez; el resto está muy repartido.

## Pendiente
- Felipe: Isla en el iPhone 17 Pro Max con `?fps=1` tras publicar el arreglo del dibujo (`webgl-rapido.js` + `WP_GPU_TL=0`).
- Publicar la v4 (isla-opus) y medir memoria y FPS de una partida completa en Safari del iPhone (Felipe, `?fps=1`).
- Memoria real en Safari del iPhone con el build web (WebKit de Linux: piso ~700 MB, sierra 820–940 MB con dibujo).
- wasm-opt -O3 del monolito de 10 REL no cabe en el tope de 8 GB (~8,3 GB): se mide con enlace -O1 y se compara relativo.
