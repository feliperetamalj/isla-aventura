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
| 2 | Wasm en Node con el mismo hash | bloqueada (runtime de hilos) | Asyncify: mismo hash en cuadros 120 y 240, luego se cuelga (Asyncify + fibras + SjLj de JS) y el wasm completo no enlaza (wasm-opt > 12,8 GB): descartado. «Una sola pila» (isla-vm): compila nativo (5:47) y wasm (7:43, 84,4 MB, sin Asyncify, `-fwasm-exceptions -sSUPPORT_LONGJMP=wasm`), aún aborta en nativo y wasm; lo depuran isla-vm e isla-re-astra. |
| 3 | ms por cuadro | nativo hecho | nativo (Ryzen 5980HX, cargado): session1 p50 3,6 · p95 10,3 · p99 18,8 ms; guion Isla (2 en paralelo) p50 6,2 · p95 20,9 ms. RSS 158 MB headless, 450 MB con GL. Básquet VM: 5–6 ms en A18 solo lógica. |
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
sin importar nada de adentro ni el runtime nada del sitio. Un cuadro = un retrace de la Wii (60 Hz).

```js
import { crearIsla } from '/app/isla/recomp/isla.js';
const isla = await crearIsla({
  base,              // URL de los binarios: <base>/wiiparty.wasm y <base>/rel/<nombre>.wasm (un wasm por REL, se piden al enlazarse)
  disco,             // async (ruta) => ArrayBuffer   archivos de la partición del juego (sys/…, files/…), desde /assets/isla/
  idioma: 'es',      // idioma de la consola (SYSCONF); siempre español en el sitio
  guardado, mii,     // Uint8Array|null: guardado de Wii Party y base de Mii (RFL) de la cuenta (isla-shell)
  canvas,            // HTMLCanvasElement con WebGL2 (dibujo: isla-gx); null = sin imagen (pruebas, servidor de pruebas)
  sonido,            // (Float32Array estéreo 48 kHz) => void (isla-sonido); null = en silencio
  alGuardar,         // (Uint8Array) => void: el juego escribió su guardado (isla-shell lo guarda por cuenta)
  alEvento,          // ({tipo, …}) => void: 'escena' (REL actual), 'cargando' {pendientes}, 'pausa', 'fin'
});
isla.entrada(asiento, muestra);  // asiento 0–3; muestra = Uint8Array(15) en el formato .wpin (abajo) o null = desconectado
isla.cuadro();                   // corre hasta el próximo retrace; devuelve false si espera archivos (no avanza el reloj)
isla.huella();                   // hash de la memoria del juego (hex 16), igual en Node, Chrome y WebKit
isla.guardar();                  // → id de punto de rollback (memoria por páginas + estado del runtime)
isla.restaurar(id); isla.olvidarAntes(id);
isla.estado(); isla.cargarEstado(bytes);  // instantánea completa (resync en línea, reconexión)
isla.cerrar();
```
**Muestra de entrada (15 B, little endian)**, la misma que fija el runtime en cada retrace y que guardan los `.wpin`
(`pipeline/isla/recomp/wpin.py`): u32 botones (A 0x800, B 0x400, 1 0x200, 2 0x100, + 0x10, − 0x1000, HOME 0x8000, cruceta
izq 1 / der 2 / abajo 4 / arriba 8; gestos 0x10000–0x800000), i16 puntero x/y (−1..1 × 16384, y hacia abajo), i16 acelerómetro
x/y/z (× 4096, en g), u8 banderas (0x80 presente, 1 puntero válido, 2 movimiento válido). La convierte isla-ctrl desde cada control.

Dueños: API por cuadro, guardar/restaurar y huella — isla-vm (`wasm_api.cpp`, ya escrita); `crearIsla`, carga de wasm por REL,
disco por `fetch` y empaquetado — isla-recomp; imagen — isla-gx; sonido — isla-sonido; muestras — isla-ctrl; guardado, Mii y
eventos de UI — isla-shell; red — isla-red (solo usa `entrada`, `cuadro`, `huella`, `guardar/restaurar`, `estado`).
