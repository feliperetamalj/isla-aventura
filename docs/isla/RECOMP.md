# Isla Aventura · ruta C: wiiparty-recomp → WebAssembly (isla-recomp)

Base: `arelkair/wiiparty-recomp` 2bf022c (GPL-3.0), clon de trabajo `~/isla-recomp-build/src` (rama `isla-wasm`), disco SUPE01
(`games/wiiparty/extracted` → `~/WiiPartyRE/disc`; el DOL es el mismo f8f46694… que ellos llaman SUPP01). Nada generado va a git.
Scripts y parches: `pipeline/isla/recomp/` (LICENSE GPL-3.0). Bitácora con el detalle: `isla-recomp-BITACORA.md`.

## Cómo se arma
| Paso | Script | Tiempo (Asus, carga 20–70) |
|---|---|---|
| Traducir DOL + 115 REL + DSP a C++ | `traducir.sh` | ~9 min, 1 hilo · 25 MB (DOL) + 766 MB (REL, 821 archivos, ~28 M líneas) |
| Nativo headless (gcc 13, -O1 el código traducido) | `compilar.sh nativo` | 42 min a -j4 |
| Nativo con imagen (SDL3 + GL; solo engine, reutiliza el código del juego) | ver bitácora | ~5 min |
| Wasm: compilar (em++ 7.0.5) | `compilar.sh wasm` | ~50 min a -j4 |
| Wasm: enlazar DOL + solo los REL pedidos | `enlazar-min.sh` | 18 min, **wasm-opt ~10 GB RAM** con 10 REL |
| Correr réplica determinista | `correr.sh nativo\|wasm` | — |
| Armar guiones (.wpin) mirando capturas | `wpin.py`, `paso.sh`, `guiones/isla.txt` | ~5 min por paso |

Parches (todo bajo `__EMSCRIPTEN__` salvo 0002/0003; el nativo no cambia): 0001 fibras `emscripten_fiber_*` + Asyncify, sin
pthread de 512 MB, sin hilo de audio, ROM DSP con `#embed`, FMA por `software_fma`, sin `backtrace`, enlace sin `LINK_GROUP`;
0002 `WP_TIEMPOS` (ns por retrace, sin el hash); 0003 `null_render` sin `load_tlut` duplicado (su headless no enlazaba);
0004 sin Discord en wasm. Hilos del host en todo el guion (gdb): solo pila de `main`, audio y Discord.

## Puertas (H1)
| # | Puerta | Estado | Números |
|---|---|---|---|
| 1 | Nativo desde SUPE01 llega al tablero con hash estable | **OK** | guion propio, 45 000 cuadros: menú → Board Game Island (1 humano + 3 CPU) → tablero mr001/mr011 → Back Attack (mg446) → dados → 1 vs 3 (mg304). 2 corridas: hash de 88 MB idéntico en **375/375** puntos (cada 120 cuadros). session1.wpin (menú → mg100 → mg405): 253/253. Con imagen = headless. |
| 2 | Wasm con el mismo hash | **OK** | Asyncify descartado (se cuelga y el juego completo no enlaza). Pila única (isla-vm) + un wasm por REL: Node = nativo (7/7, isla-recomp; 50/50 isla-vm); navegador = nativo 15/15 en Chrome GPU, Chromium y WebKit (guion en español, 1800 cuadros). |
| 3 | ms por cuadro | **OK** | A18 (jsc del Neo, isla-rend): wp_cuadro p50 2,60 · p95 6,22 ms (session1, solo lógica). Asus: nativo p50 3,6 ms; Chrome GPU con dibujo p50 9,4 · p95 19,6 ms (carga alta). Básquet VM: 5–6 ms en A18. |
| 4 | Tamaño | **OK** | **Un binario por REL** (parche 0006 `WP_DYNAMIC_MODULES`: índice de los 115 en el ejecutable, cada REL en `rel/<nombre>.wasm`, `dlopen` cuando el juego lo enlaza). Nativo con .so: **375/375 hashes = estático**, RSS 118 MB. Wasm (una pila, -fwasm-exceptions, MAIN_MODULE/SIDE_MODULE): principal (DOL + engine) 26,9 MB → **2,33 MB brotli**; menu 0,42; mr001 0,63; mr011 0,70; inst 0,33; cada minijuego ~5,4 MB → **~0,33 MB brotli**. Partida de Isla: ~4,4 MB + 0,33 por minijuego. (Monolito Asyncify DOL + 10 REL: 104,6 MB → 6,4 MB brotli.) |
| 5 | Guardar/restaurar | — | (isla-vm) memoria del invitado: `g_memory` plano de 320 MB (MEM1 + hueco + MEM2; solo 88 MB útiles); el hash excluye las páginas que escribe el DSP. |

