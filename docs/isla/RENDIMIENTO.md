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

## Memoria
Pico de memoria en jsc con el guion: monolito 2,37 GB, por REL 2,23 GB (RSS máx ~1,1–1,25 GB). En Node (por REL, 3000 cuadros):
RSS 1,4 GB, de los que ~330 MB son el disco y los REL que el arnés carga enteros en MEMFS (dos copias) y 512 MB la memoria inicial
del wasm (la Wii ocupa ~88 MB; el hueco entre MEM1 y MEM2 no se toca). En el navegador el disco llega por fetch y los REL al
enlazarse, así que debería ser bastante menos, pero **hay que mirarlo en el iPhone** (Safari cierra pestañas que pasan su límite):
medirlo en la prueba de Felipe con `?fps=1`.

## Pendiente
- Memoria real en Safari del iPhone con el build web.
- wasm-opt -O3 del monolito de 10 REL no cabe en el tope de 8 GB (~8,3 GB): se mide con enlace -O1 y se compara relativo.
