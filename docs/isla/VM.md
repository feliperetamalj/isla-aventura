# Isla · VM PowerPC propia (ruta B, respaldo)

Estado al 22-12 14:10 (isla-vm). La arquitectura elegida es la **ruta C** (PLAN § 0: wiiparty-recomp → WebAssembly). Esto queda de
**respaldo** por si una puerta de la ruta C falla: una Wii entera en JavaScript, sin código de la recomp ni del juego.
**No está en el repo:** su `vm/vm-ppc.js` es copia de la VM privada del sitio (Fútbol/Espadas) y las carpetas de Isla se espejan al
repo público GPL (regla de Felipe 14:17). Queda en la copia local de isla-vm; si se retoma, isla-opus decide dónde vive (fuera de las
carpetas espejadas, importando la VM del sitio en vez de copiarla).

## Qué es
Wii Party (SUPE01) arranca **desde el main.dol** (no de un volcado de Dolphin) con su propio OS encima: hilos, alarmas, interrupciones,
montón, OSLink. Debajo se emula el hardware y IOS en alto nivel. Todo en `web/app/isla/sim/`, sin dependencias de Node:

| Archivo | Qué hace |
|---|---|
| `vm/vm-ppc.js` | VM de Fútbol + supervisor: MSR, SRR0/1, SPRG, HID, DEC, base de tiempo (ciclo/12), `rfi`, `sc`, `mtmsr`, `dcbz_l`, DMA de caché bloqueada (16 KB en 0xE0000000), excepciones (externa, decrementador, FPU no disponible, sc). Código leído de la memoria. Registros 0xCC/0xCD → `io`. `ejecutar(pc, w)` = una instrucción |
| `vm/bloques.js` | traducción por bloques básicos a JS (misma semántica, lo no traducido va por `ejecutar`); `icbi` invalida la página. ~4–5× el intérprete (~40 M instr/s en Node) |
| `maquina.js` | carga del DOL, memoria baja del apploader, bucle por cuadro (12 162 150 ciclos, NTSC), eventos por dispositivo, salto de tiempo sin hilo listo |
| `so/hw.js` | PI (causa calculada), VI (DI0/DI1 en cada retrazado, posición del haz), PE (fin de dibujo, fichas), CP |
| `so/gxfifo.js` | tubería de escritura agrupada: ráfagas de 32 B a la memoria en el puntero del PI; si está enlazado, el GP las consume (`bytes`, `listas` para isla-gx) y decodifica CP/BP/XF/primitivas y listas de visualización |
| `so/exi.js`, `so/ai.js`, `so/dsp.js` | SRAM y reloj fijo (`ahora`), contador de muestras de AI, DSP en alto nivel (ROM 0x8071FEED, arranque de tarea, AX: 0xBABE + lista → DSP_YIELD; aviso AID cada bloque de 5 ms) |
| `so/ios.js`, `so/disco.js` | IPC con los tiempos de Dolphin; NAND en memoria (SYSCONF propio: español, 16:9, 4 mandos emparejados), ES, STM, DI sobre la FST real (`fuente(ruta, desde, largo)`), anti-modchip |
| `so/bt.js` | Bluetooth HCI + L2CAP + 4 Wii Remote emulados (EEPROM de Dolphin): el WPAD/KPAD del disco corre tal cual; entrada por asiento cada 5 ms `{ botones, acc, ir }` |

Herramientas (`pipeline/isla/vm/`): `correr.mjs` (N cuadros en Node; `BOTONES=cuadro:hex:n`, `MODO=interprete|ejecutar|bloques`,
`IOS=1`, `BT=1`, `DEPURAR_FIFO=cuadro`), `diferencial.mjs` (traducido contra `ejecutar`, bloque a bloque), `desensamblar.py`
(capstone en `~/WiiPartyRE/.venv-cap`).

## Medido (Node, Asus)
- Arranca el OS del juego, SC/NAND/DVD/VI/AX/WPAD; conecta los 4 Wii Remote por Bluetooth; pasa la
  pantalla de la correa con A y llega a escenas animadas (~85 KB de GX por cuadro) **900 cuadros sin errores** (126 s: ~7 cuadros/s).
- Traducción = `ejecutar` en 1,5 M bloques (registros en cada bloque, memoria cada 20 000).

## Falta (si se retoma)
Avance de voces de AX (fin de sonidos no repetidos: afecta a nw4r::snd), `setting.txt` y RFL_DB (Mii), tiempos del lector de
DVD como Dolphin, traducción de coma flotante y accesos a memoria en línea, WASM, guardar/restaurar por páginas, comparación con
Dolphin. Detalle y evidencia: `isla-vm-BITACORA.md`.