## Conclusiones hasta ahora
- **El runtime es determinista y completo en nativo desde nuestro disco**: la ruta C sigue en pie.
- **Asyncify no escala a este juego** (memoria del enlace, tamaño, y se cuelga): la «una sola pila» de isla-vm es la vía.
- **Un wasm por REL ya funciona** (probado en nativo con .so, mismo hash): la descarga de una partida es de ~4,4 MB brotli + ~0,33 MB
  por minijuego. En el navegador, el .wasm del REL se pide junto con su .rel.lz del disco (la lectura del disco ya es asíncrona).
- Descarga: el código comprime ~16× con brotli.

## Interfaz (runtime GPL ↔ sitio)
El runtime (wasm + pegamento JS) vive solo en `web/app/isla/recomp/` y `pipeline/isla/recomp/`; el sitio lo usa por **un objeto**,
sin importar nada de adentro ni el runtime nada del sitio. Un cuadro = un retrace de la Wii (60 Hz). El juego corre en un **trabajador**
(lee el disco de forma síncrona): los métodos devuelven promesas.

```js
import { crearIsla } from '/app/isla/recomp/isla.js';
const isla = await crearIsla({
  base: '/assets/isla/recomp/',  // wiiparty.js, wiiparty.wasm, rel/<nombre>.wasm (un wasm por REL, se piden al enlazarse), rel/lista.json
  disco: '/assets/isla/disco/',  // archivos de la partición del juego (sys/…, files/…) + manifiesto.json; se piden por rangos al leerlos
  idioma: 'es',                  // idioma de la consola; siempre español en el sitio
  canvas,                        // HTMLCanvasElement: se transfiere al trabajador (OffscreenCanvas, WebGL2); null = sin imagen
  sonido,                        // AudioContext (creado con un gesto; web/app/isla/audio/salida.js); null = en silencio
  archivos,                      // NAND de la cuenta: { 'title/00010000/53555045/data/wiiparty.bin': bytes, 'shared2/menu/FaceLib/RFL_DB.dat': bytes }
  alGuardar,                     // (Uint8Array) => void: el juego dejó su guardado definitivo (en línea: solo con cuadros confirmados, isla-vm/isla-red)
  sesion, env,                   // solo pruebas: URL de un .wpin que reemplaza la entrada; WP_* extra
  arranque,                      // {humanos 1–4, nivel 0–4, mii: [4 × u32], nueva}: entra directo al tablero (ESTADO-WASM § 4); null = título
  alEvento,                      // ({tipo, …}) => void: 'error'; en Local, tras cada cuadro, 'nueva' y 'fin' {puesto} (eventos.js),
                                 //   'escena' {escena, mg, roles}, 'arranque' {estado} (1 esperando, 2 hecho, 3–6 no se pudo, 0 sin soporte)
});
isla.entrada(asiento, muestra, acel);  // asiento 0–3; muestra = Uint8Array(15) formato .wpin, o null = desconectado; vale desde el próximo cuadro;
                                       //   acel (opcional) = Int16Array(3·n), n ≤ 4: acelerómetro a 200 Hz del cuadro (wp_entrada_acel)
await isla.cuadro({ dibujar });        // corre hasta el próximo retrace → {ms}; dibujar:false para los cuadros que el rollback re-simula
await isla.huella();                   // hash de la memoria del juego (hex 16), igual en nativo, Node, Chrome y WebKit
await isla.guardar();                  // → punto de rollback;  isla.restaurar(punto), isla.olvidarAntes(punto)
isla.cerrar();
```
Toda entrada (local y en línea) entra por `entrada` (`wp_entrada`, parche 0007: la muestra del asiento se fija en el retrace), nunca por
el lector de dispositivos del runtime. **Muestra (15 B, little endian)**, la misma de los `.wpin` (`pipeline/isla/recomp/wpin.py`): u32
botones (A 0x800, B 0x400, 1 0x200, 2 0x100, + 0x10, − 0x1000, HOME 0x8000, cruceta izq 1 / der 2 / abajo 4 / arriba 8; gestos
0x10000–0x800000), i16 puntero x/y (−1..1 × 16384, y hacia abajo), i16 acelerómetro x/y/z (× 4096, en g), u8 banderas (0x80
presente, 1 puntero válido, 2 movimiento válido). La arma isla-ctrl desde cada control.
`archivos` se escriben en la NAND efectiva (`/nand/online/check/nand`, la del perfil canónico) después de `wp_iniciar` y antes del
primer cuadro; `alGuardar` salta cuando cambia el inodo/mtime de `…/data/wiiparty.bin` (el juego escribe `/tmp/wiiparty.bin` y lo
renombra). Pendiente (dueños): `estado()/cargarEstado()` para resync (isla-vm/isla-red).
**Avisos de la partida local** (`recomp/eventos.js`, solo lecturas con `wp_leer`, MAPA § 6.2): `{tipo:'nueva'}` una vez cada vez que el
tablero (mr001, modo Isla Aventura) entra a su introducción (tarea en estado 2 y ronda 0; también al reiniciar desde los resultados) y
`{tipo:'fin', puesto:[4]}` una vez por partida con `clasificarIsla` (puesto por asiento, desde 1, empates compartidos). Los usa
`shell/play.js` para el perfil. En línea los resultados van por la red (`net/`). Medido en Chrome GPU con el guion de Isla (wasm v4):
`nueva` una sola vez en el cuadro 23 970 (mr001 enlazado ~23 800; la introducción dura hasta ~26 300), 225/225 huellas = nativo; la cadena
de clasificarIsla (escena → +0x10) y la de la lista de módulos (finIsla de isla-vm) dan la misma tarea T. `fin` falta verlo con una partida
entera (el guion no la termina). `isla.leer([[dirección, bytes]])` (solo pruebas) lee la memoria del juego; e2e: `ISLA_SONDA=k`.
**Acelerómetro a 200 Hz** (v5.1, `wp_entrada_acel(asiento, ptr, n)`): el Wii Remote emulado manda un reporte cada 5 ms (~3,3 por
cuadro) y antes todos tomaban la muestra del cuadro (el acelerómetro cambiaba a 60 Hz y Pad_IsSwung no veía la sacudida). Con la cola,
el k-ésimo reporte del cuadro usa la muestra min(k, n − 1); n ≤ 4 muestras x, y, z (i16 × 4096 = g, mismos ejes que la muestra), de la
más vieja a la más nueva; n = 0 = como antes. Va en el estado del rollback (frame_input); no va en los .wpin ni en la muestra de 15 B
(en línea, isla-red la tiene que mandar aparte).
**Red:** el disco y los REL se leen con XHR síncronos de Emscripten; `recomp/reintentar.js` reintenta un corte de red, 408, 429 o 5xx hasta
4 veces (esperas 100, 300, 800 y 2000 ms) y al final falla con «No se pudo leer <archivo>». Un 401/404 no se reintenta.

