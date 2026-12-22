# Isla Aventura · GX de Wii → WebGL2 (genérico)

Sesión: `isla-gx`. Código en `web/app/isla/gx/`, herramientas en `pipeline/isla/gx/`. Plan: `PLAN.md` § 1.3 punto 5.
La idea: **dibujar exactamente lo que el juego manda al GX** (FIFO `0xCC008000` + listas de visualización + RAM), sin
modelos convertidos a mano. Sirve igual para el tablero, los 57 minijuegos, el HUD (BRLYT) y los textos.

## 0. Ruta C (vigente desde el 22-12 13:51): el renderizador de wiiparty-recomp en WebGL2
Isla corre como la recompilación de wiiparty-recomp en WebAssembly (PLAN § 0). Su `gx.cpp` ya decodifica el FIFO y hace la
transformación y la luz en la CPU (igual que el GX propio de abajo, que queda de **respaldo**); lo que faltaba para la web
era el **renderizador**. Está en `pipeline/isla/recomp/gl/` (GPL-3.0, como el engine):

- `0003-webgl2-render.patch` (contra `engine/`, `git apply --check` OK sobre c2b1152): `gx_render_gl.cpp` compila para
  Emscripten/WebGL2 (todo bajo `#ifdef __EMSCRIPTEN__`; el nativo no cambia), `video_web.cpp` nuevo (contexto WebGL2 en
  el lienzo, `WP_CANVAS`, por omisión `#canvas`) y CMake: en Emscripten con `WP_WEBGL` (por omisión ON) usa estos dos en
  vez de `null_render`/`video_headless` y enlaza con `-sMAX_WEBGL_VERSION=2 -sFULL_ES3=1`.
- Diferencias con OpenGL 4.1 y cómo se resolvieron:
  - **Sombreadores** GLSL 4.10 → GLSL ES 3.00 al compilar (`to_es`: cabecera con precisiones). El vértice del TEV va con
    8 entradas sueltas (ES 3.00 no admite arreglos de atributos).
  - **Mezcla con dos salidas (dual source)**: no existe en WebGL2. GX mezcla con el alfa del TEV aunque escriba otro alfa
    (constante, operación lógica). Si la mezcla usa el alfa del TEV, el sombreador lo deja en `out_color.a` (bit 16 de
    `header.w`); si además hay que escribir otro alfa en el EFB, una segunda pasada solo de alfa (sin mezcla, mismos
    fragmentos) lo escribe. Con EFB sin alfa (RGB8, lo normal) no hay segunda pasada.
  - `glClipControl` no existe: se usa el camino «sin clip control» que ya tenía el renderizador.
  - `GL_DEPTH_CLAMP`: solo si el navegador tiene `EXT_depth_clamp` (Chrome sí; WebKit: por medir).
  - `GL_TEXTURE_LOD_BIAS` no existe en ES 3.0: sin sesgo de LOD por ahora (pendiente: llevarlo al sombreador).
  - Copias del EFB a la RAM: PBO + fence como en el nativo, pero se leen con `glGetBufferSubData` (WebGL2 no mapea
    búferes) y nunca se espera bloqueando; si hay que esperar, la lectura sincroniza sola.
  - Sin barra de título ni capa de opciones del nativo (la interfaz es la del sitio); `GL_BGRA` → RGBA al subir.
- **Banco** (`banco/`): `banco-dff.cpp` reproduce una grabación FIFO de Dolphin con el `gx.cpp` del engine y este
  renderizador, sin el juego (enlaza `libwp_engine.a` del build wasm de isla-recomp); `banco.html/js` lee el `.dff` con
  `web/app/isla/gx/dff.js` y compara el XFB con los cuadros de Dolphin; `compilar.sh` y `correr-banco.mjs` (variables de
  entorno para las rutas). Las grabaciones se sacan con `pipeline/isla/gx/grabar-fifo.sh`.
- **Resultado (22-12 16:55), tablero ronda 1** (cuadro 0: 8000 dibujos, 47 mil vértices): el cuadro sale igual a Dolphin a
  la vista (isla, agua, título «Decidir el orden», cuadro de diálogo, botón A). Contra el cuadro de Dolphin más parecido
  (104 volcados durante la grabación): **media 7,27/255** en Chrome y **7,30/255** en WebKit (perfil iPhone), con 27 % de
  píxeles > 8. Medido punto a punto: lo estático coincide exacto o a 1–2 niveles; lo que difiere es animación (agua,
  cámara): el cuadro volcado no es exactamente el grabado. Para una verdad exacta falta volcar el mismo cuadro grabado.
