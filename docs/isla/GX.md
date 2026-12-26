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
- **Primer cuadro:** `render::prepare()` (solo web, desde `video::start()`) **lanza** la compilación de los programas sin
  consultar su estado; el navegador compila en su proceso de GPU mientras el juego carga y el primer dibujo la recoge.
- **Medido 22-12 17:26 (Chrome GPU del Asus, carga 3–5, 30 cuadros del tablero):** mediana **20–23 ms** por cuadro, de los
  que el `gx.cpp` (decodificación + T&L + el lado CPU del renderizador) es 18–21 ms y presentar ~0. Primer cuadro: 1,9 s
  sin espera (1,85 s bloqueado en `glGetProgramiv`: compilación HLSL de ANGLE); con 15 s de «carga» antes, **0,77 s**
  (queda la primera decodificación de ~110 texturas). Perfil por cuadro: `parse` del FIFO ~9 ms, lectura de copias
  EFB→RAM (`glGetBufferSubData`) ~2,7 ms. El número del Asus bajo carga 20+ llega a 48 ms: medir siempre con carga baja.
- **Tres escenas (22-12 17:30, Chrome GPU, carga < 5), contra el cuadro volcado de Dolphin más parecido:**

  | Escena (estado de isla-dolphin) | Media /255 | % > 8 | ms por cuadro (mediana) | Nota |
  |---|---|---|---|---|
  | Menú principal | 2,26 | 9,1 | 5,8 | |
  | Tablero, ronda 1 | 7,27 | 26,9 | 20–23 | cámara y agua animadas: el volcado no es el cuadro exacto |
  | Minijuego 406, inicio | 2,20 | 3,0 | 34,5 | solo bordes; el más caro en CPU |