Dueños: API por cuadro, guardar/restaurar y huella — isla-vm (`wasm_api.cpp`); `crearIsla`, trabajador, carga por REL, build y
empaquetado — isla-recomp; imagen — isla-gx; sonido — isla-sonido; muestras — isla-ctrl; pantalla, guardado, Mii — isla-shell; red — isla-red.

## H2 · el juego en el navegador (u-web)
- Build: `web/armar-arbol.sh` (arma el árbol con los parches del repo en orden; verificado: reproduce el compilado) +
  `web/compilar-web.sh`. Árbol (v3, 23-12) = rama isla-wasm (0001–0006) + isla-vm (fibras/1, estado/2, 3) + 0007 (arreglos) +
  isla-vm estado/8 (acumulado 4–8: wp_entrada, wp_leer/escribir8, exportar/importar, NAND en el rollback) + isla-gx (gl/0003) +
  isla-sonido (audio/0001) + isla-rend (rend/1-memoria-fija) + 0008, en ese orden. Emscripten 7.0.5, `-O2`, pila única,
  `-fwasm-exceptions -sSUPPORT_LONGJMP=wasm`, MAIN_MODULE + un SIDE_MODULE por REL, WebGL2. 8,5 min a -j4 con 11 REL.
  Con los 115 REL: 27–34 min a -j4. Principal 28,3 MB (wiiparty.wasm) + 615 KB (wiiparty.js); cada REL 5,7–12,7 MB (sin comprimir).