- **Tiempos (Chrome GPU del Asus):** 32,7 ms por cuadro (mediana de 20; decodificación + T&L en wasm del gx.cpp +
  dibujo); el primer cuadro tarda ~4 s (compila el sombreador grande del TEV). WebKit en Linux dibuja sin GPU (371 ms):
  no sirve como medida del iPhone; el iPhone se mide en el Neo (CPU) y con `?fps=1` (Felipe).
- **CPU del GX en el chip del iPhone (A18, `jsc` del Neo, 22-12 17:15):** `gx.cpp` del engine (decodificación del FIFO +
  T&L, sin dibujo) = **3,6 ms por cuadro del tablero** (mediana de 30; mín 3,4). En Node del Asus cargado: 15–19 ms.
  Mi GX en JS hacía lo mismo en ~59 ms en el Asus: la ruta C también gana aquí. Banco: `banco/cpu.mjs` (variante sin GL,
  `-DBANCO_CPU`). Falta el lado GPU en el iPhone (Felipe, `?fps=1`).
- **Primer cuadro:** `render::prepare()` (solo web) compila los programas en `video::start()`, durante la carga del juego,
  en vez de en el primer dibujo (en Chrome eran ~4 s de pausa en medio del juego).

## 1. Piezas

| Archivo | Qué hace |
|---|---|
| `gx.js` | Intérprete de comandos FIFO: `LOAD_CP` (VCD/VAT, arreglos), `LOAD_XF` y cargas indexadas A–D, `LOAD_BP` (con máscara `0xFE`), `CALL_DL` (lista en RAM), primitivas (quads, tris, tiras, abanicos). Decodifica cada vértice (directo o indexado, todos los formatos y fracciones de CP) y hace **la transformación, la luz y los texgen en la CPU** (matrices de XF, normal, canales de color, texgen regular/color, matrices duales), como el renderizador por software de Dolphin y el runtime de wiiparty-recomp. Entrega **lotes**: triángulos ya en espacio de recorte + copia de los 256 registros BP. El lote solo se corta cuando cambia un BP de dibujo (los cambios de matriz no lo cortan). |
| `luces.js` | Canales de color de XF (material/ambiente de registro o vértice, luces 0–7, difusa NONE/SIGN/CLAMP, atenuación SPEC/SPOT) con la modulación entera de Dolphin. |
| `webgl.js` | Backend WebGL2: EFB 640×528 (× escala) con profundidad de 24 bits, **TEV entero en un solo sombreador** que lee los registros BP crudos de un bloque uniforme (16 etapas, swap tables, konst, comparaciones, texturas indirectas, niebla con rango, alpha compare con lógica, EFB RGBA6): sin compilar un programa por material (sin tirones). Texturas GX desde la RAM (todos los formatos, mipmaps, TLUT desde TMEM) con caché por dirección + huella. Blend, z, cull, tijera con el desplazamiento de BP 0x59. Copias del EFB: a textura (se quedan en la GPU y reemplazan a la textura en esa dirección) y al XFB (`presentar()` lo dibuja). |
| `gxtex.js` | Decodificadores de textura (copia de `pipeline/lib/gxtex.js`, ya igual a Dolphin). |
| `memoria.js` | RAM física (MEM1 24 MB + MEM2 64 MB). La VM entrega sus búferes con `crearMemoria({ mem1, mem2 })`. |
| `dff.js` | Lector de grabaciones FIFO de Dolphin (`.dff` v1–v6) y `reproducirCuadro` (aplica cada actualización de memoria en su posición del FIFO, como `FifoPlayer`). |
| `prueba.html` / `prueba.js` | Banco en el navegador (solo desarrollo; el sitio no lo carga): reproduce un `.dff`, mide ms por cuadro y compara por píxel con la imagen de Dolphin. |
| `gx.test.js` | Pruebas sin assets: FIFO sintético (vértices directos/indexados, lista de visualización, cortes de lote, konst, TLUT, copia EFB), `.dff` armado a mano y decodificadores de textura contra valores conocidos. |

Herramientas (`pipeline/isla/gx/`):
- `render-dff.mjs <x.dff> [--cuadro n] [--verdad dolphin.png] [--motor chrome|webkit] [--repetir n]`: PNG del GX web,
  diferencia contra Dolphin y ms por cuadro. Chrome con GPU: `CHROME=~/wsr/chrome-win.mjs ANGLE=d3d11`.
- `dolphin-verdad.sh <x.dff> [salida] [segundos]`: la imagen de verdad (FIFO Player del Dolphin de Windows, sin audio,
  1x nativa, sin AA, volcado de cuadros a PNG). Perfil propio; cierra solo su Dolphin por PID.
