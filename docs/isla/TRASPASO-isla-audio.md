# Traspaso isla-audio → isla-audio-astra (24-12 00:30)

Encargo (isla-opus 23-12 23:51): con el 100 % del audio (v5.2e = v5.1 + `audio/0002-dma-determinista` + `parches/0011-dma-espera-acotada`)
y las mismas huellas (`~/isla-recomp-build/referencias/isla-es-pila-unica-v52.txt`), bajar el costo del wasm por cuadro a ≤ +10 % de
la v5.1. Entregar parches en `pipeline/isla/recomp/` a isla-recomp. Todo lo de abajo vive fuera de git, en `~/isla-audio-build`.

## 1. Resultado principal: la v5.1 dibujaba el tablero a ~30 fps

Medido en Node (tablero por arranque directo, cuadros 400–1000, mismo código del juego y mismos REL en ambas builds):

| | v5.1 | v5.2e |
|---|---|---|
| ms/cuadro (media, Asus con carga ~30) | 23,2 / 25,1 | 66,9 / 67,3 |
| copias EFB→XFB en ~1000 cuadros (log `fps` del runtime) | ≈ 454 (0,45/cuadro) | ≈ 884 (0,88/cuadro) |
| búferes de audio/s · DSP Mcycles/s (log `audio`) | 59,9 · 2,5 | 333,7 · 15,2 |

Con ~20 % del audio el juego se trababa esperando al sonido y saltaba cuadros; con el 100 % dibuja casi cada retrazado. **La mitad
del costo extra es el juego haciendo el doble de cuadros** (lógica + GX), que el original también hace (falta confirmarlo en Dolphin:
FPS del tablero; se lo pedí a isla-opus/isla-dolphin). Por eso «+10 % de la v5.1» no se alcanza sin volver a saltar cuadros; la
comparación justa es por cuadro dibujado.

## 2. Reparto por categoría (perfil de V8, tiempo propio, ms por cuadro)

Perfil solo de la ventana 400–1000 (`node:inspector`, muestreo 200 µs). Carga del Asus ~30: valen las proporciones.

| categoría | v5.1 | v5.2e | nota |
|---|---|---|---|
| juego PPC (`f_*`) sin el ciclo ocioso | 12,7 | 29,9 | ×2,4: el doble de cuadros |
| ciclo ocioso `f_8013fad0` (OSSelectThread) | 0,1 | 4,8 | nuevo: el reloj quieto en las esperas del DMA |
| GX (draw_primitive, parse, push, vector::insert, record_display_list) | 4,1 | 10,6 | ×2,6: el doble de cuadros |
| DSP (`run_ax` 1,4→5,8, DMAFromDSP 0,15→1,07, DMAToDSP, run_dsp) | 2,0 | 8,7 | ×4,4; 6× ciclos del DSP |
| reloj real (`_clock_time_get`, `now`, `bigintToI53Checked`, wasm-to-js) | 0,4 | 2,0 | evitable (ver P1) |
| cambios de hilo (`__wasm_longjmp`, find_module_resume, continue_at, `wp::call`) | 0,8 | 2,1 | más interrupciones de audio |
| punto flotante (quantize/dequantize, FMA) | 1,4 | 3,2 | |
| sondeo y periféricos (audio::update, ipc, bt…) | 0,15 | 0,7 | el costo fijo del sondeo es chico |
| total | 23,2 | 66,9 | |

## 3. Lo que encontré en el código (v5.2e)

- `Clock::now()` real (en wasm = llamada a JS + BigInt) en el camino caliente: `run_dsp` lo lee 2 veces por tajada de 512 ciclos solo
  para la estadística `dsp_seconds`, y `log::watch_modules` 1 vez por sondeo. `DMAFromDSP` llena un `unordered_map` por bloque de 32 B
  (`note_dsp_write`/`note_block_played`) que solo alimenta las estadísticas del log. Ninguno está en el estado del rollback.
- **P1** (`~/isla-audio-build/parches/P1-reloj-solo-con-log.patch`, sobre fd958c5, 2 archivos): esas tres cosas solo con `WP_LOG_FILE`;
  `watch_modules` con `vclock::now()` (= reloj real fuera del modo determinista). En producción no hay `WP_LOG_FILE`. Ahorro esperado
  ~1,5 ms/cuadro + parte de DMAFromDSP. **SIN PROBAR** (huellas ni tiempos): la tanda quedó lista pero no alcanzó turno.
- **DSP traducido lento en wasm**: ~35 ns por ciclo del DSP (15,2 Mcycles/s usando 58,5 % del hilo, log `audio` de la v5.2e).
  `run_ax` es UNA función de 692 KB de wasm (`diag/tamanos.mjs`), generada por `recompiler/dsp/recomp_dsp.py` con un `switch (s.pc)`
  hacia cada instrucción y `goto` entre etiquetas: control de flujo irreducible. LLVM lo convierte en wasm con un despachador
  central (br_table) y V8 puede compilar mal (o no subir a TurboFan) una función así. Hipótesis sin medir; es la palanca más grande
  que queda (DSP 8,7 ms/cuadro).