- **Versiones de la receta (24-12)**: `VERSION=5.3|…|5.9 web/armar-arbol.sh` (sin VERSION = 5.3). Las cuatro reproducen el árbol
  compilado sin una línea de diferencia (engine, recompiler, games, tests).
  - **v5.3** = base v5.1 + gl/0004 (dibujo por pase) + 0011-ir-giro + 0012-acel-200hz-salto-sin-audio. **Sin** audio/0002 ni 0011-dma: el
    juego sigue mezclando ~20 % del audio y sus huellas son las de `isla-es-pila-unica.txt` (v4–v5.1).
  - **v5.4** (en pruebas) = lo mismo + audio/0002 + 0011-dma-espera-acotada + audio/0003-reloj-web + audio/0004-espera-cola +
    audio/0005-reloj-en-manejador + audio/0006-espera-irq + audio/0007-espera-cero-por-cuadro + gl/0005-tev-derivadas +
    parches/0013-ipc-antes-de-saltar (4 mandos sin cortes) + 0014-sin-setjmp-una-pila + 0015-ppc-y-dibujo-remoto +
    0016-copias-de-una-vez + audio/0008-ax-por-partes. El 0012 toca las mismas líneas que el 0002, por eso hay un 0012 para cada árbol. audio/0005, 0006 y el 0013 cambian el reloj: huellas propias (`isla-es-pila-unica-v54.txt`), no las de la v5.2.
  - 0014 y 0015 (de isla-iphone) bajan el costo sin tocar el reloj. El 0014 quita `setjmp` del código generado; el 0015 le promete al
    compilador que `Cpu&` no se guarda ni se repite (`WP_NOESCAPE`, `__restrict`) y agrega el dibujo en un segundo trabajador
    (`WP_GX_REMOTO=1`; apagado por omisión). Los dos cambian el emisor: hay que correr `recompiler/recomp.py` y `recompiler/recomp_rel.py
    --all` y compilar todo. Se compila con `WP_OPT=v9 web/compilar-web.sh`, que da más margen al borrado de escrituras muertas de LLVM.
  - 0016 (isla-red): las texturas que el juego copia de la pantalla una sola vez (caras de los Mii, fondos) viajan con el estado exportado
    (`wp_copias_exportar`, `wp_copias_exportadas`, `wp_copias_importar`). audio/0008 (isla-audio-astra): AX repartido en funciones; se
    regenera con `recompiler/dsp/recomp_dsp.py` y solo cambia `generated/dsp/ax.cpp`.
  - **v5.5** (puertas completas el 24-12; 30 000 cuadros = nativo en Chrome y Node, con el mismo sonido) = v5.4 + audio/0009-dma-lineal + 0017-modulo-fijo-y-cola + 0018-calidad-grafica + 0019-copias-direccion-valida.
    Ninguno cambia el reloj ni el código traducido: sirve el mismo `build/wiiparty/{generated,symbols}` y valen las huellas de la v5.4.
  - 0017 (isla-iphone): el `Cpu` vive en la dirección fija 1024 y `recompiler/fix_cpu.py`, como lanzador del compilador, pone esa
    constante en el código del DOL. El módulo principal va sin `-fPIC` y con `-fvisibility=default` (los REL siguen con `-fPIC`) y se
    enlaza con `-sGLOBAL_BASE=8192`; `compilar-web.sh` y `estado/enlazar-node.sh` lo eligen solos según el árbol. Hay que compilar todo.
  - 0018 (isla-graf55): `wp_graficos(escala, muestras, cada)` cambia la calidad del dibujo en vivo. 0019 (isla-red): al importar un estado
    se rechaza una copia de pantalla con dirección fuera de la memoria del juego. audio/0009 (isla-audio-astra): las escrituras del DMA
    del DSP se anotan por tramo y no de a una.
  - **v5.6** = v5.5 + 0020-funciones-bajo-el-tope-de-safari + pistas de rama. Mismas huellas que la v5.4 en 30 000 cuadros (Chrome y Node); velocidad contra la v5.5 sin medir, sin instalar.
  - **v5.7** = v5.6 + 0022-salto-sin-atrapar + la envoltura de `_wp_cuadro` en `web/pre-web.js`: si WebKit ARM64 no atrapa el salto que cierra el cuadro, `wp_retomar` termina el mismo cuadro. Mismo código traducido. Con escapes forzados en Node, mismas huellas que la v5.5; falta probarla con el juego en WebKit ARM64. Sin instalar.
  - **v5.8** = v5.7 + 0023-accesos-directos (`VERSION=5.8`; cambia el traductor: volver a traducir todo). Mismas huellas y sonido en Node, Chrome (uno y dos trabajadores) y WebKit x64 en las puertas cortas. Tablero en WebKit sin dibujar: 91,5 → 87,0 M instrucciones por cuadro contra la v5.7. El principal, 22,0 → 19,5 MB. Tiempo por cuadro sin decidir; faltan puertas largas y minijuegos. Sin instalar.
  - **v5.9** = v5.8 + 0024-listas-ya-analizadas (`VERSION=5.9`; solo cambia el módulo principal, los REL son los de la v5.8). Con dos trabajadores, el hilo del juego repasa las listas de dibujo que siguen iguales sin volver a analizarlas. Tablero en Node: 89,2 → 77,9 M instrucciones por cuadro contra la v5.8, misma huella y mismos datos al hilo del dibujo. Dos llamadas `always_inline` en `gx.cpp` evitan que el hilo del dibujo pague el cambio (sin ellas, +2 % de instrucciones). En verde: puertas cortas e imagen; 30 000 cuadros = referencia (250/250) en Node, con el mismo sonido, y en Chrome con dos trabajadores; 4 mandos sin desconexiones; los 57 minijuegos hasta el final (38 con el módulo de antes de esas dos llamadas). Contra la v5.5, hilo del juego, mediana de 8 pares: Chrome −9,9 %, WebKit de Linux −12,2 %. Sala de dos probada por isla-red. Estuvo en el sitio hasta la v5.10.
  - **v5.10** = v5.9 + 0025-arranque-de-un-minijuego (`VERSION=5.10`; solo cambia el módulo principal, los REL son los de la v5.9, byte a byte). Entrada directa a un minijuego (ESTADO-WASM.md § 4). Reemplazada por la v5.12.
  - **v5.11** = v5.10 + 0026-sombreador-a-la-medida (`VERSION=5.11`; solo cambia el módulo principal, los REL son los de la v5.9). El TEV se dibuja con un sombreador general que decide cada etapa por píxel, y en las pantallas que cubren todo con muchas etapas eso es casi todo el gasto de la tarjeta. Ahora cada configuración usada saca del mismo texto su propio programa, con los valores escritos como constantes y sin bucle; compila en segundo plano (4 a la vez, tope 256) y mientras tanto, o si no enlaza, dibuja el general. Puertas en verde contra la v5.10: Chrome y WebKit con dos trabajadores, y 10 minijuegos por entrada directa de 3000 cuadros con imagen y huellas iguales. Sin probar: Safari en un iPhone de verdad. Reemplazada por la v5.12 sin llegar al sitio.
  - **v5.12** = v5.11 + 0027-reverberacion-nativa-y-pares + 0028-dsp-por-tramos (`VERSION=5.12`; solo cambia el módulo principal: los REL recompilados con el `cpu.h` nuevo dan las mismas trazas y 0,0 % de diferencia, así que siguen los de la v5.9). Solo baja el costo del hilo del juego. La reverberación del SDK corre en C++, sin SIMD: con SIMD el motor entero no compilaba en Safari anterior al 16.4 y ahorraba ~1 % más. El traductor del DSP emite, para las direcciones calientes del AX, tramos con los registros en locales, los modos de SR conocidos y un solo chequeo de ciclos por bloque; el código por instrucción queda de camino lento. Tablero contra la v5.11, hilo del juego, 6 pares con un navegador nuevo en cada corrida: Chrome −8,8 %, WebKit de Linux −7,1 %, misma huella. En Node, instrucciones −14,0 %; el tiempo va de −2,3 a −10,7 % según el proceso. Puertas en verde: Chrome con dos trabajadores y WebKit 15 de 15, rehacer, 30 000 cuadros en Node con las 250 huellas y el PCM del nativo, y 8 minijuegos completos con la traza de la v5.11. Sin probar: Safari en un iPhone de verdad. **Instalada en el sitio.**
  - **v5.13** = v5.12 + 0029-lecturas-completas-y-registros-de-ipc + 0030-huella-por-paginas (`VERSION=5.13`; solo cambia el módulo principal). 0029: una lectura del disco que falta o llega corta detiene el juego con el nombre del archivo en vez de seguir con ceros, y los registros de IPC sin modelar anotan su página antes de escribirse, para que el retroceso los devuelva. 0030: `wp_huella` guarda el valor de cada página de 4 KB y solo vuelve a leer las escritas desde la vez anterior; en línea, esa pasada cada 30 cuadros baja de ~40 a ~1,2 ms en Node. **El número de `wp_huella` cambia** (el de `WP_DETERMINISM_EVERY` no): no se compara con el de la v5.12. Compilado con `-DWP_CHECK_PAGE_HASH` compara cada página con la memoria. Puertas en verde: Node, Chrome con dos trabajadores y WebKit a 1800 cuadros; 30 000 cuadros en Node (250/250) con el mismo sonido; retroceso y arranque guiado; compila en WebKit 27.2; los 57 minijuegos hasta el final en Node, con solo los archivos del disco instalados. Sala de dos en navegador probada por isla-red (21 232 cuadros, 0 desvíos). **Instalada en el sitio (v0.9.104).**
  - **v5.14** = v5.13 + 0031-exportar-por-partes (`VERSION=5.14`; solo cambia el módulo principal). El estado de un punto guardado sale en partes, sin volver a él (ESTADO-WASM.md); con un motor anterior la red sigue como antes. 24 de 24 estados iguales byte a byte y sala de dos en Node con 16 cargados: 197 huellas iguales. En verde: Node, Chrome con dos trabajadores y WebKit a 1800 cuadros; 30 000 cuadros en Node (250/250) con el mismo sonido; retroceso y arranque guiado; los 57 minijuegos hasta el final en Node, con solo los archivos del disco instalados. Sala de dos en Chrome y WebKit con una recarga y un estado real cargado, por isla-red: 0 desvíos. **Instalada en el sitio (v0.9.108).**
  - **v5.15** = v5.14 + 0032-descompresor-nativo + 0033-lotes-sin-luz-ni-texturas (`VERSION=5.15`; cambia el módulo principal, con el DOL vuelto a traducir; los REL son los de la v5.14, byte a byte). 0032: el descompresor LZ del SDK corre en C++, con los mismos sondeos, registros y páginas anotadas (RENDIMIENTO.md § El bajón al salir de posiciones). 0033 (isla-x86-astra): GX proyecta y descarta primero, y un lote que queda sin índices no calcula luz ni texturas; costo de GX en Node, 20 pares: −7,4 % en el tablero y de −16 a −28 % en los minijuegos 406, 408 y 428. En Chrome con la RTX a solas empata con la v5.14 (tablero 58,8 → 58,3 FPS, minijuego 59,9 → 60,0, posiciones 57,5 → 57,6): lo que baja es CPU, y se nota en la gráfica integrada (Radeon, isla-x86-astra): tablero visible 46,0 → 55,3 FPS (p95 41,5 → 25,0 ms), con la cámara al centro 52,1 → 58,5, posiciones 41 → 49, tirones de más de 33 ms 82 → 21. En verde: Node, Chrome con dos trabajadores y WebKit a 1800 cuadros; 30 000 cuadros en Node (250/250) con el mismo sonido; retroceso y arranque guiado; compila en WebKit 27.2; los 57 minijuegos hasta el final en Node con la misma huella que la v5.14; 45 imágenes iguales byte a byte a las de la v5.14 (tablero, posiciones y minijuegos 406, 428 y 441; Baja, Media y Alta). En línea, seis salas de mg441 entre Chrome y WebKit sin desvíos y a la par de la v5.14, una partida de tablero de 11 minutos sin desvíos ni retrocesos y una sala con puntero en verde. Sin probar: Safari en un iPhone de verdad. **Instalada** (v0.9.114).
  - **v5.16** = v5.15 + 0034-rel-con-un-solo-simbolo + 0035-bufer-de-audio-entero (`VERSION=5.16`; cambian el módulo principal y el enlace de los 62 REL, se instalan juntos; el código traducido es el mismo). 0034: cada REL exporta solo su descriptor y el motor lo enlaza sin copiarlo a su memoria, o toma el que la página ya compiló (`Module.wpRel`, `trabajador.js`); entrar a instrucciones baja de 75–85 a 26 ms y a mg441 de 58–65 a 28 en WebKit (RENDIMIENTO.md § El tirón al cambiar de escena). 0035 (isla-red): cada búfer de sonido se entrega entero al terminar; antes salían ~5 trozos viejos de 8 muestras por segundo (el crujido). En verde: Node 30 000 cuadros (250/250, isla-red), Chrome con dos trabajadores y WebKit a 1800 (15/15), retroceso a 3000, un estado importado en frío desde 6 momentos de mg441 (448/448) y los REL descargados se sueltan (0 vivos de 6). Arranque guiado con y sin retroceso, 63 de 63 módulos compilan en WebKit 27.2 y los 57 minijuegos hasta el final en Node con la misma huella que la v5.15. En línea (isla-red): mg441, mg104 y 11 minutos de tablero entre Chrome y WebKit, 0 desvíos. En Chrome con la RTX, 4 pares: instrucciones 49–52 → 30–33 ms y mg441 69–74 → 52–57. Sin probar: Safari en un iPhone de verdad. Motor v5.15 con REL v5.16 y al revés: mg441 entero en Node, misma huella (quien esté jugando al instalar sigue; sin probar en navegador). **Sin instalar.**
  - 0020 (isla-iphone): Safari nunca optimiza una función wasm de más de 100 000 bytes. El traductor de los REL parte las que estima sobre
    85 000 en trozos llamados por una tabla (sin la tabla, wasm-opt los vuelve a juntar). Son 7 funciones en cuatro REL, los únicos que hay
    que volver a traducir, con `build/wiiparty/{generated,symbols}` propio: `python3 -B recompiler/recomp_rel.py mr001 mg102 mg109 inst`.
  - Pistas de rama (isla-iphone, recorte 13): `web/pistas.mjs` agrega a cada wasm la sección `metadata.code.branch_hint`, que marca los
    caminos lentos; clang pierde los `[[unlikely]]` al generar wasm. El código no cambia ni un byte. Se piden al empaquetar, con
    `PISTAS=1 web/empaquetar.sh`. Las leen Chrome 137 y Safari 16 en adelante; Node, con `--experimental-wasm-branch-hinting`.
  - Por qué 0005 y 0006: hasta el 0004 el reloj virtual saltaba dentro del manejador que mezcla el audio y el juego copiaba la imagen dos
    veces en un retrazado y ninguna en el siguiente. Con los dos (Node, tablero, cuadros 401–1000): 600 de 600 retrazados con una copia y
    533,85 pares de audio por retrazado (32 kHz).
  - audio/0004 cambia el traductor: el árbol 5.4 lleva su propia copia de `build/wiiparty/{generated,symbols}` y se vuelve a correr
    `recompiler/recomp.py` (con el `module_targets.csv` ya hecho basta una pasada). Contra el generado anterior cambian solo 3 líneas, en
    OSSelectThread; los REL no se retraducen.