- **Rendimiento del GX en el iPhone (encargo de isla-opus, 22-12 17:35; meta: CPU del GX ≤ 4 ms en el minijuego 406 en el
  A18, con la misma imagen).** Todo bajo `__EMSCRIPTEN__` en el parche 0003 (el nativo queda igual: preprocesado idéntico
  en `gx.cpp` y `null_render.cpp`; en `gx_render_gl.cpp` solo campos sin uso y una condición escrita igual):
  1. **Dibujo indexado** (`render::draw_indexed`): cada vértice una vez + índices; un `drawElements` por lote.
  2. **Atajo de estado:** `gx.cpp` cuenta las escrituras BP (`bp_generation`); si no cambió nada desde el dibujo anterior,
     el renderizador agrega el dibujo al lote sin recalcular las constantes del TEV ni buscar texturas.
  3. **T&L en la GPU** (`WP_GPU_TL`, por omisión 1): `gx.cpp` solo decodifica (`decode_raw` → `RawVertex`: posición,
     normal, colores, UV e índices de fila); las matrices de XF van a una **paleta** por cuadro (textura RGBA32F de 1024
     de ancho; cada matriz se copia una vez mientras no cambien sus palabras: versión por palabra de XF 0x000–0x4FF) y el
     resto de XF (proyección, luces, canales, texgen, post-matrices) a un bloque uniforme que se rehace solo si cambia.
     El sombreador de vértices `kTevRawVertex` repite las cuentas de `prepare`, `rasterize_colors` y
     `generate_texture_coordinates` (y `gx_lighting.cpp`); el cull de GX lo hace la GPU. Líneas y puntos siguen en la CPU.
  - **CPU del GX en el A18 (`jsc` del Neo, mediana; antes → con T&L en GPU):** minijuego 406 6,85 → **4,77 ms**
    (mín 4,14), tablero 4,06 → 3,81, menú 1,38 → 0,81. Después se sacó del camino crudo la preparación de luces y
    proyección por dibujo y el `Vertex` intermedio. **Versión final en el A18 (22-12 18:10, 2 tandas de 40 cuadros):
    minijuego 406 4,0–4,3 ms (mín 3,5), tablero 2,9 ms, menú 0,9 ms** (antes 6,85 / 4,06 / 1,38).
    Ojo: el banco empuja por `gx::push` las listas de visualización que Dolphin mete dentro del FIFO grabado (~2 ms en
    Node); en el juego esas listas se leen de la RAM con `GXCallDisplayList`.
  - **Misma imagen (Chrome GPU, 22-12 18:07):** T&L en la GPU contra T&L en la CPU, mismo binario: minijuego 406 media
    0,006/255 (0,01 % de píxeles > 1, máx 3), tablero 0,001/255 (un píxel con 30), menú idéntico; contra Dolphin, igual
    que antes (2,20 / 7,27 / 2,26). Chrome del Asus, ms por cuadro (gx.cpp + renderizador + GL): 406 37,2 → 32,2,
    tablero 24,9 → 23,9, menú 9,8 → 9,7 (en Chrome de Windows pesan las llamadas GL; la meta se mide en el A18).
  4. **Copias del EFB solo en la GPU** (como «EFB copies to texture only» de Dolphin, que es la verdad del banco; con
     `WP_EFB_RAM=1` se vuelven a leer a la RAM): el perfil de Chrome mostró `glGetBufferSubData` = 13,7 ms por cuadro en
     el minijuego 406 (5 copias leídas de vuelta, cada una detiene la GPU). La validez de la copia usa la huella de la RAM
     al copiar (el camino que recomp ya tenía para el modo determinista). **Chrome GPU (22-12 18:22, carga < 2):
     minijuego 406 32 → 18,6 ms, tablero 24 → 11,6, menú 9,7 → 3,5 por cuadro**; contra Dolphin igual (2,20 / 7,27 / 2,26).
  5. **Verdad exacta y dos arreglos de imagen (22-12 18:35).** `dolphin-verdad.sh` ahora vuelca PNG al reproducir el
     `.dff` en el FIFO Player (antes salía AVI: `DumpFramesAsImages` tiene que ir en el `GFX.ini`), así que se compara
     contra el **mismo cuadro**. Eso mostró que la diferencia del tablero no era animación. Dos causas en el agua:
     (a) **error de recomp**: solo enlazaba las texturas de las etapas TEV, no las de las etapas indirectas (BP 0x27):
     el agua leía una textura vacía (arreglado sin `#ifdef`: también afecta al nativo GL); (b) **pérdida del port**: ES 3.0
     no tiene `GL_TEXTURE_LOD_BIAS` y el agua usa −1,94: se emula escalando las derivadas de `textureGrad` por 2^sesgo.
     **Contra el cuadro exacto de Dolphin: tablero 7,27 → 4,19/255** (> 8: 26,9 → 12,6 %; el agua coincide a 1 nivel),
     minijuego 406 2,19, menú 2,26. Lo que queda es ruido fino de filtrado (elección de mipmap de la GPU del PC vs Dolphin).
     **WebKit perfil iPhone** (mismo binario, T&L en GPU, 22-12 19:06): 406 2,46, tablero 4,25, menú 2,49 contra el mismo
     cuadro exacto (WebKit de Linux rasteriza por software: la diferencia extra con Chrome es de ahí; sus ms no valen).
  6. **No dibujar los cuadros re-simulados del rollback** (pedido de isla-rend, 22-12 20:05): `wp::gx::set_render_enabled`
     (en `gx.h`) y `wp_dibujar(0|1)` exportado a JS. Apagado, `gx.cpp` salta T&L, dibujo y copias del EFB (lo que ya hacía
     `WP_NO_RENDER`); las cargas de TLUT siguen y el estado del juego no cambia. Banco, minijuego 406, Node: GX 18 → 5 ms por
     cuadro (lo que queda es leer el FIFO). Uso: `wp_dibujar(0)` antes de re-simular, `wp_dibujar(1)` antes del cuadro que se
     muestra. Lo único que se pierde es el render-to-texture de los cuadros saltados (un cuadro).
     `null_render.cpp` trae los mismos símbolos (`draw_indexed`, `draw_raw`, `flush`) para la web sin WebGL.
     **Regla 1:1 (isla-opus, 20:04): el ÚLTIMO cuadro re-simulado antes del visible se dibuja** (`wp_dibujar(1)` antes de
     él). Por qué basta: las texturas copiadas del EFB las rehace el juego cada cuadro en las escenas medidas (copias
     EFB→textura por cuadro: minijuego 406 4, tablero 1, menú 1), así que el último cuadro dibujado deja todas al día.
     No sirve «hacer solo las copias»: una copia necesita los dibujos de su cuadro. Para escenas que copien de vez en
     cuando: `wp_copias_saltadas()` devuelve cuántas copias EFB→textura se saltaron con el dibujo apagado desde la
     consulta anterior (las del XFB no cuentan); si da > 0 justo antes del penúltimo cuadro re-simulado, conviene dibujar
     también ese (o volver a re-simular dibujando). isla-verif puede vigilarlo.
  7. **Dibujo en un trabajador (OffscreenCanvas), como lo corre u-web (22-12 21:25).** Con la configuración por omisión de
     Emscripten (`DISABLE_DEPRECATED_FIND_EVENT_TARGET_BEHAVIOR`), en un trabajador sin `document` el selector `#canvas`
     no se resuelve y `emscripten_webgl_create_context` falla: `video_web.cpp` ahora registra `#canvas` → `Module.canvas`
     antes de crear el contexto (incremental `0003b-canvas-trabajador.patch`). Banco en un trabajador
     (`banco-trabajador.html`): Chrome dibuja igual que en la página (tablero 4,19/255 contra el cuadro exacto).
     **WebKit de Playwright (Linux) no tiene WebGL2 en OffscreenCanvas de trabajadores** (sí 2D): ahí u-web no puede
     dibujar y el e2e de WebKit no valida esta ruta. Safari de iOS 17+ trae WebGL en OffscreenCanvas
     ([caniuse](https://caniuse.com/mdn-api_offscreencanvas_getcontext_webgl_context)); WebGL2 en el trabajador hay que
     confirmarlo en el iPhone real: `web/app/isla/gx/sonda.html` lo dice en pantalla («Este navegador puede dibujar
     Isla»). Si un navegador no puede, `isla.js` debería avisarlo en vez de quedar en negro.
  8. **Plan B: el juego en el trabajador, el dibujo en la página** (`web/app/isla/gx/gl-remoto.js`, encargo de isla-opus
     21:24). Para navegadores sin WebGL2 en OffscreenCanvas de trabajador. En el trabajador, un lienzo falso entrega un
     **contexto WebGL2 grabador** (`Proxy`) a la biblioteca GL de Emscripten: anota cada llamada (solo métodos reales de
     WebGL2; los objetos GL son ids; del heap se copia solo el tramo usado), responde las consultas síncronas (compilación
     y enlace correctos, uniformes activos sacados del GLSL, ubicaciones e índices de bloque como fichas que resuelve la
     página, extensiones y parámetros que manda la página). Por cuadro, la grabación va como transferibles y la página la
     reproduce en su WebGL2 (`crearReproductor`). Detección: `webgl2EnTrabajador()` antes de transferir el lienzo. Nada
     del C++ cambia. **Medido (tablero, 22-12 21:37):** WebKit de Linux 4,25/255 contra el cuadro exacto (antes no dibujaba),
     Chrome 4,19; ~8,9 MB y ~17 mil comandos por cuadro; reproducir 10–15 ms en Chrome (en WebKit de Linux ~380 ms: GL por
     software, no vale como medida). Si el iPhone lo necesitara, lo primero es achicar el vértice crudo (8 UV siempre).
  9. **El juego web dibuja, y el plan B ya va en `isla.js` / `trabajador.js` (22-12 21:50).** El blanco del e2e de isla-recomp
     de las 21:35 era Chromium sin GPU (SwiftShader: el sombreador grande del TEV casi no avanza), no el trabajador: con el
     Chrome con GPU de Windows (`CHROME=~/wsr/chrome-win.mjs`, `scripts/cdp.mjs`) u-web dibuja desde el trabajador la
     pantalla de la correa en español. Integración (encargo de isla-opus 21:39; diff para isla-recomp, dueña de esos
     archivos: `pipeline/isla/recomp/gl/plan-b-isla-js.diff`): `crearIsla({ dibujo: 'auto' | 'trabajador' | 'pagina' })`;
     en `auto` prueba `webgl2EnTrabajador()` en paralelo con los manifiestos y, si no hay, crea el WebGL2 de la página (los
     atributos de `video_web.cpp`) y manda `infoContexto` al trabajador; `?isla=dibujo-pagina` lo fuerza. El trabajador
     adjunta la grabación a cada respuesta (cuadro, iniciar, restaurar…); la página la reproduce al recibirla y, si se
     pidió captura, lee los píxeles en esa misma tarea. Nuevo `isla.tamano(ancho, alto)` (búfer de dibujo, p. ej. CSS ×
     devicePixelRatio) e `isla.dibujo` ('trabajador' | 'pagina' | null). **Medido (guion de arranque, 600 cuadros):** Chrome
     GPU auto → trabajador; Chrome forzado a página: captura idéntica (máx 0/255); WebKit de Linux auto → página, dibuja la
     misma pantalla (máx 3/255 contra Chrome); las 5 huellas iguales al nativo en los tres casos.
     **Mismo cuadro que el nativo (22-12 22:40, e2e de isla-recomp, guion en español, cuadro 1800 = `es1/f00015`):** huellas
     15/15 = nativo en Chrome GPU automático (trabajador), Chrome forzado a página y WebKit de Linux automático (página);
     página = trabajador píxel a píxel (máx 0). Contra la captura nativa (XFB 640×480 sin franjas; la web presenta 16:9 con
     franjas, así que se recorta y se escala a 4:3): media 2,97/255 Chrome y 3,05 WebKit, con un piso de 1,48 solo por el
     reescalado; lo demás son bordes y los aros animados del fondo. Diff rehecho sobre el `isla.js`/`trabajador.js` nuevos
     (env extra, captura por `readPixels` → `{w, h, rgba}` de abajo hacia arriba, igual en modo página).
     **Panorámico:** `video_web.cpp` toma el aspecto de la NAND (`nand::widescreen()` → 16:9) y `present_frame` estira el XFB
     a 16:9 dentro del lienzo; con un lienzo 16:9 no hay franjas (1280×720: Chrome 2,81/255 y WebKit 2,89 contra el nativo,
     huellas 15/15). Las franjas solo aparecen si el lienzo no es 16:9 (en el iPhone apaisado, barras a los lados).
  - **Siguiente:** caché de vértices decodificados por lista de visualización (en el juego se repiten cada cuadro): para
    eso el vértice debe llevar el índice de matriz (y una tabla índice→fila por dibujo) en vez de la fila de la paleta.
- **Pendiente de rendimiento:** (1) lado GPU en el iPhone (Felipe, `?fps=1`); (2) la lectura EFB→RAM bloquea si el juego
  pide la copia el mismo cuadro: ver si Wii Party lee esas copias con la CPU o si basta con la textura en GPU; (3) la
  decodificación de texturas del primer cuadro de cada escena (~0,7 s en Chrome): llevarla a la carga o a un trabajador.

**Estado al 23-12 01:15 (isla-gx):** ruta C entregada. Renderizador de recomp en WebGL2 (0003 + 0003b), dibujo indexado,
T&L en la GPU, copias del EFB solo en GPU, `wp_dibujar` para el rollback, plan B (`gl-remoto.js`) integrado en `crearIsla`
(main 0ef54b9a). Imagen = nativo/Dolphin en Chrome y WebKit (2,2–4,3/255 según escena; H2 cuadro 1800: 2,81–2,89). CPU del GX
en el A18: 406 ≈ 4 ms, tablero 2,9, menú 0,9. Pendiente y de otros: `sonda.html` en el iPhone real tras publicar. Si el iPhone
necesitara el plan B, lo primero es abaratar la grabación (~8,9 MB y ~17 mil comandos por cuadro en el tablero: no volver a
subir búferes/texturas sin cambios y achicar el vértice crudo).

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
- GX propio (respaldo): sin sesgo de LOD por mapa (el de recomp ya lo tiene); escala de la matriz indirecta corregida
  (`17 − escala`, como Dolphin) el 22-12 18:40.
- LOD bias por mapa (`modo0` bits 9–16), anisotropía, filtro de bordes; precarga de TMEM (`PRELOAD`) sin implementar.
- Operaciones lógicas de blend (`cmode0` bit 1) y dither: sin implementar (Dolphin tampoco hace dither por omisión).
- Copias del EFB a la RAM (el juego leyendo lo dibujado con la CPU): no se escriben en la RAM.
- Formato EFB RGB565_Z16 y compresión de z; reinterpretación del EFB al cambiar de formato de píxel.
- Comandos partidos entre trozos del FIFO (para el gancho en vivo de la VM).
- Rendimiento en el iPhone (WebKit, perfil iPhone): pendiente de medir con escenas reales.

## Calidad del dibujo por equipo (24-12)

Los presets del sitio (`engine/graficos.js`: Alta, Media, Baja, Muy baja y Personalizado) llegan al motor por `wp_graficos(escala, muestras,
cada)`, exportada en `gx_render_gl.cpp`. El sitio la llama al empezar y en cada cambio del panel (`shell/graficos-isla.js` → `isla.graficos`
→ el trabajador que dibuja). Rige desde el cuadro siguiente.

- **escala**: multiplica la resolución interna del original (EFB de 640×528), con decimales (0,5 a 6). Las copias a textura y al XFB
  escalan igual y los recortes se redondean por borde (`round(der·e) − round(izq·e)`), para que no queden costuras.
- **muestras**: suavizado MSAA. Se dibuja en dos renderbuffers multimuestra y se resuelve a las texturas del EFB justo antes de cada copia;
  la profundidad, solo si la copia es de profundidad. Si el equipo no puede, sigue sin suavizado.
- **cada**: cada cuántos retrazados se muestra una imagen nueva (2 = 30 por segundo). La imagen que sobra no se copia al XFB y, si el juego
  borra enseguida toda la zona dibujada, lo que faltaba mandar a la GPU se descarta. Las copias a textura se hacen siempre: no hay fondos
  negros ni caras perdidas, no usa guardar/restaurar y sirve igual en línea. La CPU sigue haciendo el T&L de todos los cuadros.
  El sitio manda 2 solo si alguien eligió 30 fps (`shell/graficos-isla.js`); el celular que parte en Baja sin elegirla va a 60.
- La memoria del juego no cambia, así que las huellas son las mismas en todas las calidades.
- Un motor sin `wp_graficos` usa `WP_SCALE` (1 o 2, fija al empezar) y el panel muestra apagado lo demás, con una nota.
- Cambio en vivo: lo que el juego copió a textura antes del cambio (p. ej. las caras de los Mii) queda con la resolución anterior hasta que
  el juego lo vuelve a copiar (al cambiar de escena). No falta nada ni cambia el encuadre.
- Probado (isla-graf55, 24-12, tablero con arranque directo, Chrome con GPU): huellas iguales con todos los presets, también con el dibujo en
  el segundo trabajador; sin calidad pedida, la imagen es idéntica byte a byte a la del motor anterior; a 30 fps se repite la imagen anterior
  (sin fondos negros ni caras perdidas). Capturas y números en `isla-graf55-BITACORA.md`.

## GX en un segundo trabajador (diseño del 24-12; hecho por isla-iphone, `?motor=54`, RENDIMIENTO.md § Dos trabajadores)
**Cuánto daría.** Perfil de Chrome con GPU en el tablero (v5.4 con el recorte de `setjmp`, 600 retrazados, una corrida con perfilador): 33,6 ms por
retrazado, de los que ~12,6 son GX que puede irse (interpretar el FIFO, T&L e iluminación, texturas, llamadas GL, presentar) y ~0,5 se quedan
(`gx::push`). Al juego le queda además recorrer los comandos sin dibujar (0,5–2 ms) y copiar páginas (~1 ms). [Inferido] Juego: 33,6 → 22–24 ms;
trabajador del dibujo: ~14 ms. **Solo no llega a 16,7**: hace falta también bajar el código PPC. En el iPhone no está medido.

**Qué vuelve del GX al juego** [Leído en el motor]. Solo la interrupción de «dibujo terminado» (BP 0x45). En modo determinista sale al interpretar el
comando, no al terminar la GPU. No hay interrupción de token, y las copias del EFB a la RAM están apagadas en la web (`WP_EFB_RAM`). Con
`wp_dibujar(0)` el juego ya corre así, con las mismas huellas. Por eso el juego sigue interpretando el FIFO sin dibujar y no espera nada del otro lado.

**Qué se manda por cuadro** (mensaje con búferes transferidos; sin `SharedArrayBuffer`, así que no hacen falta COOP/COEP; Atletismo ya lo hace así,
`atletismo/shell/dosHilos.js`):
1. Los registros del GX al empezar el cuadro (el subsistema `gx` del punto de rollback, ~18 KB). Así un rollback no deja al otro lado con registros viejos.
2. Los bytes del FIFO que consumió `process()`.
3. Las páginas de 4 KB escritas desde el último envío. El registro de páginas del rollback ya las detecta; hay que marcar también las que repone `rewind`.
4. La marca de presentar.

El otro trabajador copia las páginas, carga los registros, interpreta el FIFO y presenta. Los cuadros rehechos corren sin dibujar, como hoy.
Sin WebGL2 en trabajadores, el mismo módulo puede correr en la página y reemplazar la grabación de llamadas (plan B).

**Módulo.** Para el prototipo, el mismo wasm dos veces. Para publicar, uno aparte solo con `engine/src/gpu`: el motor entero repetido gasta demasiada memoria.

**Riesgos, en orden:**
1. Una página que el GX lee y el juego vuelve a escribir en el mismo cuadro llegaría con el valor nuevo. Se mide antes de programar el resto; si
   pasa, se corta el paquete en ese punto (Atletismo: 0 casos en la carrera, sí en las caras de los Mii).
2. Las texturas copiadas del EFB viven en el lado del dibujo: un cuadro que copia no se puede saltar (mismo cuidado que `?saltar=1`).
3. Memoria: una segunda copia de la RAM tocada, hasta ~90 MB.
4. Hasta un cuadro más de retraso en la imagen. El PCM y las huellas salen del lado del juego y no deberían cambiar.