- Esperas del DMA (0002/0011): sin hilo activo el reloj virtual no pasa del fin del búfer DMA; el DSP solo recibe ciclos cuando el
  reloj avanza (`accumulate`) o cuando la CPU lee el buzón (`run_for_mail`, 512 ciclos por lectura; AXOut en el DOL hace
  `do {} while (DSPCheckMailToDSP())`). El contador de sondeo baja por salto hacia atrás o llamada (`WP_POLL`), no por instrucción.
  Qué destraba cada espera aún no está medido (contadores listos, ver § 5).

## 4. Descartado / no aplica
- isla-recomp ya probó: sondear enseguida con el reloj quieto (huellas 0/375), -O3 en el enlace (sin efecto), recargar el DMA como
  el hardware o no esperar sin búfer (vuelve al ~20 % del audio). AX en HLE y audio reducido: descartados por isla-opus (no son 1:1).
- El costo fijo de cada sondeo (audio::update, dsp::update, ipc::update, gx::process) es ~0,7 ms/cuadro: no es lo que domina.

## 5. Herramientas y builds (`~/isla-audio-build`, fuera de git)
- `src` = clon del árbol web de isla-recomp en fd958c5 (v5.2e); `src51` worktree en f66f486 (v5.1); `opt` = fd958c5 + P1;
  `srcdiag`/`srcdiag51` = con contadores (`diag/instrumentar.py`). Entre v5.1 y v5.2e solo cambian dsp.h, dsp.cpp e interrupts.cpp.
- `cc.sh <árbol> <lib.a> <fuentes…>`: recompila objetos del engine con las banderas exactas de u-web (dsp.cpp.o e interrupts.cpp.o
  salen idénticos byte a byte) y los cambia en una copia de `libwp_engine.a`. `enlazar.sh <carpeta>` = `estado/enlazar-node.sh` +
  `--profiling-funcs` (`PERF=` para quitarlo) + exports de arranque/acelerómetro/audio, en 4 s. REL comunes en `rel/`.
- Builds enlazadas: `v51`, `v52e` (con nombres), `o1` (v5.2e + P1), `d51`/`d52` (contadores: `WP_DIAG_AUDIO=<archivo>` escribe cada
  100 retrazados `diag N: c0…c15` = sondeos, ociosos, ociosos con reloj quieto, en interrupción, ciclos DSP por reloj, ciclos DSP por
  buzón, llamadas a run_dsp, lecturas buzón→DSP, lecturas DSP→CPU, bytes DMAFromDSP, copias EFB, esperas terminadas, ciclos DSP con
  reloj quieto, sondeos ocupados).
- `diag/perf.mjs <js> <desde> <hasta> [perfil]` (arranque directo; `GUION=1` = guion de `WP_INPUT_REPLAY`), `diag/resumen.mjs
  <perfil> <cuadros>` (ms/cuadro por función y categoría), `diag/huellas.sh <build> <salida>` (guion 1800, huella cada 120, compara las
  15 con la referencia v5.2), `correr.sh <etiqueta> "<cmd>"…` (espera `isla-cupo-turno` = isla-audio, toma asus-pesado, corre de a uno
  con nice 10, suelta), `diag/lote3.sh` = la tanda pendiente.
- Perfiles: `diag/t-v51.cpuprofile`, `diag/t-v52e.cpuprofile`; logs del runtime `diag/log-v51.txt`, `diag/log-v52e.txt`.

## 6. Siguiente paso concreto
1. Pedir turno de asus-pesado a isla-opus y correr `bash ~/isla-audio-build/diag/lote3.sh` (~10 min): contadores d51/d52, huellas
   del guion con P1 (deben dar 15/15), tiempos A/B v5.2e/P1 alternados y `--no-liftoff` / `--liftoff-only` sobre la v5.2e (si
   `--no-liftoff` baja mucho `run_ax`, V8 no estaba optimizando la función gigante).
2. Si P1 da 15/15: pasarlo a `pipeline/isla/recomp/audio/` con su encabezado GPL-3.0 (como 0002) y avisar a isla-recomp.
3. DSP: hacer reducible el código de `recomp_dsp.py` (por ejemplo, una función por bloque básico o por rutina con un bucle despachador
   pequeño, sin `switch` a cada instrucción) y comparar huellas + ms. El código generado (`ax.cpp`) sale del microcódigo del juego:
   no va a git; solo el parche al generador.
4. Confirmar con Dolphin los FPS del tablero del original (si son 60, la v5.2e está bien y la meta debe ser por cuadro dibujado).