- **Instalado en el Pro** (`web/empaquetar.sh` + `~/wsr/isla/instalar-pro.sh`, SHA256SUMS verificado), recortado a lo que usa Isla
  según `pipeline/isla/estudio/catalogo.py` (isla-re-astra; DOL, REL y FST): `assets/isla/recomp/` = principal + **62 REL** (349 MB) y
  `assets/isla/disco/` = **4359 archivos** (763 MB) + manifiesto.json. Probado antes de instalar: guion de 30 000 cuadros en Chrome GPU
  con esos paquetes, **223/223 huellas = nativo**, sin 404 (tablero, minijuegos y resultados «Suerte pirotécnica»).
- Guardado y Mii: `crearIsla({ archivos, alGuardar })` (fa362e05). Chrome GPU: sin semilla 15/15 = nativo y alGuardar con el
  wiiparty.bin nuevo (81 920 B); con un guardado sembrado, la huella del cuadro 360 = la del nativo sembrado. (0008 `WP_NAND_SEMILLA`:
  lo mismo para el nativo.) **v3 instalada en el Pro 23-12 02:35** (62 REL; 15/15 = nativo en Chrome GPU).
- Prueba: `scripts/e2e-isla-recomp.mjs` (servidor local; la huella es la del retrace que escribe el runtime, igual que el nativo).
  Guion en español 1800 cuadros (intro → Keko Torro): **huellas = nativo 15/15 en Chrome con GPU (Windows, `CHROME=~/wsr/chrome-win.mjs`),
  en Chromium de Playwright y en WebKit de Playwright**. Imagen en Chrome con GPU = la del nativo (mismo cuadro). `wp_cuadro` p50: Chrome
  GPU 9,4 ms (p95 19,6), WebKit 5,0 ms sin dibujo (Linux no da WebGL2 en el trabajador). El Chromium de Playwright usa GL por software y
  pierde el contexto WebGL: no sirve para la imagen.