- `dff-sintetico.mjs`: una grabación mínima armada a mano (sin datos del disco) para probar el banco.
- `grabar-fifo.sh <estado.sav> <salida.dff> [cuadros] [espera]`: graba un `.dff` con un Dolphin propio desde un estado
  guardado del banco de la verdad, manejando el FIFO Player por **UI Automation** (`uia.ps1`): funciona con la sesión de
  Windows bloqueada (probado: abre Herramientas → Reproductor FIFO).

Las grabaciones (`.dff`) y las imágenes son del juego: **fuera de git** (`~/WiiPartyRE/fifo/`, `/tmp/isla-gx/`).

## 2. Contrato con la VM (H2)
```js
import { crearGX } from '/app/isla/gx/gx.js';
import { crearMemoria } from '/app/isla/gx/memoria.js';
import { crearBackendWebGL } from '/app/isla/gx/webgl.js';
const ram = crearMemoria({ u8: new Uint8Array(vm.mem.buffer) });   // misma disposición de 88 MB que vm-ppc.js: sin copias
const gx = crearGX({ ram, backend: crearBackendWebGL(gl, { ram }), eventos: {
  fin: () => /* PE_DONE: interrupción de PE «finish» (GXDrawDone) */,
  token: (t, conInt) => /* PE_TOKEN: guardar t en el registro de token; si conInt, interrupción de token */ } });
// cada escritura del juego a 0xCC008000 (u8/u16/u32/f32, big-endian), en orden, o por ráfagas de 32 B:
gx.alimentar(bytes);
```
- **Cuándo alimentar:** apenas el juego escribe (o en cada ráfaga de 32 B del gather pipe), no al final del cuadro: las
  listas de visualización, los arreglos de vértices y las texturas se leen de la RAM en el momento en que el comando se
  ejecuta (el juego puede reusar búferes dentro del cuadro tras un token).
- **Fin de cuadro:** la copia al XFB (BP 0x52 con bit 14) la hace el propio flujo; el sitio llama `backend.presentar()`
  en el `requestAnimationFrame`.
- **Sin GPU (Node, banco de huellas):** se puede pasar un backend vacío `{ dibujar() {}, copiarEfb() {} }`: el GX sigue
  levantando `fin`/`token`, que es lo único que el juego observa del GPU (más las copias EFB→RAM, pendientes).
- Con `crearMemoria()` sin argumentos el GX tiene su propio búfer (lo usa el reproductor de `.dff`).

## 3. Verdad y mediciones
(se llena con cada grabación: escena, cuadro, diferencia media, % de píxeles > 8, ms por cuadro en Chrome y WebKit)

| Fecha | Grabación | Motor | ms/cuadro (mediana) | vs Dolphin | Notas |
|---|---|---|---|---|---|
| 22-12 13:46 | sintético (1 quad, textura RGB565, TEV tex×color) | Chrome GPU (Asus) | 0,40 | — | flujo completo: limpieza, TEV, copia al XFB |
| 22-12 14:23 | tablero-ronda1 (cuadro 0: 8000 dibujos, 47 mil vértices, 334 lotes) | Chrome GPU (Asus, carga ~30) | 96 | media 10,3/255; 28,6 % > 8 | faltaban título y «A» (TLUT: arreglado después); resto del cuadro bien |
| 22-12 14:26 | ídem, solo decodificación + T&L | Node (Asus, carga ~25) | 59 | — | antes 83; T&L en JS ≈ 35 ms: hay que llevarlo a WASM o GPU |

## 4. Qué falta (honesto)
- **Grabaciones reales** del juego: pedidas a isla-dolphin (menú, tablero turno 1, inicio de un minijuego).
- Líneas y puntos: se expanden a cuadriláteros (ancho de BP 0x22, en x o y según la pendiente, como Dolphin); falta el
  desplazamiento de UV (`lineoff`/`pointoff`) y quedan sujetos al cull del lote (GX no los descarta).
- Mapas de relieve (emboss, texgen tipo 1) y binormales: aproximados.
- LOD bias por mapa (`modo0` bits 9–16), anisotropía, filtro de bordes; precarga de TMEM (`PRELOAD`) sin implementar.
- Operaciones lógicas de blend (`cmode0` bit 1) y dither: sin implementar (Dolphin tampoco hace dither por omisión).
- Copias del EFB a la RAM (el juego leyendo lo dibujado con la CPU): no se escriben en la RAM.
- Formato EFB RGB565_Z16 y compresión de z; reinterpretación del EFB al cambiar de formato de píxel.
- Comandos partidos entre trozos del FIFO (para el gancho en vivo de la VM).
- Rendimiento en el iPhone (WebKit, perfil iPhone): pendiente de medir con escenas reales.