- Pendiente: compresión de `/assets` (el servidor no comprime: el principal baja 29 MB en vez de ~2,3 MB
  con brotli); WebKit del iPhone con WebGL2 en el trabajador (Safari 17+; lo prueba Felipe).

## Referencia vigente para huellas (23-12)
- **Las huellas del wasm se comparan con el nativo de PILA ÚNICA del mismo árbol**, nunca con el de fibras (`nativo`, `nativo-gl`): fibras y
  pila única entregan las interrupciones en momentos distintos y difieren desde el cuadro 60–120, cada una estable. (La referencia
  `isla-es-nativo.txt` del 22-12 era de fibras: por eso isla-verif-b vio 0/121; el wasm estaba bien.)
- Nativo de referencia: `~/isla-recomp-build/w-nativo-todo/wiiparty` (árbol web actual, pila única, los 115 REL, headless). Correr:
  `BIN=w-nativo-todo WP_FRAME_STEP=1 WP_SAVE_BACKUPS=0 pipeline/isla/recomp/correr.sh nativo <nombre> <sesion.wpin>` → huellas en
  `~/isla-recomp-build/corridas/<nombre>/huellas.txt` («cuadro huella» cada 120). Guion de Isla en español: `referencias/isla.wpin`,
  referencia `referencias/isla-es-pila-unica-v52.txt` desde la v5.2 (el audio a tiempo real cambia las huellas; la de v4–v5.1 queda en
  `isla-es-pila-unica.txt`). Wasm en el navegador: `scripts/e2e-isla-recomp.mjs` con `ISLA_REF=<huellas.txt>`.
- v5.2 (audio/0002, 23-12): la misma huella en 2 corridas nativas (375/375), Node (15/15), Chrome (15/15 y 250/250) y WebKit (15/15).
  Audio: «DMA 0.00 ms behind» (antes crecía ~0,75 s por segundo); 32 000 cuadros → 529,5 s de audio volcado (533,3 s de juego, el
  audio arranca a los ~4 s). Ritmo y altura contra la música original (`audio/ritmo.py`, correlación del volcado `WP_DUMP_AUDIO` con la
  pista convertida, estirando ±5 %): menú WP_26, tablero WP_32 e instrucciones del minijuego WP_64 dan el mejor factor en 1,000
  (correlación 0,48–0,73; ±0,5 % ya cae a ≤ 0,18) y las distancias entre tramos coinciden al centésimo.
- 0011 (sala en línea colgada con 0002): el 0002 deja el reloj quieto mientras el búfer DMA terminó y el juego no escribe el siguiente
  (así el juego mezcla todo el audio); si ninguna interrupción lo destraba, no termina nunca. 0011: tras 4096 sondeos ociosos seguidos sin
  avanzar (la espera legítima más larga medida: 2787), ese fin vencido ya no se espera hasta el próximo retrazado. Huellas idénticas a
  0002 (375/375): la referencia v5.2 sigue valiendo. Descartados: no esperar sin búfer en curso, y recargar el DMA como el hardware (el
  juego vuelve a mezclar ~20 % del audio; el primero además rompía rehacer); un tope de 65 536 sondeos con una espera por salto trababa
  WebKit ~34 s en la sala.
- Para imágenes sirve el nativo con imagen (`nativo-gl`, fibras): la imagen del mismo cuadro no depende del orden de interrupciones
  mientras las huellas coincidan hasta ahí; si no, comparar por escena.

## Compresión de /assets (decisión isla-opus 22:16)
`server/static.js`: si existe `<archivo>.br`, el navegador acepta `br` y pide el archivo **entero** (GET sin `Range`), se sirve el `.br`
con `Content-Encoding: br`, el mismo Content-Type y `Vary: Accept-Encoding`; `HEAD` y los rangos van con el original (el lector perezoso
del trabajador pide el largo real y lee por rangos). `web/empaquetar.sh` genera los `.br` del wasm principal (28 MB → ~2,3 MB), el `.js` y
los JSON. Los REL y el disco se leen por rangos y van sin comprimir (siguiente paso posible: leer cada REL entero, ~0,35 MB con br).
