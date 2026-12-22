# Isla Aventura · MAPA del código (SUPE01)

Dueña: **isla-re**. Se publica por tandas; cada tanda se avisa a isla-opus e isla-vm. Bitácora: `isla-re-BITACORA.md`.
Marcas: **[Leído]** C o asm leído y calza · **[Cadena]** por texto del SDK/juego · **[Firma]** base de firmas de Dolphin
(`Sys/totaldb.dsy`, mismo hash que Dolphin) · **[Observado]** visto en Dolphin · **[Inferido]** conclusión sin seguir todo.
Direcciones de REL = las de Ghidra (REL cargado en **0x802f8820**, código desde 0x802f8900); en RAM el REL cae donde lo
ponga el montón: usar **módulo + desplazamiento** (`mr001@0x80355430` = `mr001.text + (0x80355430 − 0x802f8900)`).

## 0. Fuentes y herramientas
- `main.dol` de SUPE01 = el de **wiiparty-recomp** (sha256 `f8f46694…`): sus 6115 límites de función y ~40 símbolos
  (`games/wiiparty/analysis/`) valen tal cual. El recomp emula el hardware (no engancha el SDK); no trae nombres del SDK.
- Ghidra 12.2 en el Asus (`~/ghidra`, GameCubeLoader 1.3.2, JDK 25). `pipeline/isla/estudio/ghidra.sh <dol|mr001|menu|mgNNN>`
  → `~/WiiPartyRE/ghidra/out/asus/<m>/{all.c,funcs.tsv,strxref.txt}` (fuera de git). Nombres aplicados antes del
  análisis: `firmas_dsy.py` + `nombres.py` + `mapa.tsv` (confirmados) → `ApplyNames.java`.
- Consulta: `pipeline/isla/estudio/ver.py` (`c` C de una función, `x` llamadores, `s` cadenas, `r` rango, `g` grep en el C,
  `d` desensamblado con capstone `~/ghidra/venv/bin/python`, `w` palabras del DOL). Ej.: `ver.py -m mr001 c 80355430`.

## 1. Memoria del DOL
| Qué | Rango | Evidencia |
|---|---|---|
| `.text` | 0x80004000–0x80006720 (init) · **0x800070e0–0x801dd000** | cabecera DOL |
| `.data`/`.rodata` | 0x80006720–0x800070e0 · 0x801dd000–0x80231940 | cabecera DOL |
| `.sdata` / `.sdata2` | 0x802f5440–0x802f5d40 (r13 = **0x802fd440**) · 0x802f6900–0x802f87e0 (r2 = **0x802fe900**) | `__init_registers` 0x80004210 |
| **`.bss`** | **0x80231980 – 0x802f8808** (0xc6e88; incluye `.sbss`) | cabecera DOL. **Todo el estado que sobrevive a los cambios de escena vive aquí** (§5) |
| Código del juego + nw4r | 0x80004000 – ~0x80135000 | [Firma] el SDK empieza en 0x80135220 |
| RVL SDK | ~0x80135000 – 0x801c6000 (os 0x80135, exi 0x80143, si 0x80145, vi 0x80147, mtx 0x8014b, gx 0x8014d–0x80155, dvd 0x80155, ai/ax/dsp 0x8015e–0x8016a, nand 0x8016a, sc 0x8016e, arc 0x80174, ipc 0x80175, fs 0x80177, wpad 0x8017b, wud 0x8018b, kpad 0x80193, usb 0x80197, bte …0x801c6) | [Firma] rangos de los aciertos por biblioteca |
| Runtime / MSL | 0x801c7000 – 0x801d8000 | [Firma] |
| REL | 115 en `/rel/*.rel` (versión 3); importan **solo del DOL (módulo 0) y de sí mismos** | `rel.js` de wiiparty-web-viejo |

## 2. SDK (resumen; detalle completo en los anexos A–D)
| Función | Dirección | Marca | Evidencia |
|---|---|---|---|
| `OSLink(module, bss)` | **0x8013ce00** | [Leído] | `li r5,0; b 0x8013cb10` (Link interno con `fixed = 0`); la llama el cargador del juego 0x8002b430 |
| `Link` interno | 0x8013cb10 | [Leído] | destino de OSLink |
| `OSUnlink(module)` | **0x8013d050** | [Leído] | lo llama 0x8002b5f0 después del epilog; cadenas «OSLink/OSUnlink: unknown relocation type» 0x80213308/30 |
| `OSGetCurrentThread` | 0x8013f790 | [Leído] | `lis r3,0x8000; lwz r3,0xe4(r3)` |
| `OSYieldThread` / `OSSelectThread` | 0x8013fd20 / 0x8013fad0 | [Firma] + recomp | |
| `OSGetTick` | 0x80140b60 | [Leído] | `mftb` (8 bytes) |
| `__OSGetSystemTime` | 0x80140b70 | [Firma] | |
| `OSInitMessageQueue / OSSendMessage / OSReceiveMessage / OSJamMessage` | 0x8013d250 / 0x8013d2b0 / 0x8013d380 / 0x8013d460 | [Firma] | |
| `OSInitMutex / OSLockMutex / OSUnlockMutex / OSTryLockMutex` | 0x8013dcd0 / 0x8013dd10 / 0x8013ddf0 / 0x8013df30 | [Firma] | |
| `OSSaveContext / OSLoadContext / OSSwitchFiber` | 0x80138290 / 0x80138310 / 0x80138400 | [Firma] + recomp | recomp los reemplaza (son de hardware) |
| `OSInit` | 0x80135e00 | recomp | lo llama `__start` 0x80004050 |
| `OSRestoreInterrupts` | 0x8013c070 | [Firma] | |
| `DVDFastOpen / DVDReadAsyncPrio / DVDReadPrio / DVDGetCommandBlockStatus` | 0x80155db0 / 0x80155e50 / 0x80155f40 / 0x8015a2b0 | [Firma] | |
| `DVDConvertPathToEntrynum` | 0x80155aa0 | [Leído] | `< 0` si no existe; el cargador de REL prueba así la versión comprimida |
| `VIWaitForRetrace / VISetNextFrameBuffer` | 0x80147860 / 0x80148940 | [Firma] + recomp | |
| `GXDrawDone / GXCallDisplayList / GXInitFifoBase` | 0x8014fe50 / 0x801549d0 / 0x8014dd40 | [Firma] + recomp | |
| `WPADInit / WPADProbe / WPADControlMotor` | 0x8017b5a0 / 0x8017c9e0 / 0x8017cf80 | [Firma] + recomp | |
| `KPADReadEx(chan, KPADStatus*, n, s32 *res)` / `KPADInit` | **0x801934d0** / 0x80193cf0 | [Leído] / recomp | 4 argumentos; KPADStatus 0xF0 B (anexo D) |
| `WPADRead(chan, WPADStatus*)` | **0x8017d370** | [Leído] | copia 0x2a B del búfer doble del canal (anexo D) |
| `OSGetTime` / `OSSleepThread` / `OSWakeupThread` / `OSCreateThread` / `OSResumeThread` | 0x80140b40 / 0x80140820 / 0x80140910 / 0x8013fd60 / 0x801403f0 | [Leído] | anexo A |
| `OSSetAlarm` | 0x80136ae0 | [Leído] | anexo A |
| `GXInit` / `GXCopyDisp` | 0x8014ce10 / 0x801510b0 | [Leído] | anexo C |
| `CXUncompressLZ` | 0x80169f30 | [Leído] | archivos `.lz` (anexo B) |
| `SoundStartable::StartSound` | 0x80110f20 | [Leído] | gancho de sonido (anexo D) |
| `ARCFastOpen` | 0x801747c0 | [Firma] | |
| `memcpy / memset` | 0x800043c4 / 0x80004714 | [Leído] | |
| `operator new / delete` | 0x801c79a4 / 0x801c7a8c | [Leído] | |
Lista completa por firma (sin revisar a mano): `~/WiiPartyRE/ghidra/out/isla-re/nombres.tsv` (900 nombres).

## 3. Bucle principal [Leído: `main` 0x800070e0]
```
main: 0x8003f340(); 0x80065cf0(); new(0x328)→0x80049500 (montones); 0x8006b780(0); new(0x14)→0x8006b990; 0x80075880();
      SetFrameDivisor(1) 0x80072020; 0x80028d40() (tabla de cadenas /rel/wp.str + montones de REL);
      SceneStack_Replace("menu"); SceneStack_Push("loading"); si !(0x8006b720() bit 28) SceneStack_Push("boot");
      bucle: 0x8006b820(…); si 0x80030560()==0 { 0x80066450 (mandos); 0x8003d600; 0x8003e070;
               si 0x8003e010()==0 { SceneStack_Update 0x80028d90; 0x80069ee0(1) (tareas/hilos del juego); 0x8006e300; 0x800758d0 }
               0x80016ea0 }  y luego 0x80071dd0/0x80071de0; 0x8003f470; si 0x8003e040()==0 0x8004b350 (dibujo); 0x800759e0; 0x8003e090; 0x8003f540 }
```
Detalle por cuadro (KPAD, GX, VI, doble búfer, fin de cuadro): anexo C §3. `SetFrameDivisor(d)`: 1 → 60 cuadros/s, 2 → 30.

## 4. Pila de escenas y carga de REL [Leído]
- Pila = `std::deque<string>` en **0x802424d0** (`+4` tamaño; bloques de 0x55 cadenas de 12 bytes). Escena cargada actual:
  **`*0x802f5d9c`** = `{ +0 objeto REL, +4 nombre (string 12 B), +0x10 siguiente }`; lista de escenas `*0x802f5d98`;
  `*0x802f5da0` (u8) = «recargar aunque el nombre sea el mismo».
- `SceneStack_Replace(nombre)` **0x80029190** (saca el tope si hay y empuja) · `SceneStack_Push(nombre)` **0x80029270** ·
  `SceneStack_Pop(n)` **0x80029330** · `SceneStack_Restart()` 0x800293c0 (pone `*0x802f5da0 = 1`).
- `SceneStack_Update()` **0x80028d90**, una vez por cuadro desde `main`: si el tope cambió, **descarga la escena actual**
  (epilog + OSUnlink + libera módulo y bss, `0x800368a0`, `0x8001aaa0`) y en el cuadro siguiente **carga la nueva**:
  ruta `"/rel/" + nombre + ".rel"` (0x802f5518 + 0x802f5520), objeto REL 0x14 B con 0x8002b660, `Rel_LinkAndProlog`
  0x8002b580, y 0x8006b820. **Solo hay un REL cargado a la vez**: el tablero (`mr001`) se descarga durante el minijuego.
- `Rel_Load(obj)` **0x8002b430**: `Rel_ReadFile(obj, ruta, montón)` 0x8002b2a0 primero con el montón `*0x802f5db0` y si
  falla con `*0x802f5db4` (montones 0 y 1 de 0x80049120, fijados por 0x8002b550 desde 0x80028d40). Si
  `DVDConvertPathToEntrynum(ruta) < 0` prueba `ruta + sufijo` (0x802f5530) `.lz` (0x802f5530) y descomprime con `CXUncompressLZ` 0x80169f30 (alloc 0x80169d90 = `MEMAllocFromAllocator`);
  si no, lee el archivo entero con 0x80037350 (capa de archivos del juego: anexo B §2). **bss** = `header+0x20` redondeado a 32, del montón 0 o 1 (0x80169d90);
  luego `OSLink(module, bss)`. Guarda módulo en `obj+0xc` y bss en `obj+0x10`.
- `Rel_LinkAndProlog(obj)` 0x8002b580: si no está cargado, `Rel_Load` y llama `header+0x34` (**prolog**).
  `Rel_EpilogUnlink(obj)` 0x8002b5f0: `header+0x38` (**epilog**), `OSUnlink`, libera módulo y bss (0x80048e10).
- Prolog de un REL (ej. `mr001@0x802f8aa0`): corre los constructores estáticos (tabla terminada en 0) y crea la escena
  (`new(0x1d0)`, tarea con hilo propio de prioridad 0x8000, pila 0x20000) y `SetFrameDivisor(1)`.
- Tabla de cadenas de los REL: `/rel/wp.str` (0x80208ff8).

## 5. Estado de la partida que sobrevive al cambio de escena (DOL `.bss`) [Leído]
**Jugadores**: arreglo de **8 × 0x30 bytes en 0x80231980** (el primer objeto de `.bss`; Isla usa los 4 primeros).
| Campo | Desp. | Tipo | Accesores (DOL) |
|---|---|---|---|
| canal del mando | +0x00 | s32 | `Player_PadIndex` 0x8000fc20 |
| equipo / grupo (< 0 = no juega este minijuego) | +0x04 | s32 | get 0x8000fc80 · set 0x8000fca0 |
| **nivel de la CPU** | **+0x08** | s32 | `Player_CpuSkill` 0x8000fcc0 · set 0x8000fce0 |
| **es CPU** (0 = humano, 1 = consola) | **+0x0c** | u8 | `Player_IsCpu` 0x8000fc40 · **set 0x8000fc60** |
| id del Mii / usuario (llave del registro en el guardado: 0x8000e9a0) | +0x10 | s32 | get 0x80010060 (mr001 lo usa 67 veces) |
| ? | +0x1c | s32 | set 0x8000ff70 |
| 4 bytes (color/marca) | +0x20..0x23 | u8[4] | set 0x8000ff90 |
| resultado/puntaje del minijuego | +0x24 | s32 | get 0x8000fd00 · borra 0x8000fef0 · `Result_SetScore` 0x8000fd20 |
| ganó / rango | +0x28 | s32 | get 0x8000ff10 · `Result_SetWin` 0x8000ff30 |
- Pila de configuraciones de jugadores (para modos que cambian asientos): vector en **0x80231d5c** (`+4` cantidad) de
  0x60 B; push 0x80010100, pop 0x800104d0 (copia canal, equipo y nivel de los 8).
- Vector en 0x80231b0c (+4 cantidad), arreglo de 0xc B por jugador en 0x80231c24 (0x8000a930 devuelve `&[i]`).
- **Imagen del guardado** `wiiparty.bin`: **0x80231d68**, 0x10640 bytes (suma de palabras en `+0x1063c`, 0x8000e760);
  se escribe a NAND (0x14000 B, vía `/tmp/wiiparty.bin`) desde el marco común de los REL (mr001@0x8035f190). Dentro:
  `+0x04` **modo** (0x80231d6c; 0 = Isla Aventura; get 0x80007530, set 0x80007520), `+0x08` 0x80231d70,
  `+0x0c` **cantidad de jugadores** (s8 0x80231d74), `+0x0d/+0x0e/+0x0f/+0x10` (0x80231d75…78),
  **minijuego actual** 0x80235d8c (get 0x80007730, set 0x80007720), **tipo del minijuego** 0x80235d90 (0 = 4 jugadores,
  1 = 2 c/ 2, 2 = 1 c/ 3, 3 = 1 c/ 1; get 0x80007750, set 0x80007740), historial de recién jugados por tipo en
  `+0xe908…` (0x8000a020), veces jugado por minijuego 0x802408c0[fila de la tabla] (0x8000a3c0), contador 0x80240924
  (0x8000a410/0x8000a430), humanos 0x8024238c (0x8000dd70 los cuenta con `+0x0c`).
- Banderas globales **`*0x802f5d4c`** (u32): bit 0 = escena lista para seguir (el menú/tablero esperan con `Thread_WaitFrame`),
  0x10/0x20 = salir/volver a empezar desde la pausa, 0x40 = fase final de Isla (5/6 → 0/1 al pedir minijuego),
  0x100 = viene del tablero a un minijuego (mr001 lo pone antes de empujar `inst`), 0x400, 0x2000, 0x8000000.
- **Pendiente**: dónde queda la posición de cada ficha, el turno y la ronda mientras `mr001` está descargado (no está en la
  memoria del REL). Candidatos: dentro de la imagen del guardado (0x802421e0…0x80242210: arreglos de 7 B por jugador,
  accesores 0x8000c640/c660/c6a0/c6c0/db50…dc30) o un objeto del montón persistente. Se confirma con un volcado de
  Dolphin antes/después de un minijuego (pedido a isla-dolphin).

## 6. Flujo de Isla Aventura [Leído salvo que diga otra cosa]
1. Arranque: pila `menu, loading, boot` → `boot` → `loading` → `menu` (REL `menu`).
2. El menú fija jugadores (`+0x0c` CPU por asiento: interruptores mn 0x80378640… = `IsCpu = !IsCpu`), modo 0 y empuja
   `mr001` (detalle del menú de reglas: tanda 3).
3. **Tablero `mr001`** (módulo 4). Secuencia de minijuego `mr001@0x80355430`:
   - Elegir: `mr001@0x80353cd0(this, tipo, …, forzado)` → candidatos del tipo con `0x80007a90` (tabla del DOL
     0x801dd0e0, 88 filas de 32 B; excluye los de solo-modo-5 0x80208078 y solo-modo-7 0x80208098) → filtro por historial
     `mr001@0x80354320` (en la fase final, uno por subcategoría 0x41/0x42/0x43) → **`Rand_U32() % n`** (0x8006b3f0, el
     generador global del juego, semilla `*0x802f5e78`). Resultado en `this+0x300`; la ruleta (`mr001@0x803596a0`,
     `vt+0x348`) devuelve el elegido a `this+0x300` (= `param_1[0xc0]`), tipo en `this+0x2fc`.
   - Si es duelo (tipo 3) y todos los participantes son CPU, ofrece saltarlo (`mg_skip00`): gana uno con `Rand_Mod_b(2)`.
   - Si no: `0x8000a020(mg, tipo, 1)` (historial), cuenta, `*0x802f5d4c |= 0x100`, `SetCurrentMg(mg)` 0x80007720,
     `SetMgType(tipo)` 0x80007740 y **`SceneStack_Push("inst")`** (pantalla de instrucciones; ella carga `mgNNN`).
4. **`inst`** (instrucciones; tarea `inst@0x80304330`, estados en `this+0x1cc`): en el estado 1, `inst@0x80304590`
   pone el **nivel de cada CPU = `0x800075f0() × 20`** (= `*0x802f5d50` × 0x14, salvo modo 0x16) y lo recorta a 0–99
   (`Player_SetCpuSkill`), y hace **`SceneStack_Push(sprintf("mg%03d", Game_GetCurMg()))`** (`"mg%03d"` en inst@0x803728a8).
   Pila durante el minijuego: `… mr001, inst, mgNNN` (solo `mgNNN` cargado). Al volver, `inst` (estado 2/3) hace
   `SceneStack_Pop(1)`, `Players_Pop` y limpia 0x8000a7f0/0x8000a820; `inst@0x802f8d50` saca 1 (o 2 si salieron desde la
   pausa, bit 0x20). Luego se recarga `mr001`. Nombre de archivo del minijuego para textos: `"MG%03d"` (0x80007e30).

## 7. Para el en línea [Leído]
- **La CPU toma el asiento**: el original ya lo hace. Pausa → «Juego automático» (`pause003`, `at_play000`): el jugador pasa a
  «Consola» con un nivel (`at_play010…014` Novato…Maestro). Si se corta el control, la pausa ofrece el juego automático
  (`at_play016`; `mr001@0x80398f80` pone `IsCpu = 1` con 0x8000fc60). Regla del original: **«Un jugador no puede pasar a
  ser controlado por la consola durante su turno»** (`at_play017`).
- Para el sitio: escribir **`*(u8*)(0x8023198c + 0x30·i) = 1`** (y el nivel en `0x80231988 + 0x30·i`) en un cuadro
  acordado, fuera del turno de ese jugador, como lo haría la pausa del juego. **El nivel** (`+0x08`, 0–99) lo reescribe
  `inst` antes de cada minijuego como **`*0x802f5d50 × 20`** (nivel global de la CPU 0–4 = Novato…Maestro; set 0x800075e0,
  `0x800075f0` lo devuelve, o 0 si todos son humanos según la tabla de modos 0x801ddbe0 col. 6): basta con `IsCpu = 1`.
- Punto seguro para pausar: el propio menú de pausa del tablero (texto «no podrás retomar el juego desde este punto»:
  no hay guardado a mitad de partida). Entre turnos del tablero el juego espera con `Thread_WaitFrame`; el punto exacto
  (fin de turno) va en la tanda 3.

---
# Anexos (tanda 2, 22-12 14:20; subagentes de isla-re, verificados al azar)
Tablas crudas de nombres: `pipeline/isla/estudio/mapa.tsv` (891 funciones con evidencia).

## Anexo A · OS: hilos, contexto, mensajes, mutex, alarmas, tiempo, interrupciones, OSLink, caché y arenas
Fuente: `main.dol` (SDK «RVL_SDK - OS release build: Dec 11 2009 15:58:32 (0x4302_145)», cadena 0x802119b8 usada por OSInit).
Método: C de Ghidra (`ver.py c/x/g/r`) + desensamblado propio del DOL (capstone, con `.long` para lo que no decodifica) +
barridos del DOL buscando `bl/b` a una dirección, accesos SDA (`r13`) y accesos `0x30c8/0x30cc/0x30d0`.
Marcas: **[Firma]** nombre de dsy/recomp que además calza; **[Cadena]**; **[Leído]** leí C/asm y calza con el SDK;
**[Inferido]** débil. Ghidra **no** creó función en varias rutinas a las que solo se llega por puntero (vectores,
OSExitThread, manejador del decrementer); van aquí con su dirección real y la marca «sin función en Ghidra».

Orden de los .o en el DOL (calza con os.a): OS 0x80135e00 · OSAlarm 0x80136820 · OSAlloc 0x801370f0 · OSArena 0x80137320 ·
OSAudioSystem 0x80137460 · OSCache 0x80137920 · OSContext 0x80137fb0 · OSError 0x80138880 · OSExec 0x80138fc0 ·
OSFatal 0x8013a710 · OSFont 0x8013b340 · OSInterrupt 0x8013c030 · OSLink 0x8013c800 · OSMessage 0x8013d250 ·
OSMemory 0x8013d530 · OSMutex 0x8013dcd0 · OSReboot 0x8013dff0 · OSReset 0x8013e080 · OSRtc 0x8013e9b0 ·
OSSync 0x8013f460 · OSThread 0x8013f4e0 · OSTime 0x80140b40 · OSUtf 0x80140f70 · OSIpc 0x801411c0 · OSStateTM 0x80141200 …

---

### 1. Hilos (OSThread.c)

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| DefaultSwitchThreadCallback | 0x8013f4e0 | `static void (OSThread* from, OSThread* to)` (vacía) | [Leído] | `blr`; es el valor inicial de SwitchThreadCallback (0x802f5860 = 0x8013f4e0) |
| __OSThreadInit | 0x8013f4f0 | `void __OSThreadInit(void)` | [Leído] | Llamada por OSInit; arma DefaultThread 0x8028d458 (state=2, attr=1, prio=base=16, val=-1), `*0x800000d8=&DefaultThread`, `*0x800000e4=&DefaultThread`, cola activa `*0x800000dc/e0`, stackBase=0x80308808, stackEnd=0x802f8808 con 0xDEADBABE, limpia RunQueue[32], OSClearContext(IdleContext 0x8028d870), Reschedule=0 |
| OSInitThreadQueue | 0x8013f780 | `void OSInitThreadQueue(OSThreadQueue*)` | [Leído] | head=tail=0; la usan OSInitMessageQueue (×2) y OSInitMutex (16 llamadores) |
| OSGetCurrentThread | 0x8013f790 | `OSThread* OSGetCurrentThread(void)` | [Leído] | `return *(0x800000e4)` |
| OSDisableScheduler | 0x8013f7a0 | `s32 OSDisableScheduler(void)` | [Leído] | `Reschedule++` (0x802f61a0) con interrupciones cortadas, devuelve valor previo; lo usan __OSDispatchInterrupt, el callback del decrementer, OSFatal, OSReset |
| OSEnableScheduler | 0x8013f7e0 | `s32 OSEnableScheduler(void)` | [Leído] | `Reschedule--` |
| UnsetRun | 0x8013f820 | `static void UnsetRun(OSThread*)` | [Firma] | saca de su RunQueue[prio]; si queda vacía borra bit `1<<(31-prio)` de RunQueueBits |
| __OSGetEffectivePriority | 0x8013f890 | `static s32 (OSThread*)` | [Leído] | min(base 0x2d4, prioridad de la cabeza de la cola de cada mutex que posee: lista 0x2f4, `mutex->link.next` +0x10) |
| SetEffectivePriority | 0x8013f8d0 | `static OSThread* (OSThread*, s32 prio)` | [Leído] | según state 1/4/2 reencola; si WAITING y bloqueado en mutex devuelve `thread->mutex->thread` |
| __OSPromoteThread | 0x8013fa80 | `void __OSPromoteThread(OSThread*, s32)` | [Firma] | bucle sobre SetEffectivePriority (herencia de prioridad) |
| SelectThread (nombre recomp «OSSelectThread») | 0x8013fad0 | `static OSThread* SelectThread(BOOL yield)` | [Leído] | si Reschedule>0 → 0; si OSGetCurrentContext()!=current thread → 0; reencola el actual si RUNNING; OSSaveContext; idle loop; toma `RunQueue[cntlzw(RunQueueBits)]`, state=2, SwitchThreadCallback, `*0x800000e4=t`, OSSetCurrentContext, **OSLoadContext** |
| __OSReschedule | 0x8013fd00 | `void __OSReschedule(void)` | [Leído] | `if (RunQueueHint 0x802f61a4) SelectThread(0)`; llamado por __OSDispatchInterrupt y por el callback del decrementer (0x80136f00) |
| OSYieldThread | 0x8013fd20 | `void OSYieldThread(void)` | [Firma] | DisableInterrupts; SelectThread(1); Restore |
| OSCreateThread | 0x8013fd60 | `BOOL OSCreateThread(OSThread*, void*(*)(void*), void* param, void* stack, u32 stackSize, OSPriority prio, u16 attr)` | [Leído] | prio 0..31 si no → FALSE; state=READY(1), suspend=1, OSInitContext(t, func, (stack&~7)-8), LR(+0x84)=0x8013ffd0 (OSExitThread), gpr3=param, stackEnd=stack-size con 0xDEADBABE, encola en lista activa 0x800000dc/e0. Llamadores: 0x80030480, 0x800361c0, 0x80079740, 0x801113b0, 0x80115ff0, 0x80142ec0 |
| OSExitThread | 0x8013ffd0 | `void OSExitThread(void* val)` | [Leído] (sin función en Ghidra) | OSClearContext(cur); si DETACH saca de lista activa y state=0, si no state=8 (MORIBUND) y val→0x2d8; __OSUnlockAllMutex; OSWakeupThread(&queueJoin); RunQueueHint=1; SelectThread(0). Único uso: LR inicial puesto por OSCreateThread |
| OSCancelThread | 0x801400c0 | `void OSCancelThread(OSThread*)` | [Leído] | cancela alarmas de OSSleepTicks del hilo (0x80137040), saca de colas, OSClearContext, MORIBUND/EXITED, __OSUnlockAllMutex, OSWakeupThread(queueJoin), SelectThread si hint. Llamadores: 0x8006b8a0, 0x80035330, __OSShutdownDevices |
| OSJoinThread | 0x801402a0 | `BOOL OSJoinThread(OSThread*, void** val)` | [Leído] | si no DETACH y no MORIBUND y queueJoin vacía → OSSleepThread(&queueJoin); si MORIBUND devuelve val (0x2d8), saca de activa, state=0 |
| OSResumeThread | 0x801403f0 | `s32 OSResumeThread(OSThread*)` | [Leído] | `suspend--`; al llegar a 0: READY→encola en RunQueue (hint=1), WAITING→reordena en su cola y propaga prioridad; SelectThread si hint. Devuelve suspend previo |
| OSSuspendThread | 0x80140690 | `s32 OSSuspendThread(OSThread*)` | [Leído] | `suspend++`; si era 0: RUNNING→READY+hint, READY→UnsetRun, WAITING→prio 32 en su cola; SelectThread si hint |
| OSSleepThread | 0x80140820 | `void OSSleepThread(OSThreadQueue*)` | [Leído] | cur: state=4 (WAITING), queue=q, inserta por prioridad, hint=1, **SelectThread(0)** |
| OSWakeupThread | 0x80140910 | `void OSWakeupThread(OSThreadQueue*)` | [Leído] | vacía la cola: cada hilo state=1; si suspend<=0 → RunQueue[prio] + bit + hint; luego SelectThread(0) si hint |
| SleepAlarmHandler | 0x80140a10 | `static void (OSAlarm*, OSContext*)` | [Leído] | `t=OSGetAlarmUserData(alarm)`; si t sigue activo → OSResumeThread(t) |
| OSSleepTicks | 0x80140a90 | `void OSSleepTicks(OSTime ticks)` | [Leído] | alarma en pila: OSCreateAlarm, tag=-1/userData=cur (0x80137030), OSSetAlarm(ticks, 0x80140a10), **OSSuspendThread(cur)**, OSCancelAlarm. Llamadores del juego: 0x80035358, 0x800356fc, 0x8006b874 |
| OSDetachThread | no encontrada | — | — | ningún código en 0x8013f4e0–0x80140b40 pone attr DETACH salvo OSCreateThread; barrido de `sth/stw …,0x2ca/0x2c8` fuera del OS: nada |
| OSSetThreadPriority / OSGetThreadPriority | no encontradas | — | — | ningún otro escritor de `base` (0x2d4) fuera de OSCreateThread (barrido de `stw rX,0x2d4(rY)`) |
| OSIsThreadTerminated / OSIsThreadSuspended | no encontradas | — | — | no hay función que solo lea state/suspend en el rango; descartadas por el enlazador |
| OSSetSwitchThreadCallback | no encontrada | — | — | barrido SDA: 0x802f5860 solo se **lee** (0x8013f594, 0x8013fbec, 0x8013fcbc); nunca se escribe |

#### Estructura OSThread (tamaño 0x318; DefaultThread 0x8028d458 → RunQueue empieza justo en +0x318 = 0x8028d770)

| Campo | Desplazamiento | Tipo | Evidencia |
|---|---|---|---|
| context | 0x000–0x2c7 | OSContext | OSSetCurrentContext(thread)/OSLoadContext(thread) usan el hilo como contexto |
| state | 0x2c8 | u16 (0 nada/EXITED, 1 READY, 2 RUNNING, 4 WAITING, 8 MORIBUND) | __OSThreadInit `=2`; SelectThread compara `==2`, pone 1/2; OSSleepThread `=4`; OSExitThread `=8` |
| attr | 0x2ca | u16 (bit0 DETACH) | OSCreateThread `attr&1`; OSExitThread/OSCancelThread prueban bit0 |
| suspend | 0x2cc | s32 | OSCreateThread `=1`; OSResume `--`; OSSuspend `++` |
| priority (efectiva) | 0x2d0 | s32 | índice de RunQueue y del bit `1<<(31-prio)` |
| base | 0x2d4 | s32 | OSCreateThread `=prio`; __OSGetEffectivePriority |
| val | 0x2d8 | void* | `=-1` al crear; OSExitThread guarda; OSJoinThread devuelve |
| queue | 0x2dc | OSThreadQueue* | RunQueue[prio] o cola de espera |
| link.next / link.prev | 0x2e0 / 0x2e4 | OSThread* | UnsetRun, OSSleepThread |
| queueJoin (head/tail) | 0x2e8 / 0x2ec | OSThreadQueue | OSExitThread `OSWakeupThread(t+0x2e8)`; OSJoinThread |
| mutex | 0x2f0 | OSMutex* (mutex en que espera) | OSLockMutex `cur->mutex=m` antes de dormir |
| queueMutex (head/tail) | 0x2f4 / 0x2f8 | OSMutexQueue (mutex poseídos) | OSLockMutex/OSUnlockMutex/__OSUnlockAllMutex |
| linkActive.next / prev | 0x2fc / 0x300 | OSThread* | lista activa 0x800000dc/e0 |
| stackBase | 0x304 | u8* | OSCreateThread `=stack`; DefaultThread 0x80308808 |
| stackEnd | 0x308 | u32* | `=stack-size`, `*stackEnd=0xDEADBABE`; DefaultThread 0x802f8808 |
| error | 0x30c | s32 | `=0` en OSCreateThread |
| specific[2] | 0x310 / 0x314 | void* | `=0` en OSCreateThread |

#### Globales del planificador

| Global | Dirección | Evidencia |
|---|---|---|
| contexto actual (físico) | 0x800000c0 | OSSetCurrentContext: `*0x800000c0 = ctx & 0x3fffffff`; los vectores hacen `lwz r4,0xc0(0)` |
| OSCurrentContext (virtual) | 0x800000d4 | OSSetCurrentContext / OSGetCurrentContext 0x80138280; vector `lwz r4,0xd4(0)` |
| __OSFPUContext (dueño de la FPU) | 0x800000d8 | OSSetCurrentContext pone MSR.FP en srr1 si ctx==*0xd8; OSSwitchFPUContext 0x801387b0 lo actualiza |
| cola de hilos activos head / tail | 0x800000dc / 0x800000e0 | OSCreateThread/OSExitThread/OSJoinThread; enlace por 0x2fc/0x300 |
| hilo actual | 0x800000e4 | OSGetCurrentThread; SelectThread lo escribe (0 durante el idle) |
| RunQueue[32] (head,tail) | 0x8028d770 (0x100 B) | `&DAT_8028d770 + prio*2` en todas las rutinas |
| IdleContext | 0x8028d870 | SelectThread en idle: OSSetCurrentContext(0x8028d870) |
| DefaultThread (hilo main) | 0x8028d458 | __OSThreadInit |
| Reschedule (contador de OSDisableScheduler) | 0x802f61a0 (r13-0x72a0) | SelectThread `if (Reschedule<1)` |
| RunQueueHint | 0x802f61a4 (r13-0x729c) | __OSReschedule lo prueba |
| RunQueueBits | 0x802f61a8 (r13-0x7298) | `cntlzw` en SelectThread |
| SwitchThreadCallback | 0x802f5860 (r13-0x7be0) | `= 0x8013f4e0` (vacío), nunca se cambia |

---

### 2. Contexto y excepciones

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| __OSLoadFPUContext | 0x80137fb0 | `void (u32, OSContext*)` | [Firma] | lfd/psq_l de FPRs |
| __OSSaveFPUContext | 0x801380e0 | `void (u32, u32, OSContext*)` | [Firma] | |
| OSSaveFPUContext | 0x80138210 | `void OSSaveFPUContext(OSContext*)` | [Leído] | `b __OSSaveFPUContext` |
| OSSetCurrentContext | 0x80138220 | `void OSSetCurrentContext(OSContext*)` | [Firma][Leído] | escribe 0x800000c0 (físico) y 0x800000d4; srr1 |= 0x2000 (FP) si es dueño de FPU, si no lo borra |
| OSGetCurrentContext | 0x80138280 | `OSContext* OSGetCurrentContext(void)` | [Leído] | `return *0x800000d4` |
| OSSaveContext | 0x80138290 | `u32 OSSaveContext(OSContext*)` | [Firma][Leído] | `stmw r13`, GQR1-7, CR, LR→0x84 **y srr0 0x198**, MSR→srr1, CTR, XER, r1, r2, gpr3=1; devuelve 0 (estilo setjmp: al reanudar «devuelve» 1). **No guarda FPRs** |
| OSLoadContext | 0x80138310 | `void OSLoadContext(OSContext*)` | [Firma][Leído] | si srr0 ∈ [0x8013c030,0x8013c03c) lo rebobina a OSDisableInterrupts; r0-r2; si state&2 (guardado por excepción) `lmw r5,0x14` y limpia el bit, si no `lmw r13,0x34`; GQRs, CR, LR, CTR, XER; `mtmsr` sin EE/RI; srr0/srr1; r4=gpr4, r3=gpr3; **`rfi`** |
| OSGetStackPointer | 0x801383f0 | `u32 OSGetStackPointer(void)` | [Leído] | `mr r3,r1` |
| OSSwitchFiber | 0x80138400 | `void OSSwitchFiber(u32 pc, u32 newsp)` | [Firma] | guarda r1 en newsp-8 y salta; lo usa OSFatal |
| OSSwitchFiberEx | 0x80138430 | `void OSSwitchFiberEx(u32,u32,u32,u32,u32 pc,u32 sp)` | [Firma] | |
| OSClearContext | 0x80138460 | `void OSClearContext(OSContext*)` | [Firma][Leído] | mode/state(0x1a0/0x1a2)=0; si era *0x800000d8 lo pone a 0 |
| OSInitContext | 0x80138490 | `void OSInitContext(OSContext*, u32 pc, u32 sp)` | [Leído] | srr0=pc, r1=sp, srr1=0x9032, r2=0x802fe900, r13=0x802fd440, resto 0, luego OSClearContext |
| OSDumpContext | 0x80138550 | `void OSDumpContext(OSContext*)` | [Cadena] | «r%2d = 0x%08x …», «GQRs», «FPRs», «PSFs» |
| OSSwitchFPUContext | 0x801387b0 | manejador asm de excepción 7 (FP unavailable) | [Leído] (sin función en Ghidra) | pone MSR.FP, guarda FPU del dueño anterior (0x800000d8) y carga la del contexto, `*0x800000d8=ctx`, `rfi` |
| __OSContextInit | 0x80138840 | `void __OSContextInit(void)` | [Leído] | `__OSSetExceptionHandler(7, 0x801387b0)`; `*0x800000d8=0` |
| __OSExceptionInit | 0x80136360 | `void __OSExceptionInit(void)` | [Leído] | copia el stub de 0x24 B 0x80136580→0x80000060 si vacío; copia la plantilla de vector 0x801365f0 (0x98 B) a los 15 vectores (tabla 0x80211d88: 0x100,0x200,0x300,0x400,0x500,0x600,0x700,0x800,0x900,0xc00,0xd00,0xf00,0x1300,0x1400,0x1700) parcheando `li r3,N` (0x80136658); OSExceptionTable=0x80003000 con 15× 0x80136690; DCFlushRangeNoSync+ICInvalidateRange |
| plantilla de vector __OSExceptionVector | 0x801365f0–0x80136688 | asm | [Leído] | guarda r3-r5,CR,LR,CTR,XER,SRR0,SRR1 en `*0xc0` (físico), state|=2, srr1=MSR|IR|DR, r3=N, r4=`*0xd4`, salta por `rfi` a `OSExceptionTable[N]` (si MSR.RI=0 va a 0x80136690) |
| OSDefaultExceptionHandler | 0x80136690 | asm | [Leído] | guarda r0-r2,r6-r31,GQRs, DSISR/DAR → `b __OSUnhandledException` |
| __OSSetExceptionHandler | 0x801365c0 | `__OSExceptionHandler __OSSetExceptionHandler(u8 exc, handler)` | [Leído] | `old=tbl[exc&0xff]; tbl[..]=h` (tabla en `*0x802f6104`=0x80003000) |
| __OSGetExceptionHandler | 0x801365e0 | `__OSExceptionHandler __OSGetExceptionHandler(u8)` | [Leído] | |
| __OSUnhandledException | 0x80138cc0 | `void (u8 exc, OSContext*, u32 dsisr, u32 dar)` | [Cadena] (sin función en Ghidra) | «Unhandled Exception %d», «Non-recoverable Exception %d», «Program exception…» |
| OSSetErrorHandler | 0x80138a30 | `OSErrorHandler OSSetErrorHandler(OSError, OSErrorHandler)` | [Leído] | tabla __OSErrorTable 0x8028d0b0; caso 0x10 (FPE) toca MSR FE0/FE1 y FPSCR de todos los hilos |
| decrementer handler (DecrementerExceptionHandler) | 0x80136f30 | asm, excepción 8 | [Leído] (sin función en Ghidra) | guarda r0-r2,r6-r31,GQR → `b 0x80136d00`; instalado por OSInitAlarm |
| DecrementerExceptionCallback | 0x80136d00 | `static void (__OSException, OSContext*)` | [Leído] (sin función en Ghidra) | ver §4 |

#### OSContext (0x2c8)
| Campo | Desplazamiento | Tipo | Evidencia |
|---|---|---|---|
| gpr[32] | 0x000 | u32 | OSSaveContext `stmw r13,0x34`; r1 en +4, r2 en +8, r3 en +0xc |
| cr / lr / ctr / xer | 0x080 / 0x084 / 0x088 / 0x08c | u32 | OSLoadContext |
| fpr[32] | 0x090 | f64 | OSCreateThread los llena con -1 (NaN) si hay manejador FPE |
| fpscr_pad / fpscr | 0x190 / 0x194 | u32 | |
| srr0 / srr1 | 0x198 / 0x19c | u32 | OSInitContext srr1=0x9032 |
| mode / state | 0x1a0 / 0x1a2 | u16 (state bit0 FPU guardada, bit1 guardado por excepción) | OSLoadContext/OSSwitchFPUContext |
| gqr[8] | 0x1a4 | u32 | GQR1-7 en 0x1a8-0x1c0 |
| psf_pad / psf[32] | 0x1c4 / 0x1c8 | f64 | |

---

### 3. Mensajes, mutex, condiciones, semáforos

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| OSInitMessageQueue | 0x8013d250 | `void OSInitMessageQueue(OSMessageQueue*, OSMessage* buf, s32 count)` | [Firma][Leído] | 2× OSInitThreadQueue (+0, +8), msgArray +0x10, msgCount +0x14, first +0x18, used +0x1c |
| OSSendMessage | 0x8013d2b0 | `BOOL OSSendMessage(OSMessageQueue*, OSMessage, s32 flags)` | [Firma][Leído] | lleno + BLOCK(1) → OSSleepThread(&queueSend); al poner → OSWakeupThread(&queueReceive) |
| OSReceiveMessage | 0x8013d380 | `BOOL OSReceiveMessage(OSMessageQueue*, OSMessage*, s32 flags)` | [Firma][Leído] | vacío + BLOCK → OSSleepThread(+8); al sacar → OSWakeupThread(+0) |
| OSJamMessage | 0x8013d460 | `BOOL OSJamMessage(OSMessageQueue*, OSMessage, s32 flags)` | [Firma][Leído] | inserta al frente |
| OSInitMutex | 0x8013dcd0 | `void OSInitMutex(OSMutex*)` | [Firma][Leído] | queue=0, thread(+8)=0, count(+0xc)=0 |
| OSLockMutex | 0x8013dd10 | `void OSLockMutex(OSMutex*)` | [Firma][Leído] | libre → dueño, count++, encola en `cur->queueMutex`; recursivo → count++; ocupado → `cur->mutex=m`, __OSPromoteThread(dueño, cur->prio), OSSleepThread(&m->queue) y reintenta |
| OSUnlockMutex | 0x8013ddf0 | `void OSUnlockMutex(OSMutex*)` | [Firma][Leído] | solo si dueño; count→0: saca de queueMutex, restaura prioridad efectiva, OSWakeupThread(&m->queue) |
| __OSUnlockAllMutex | 0x8013dec0 | `void __OSUnlockAllMutex(OSThread*)` | [Firma] | |
| OSTryLockMutex | 0x8013df30 | `BOOL OSTryLockMutex(OSMutex*)` | [Firma][Leído] | |
| OSInitCond / OSWaitCond / OSSignalCond | no encontradas | — | — | tras OSTryLockMutex viene directamente OSReboot (0x8013dff0); ningún llamador de OSSleepThread en el OS fuera de Message/Mutex/Join |
| OSInitSemaphore / OSWaitSemaphore / OSSignalSemaphore | no encontradas | — | — | no hay OSSemaphore.o en el DOL (ningún llamador OS de OSSleepThread/OSWakeupThread aparte de los listados) |

OSMutex: queue head/tail 0x00/0x04, thread 0x08, count 0x0c, link.next 0x10, link.prev 0x14 (0x18 B).
OSMessageQueue: queueSend 0x00, queueReceive 0x08, msgArray 0x10, msgCount 0x14, firstIndex 0x18, usedCount 0x1c (0x20 B).

---

### 4. Alarmas (OSAlarm.c)

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| OSInitAlarm | 0x80136820 | `void OSInitAlarm(void)` | [Leído] | si `__OSGetExceptionHandler(8) != 0x80136f30`: AlarmQueue=0, `__OSSetExceptionHandler(8, 0x80136f30)`, OSRegisterShutdownFunction(0x80211dc8 → OnReset) |
| OSCreateAlarm | 0x80136880 | `void OSCreateAlarm(OSAlarm*)` | [Leído] | handler=0, tag=0; 26 llamadores |
| InsertAlarm | 0x80136890 | `static void InsertAlarm(OSAlarm*, OSTime fire, OSAlarmHandler)` | [Leído] | si periódica recalcula fire = start + k·period (__div2i); inserta ordenada por fire; si queda a la cabeza → SetTimer (PPCMtdec con fire−__OSGetSystemTime, saturado a 0 / 0x7fffffff) |
| OSSetAlarm | 0x80136ae0 | `void OSSetAlarm(OSAlarm*, OSTime tick, OSAlarmHandler)` | [Leído] | period=0; InsertAlarm(alarm, __OSGetSystemTime()+tick, h) |
| OSSetPeriodicAlarm | 0x80136b50 | `void OSSetPeriodicAlarm(OSAlarm*, OSTime start, OSTime period, OSAlarmHandler)` | [Firma][Leído] | period→+0x18, start=__OSTimeToSystemTime(start)→+0x20, InsertAlarm(…,0,h) |
| OSCancelAlarm | 0x80136be0 | `void OSCancelAlarm(OSAlarm*)` | [Leído] | si handler==0 nada; desenlaza; si era la cabeza reprograma el decrementer; handler=0 |
| DecrementerExceptionCallback | 0x80136d00 | `static void (__OSException, OSContext*)` | [Leído] (sin función en Ghidra) | ver «flujo» abajo |
| DecrementerExceptionHandler | 0x80136f30 | asm | [Leído] (sin función) | guarda el resto de GPR/GQR en el contexto → `b 0x80136d00` |
| OnReset | 0x80136f80 | `static BOOL OnReset(BOOL final, u32 event)` | [Firma] | si final: cancela todas las alarmas salvo las que reconoce 0x8015ac10 (probable __DVDTestAlarm: alarma 0x80294320 de DVD + 0x8015e480) |
| OSSetAlarmUserData | 0x80137010 | `void OSSetAlarmUserData(OSAlarm*, void*)` | [Leído] | +0x28 |
| OSGetAlarmUserData | 0x80137020 | `void* OSGetAlarmUserData(const OSAlarm*)` | [Leído] | +0x28 |
| (interno) SetAlarmThread | 0x80137030 | `void (OSAlarm*, OSThread*)` | [Leído] nombre [Inferido] | userData=hilo, tag=-1; lo usa OSSleepTicks |
| (interno) CancelThreadAlarms | 0x80137040 | `void (OSThread*)` | [Leído] nombre [Inferido] | cancela todas las alarmas con tag==-1 y userData==hilo; lo usa OSCancelThread |
| OSSetAbsAlarm | no encontrada | — | — | entre OSSetAlarm y OSSetPeriodicAlarm no hay otra; ningún `bl` a una variante absoluta |
| __OSCheckAlarms / OSCancelAlarms(tag) | no encontradas | — | — | no existen en este SDK/DOL |

OSAlarm (0x30): handler 0x00, tag 0x04, fire 0x08 (u64), prev 0x10, next 0x14, period 0x18 (u64), start 0x20 (u64), userData 0x28.
**Cola global AlarmQueue**: head 0x802f6128 (r13-0x7318), tail 0x802f612c. PPCMtdec (SetTimer) = 0x80135180 (`mtdec r3`).

Flujo del decrementer (0x80136d00, corre **en excepción**, MSR.EE=0): `now=__OSGetSystemTime()`; `alarm=head`; si no hay → OSLoadContext(ctx); si `now < alarm->fire` → SetTimer y OSLoadContext; desencola, `h=alarm->handler; alarm->handler=0`; si periódica InsertAlarm(alarm,0,h); reprograma SetTimer con la nueva cabeza; **OSDisableScheduler**; OSClearContext+OSSetCurrentContext(contexto temporal en pila); `h(alarm, ctx)`; OSClearContext; OSSetCurrentContext(ctx); **OSEnableScheduler; __OSReschedule()**; OSLoadContext(ctx). Una sola alarma por excepción (si hay más vencidas, SetTimer(0) provoca otra excepción enseguida).

---

### 5. Tiempo (OSTime.c)

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| OSGetTime | 0x80140b40 | `OSTime OSGetTime(void)` | [Leído] | `mftbu/mftb/mftbu` en bucle (Ghidra lo decompila vacío) |
| OSGetTick | 0x80140b60 | `OSTick OSGetTick(void)` | [Leído] | `mftb r3` |
| __OSGetSystemTime | 0x80140b70 | `OSTime __OSGetSystemTime(void)` | [Firma][Leído] | `OSGetTime() + *(s64*)0x800030d8` con interrupciones cortadas |
| __OSTimeToSystemTime | 0x80140be0 | `OSTime __OSTimeToSystemTime(OSTime)` | [Firma][Leído] | `t + *(s64*)0x800030d8` |
| GetDates | (inline) | — | — | incrustado en OSTicksToCalendarTime |
| OSTicksToCalendarTime | 0x80140c40 | `void OSTicksToCalendarTime(OSTime, OSCalendarTime*)` | [Leído] | `timer = *0x800000f8 / 4`; ms/µs, días desde 2000 (0xb2575), tablas de mes 0x802135d0/0x80213600; llamador 0x8016e2c0 |
| OSGetSystemTime (sin __) | no encontrada | — | — | solo existe __OSGetSystemTime |
| OSCalendarTimeToTicks / OSSetTime | no encontradas | — | — | OSUtf empieza en 0x80140f70; el único `mttb` del DOL está en 0x801d9d14 (fuera del OS) |

Bus clock: `*(u32*)0x800000f8` (OS_BUS_CLOCK; timebase = bus/4) **no** se lee vía una función: está incrustado (macros
OSSecondsToTicks) en 53 funciones (p. ej. OSTicksToCalendarTime, OSFatal, __AIClockInit, EXIProbe, KPADRead, varias
del juego 0x80035520, 0x80077d50…, WPAD/WUD). Base de tiempo del sistema: `*(s64*)0x800030d8` (solo la leen
0x80140b70/0x80140be0). OSInit guarda el arranque en 0x802f6120/24.

---

### 6. Interrupciones (OSInterrupt.c)

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| OSDisableInterrupts | 0x8013c030 | `BOOL OSDisableInterrupts(void)` | [Leído] | `mfmsr; rlwinm ~EE; mtmsr; return EE` (431 llamadores) |
| OSEnableInterrupts | 0x8013c050 | `BOOL OSEnableInterrupts(void)` | [Leído] | `ori 0x8000` |
| OSRestoreInterrupts | 0x8013c070 | `BOOL OSRestoreInterrupts(BOOL)` | [Firma][Leído] | |
| __OSSetInterruptHandler | 0x8013c0a0 | `__OSInterruptHandler __OSSetInterruptHandler(__OSInterrupt, handler)` | [Leído] | `old=tbl[i]; tbl[i]=h` con `tbl=*0x802f6178` |
| __OSGetInterruptHandler | 0x8013c0c0 | `__OSInterruptHandler __OSGetInterruptHandler(__OSInterrupt)` | [Leído] | |
| __OSInterruptInit | 0x8013c0d0 | `void __OSInterruptInit(void)` | [Leído] | InterruptHandlerTable=0x80003040, memset 0x80, `*0xc4=*0xc8=0`, PI INTMR 0xCC003004=0xf0, 0xCD000034=0x40000000, enmascara todo, `__OSSetExceptionHandler(4, 0x8013c7b0)` |
| SetInterruptMask | 0x8013c1a0 | `static u32 SetInterruptMask(u32 mask, u32 current)` | [Leído] | programa PI 0xCC003004, DSP 0xCC00500A, AI 0xCD006C00, EXI 0xCD006800/14/28, MI 0xCC00401C según cntlzw |
| __OSMaskInterrupts | 0x8013c400 | `u32 __OSMaskInterrupts(u32)` | [Firma][Leído] | `*0x800000c4 |= m` |
| __OSUnmaskInterrupts | 0x8013c480 | `u32 __OSUnmaskInterrupts(u32)` | [Firma][Leído] | `*0x800000c4 &= ~m` |
| __OSDispatchInterrupt | 0x8013c500 | `void __OSDispatchInterrupt(__OSException, OSContext*)` | [Leído] | lee PI INTSR 0xCC003000 & INTMR; traduce causas a bits OS; filtra por `~(*0xc4|*0xc8)`; prioridad por InterruptPrioTable 0x802132d8; si hay manejador: guarda __OSLastInterrupt(0x802f616c)/Srr0(0x802f6168)/Time(0x802f6170), **OSDisableScheduler; h(intr, ctx); OSEnableScheduler; __OSReschedule; OSLoadContext(ctx)** |
| ExternalInterruptHandler | 0x8013c7b0 | asm, excepción 4 | [Leído] (sin función en Ghidra) | guarda r0-r2,r6-r31,GQR → `b 0x8013c500` |

InterruptHandlerTable: **0x80003040** (32 entradas, puntero en 0x802f6178). Máscaras: 0x800000c4 (__OSInterruptMask del
sistema), 0x800000c8 (máscara de usuario). Bits OS (`0x80000000>>n`): 0-4 MEM, 5 DSP_AI, 6 DSP_ARAM, 7 DSP_DSP, 8 AI,
9-16 EXI, 17 PI_CP (PI 0x800), 18 PE_TOKEN (0x200), 19 PE_FINISH (0x400), 20 SI (0x8), 21 DI (0x4), 22 RSW (0x2),
23 PI_ERROR (0x1), 24 VI (0x100), 25 DEBUG (0x1000), 26 HSP (0x2000), 27 ACR/IPC (0x4000).

---

### 7. OSLink.c (REL)

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| OSNotifyLink | 0x8013c800 | `void OSNotifyLink(OSModuleInfo*)` | [Leído] | `blr`; al final de Link |
| OSNotifyUnlink | 0x8013c810 | `void OSNotifyUnlink(OSModuleInfo*)` | [Leído] | `blr`; en OSUnlink |
| OSNotifyPreLink | 0x8013c820 | `void (OSModuleHeader* new, OSModuleHeader* m)` | [Leído] | `blr`; al encontrar el imp en Relocate/Undo |
| OSNotifyPostLink | 0x8013c830 | `void (OSModuleHeader*, OSModuleHeader*)` | [Leído] | `blr`; en R_DOLPHIN_END |
| Relocate | 0x8013c840 | `static BOOL Relocate(OSModuleHeader* newModule, OSModuleHeader* module)` | [Cadena][Leído] | «OSLink: unknown relocation type %3d» |
| Link | 0x8013cb10 | `static BOOL Link(OSModuleInfo* newModule, void* bss, BOOL fixed)` | [Leído] | ver abajo |
| OSLink | 0x8013ce00 | `BOOL OSLink(OSModuleInfo*, void* bss)` | [Leído] | `li r5,0; b Link` |
| Undo | 0x8013ce10 | `static BOOL Undo(OSModuleHeader* newModule, OSModuleHeader* module)` | [Cadena][Leído] | «OSUnlink: unknown relocation type %3d» |
| OSUnlink | 0x8013d050 | `BOOL OSUnlink(OSModuleInfo*)` | [Leído] | saca de la lista, Undo con cada módulo, OSNotifyUnlink, des-reubica name/prolog/epilog/unresolved/imp/secciones (bss→0) y offsets |
| __OSModuleInit | 0x8013d230 | `void __OSModuleInit(void)` | [Leído] | `*0x800030c8 = *0x800030cc = *0x800030d0 = 0`; lo llama OSInit |
| OSLinkFixed | no encontrada | — | — | barrido de ramas: el único `b 0x8013cb10` es el de OSLink (0x8013ce04) |
| OSSetStringTable | no encontrada | — | — | barrido: 0x800030d0 solo lo escribe __OSModuleInit (0x8013d240); lo leen Link 0x8013cd00 y OSUnlink 0x8013d0d0 |

Globales: __OSModuleList head **0x800030c8**, tail **0x800030cc** (enlace link.next +4 / link.prev +8 del módulo);
__OSStringTable **0x800030d0** (siempre 0 en este juego → `nameOffset` no se reubica).

Qué hace Link (leído en el C/asm):
1. `info.bssSection(+0x33)=0`. Acepta versión ≤ 3; si versión ≥ 2 exige `module % align(+0x40) == 0` y
   `bss % bssAlign(+0x44) == 0` (si no, FALSE sin tocar nada).
2. Encola el módulo al final de la lista 0x800030c8/cc.
3. Pasa a absolutos: sectionInfoOffset (+0x10), impOffset (+0x28), relOffset (+0x24), y fixSize (+0x48) si versión > 2.
   Para cada sección i≥1: `offset==0 && size!=0` → es el bss: `bssSection=i`, `offset = bss`; si no `offset += module`
   (conserva el bit 0 = ejecutable). Cada imp: `offset += module`. prolog/epilog/unresolved (+0x34/+0x38/+0x3c) += base
   de su sección. name (+0x14) += *0x800030d0 solo si ≠0.
4. `Relocate(NULL, new)` (referencias del REL al DOL, id 0, S=0 → valor absoluto = addend) y luego para cada módulo m de
   la lista: `Relocate(new, m)` (incluye las auto-referencias del propio REL) y, si m≠new, `Relocate(m, new)`.
5. Solo si `fixed`: recorta impSize a los imps de id 0/propio (no ocurre: OSLink pasa 0).
6. **`memset(bss, 0, bssSize(+0x20))`** (memset del juego 0x80004714; **después** de reubicar, sin flush) y OSNotifyLink.

Relocate: busca en `module->imp` la entrada con `id == (newModule ? newModule->id : 0)`; recorre las entradas de 8 B
(`u16 offset`, `u8 type`, `u8 section`, `u32 addend`), avanzando el puntero de escritura con `offset`. Valor
`S = newModule->sectionInfo[section].offset & ~1` (o 0 para el DOL). Tipos soportados:
0 R_PPC_NONE, 1 ADDR32, 2 ADDR24 (máscara 0x03fffffc), 3 ADDR16, 4 ADDR16_LO, 5 ADDR16_HI, 6 ADDR16_HA, 7/8/9 ADDR14
(+BRTAKEN/NTAKEN, máscara 0xfffc), 10 REL24 (relativo, 0x03fffffc), 11/12/13 REL14 (relativo, 0xfffc),
201 R_DOLPHIN_NOP, 202 R_DOLPHIN_SECTION (cambia de sección destino = `module->sectionInfo[section].offset & ~1`), 203
R_DOLPHIN_END. Otros → OSReport y se sigue.
**Cachés**: al cambiar de sección (202) y al terminar (203), si la sección anterior era ejecutable (bit 0) hace
`DCFlushRange(sec, size)` + `ICInvalidateRange(sec, size)` de la sección **entera**. Nada más (ni bss ni datos).
Undo hace lo inverso (pone a 0 los campos / REL24 hacia `_unresolved` si existe) con el mismo flush de secciones de código.

---

### 8. Caché, arenas, OSInit

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| DCEnable | 0x80137920 | `void DCEnable(void)` | [Leído] | HID0 |= 0x4000 |
| DCInvalidateRange | 0x80137940 | `void DCInvalidateRange(void*, u32)` | [Firma][Leído] | `dcbi` |
| DCFlushRange | 0x80137970 | `void DCFlushRange(void*, u32)` | [Firma][Leído] | `dcbf` + **`sc`** |
| DCStoreRange | 0x801379a0 | `void DCStoreRange(void*, u32)` | [Firma][Leído] | `dcbst` + **`sc`** |
| DCFlushRangeNoSync | 0x801379d0 | | [Firma][Leído] | `dcbf` |
| DCStoreRangeNoSync | 0x80137a00 | | [Firma][Leído] | `dcbst` |
| DCZeroRange | 0x80137a30 | | [Firma][Leído] | `dcbz` (lo usa ClearArena) |
| DCTouchRange | 0x80137a60 | | [Leído] | `dcbt` |
| ICInvalidateRange | 0x80137a90 | `void ICInvalidateRange(void*, u32)` | [Firma][Leído] | `icbi` + sync + isync |
| ICFlashInvalidate | 0x80137ad0 | `void ICFlashInvalidate(void)` | [Leído] | HID0 |= 0x800 (ICFI) |
| ICEnable | 0x80137ae0 | `void ICEnable(void)` | [Leído] | isync; HID0 |= 0x8000 |
| __OSCacheInit | 0x80137ec0 | `void __OSCacheInit(void)` | [Leído] | ICEnable/DCEnable/L2, `OSSetErrorHandler(1, DMAErrorHandler 0x80137d70)` |
| PPCSync | 0x80135190 | `void PPCSync(void)` | [Leído] | `sc` (12 llamadores) |
| PPCMtdec | 0x80135180 | `void PPCMtdec(u32)` | [Leído] | `mtdec r3` |
| PPCHalt | 0x801351a0 | `void PPCHalt(void)` | [Leído] | sync + bucle infinito; final de OSPanic |
| OSGetMEM1ArenaHi | 0x80137320 | `void* (void)` | [Leído] (por orden) | `return *0x802f6138` |
| OSGetMEM2ArenaHi | 0x80137330 | | [Leído] | `*0x802f613c` |
| OSGetArenaHi | 0x80137340 | | [Leído] (por orden) | `*0x802f6138` (idéntica a MEM1) |
| OSGetMEM1ArenaLo | 0x80137350 | | [Leído] (por orden) | `*0x802f5830` |
| OSGetMEM2ArenaLo | 0x80137360 | | [Leído] | `*0x802f5834` |
| OSGetArenaLo | 0x80137370 | | [Leído] (por orden) | `*0x802f5830` |
| OSSetMEM1ArenaHi | 0x80137380 | `void (void*)` | [Leído] (por orden) | → 0x802f6138 |
| OSSetMEM2ArenaHi | 0x80137390 | | [Leído] | → 0x802f613c |
| OSSetArenaHi | 0x801373a0 | | [Leído] (por orden) | → 0x802f6138 |
| OSSetMEM1ArenaLo | 0x801373b0 | | [Leído] (por orden) | → 0x802f5830 |
| OSSetMEM2ArenaLo | 0x801373c0 | | [Leído] | → 0x802f5834 |
| OSSetArenaLo | 0x801373d0 | | [Leído] (por orden) | → 0x802f5830 |
| OSAllocFromMEM1ArenaLo | 0x801373e0 | `void* (u32 size, u32 align)` | [Leído] | redondea y avanza 0x802f5830 |
| OSAllocFromMEM2ArenaLo | 0x80137420 | `void* (u32 size, u32 align)` | [Leído] | avanza 0x802f5834 |
| OSAllocFromHeap / OSFreeToHeap / DLInsert | 0x801371a0 / 0x801372a0 / 0x801370f0 | | [Leído]/[Firma] | HeapArray `*0x802f6130` |
| ClearArena / ClearMEM2Arena | 0x80135740 / 0x80135920 | | [Firma] | DCZeroRange de la arena + DCFlushRange 256 KB |
| OSInit | 0x80135e00 | `void OSInit(void)` | [Firma][Cadena][Leído] | ver abajo |
| __OSPrintBanner (nombre [Inferido]) | 0x80135b50 | | [Cadena] | «Revolution OS», «Memory %d MB», «MEM1 Arena : 0x%x - 0x%x» |
| __OSGetConsoleType (nombre [Inferido]) | 0x801354e0 | | [Leído] | `*0x80003138`, BootInfo+0x2c |
| OSGetPhysicalMem2Size / OSGetConsoleSimulatedMem1Size / …Mem2Size | 0x8013d530 / 0x8013d540 / 0x8013d550 | `u32 (void)` | [Leído] | `*0x80003118` / `*0x80003104` / `*0x8000311c` |
| __OSInitMemoryProtection | 0x8013dc00 | | [Leído] | MI 0xCC004020/4010, handlers 0x8013d5a0 para int 0-4, OSRealModeCall de config BAT, shutdown 0x80213358 |
| OSRealModeCall (RealMode) | 0x8013da70 | | [Firma] | srr1=MSR&~(IR|DR); `rfi` |
| __OSInitSystemCall | 0x8013f480 | | [Firma][Leído] | copia 0x1c B de 0x8013f460 a **0x80000c00** (HID0|=8 (ABE), isync, sync, restaura HID0, `rfi`) |
| __OSInitIPCBuffer (nombre [Inferido]) | 0x801411e0 | | [Leído] | IPC lo/hi de 0x80003130/0x80003134 → 0x802f5868/0x802f61b0 |
| OSRegisterVersion | 0x80136760 | `void OSRegisterVersion(const char*)` | [Leído] | `OSReport("%s\n", id)` |
| OSGetAppType | 0x80136800 | | [Firma] | `*0x80003184` |

Qué lee OSInit de baja memoria (en orden): 0x802f6100 (ya inicializado) → __OSGetSystemTime (inicio) → __OSGetExecParams
(0x8028d040) → PPC perf/HID4/especulación → BootInfo=0x80000000 (0x802f6118); **0x800000f4** (BI2/debug; si ≠0 toma
+0xc y +0x24, y escribe 0x800030e8/e9) o si no 0x80000034 → 0x800030e8/e9. **MEM1 ArenaLo** = `*0x8000310c` ‖
`BootInfo->arenaLo *0x80000030` ‖ __ArenaLo (0x8030a820; o 0x80308820 si el nivel de debug < 2). **MEM1 ArenaHi** =
`*0x80003110` ‖ `*0x80000034` ‖ 0x81700000. **MEM2 ArenaLo** = `*0x80003124` (subido a 0x90000800 si cae en
[0x90000000,0x90000800)); **MEM2 ArenaHi** = `*0x80003128`. IPC buffer 0x80003130/34. Luego: __OSExceptionInit,
__OSInitSystemCall, OSInitAlarm, __OSModuleInit, __OSInterruptInit, __OSContextInit, __OSCacheInit, EXIInit,
SIInit (0x80145b60), __OSInitSram (0x8013eaf0, EXI RTC), __OSThreadInit, __OSInitAudioSystem, HID2,
__OSInitMemoryProtection (si no 0x802f60e0), banner, OSReport de versión, ClearArena/ClearMEM2Arena (según reset),
OSEnableInterrupts, IPC init (0x801759b0), __OSInitSTM (0x80141490), SCInit + espera, __OSInitNet (0x80142300);
comprobaciones 0x8000315c/0x8000315d (boot program / apploader = 0x81 → OSPanic) y versión de firmware
(`*0x80003140` leída sin caché como 0xC0003140, vs `*0x80003188`, si no OSFatal «ERROR #002»); DVD (0x80156150), app type `*0x80003184`==0x80 → puede
llamar OSReturnToMenu; __OSInitPlayTime (0x80143130), __OSStartPlayRecord (0x80141e90).

---

### 9. Informes, pánico, reinicio

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| OSReport | 0x80138880 | `void OSReport(const char*, ...)` | [Firma][Leído] | va_list → vprintf MSL 0x801ceeec |
| OSPanic | 0x80138900 | `void OSPanic(const char* file, int line, const char* fmt, ...)` | [Firma][Cadena] | OSDisableInterrupts, vprintf, « in "%s" on line %d.», backtrace, **PPCHalt** |
| OSFatal | 0x8013ab60 | `void OSFatal(GXColor fg, GXColor bg, const char* msg)` | [Leído] | OSInit la llama con «ERROR #002…»; para el planificador, OSSetCurrentContext(0x8028d120), VI, apaga dispositivos (__OSCallShutdownFunctions), decrementer→default, arena 0x81400000, `OSSwitchFiber(0x8013ad50, ArenaHi)` |
| (cuerpo de OSFatal, Halt) | 0x8013ad50 | | [Leído] (sin función) | dibuja el texto (fuente 0x8013b340…) |
| OSRegisterShutdownFunction | 0x8013e080 | | [Firma] | lista ordenada 0x802f6198/0x802f619c |
| __OSCallShutdownFunctions | 0x8013e110 | `BOOL (BOOL final, u32 event)` | [Firma] | |
| __OSShutdownDevices | 0x8013e1c0 | `void __OSShutdownDevices(u32 event)` | [Leído] | __OSStopAudioSystem (0x80137850); llama shutdown(0,ev) hasta que todos OK y __OSSyncSram; DisableInterrupts; shutdown(1,ev); LCDisable; **OSCancelThread a todo hilo READY/WAITING** de la lista activa |
| OSShutdownSystem | 0x8013e340 | `void OSShutdownSystem(void)` | [Leído] nombre [Inferido] | SCInit, state flags, __OSShutdownDevices(5 o 2), __OSShutdownToSBY 0x801415b0; llamador del juego 0x8006b8a0 |
| OSRestart | 0x8013e460 | `void OSRestart(u32 resetCode)` | [Cadena][Leído] | apptype 0x81 → __OSRelaunchTitle 0x801433d0, 0x80 → __OSReboot 0x8013dff0; si no __OSShutdownDevices(1), __OSHotReset; OSPanic «__OSHotReset(): Falied…» |
| __OSReturnToMenu | 0x8013e540 | `static void (u8)` | [Cadena] | «__OSReturnToMenu(): Falied to boot system menu.» |
| OSReturnToMenu | 0x8013e7d0 | `void OSReturnToMenu(void)` | [Cadena] | «OSReturnToMenu(): Falied…» |
| OSReturnToDataManager | 0x8013e810 | `void OSReturnToDataManager(void)` | [Cadena] | |
| __OSReturnToMenuForError | 0x8013e850 | | [Cadena] nombre [Inferido] | |
| __OSHotResetForError | 0x8013e900 | | [Cadena] nombre [Inferido] | |
| OSGetResetCode | 0x8013e960 | `u32 OSGetResetCode(void)` | [Firma][Leído] | `*0x8028d040 ? *0x8028d044|0x80000000 : PI 0xCC003024>>3` |
| OSResetSystem | 0x8013e990 | `void OSResetSystem(int,u32,BOOL)` | [Cadena] | «OSResetSystem() is obsoleted…» → OSPanic |
| __OSReboot | 0x8013dff0 | | [Leído] | arenas 0x81280000/0x812f0000, __OSBootDol |
| OSSetResetCallback | 0x80141200 | `OSResetCallback OSSetResetCallback(OSResetCallback)` | [Leído] | 0x802f61d4 (por defecto 0x80141840) |
| OSSetPowerCallback | 0x801412f0 | `OSPowerCallback OSSetPowerCallback(OSPowerCallback)` | [Leído] | 0x802f61d0 (por defecto 0x80141850) |
| OSGetResetButtonState (dsy: «OSGetResetSwitchState») | 0x801413e0 | `BOOL (void)` | [Firma][Leído] | devuelve y borra el pestillo 0x802f61b8 (lo pone __OSStateEventHandler al pulsar RESET); rearma `/dev/stm/eventhook`; llamador juego 0x8003e340 |
| __OSInitSTM | 0x80141490 | | [Cadena] | «/dev/stm/immediate», «/dev/stm/eventhook» |
| __OSShutdownToSBY | 0x801415b0 | | [Cadena] | «…doesn't support shutdown feature», ioctl 0x2003, bucle infinito |
| __OSHotReset | 0x80141630 | | [Cadena] | «…doesn't support reboot feature», ioctl 0x2001, bucle infinito |
| __OSUnRegisterStateEvent | 0x801417b0 | | [Firma] | |
| __OSStateEventHandler | 0x80141860 | | [Cadena] | «Error on STM state event handler»; evento 0x20000 RESET → callback, 0x800 POWER → callback |

---

### Notas para isla-vm

**Lo que la VM tiene que emular para dejar correr el OS tal cual** (camino recomendado: no reemplazar el planificador):
- `mfmsr/mtmsr` (bit EE 0x8000, FP 0x2000, IR/DR/RI), `mfspr/mtspr` SRR0/SRR1/SPRG0 (0x110)/DEC (22)/HID0/HID2/GQR,
  `rfi` (PC=SRR0, MSR=SRR1), `sc` → excepción 0xC00 (DCFlushRange, DCStoreRange y PPCSync la usan; el stub en
  0x80000c00 solo toca HID0 y hace `rfi`). Si no quieres excepciones de `sc`, engancha 0x80137970/0x801379a0/0x80135190
  como «hacer el bucle dcbf + volver».
- Excepción de **decrementer** (vector 0x900, MSR.EE=1): DEC baja a ritmo de timebase = `*0x800000f8`/4 (pon 0x800000f8 =
  243 000 000 → 60,75 MHz; 0x800000fc = 729 000 000). Solo `PPCMtdec` 0x80135180 escribe DEC.
- Excepción **externa** (0x500) cuando PI INTSR&INTMR ≠ 0 (VI, PE finish/token, DI, AI/DSP, SI, IPC bit 0x4000…).
- Excepción **FP unavailable** (0x800): el OS hace cambio **perezoso** de FPU. OSSaveContext/OSLoadContext **no** guardan
  FPR/PS; solo OSSwitchFPUContext (0x801387b0) lo hace cuando un hilo sin MSR.FP ejecuta una instrucción FP. Si la VM
  ignora MSR.FP, los hilos compartirán f0-f31/PS y se corromperán. Alternativa: en un gancho de OSLoadContext guardar y
  restaurar FPR+PS+FPSCR por contexto (offsets 0x90/0x1c8/0x194) y dejar MSR.FP siempre a 1.

**Cómo se ve un cambio de hilo**: todo pasa por SelectThread 0x8013fad0. Viejo hilo: `OSSaveContext(t)` (devuelve 0;
srr0=LR del `bl`, gpr3=1) → si no hay listos, idle con el hilo actual = 0 (`*0x800000e4=0`), contexto 0x8028d870 y
bucle **0x8013fc18–0x8013fc38** (`OSEnableInterrupts; while(RunQueueBits==0);`) — la VM debe detectar PC en
0x8013fc20–0x8013fc28 y avanzar el reloj hasta el siguiente evento (DEC/VI/DVD) en vez de girar. Nuevo hilo:
`*0x800000e4=t; OSSetCurrentContext(t); OSLoadContext(t)` → `rfi` a `t->srr0` con `t->srr1` (si se suspendió por
OSSaveContext reaparece tras ese `bl` con r3=1 y SelectThread devuelve 0; si fue interrumpido, vuelve al PC
interrumpido con r3-r12 restaurados por `lmw r5,0x14`). SelectThread no hace nada si `Reschedule(0x802f61a0) > 0` o
si el contexto actual no es el del hilo actual (p. ej. dentro de un manejador de alarma).

**Planificador cooperativo determinista**: OSSleepThread/OSWakeupThread/OSResumeThread/OSSuspendThread/OSCancelThread/
OSExitThread/OSYieldThread son solo manipulación de colas + llamada a SelectThread; **no hace falta reemplazarlas**.
- Opción A (mínima): dejar todo el OS nativo y hacer deterministas las **interrupciones** (inyectar DEC/externas solo en
  puntos fijos: p. ej. cada N instrucciones del hilo o en ganchos de VIWaitForRetrace/GXDrawDone/DVD). Como el juego
  no tiene time-slicing (no hay alarma de quantum: SelectThread solo se llama desde las rutinas anteriores,
  __OSReschedule tras un manejador de interrupción/alarma, y el idle), el orden de hilos depende solo de cuándo se
  despierta a alguien → determinista si las interrupciones lo son.
- Opción B: reemplazar solo **SelectThread 0x8013fad0** (y opcionalmente __OSReschedule 0x8013fd00) por HLE que
  elija `RunQueue[cntlzw(RunQueueBits)]` (0x8028d770, bits 0x802f61a8, hint 0x802f61a4) y cambie registros de la CPU
  virtual directamente (guardar en el OSContext del hilo saliente todo GPR/FPR/PS/CR/LR/CTR/XER/GQR/MSR y srr0=LR con
  r3=1). Hay que respetar: `*0x800000e4`, `*0x800000d4/c0` (OSSetCurrentContext), state 0x2c8=2 del entrante, encolar
  al saliente si estaba RUNNING, y el idle (actual=0). No reemplaces OSSaveContext/OSLoadContext por separado: también
  los usan el decrementer, el despacho de interrupciones y OSFatal.
- SwitchThreadCallback (0x802f5860 = 0x8013f4e0, vacío) se llama en cada cambio con (viejo, nuevo): es un punto limpio
  para **observar** cambios de hilo (poner un breakpoint/gancho en 0x8013f4e0), pero no permite cambiar la decisión.
- Hilos que crea el DOL: 0x802464e8 prio 8 (entrada 0x80030570, pila 0x4000), trabajadores prio 0x18 (entrada
  0x800354b0, en 0x800361c0), 0x80079740 (entrada 0x800793c0), 0x801113b0 (0x801115f0), 0x80115ff0 (0x801160c0, nw4r/
  snd probable), y el OS 0x80142ec0 (0x80142dd0, pila en `*0x80003128`). OSSleepTicks (0x80140a90) suspende el hilo y
  lo despierta una alarma: depende del decrementer.

**Qué corre en interrupción** (MSR.EE=0, scheduler deshabilitado, contexto temporal en pila): el callback del
decrementer 0x80136d00 y por tanto **todos los manejadores de alarma** (OSSetAlarm/OSSetPeriodicAlarm del juego y del
SDK, SleepAlarmHandler 0x80140a10), y todos los manejadores de __OSDispatchInterrupt (tabla 0x80003040: VI, PE/GX,
DI/DVD, AI/DSP, EXI, SI, IPC). Al salir ambos llaman __OSReschedule → posible cambio de hilo justo ahí (vía
OSLoadContext/rfi del contexto elegido). Una alarma por excepción; si hay varias vencidas DEC se pone a 0 y salta otra.

**OSLink**: puede dejarse correr tal cual (Link 0x8013cb10 solo usa memoria, memset 0x80004714, DCFlushRange (con `sc`) e
ICInvalidateRange por cada sección ejecutable entera; nada de hardware). Requisitos: el REL y el bss alineados según
`align`/`bssAlign` (v≥2) o devolverá FALSE; bss se pone a cero **dentro** de OSLink después de reubicar; lista de
módulos en 0x800030c8/cc (mantenerla intacta si la VM inspecciona RELs), tabla de cadenas 0x800030d0 = 0. Para un JIT:
invalidar la caché de traducción del rango de cada sección de código cuando vea `icbi` (o al volver de OSLink
0x8013ce00 / OSUnlink 0x8013d050 invalidar todo el rango del REL). Tipos de reubicación: 0-13 PPC + 201/202/203 Dolphin.

**Otros ganchos útiles**: OSReport 0x80138880 / OSRegisterVersion 0x80136760 / OSPanic 0x80138900 (registro;
OSPanic termina en PPCHalt 0x801351a0 = bucle infinito: detener la VM). OSFatal 0x8013ab60 (pantalla de error).
OSGetResetButtonState 0x801413e0 (devolver 0 o el estado del botón), OSShutdownSystem 0x8013e340 / OSRestart
0x8013e460 / OSReturnToMenu 0x8013e7d0 / OSReturnToDataManager 0x8013e810 (llamados por el juego desde 0x8006b8a0:
interceptarlos y terminar la sesión; si corren nativos acaban en ioctl STM + bucle infinito). OSGetTime/OSGetTick:
leen timebase (`mftb`), basta con que la VM dé un TB determinista; __OSGetSystemTime suma `*(s64*)0x800030d8`.
OSInit necesita la baja memoria que dejaría el apploader/IOS (0x80000030/34 BootInfo arena, 0x800000f4, 0x800000f8/fc
relojes, 0x80003100-0x80003138 tamaños/arenas/IPC, 0x80003184 app type, 0x80003188 versión FW mínima vs 0x80003140 (versión IOS),
0x8000315c/5d ≠ 0x81) y emular BATs/`OSRealModeCall` de __OSInitMemoryProtection (o saltarlo: se omite si 0x802f60e0≠0).

## Anexo B · E/S: DVD, archivos del juego, NAND y guardado, SC, RFL (Mii), IPC/IOS
Fuente: `ver.py` sobre el DOL (y los REL `menu`/`mr001` para el guardado). Marcas: **[Firma]** nombre ya dado por las
firmas de Dolphin, **[Cadena]** lo delata una cadena, **[Leído]** C/asm leído y calza con el SDK, **[Inferido]** débil.
Globales: r13 = 0x802fd440, así que `-0x70b8(r13)` = 0x802f6388, etc.

---

### 1. DVD (dvd.a)

#### 1.1 Funciones

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| __DVDFSInit | 0x80155a70 | `void __DVDFSInit(void)` | Leído | BootInfo=0x80000000; FstStart=*(0x80000038); MaxEntryNum=Fst[0].len; FstStringStart=Fst+n*0xC |
| DVDConvertPathToEntrynum | 0x80155aa0 | `s32 (const char* path)` | Leído+Cadena | recorre la FST con `currentDirectory`, «.», «..», tolower; OSPanic «DVDConvertEntrynumToPath(possibly DVDOpen…)» (0x80220ff8) |
| DVDFastOpen | 0x80155db0 | `BOOL (s32 entry, DVDFileInfo*)` | Firma+Leído | fi+0x30 = Fst.off >> shift(0x802f63f8), fi+0x34 = len, fi+0x38 = 0, fi+0xC (state) = 0 |
| DVDClose | 0x80155e20 | `BOOL (DVDFileInfo*)` | Leído | `DVDCancel(fi); return 1;` |
| DVDReadAsyncPrio | 0x80155e50 | `BOOL (DVDFileInfo*, void* addr, s32 len, s32 off, DVDCallback cb, s32 prio)` | Firma+Cadena | «DVDReadAsync(): specified area is out of the file»; fi+0x38=cb; DVDReadAbsAsyncPrio(fi, addr, len, fi+0x30 + (off>>2), cbForReadAsync, prio) |
| cbForReadAsync | 0x80155f20 | `static void (s32 res, DVDCommandBlock*)` | Leído (asm) | `lwz r12,0x38(r4); bctr` → fi->callback(res, fi) (no es función en Ghidra) |
| DVDReadPrio | 0x80155f40 | `s32 (DVDFileInfo*, void*, s32 len, s32 off, s32 prio)` | Firma+Cadena | «DVDRead(): specified area…»; espera con OSSleepThread(&__DVDThreadQueue 0x802f6390) mientras state≠0; −1 si state=−1, −3 si state=10; si no, devuelve +0x20 |
| cbForReadSync | 0x80156070 | `static void (s32, DVDCommandBlock*)` | Leído (asm) | `addi r3,r13,-0x70b0; b OSWakeupThread` (0x80140910) |
| DVDInit | 0x80156150 | `void DVDInit(void)` | Leído+Cadena | cadena «<< RVL_SDK - DVD release build … >>»; DVDLowInit; ES (ticket/TMD) si *(u8*)0x80003187==0x80; __DVDFSInit; __DVDClearWaitingQueue; OSInitThreadQueue(0x802f6390); flag 0x802f63fc |
| StampCommand | 0x80156080 | | Firma | |
| stateReady (?) | 0x80158e30 | `static void (void)` | Inferido | 20 llamadores; lo llaman tras encolar si no hay comando en curso (0x802f6450==0) |
| DVDReadAbsAsyncPrio | 0x8015a0e0 | `BOOL (DVDCommandBlock*, void* addr, s32 len, s32 offWords, cb, s32 prio)` | Leído | command(+8)=1, addr +0x18, length +0x14, offset +0x10, transferred +0x20=0, cb +0x28, state(+0xC)=2, __DVDPushWaitingQueue |
| DVDInquiryAsync | 0x8015a1d0 | `BOOL (DVDCommandBlock*, DVDDriveInfo*, cb)` | Inferido | command 0xE, length 0x20 |
| DVDGetCommandBlockStatus | 0x8015a2b0 | `s32 (const DVDCommandBlock*)` | Firma | state 3→1, 5→4 |
| DVDGetDriveStatus | 0x8015a380 | `s32 (void)` | Firma | −1 si fatal (0x802f63cc), 8 si en pausa (0x802f63c8), 0 si no hay bloque en curso (0x802f6450) |
| DVDSetAutoInvalidation | 0x8015a420 | `BOOL (BOOL)` | Leído | intercambia 0x802f594c (valor inicial 1) |
| DVDResume | 0x8015a430 | `void (void)` | Leído | limpia 0x802f63c4/0x802f63c8 y llama stateReady |
| DVDCancelAsync | 0x8015a480 | `BOOL (DVDCommandBlock*, DVDCBCallback)` | Leído | switch(state): 2 → desencola, state=10, cb(−3) |
| DVDCancel | 0x8015a7f0 | `s32 (DVDCommandBlock*)` | Leído | DVDCancelAsync + OSSleepThread(0x802f6390) hasta state ∈ {0,−1,10} |
| __DVDGetCoverStatus (?) | 0x8015a8d0 | | Inferido | DVDLowPrepareCoverRegister (0x8015de90) + espera activa |
| __DVDPrepareResetAsync | 0x8015a9a0 | `void (DVDCBCallback)` | Leído | cancela toda la cola y el comando en curso |
| __DVDPrepareReset | 0x8015aad0 | `void (void)` | Leído | igual pero síncrono, con interrupciones desactivadas |
| __DVDTestAlarm (?) | 0x8015ac10 | | Inferido | compara con 0x80294320 |
| __DVDClearWaitingQueue | 0x8015ac50 | `void (void)` | Leído | 4 colas circulares en 0x802943b0 (una por prioridad) |
| __DVDPushWaitingQueue | 0x8015ac90 | | Firma | |
| __DVDPopWaitingQueue | 0x8015ad00 | | Leído | saca el primero de las 4 colas |
| __DVDCheckWaitingQueue | 0x8015ada0 | | Firma | |
| __DVDGetNextWaitingQueue | 0x8015ae00 | | Leído | |
| __DVDDequeueWaitingQueue | 0x8015ae70 | | Firma | |
| DVDCompareDiskID | 0x8015b8f0 | | Firma | |
| DVDLowInit | 0x8015bfb0 | | Firma+Cadena | IOS_Open("/dev/di") (0x802f5978) |
| DVDOpen, DVDChangeDir, DVDGetCurrentDir, DVDOpenDir/DVDReadDir/DVDCloseDir, DVDConvertEntrynumToPath | — | | no encontradas | Entre __DVDFSInit (0x80155a70) y StampCommand (0x80156080) solo quedan ConvertPath/FastOpen/Close/ReadAsyncPrio/ReadPrio: el enlazador las quitó. La cadena 0x80220ff8 solo sobrevive dentro de DVDConvertPathToEntrynum |
| DVDGetFileInfoStatus | — | macro | Leído | en el SDK es `DVDGetCommandBlockStatus(&fi->cb)`; no hay función propia |

#### 1.2 Globales de la FST (dvdfs.c)

| Global | Dirección | Contenido |
|---|---|---|
| BootInfo | 0x802f63a4 | 0x80000000 |
| FstStart | 0x802f63a0 | *(u32*)0x80000038 (la deja el apploader / la VM) |
| FstStringStart | 0x802f639c | FstStart + MaxEntryNum*0xC |
| MaxEntryNum | 0x802f6398 | FstStart[0].length (número de entradas) |
| currentDirectory | 0x802f6388 | 0 (raíz); `lwz r29,-0x70b8(r13)` |
| __DVDLongFileNameFlag | 0x802f5938 | 1 (sin la comprobación 8.3) |
| shift de offsets FST | 0x802f63f8 | DVDInit la pone a 0 (en Wii la FST ya guarda offset>>2) |
| __DVDThreadQueue | 0x802f6390 | cola donde duermen DVDReadPrio y DVDCancel |
| autoInvalidation | 0x802f594c | 1 → DCInvalidateRange(addr,len) en cada lectura |
| bloque en curso (executing) | 0x802f6450 | lo leen DVDGetDriveStatus y DVDReadAbsAsyncPrio |
| FST en memoria | *(0x80000038) / máx. *(0x8000003C) | entrada de 0xC: w0 = (isDir<<24)\|nameOff; w1 = offset>>2 (archivo) o padre (dir); w2 = longitud (archivo) o índice siguiente (dir) |

#### 1.3 DVDCommandBlock / DVDFileInfo (0x3C bytes)

| Campo | Desplazamiento | Tipo | Evidencia |
|---|---|---|---|
| next / prev | 0x00 / 0x04 | DVDCommandBlock* | colas de 0x802943b0 |
| command | 0x08 | s32 | ReadAbs: 1; Inquiry: 0xE |
| state | 0x0C | s32 | 2=en cola, 1=ocupado, 0=terminado, −1=fatal, 10=cancelado (DVDReadPrio/DVDCancelAsync) |
| offset | 0x10 | u32 | en palabras: fi->startAddr + (off>>2) |
| length | 0x14 | u32 | |
| addr | 0x18 | void* | |
| currTransferSize | 0x1C | u32 | (SDK) |
| transferredSize | 0x20 | u32 | lo devuelve DVDReadPrio |
| id | 0x24 | u32 | (SDK) |
| callback | 0x28 | DVDCBCallback | cbForReadAsync / cbForReadSync |
| userData | 0x2C | void* | el cargador del juego guarda aquí su petición (0x80035440 hace `lwz r4,0x2c(r4)`) |
| startAddr (DVDFileInfo) | 0x30 | u32 | **en palabras** (FST.w1 >> 0) |
| length (DVDFileInfo) | 0x34 | u32 | tamaño en bytes |
| callback (DVDFileInfo) | 0x38 | DVDCallback | `void cb(s32 result, DVDFileInfo*)` |

Uso de lectura asíncrona: **sí, el juego usa DVDReadAsyncPrio con callback** (ver 2.2: 0x800361c0 → cb 0x80035440, prioridad 2),
y nw4r::ut::DvdFileStream::ReadAsync/PeekAsync (cb 0x8011c3c0). Ningún hilo duerme esperando esas lecturas asíncronas:
el callback solo pone banderas y el hilo principal **sondea** cada cuadro (0x800367d0) o, en la ruta síncrona 0x80035520,
hace un bucle `OSSleepTicks(10 ms)` (0x80140a90) hasta que termine. Las lecturas síncronas (DVDReadPrio, prio 2) se hacen
desde el hilo que llama (principal o el hilo de sonido en DvdSoundArchive) y duermen en 0x802f6390.

---

### 2. Capa del juego para archivos

#### 2.1 Funciones

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| File_LocalizedEntrynum | 0x80047780 | `s32 (const std::string& path)` | Leído+Cadena | arma "/locale/" (0x80209d14) + tabla de idiomas 0x80209cc0 + ("/" si no empieza por '/') + path → DVDConvertPathToEntrynum; si falla prueba la ruta tal cual; −1 si nada |
| File_LoadWhole | 0x80037350 | `void* (const char* path, MEMAllocator* a, u32* outSize)` | Leído | entrynum localizado → DVDFastOpen → MEMAllocFromAllocator(a, ROUNDUP(len,32)) → DVDReadPrio(…,0,prio 2) → DVDClose. −1 ⇒ OSSuspendThread(OSGetCurrentThread()); 0 ⇒ libera y devuelve NULL |
| File_LoadMaybeLZ | 0x8002b2a0 | `void* (?, const char* path, MEMAllocator* a)` | Leído | si DVDConvertPathToEntrynum(path)≥0 carga normal; si no, path + ".lz" (0x802f5530) con el asignador temporal 4 (0x80049120(4)), CXGetUncompressedSize, alloc en `a`, CXUncompressLZ, libera el comprimido. Lo usa el cargador de REL 0x8002b430 |
| GetAllocator | 0x80049120 | `MEMAllocator* (int id)` | Leído | 0x80246c44 + id*0x14 |
| GetHeap | 0x80049100 | `MEMHeapHandle (int id)` | Inferido | se pasa a MEMAllocFromExpHeapEx |
| Res_FreeBlock | 0x80048e10 | `void (void*)` | Leído | MEMFindContainHeap (0x80168980, inferido) + MEMFreeToExpHeap (0x801693a0, inferido) |
| ResMgr_Get | 0x80035ef0 | `void* (const char* path, int heapId, u32* outSize)` | Leído | ruta relativa al directorio actual (pila 0x80246824), prueba primero path+".lz" (0x802f5568), luego path; llama a ResMgr_LoadSync. 14 llamadores (incluye RFL 0x8006c270) |
| ResMgr_LoadSync | 0x80035520 | `void* (ResKey* {s32 entry; u8 lz}, int heapId, u32* outSize)` | Leído+Cadena | caché std::map por entrynum (0x8024683c, raíz 0x80246840; nodo+0x10 → {data,size,refcnt,pin}); si hay petición asíncrona pendiente (lista 0x802f5df0) espera con OSSleepTicks(10 ms); si no, DVDFastOpen+DVDReadPrio (exige resultado == tamaño redondeado; si no, «DVDRead failed!» 0x802096a0 y suspende el hilo); `.lz`: lee al montón 4 alineado al final (−32), descomprime si `(hdr & 0xF0)==0x10`, DCStoreRange |
| ResMgr_RequestAsync | 0x800361c0 | `u32 handle (const char* path, int heapId)` | Leído | crea petición de 0x380 bytes, la enlaza en 0x802f5df0, DVDFastOpen, aloca, y DVDReadAsyncPrio(fi, buf, ROUNDUP(len,32), 0, cb 0x80035440, prio 2). Para `.lz` crea además un hilo de descompresión (OSCreateThread 0x8013fd60, entrada 0x800354b0, prio 0x18, pila 0x4000 al final del búfer, detach) |
| ResMgr_AsyncReadCb | 0x80035440 | `void (s32 res, DVDFileInfo* fi)` | Leído (asm) | req=fi->userData; res==−3 → flag\|=8; res<0 → OSReport «DVDReadAsync failed!» (0x80209688); si no flag\|=0x80 y \|=0x40 (falta descomprimir) o \|=0x20 (listo) |
| ResMgr_DecompThread | 0x800354b0 | `void* (Req*)` | Leído (asm) | CXUncompressLZ(req+0x5c → req+0x58) si tipo 0x10; DCStoreRange; flag\|=0x20 |
| ResMgr_FinishRequest | 0x80034ff0 | `BOOL (Req*)` | Leído | si flag&0x40: tamaño descomprimido, aloca, OSResumeThread(req+0x60) (0x801403f0); si flag&0x20: mete en la caché, DVDClose, desenlaza y libera |
| ResMgr_Poll | 0x800367d0 | `BOOL (u32 handle)` | Leído | valida handle (0x8003b700) y llama FinishRequest; la sondean cada cuadro 0x80011270, 0x80013d10, 0x800111a0, 0x8005da70, 0x8005e580 |
| ResMgr_CancelRequest | 0x80035330 | `void (Req*)` | Leído | DVDCancel(req+0x18), espera flag (OSSleepTicks), libera, DVDClose |
| ResMgr_Cancel | 0x80036830 | `BOOL (u32 handle)` | Leído | |
| ResMgr_SetFlag10 / SetFlag4 | 0x80036710 / 0x80036770 | `void (u32 handle)` | Leído | marcan «añadir ref.» / «pin» al terminar |
| ResMgr_Release | 0x800370a0 | `BOOL (void* data)` | Leído | busca el bloque por dirección, refcnt−−, libera si llega a 0 |
| ResMgr_GC | 0x800368a0 | `void (void)` | Leído | libera entradas con refcnt<1; la llama SceneStack_Update 0x80028d90 |
| MEMAllocFromAllocator | 0x80169d90 | `void* (MEMAllocator*, u32)` | Leído | `(*a->func->alloc)(a,size)` |
| MEMFreeToAllocator | 0x80169da0 | `void (MEMAllocator*, void*)` | Leído | `(*a->func->free)(a,p)` |
| CXGetUncompressedSize | 0x80169ef0 | `u32 (const void*)` | Leído | 24 bits LE de la cabecera; si es 0, el u32 LE siguiente |
| CXUncompressLZ | 0x80169f30 | `void (const void* src, void* dst)` | Leído | LZ77 de Nintendo (cx.a): tipo 0x10 (LZ10) y, si el nibble bajo ≠0, el modo extendido 0x11 (LZ11: longitudes +0x111 / +0x11 / +1); ventana de 4 KB |

Respuesta corta: **el sufijo es ".lz" y el descompresor es CXUncompressLZ (LZ10/LZ11), no SZS/Yaz0.**

#### 2.2 Petición asíncrona del juego (0x380 bytes)

| Campo | Desplazamiento | Tipo | Evidencia |
|---|---|---|---|
| entrynum | 0x00 | s32 | clave de la caché |
| esLZ | 0x04 | u8 | |
| heapId | 0x08 | s32 | |
| handle (vtable/obj) | 0x0C / 0x10 | | 0x8003b350 |
| next | 0x14 | Req* | lista 0x802f5df0 |
| DVDFileInfo | 0x18 | DVDFileInfo (0x3C) | cb.userData (+0x44) = req; startAddr +0x48, length +0x4C |
| tamaño (redondeado) | 0x54 | u32 | |
| búfer destino | 0x58 | void* | |
| búfer comprimido | 0x5C | void* | ≠0 si `.lz` |
| hilo de descompresión | 0x60 | OSThread (0x318) | |
| flags | 0x378 | u8 | 0x80 leído, 0x40 falta descomprimir, 0x20 listo, 0x10 ref, 0x08 cancelado, 0x04 pin |

#### 2.3 ARC (arc.a) y nw4r

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| ARCInitHandle | 0x80174470 | `BOOL (void* arc, ARCHandle*)` | Leído+Cadena | magia 0x55AA382D, OSPanic «ARCInitHandle: bad archive format» |
| ARCOpen | 0x80174510 | `BOOL (ARCHandle*, const char*, ARCFileInfo*)` | Leído+Cadena | «Warning: ARCOpen(): file '%s' was not found…» |
| ARCFastOpen | 0x801747c0 | `BOOL (ARCHandle*, s32, ARCFileInfo*)` | Firma | |
| ARCConvertPathToEntrynum | 0x80174810 | `s32 (ARCHandle*, const char*)` | Leído | igual a la de DVD sobre la FST del U8 |
| entryToPath (static) | 0x80174a90 | | Leído | recursiva, arma la ruta para el aviso |
| ARCGetStartAddrInMem | 0x80174c60 | `void* (ARCFileInfo*)` | Leído | handle->arc + fi->startOffset |
| ARCGetLength | 0x80174c80 | `u32 (ARCFileInfo*)` | Leído | fi+8 |
| ARCClose | 0x80174c90 | `BOOL (ARCFileInfo*)` | Leído | return 1 |
| ARCChangeDir | 0x80174ca0 | | Firma | |
| ARCOpenDir | 0x80174d00 | | Firma | |
| ARCReadDir | 0x80174d80 | `BOOL (ARCDir*, ARCDirEntry*)` | Leído | salta «.», rellena {handle, entry, isDir, name} |
| ARCCloseDir | 0x80174e40 | `BOOL (ARCDir*)` | Leído | return 1 |
| nw4r::ut::DvdFileStream::DvdFileStream(s32) | 0x8011c420 | | Leído | vtable 0x802108f8; DVDFastOpen(entry, this+0x28); prio +0x68 = 2 |
| nw4r::ut::DvdFileStream::DvdFileStream(const DVDFileInfo*, bool) | 0x8011c4e0 | | Leído | copia 15 palabras (0x3C) del DVDFileInfo |
| nw4r::ut::DvdFileStream::~DvdFileStream | 0x8011c610 | | Inferido | vtable[1] |
| nw4r::ut::DvdFileStream::Close | 0x8011c690 | | Leído | DVDClose(this+0x28) |
| nw4r::ut::DvdFileStream::Read | 0x8011c6e0 | | Leído | DVDReadPrio(this+0x28,…,pos,prio) |
| nw4r::ut::DvdFileStream::ReadAsync | 0x8011c770 | | Leído | DVDReadAsyncPrio(…, cb 0x8011c3c0, prio) |
| nw4r::ut::DvdFileStream::Peek / PeekAsync | 0x8011c870 / 0x8011c8b0 | | Leído | |
| nw4r::ut::DvdFileStream::Seek / Cancel / CancelAsync | 0x8011c930 / 0x8011c940 / 0x8011c950 | | Leído | CancelAsync → DVDCancelAsync(cb 0x8011c3f0) |
| nw4r::ut::DvdLockedFileStream::DvdLockedFileStream(s32) | 0x8011ca00 | | Leído | vtable 0x80210960; mutex estático 0x8028cfa8, cola 0x802f6068 |
| nw4r::ut::DvdLockedFileStream::DvdLockedFileStream(const DVDFileInfo*, bool) | 0x8011ca90 | | Inferido | par del anterior |
| nw4r::snd::DvdSoundArchive::~DvdSoundArchive | 0x800ff610 | | Leído | vtable 0x80210140 |
| nw4r::snd::DvdSoundArchive::Open | 0x800ff6a0 | `bool (const char*)` | Leído | DVDConvertPathToEntrynum + DVDFastOpen + DVDReadPrio(0x40 de cabecera) |
| nw4r::snd::DvdSoundArchive::Close | 0x800ff7f0 | | Leído | |
| nw4r::snd::DvdSoundArchive::OpenStream | 0x800ff8f0 | | Leído | crea DvdFileStream (vtable 0x802100d8) |
| DvdSoundArchive::LoadHeader / LoadLabelStringData | 0x800ff9c0 / 0x800ffa50 | | Leído | DVDReadPrio |

No hay `EGG::DvdFile` (no hay cadenas EGG). El juego no usa nw4r para sus propios archivos; usa su ResMgr (2.1).

---

### 3. NAND (nand.a) y el guardado

#### 3.1 Funciones

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| nandCreate | 0x8016ad30 | | Leído | ISFS_CreateFile(Async) 0x80178810/0x80178910 |
| NANDCreate | 0x8016ae70 | `s32 (const char*, u8 perm, u8 attr)` | Leído | nandCreate(…,async=0,priv=0) |
| NANDPrivateCreate | 0x8016aef0 | | Leído | priv=1 |
| NANDPrivateCreateAsync | 0x8016af70 | | Leído | RFL |
| NANDDelete | 0x8016aff0 | `s32 (const char*)` | Leído | nandIsPrivatePath + ISFS_Delete |
| NANDPrivateDelete | 0x8016b0a0 | | Leído | |
| NANDPrivateDeleteAsync | 0x8016b140 | | Firma | |
| NANDRead | 0x8016b200 | `s32 (NANDFileInfo*, void*, u32)` | Leído | ISFS_Read 0x80178d00 |
| NANDReadAsync | 0x8016b270 | | Leído | ISFS_ReadAsync 0x80178d20 |
| NANDWrite | 0x8016b2f0 | `s32 (NANDFileInfo*, const void*, u32)` | Leído | ISFS_Write 0x80178dd0 |
| NANDWriteAsync | 0x8016b360 | | Leído | ISFS_WriteAsync 0x80178df0 |
| NANDSeek | 0x8016b3e0 | `s32 (NANDFileInfo*, s32, s32 whence)` | Leído | IOS_Seek |
| NANDSeekAsync | 0x8016b480 | | Leído | ISFS_SeekAsync |
| nandCreateDir | 0x8016b530 | | Leído | ISFS_CreateDir(Async) |
| NANDPrivateCreateDirAsync | 0x8016b700 | | Leído | |
| nandMove | 0x8016b780 | | Leído | ISFS_Rename(Async) |
| NANDMove | 0x8016b930 | `s32 (const char* path, const char* destDir)` | Leído | |
| nandGetLengthCallback | 0x8016b9a0 | | Leído | |
| NANDGetLengthAsync | 0x8016ba20 | | Leído | ISFS_GetFileStatsAsync 0x80178ba0 (NANDGetLength síncrona no está enlazada) |
| nandComposePerm / nandSplitPerm | 0x8016bab0 / 0x8016bb10 | | Firma / Leído | |
| nandGetStatus | 0x8016bba0 | | Leído | ISFS_GetAttr(Async) |
| NANDPrivateGetStatus | 0x8016bd80 | | Leído | |
| NANDPrivateGetStatusAsync | 0x8016bdf0 | | Firma | |
| NANDSetUserData / NANDGetUserData | 0x8016be80 / 0x8016be90 | | Inferido | 8 bytes, usadas por RFL sobre el bloque de comando |
| nandOpen | 0x8016c1e0 | | Leído | ISFS_Open / ISFS_OpenAsync |
| NANDOpen | 0x8016c2f0 | `s32 (const char*, NANDFileInfo*, u8 mode)` | Leído | modo 1 lectura, 2 escritura; marca fi+0x8A=1 |
| NANDPrivateOpen | 0x8016c380 | | Leído | priv=1 |
| NANDOpenAsync | 0x8016c410 | | Leído | |
| NANDPrivateOpenAsync | 0x8016c490 | | Leído | la usa SC para SYSCONF |
| NANDClose | 0x8016c590 | `s32 (NANDFileInfo*)` | Leído | IOS_Close |
| NANDCloseAsync | 0x8016c600 | | Leído | |
| NANDPrivateSafeOpenAsync | 0x8016c690 | | Inferido | envoltorio de 0x8016c6c0; lo usa RFL |
| nandSafeOpenAsync / nandSafeOpenCallback / nandReadOpenCallback | 0x8016c6c0 / 0x8016c830 / 0x8016cc00 | | Leído/Inferido | |
| NANDSafeCloseAsync / nandSafeCloseCallback | 0x8016cca0 / 0x8016cdb0 | | Leído | |
| nandIsInitialized | 0x8016d4a0 | | Leído | estado 0x802f6650 == 2 |
| nandConvertErrorCode | 0x8016d4e0 | `s32 (s32 isfsErr)` | Leído+Cadena | tabla 0x801edf18 (41 pares); registra en /shared2/test2/nanderr.log |
| NANDInit | 0x8016d810 | `s32 (void)` | Leído+Cadena | ISFS_OpenLib, ES_GetTitleId, ES_GetDataDir → home 0x802aa160; cadena «<< RVL_SDK - NAND … >>»; OSRegisterShutdownFunction |
| nandOnShutdown | 0x8016d950 | | Inferido | ISFS_ShutdownAsync 0x80178f40 |
| NANDGetHomeDir | 0x8016da30 | `s32 (char*)` | Leído | strcpy(out, 0x802aa160) |
| nandGetType / NANDPrivateGetTypeAsync | 0x8016dad0 / 0x8016ddb0 | | Inferido | ISFS_ReadDir(Async) |
| NANDInitBanner | 0x8016de90 | `void (NANDBanner*, u32 flag, const u16* title, const u16* comment)` | Leído | memset 0xF0A0, magia 'WIBN' (0x5749424E) |
| NANDCheck | 0x8016e030 | `s32 (u32 blocks, u32 inodes, u32* answer)` | Leído | límites 0x400 bloques / 0x21 inodos de usuario |
| NANDLoggingAddMessageAsync | 0x8016e1a0 | | Inferido+Cadena | «/shared2/test2/nanderr.log» |

#### 3.2 Guardado de Wii Party (en los REL, no en el DOL)

| Función | Dirección (Ghidra) | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| Save_DeleteAll | menu 0x80350f00 | `BOOL (void)` | Leído+Cadena | NANDOpen("wiiparty.bin") / "banner.bin"; NANDDelete de ambos |
| Save_LoadAtBoot | menu 0x80351000 | `BOOL (void)` | Leído+Cadena | lee 0x14000 de "wiiparty.bin"; valida u16[0] == versión de 0x80231d68 y la suma; memcpy(0x80231d68, buf, 0x10640); compara banner.bin (0xF0A0) y lo reescribe si difiere. Llamada por 0x80310f60 (arranque del menú) |
| Save_Write | menu 0x80351200 (= mr001 0x8035f190) | `BOOL (void)` | Leído+Cadena | NANDCheck(5,1); NANDCreate("/tmp/wiiparty.bin",0x3F,0) → escribe 0x14000 → NANDGetHomeDir → NANDMove al home; si falla, escribe directo en "wiiparty.bin"; luego banner |
| Save_Thread | menu 0x80350ec0 (= mr001 0x8035f150) | `void* (void*)` | Leído | entrada de OSCreateThread(…, pila 0x4000, prio 0x1E, detach); pone 0x802f5e8a=1 mientras guarda |
| Save_WriteBanner | menu 0x80351760 (= mr001 0x8035f6a0) | | Leído | NANDCheck(4,1); "/tmp/banner.bin" + NANDMove |
| Save_BuildBanner | menu 0x803519c0 (= mr001 0x8035f900) | | Leído | NANDInitBanner + íconos /layout/banner/icon0-7.brtex |
| Save_ReadFile / Save_WriteFile | menu 0x80351ba0 / 0x80351c60 (= mr001 0x8035fa50 / 0x8035fb10) | `BOOL (const char*, void*, u32)` | Leído | NANDOpen(1/2) + NANDRead/NANDWrite + NANDClose |
| Save_Checksum | 0x8000e880 | `BOOL (const u32* save)` | Leído | suma u32 de las palabras [0, 0x418F) == palabra 0x418F (desplazamiento 0x1063C) |

Datos: **ruta = `<home>/wiiparty.bin` y `<home>/banner.bin`**, home = `/title/00010000/53555045/data` (ES_GetDataDir del
título 00010000-'SUPE'). wiiparty.bin ocupa 0x14000 bytes (5 bloques de 16 KB); los primeros 0x10640 son la estructura
global en 0x80231d68 (u16 de versión al inicio, suma en +0x1063C), el resto va en cero. banner.bin ocupa 0xF0A0 bytes
('WIBN', 8 íconos). Se lee **solo en el menú al arrancar** (0x80351000) y se escribe desde un hilo de guardado
en `menu` y en `mr001` (tablero de Isla). Usa la API no privada (rutas relativas → home).

---

### 4. SC (sc.a, SYSCONF)

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| SCInit | 0x8016ea90 | `void (void)` | Firma+Cadena | «<< RVL_SDK - SC … >>»; NANDInit; SCReloadConfFileAsync(0x802aa660, 0x4000) |
| SCCheckStatus | 0x8016eb30 | `u32 (void)` | Leído | estado 0x802f6668: 3→parsea (ParseConfBuf) →0; 1 ocupado; 2 error |
| SCReloadConfFileAsync | 0x8016ec50 | `s32 (u8* buf, u32 size, cb)` | Leído+Cadena | lee "/shared2/sys/SYSCONF" (0x801ee288) a buf y "/title/00000001/00000002/data/setting.txt" (0x801ee2a0) a 0x80003800 (0x100) con NANDPrivateOpenAsync |
| OpenCallbackFromReload / ReadCallbackFromReload / CloseCallbackFromReload | 0x8016ed70 / 0x8016ee40 / 0x8016ef30 | | Firma | |
| FinishFromReload | 0x8016efc0 | | Leído | pasa al archivo siguiente; al final estado=3 y *(u8*)0x800038FF=0 |
| ParseConfBuf | 0x8016f100 | `s32 (u8*, u32)` | Leído | magia "SCv0" (0x802f5b00) / "SCed" (0x802f5b08 en 0x3FFC); tabla de nombres 0x80228e58 (38 ítems) |
| UnpackItem | 0x8016f350 | | Inferido | |
| DeleteItemByID / CreateItemByID | 0x8016f4d0 / 0x8016f670 | | Inferido | |
| SCFindByteArrayItem / SCReplaceByteArrayItem | 0x8016f8f0 / 0x8016f9d0 | | Firma | |
| SCFindU8Item / SCFindS8Item / SCFindU32Item | 0x8016fb00 / 0x8016fbe0 / 0x8016fcc0 | `BOOL (void*, SCItemID)` | Leído | tipo 0x60 (BYTE) / 0x60 / 0xA0 (LONG) |
| SCReplaceU8Item | 0x8016fda0 | | Leído | |
| SCFlushAsync | 0x8016fec0 | | Inferido | escribe /shared2/sys/SYSCONF (WPADSaveConfig) |
| SCGetAspectRatio | 0x80170420 | `u8 (void)` | Leído | ID 1 IPL.AR; 0 por defecto (4:3), 1 = 16:9. Lo usa el juego (0x80072620/0x80072810) |
| SCGetDisplayOffsetH | 0x80170480 | `s8 (void)` | Firma | ID 5 IPL.DH |
| SCGetEuRgb60Mode | 0x80170500 | `u8 (void)` | Leído | ID 6 IPL.E60, por defecto 0 (juego 0x80072190) |
| SCGetIdleMode | 0x80170560 | `BOOL (SCIdleMode*)` | Leído | ID 9 IPL.IDL, 2 bytes |
| SCGetLanguage | 0x80170570 | `u8 (void)` | Firma | ID 11 IPL.LNG; si falta: área JPN→0, otra→1; >9 → 1 |
| SCGetScreenSaverMode | 0x801705e0 | `u8 (void)` | Leído | ID 15 IPL.SSV, por defecto 1 (lo usa VI) |
| SCGetSoundMode | 0x80170640 | `u8 (void)` | Leído | ID 17 IPL.SND, por defecto 1 (estéreo), 0..2 |
| SCGetCounterBias | 0x801706a0 | `u32 (void)` | Leído | ID 0 IPL.CB, por defecto 0x0B49D800 (lo usa OS) |
| SCGetBtDeviceInfoArray / SCSetBtDeviceInfoArray | 0x801706e0 / 0x801706f0 | | Leído | ID 28 BT.DINF, 0x461 bytes |
| SCGetBtCmpDevInfoArray / SCSetBtCmpDevInfoArray | 0x80170700 / 0x80170710 | | Leído | ID 29 BT.CDIF, 0x205 bytes |
| SCGetBtDpdSensibility | 0x80170720 | `u32 (void)` | Firma | ID 30 BT.SENS; por defecto 2, se recorta a 1..5 |
| SCGetWpadMotorMode / SCSetWpadMotorMode | 0x80170790 / 0x801707f0 | | Leído | ID 32 BT.MOT, por defecto 1 |
| SCGetWpadSensorBarPosition | 0x80170800 | `u8 (void)` | Leído | ID 33 BT.BAR; por defecto 0 (abajo) |
| SCGetWpadSpeakerVolume / SCSetWpadSpeakerVolume | 0x80170860 / 0x801708c0 | | Leído | ID 31 BT.SPKV, por defecto 0x59, máx. 0x7F |
| __SCF1 (decodificador de setting.txt) | 0x801708d0 | `BOOL (const char* key, char* out, u32)` | Leído | XOR con clave rotativa 0x73B5DBFA sobre 0x80003800..0x800038FF |
| SCGetProductAreaSub | 0x80170a40 | `s8 (void)` | Leído | clave "AREA" (0x802f5b10), tabla 0x80228fb0 |
| SCGetProductGameRegion | 0x80170ad0 | `s8 (void)` | Leído | clave "GAME" (0x802f5b18), tabla 0x80228ff8 |
| SCGetProgressiveMode | — | | no encontrada | no hay lector del ID 14 (IPL.PGS) en el DOL; no está enlazada |

Globales: búfer SYSCONF 0x802aa660 (0x4000), estado 0x802f6668, nº de ítems 0x802f6670, tabla de offsets 0x802f6678.

---

### 5. RFL (Mii), en el código del juego 0x8009a110–0x800a4360 (sin firmas de Dolphin)

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| RFLGetWorkSize | 0x8009a110 | `u32 (BOOL deluxTex)` | Leído | 0x4D328 / 0x66328 |
| RFLInitResAsync | 0x8009a130 | `RFLErrcode (void* work, void* res, u32 resSize, BOOL deluxTex)` | Leído+Cadena | OSRegisterVersion(«<< RVL_SDK - RFL … >>» vía 0x802f56a8); gestor global 0x802f5f00; montones con MEMCreateExpHeapEx; res≠NULL ⇒ loader+0x98=1 (recursos en memoria); RFLiBootLoadAsync |
| RFLInitRes | 0x8009a4d0 | `RFLErrcode (…)` | Leído | InitResAsync + espera activa mientras RFLGetAsyncStatus()==6 (BUSY) |
| RFLExit | 0x8009a570 | `void (void)` | Leído | espera, guarda último error (0x802f56ac) y razón (0x802f5f04), destruye montones |
| RFLiBootLoadCallback | 0x8009a700 | | Leído | |
| RFLAvailable | 0x8009a930 | `BOOL (void)` | Leído | gestor ≠ NULL |
| RFLiAlloc32 / RFLiFree | 0x8009a950 / 0x8009a970 | | Leído | montón gestor+0xC |
| RFLiGetDBManager | 0x8009a980 | | Leído | gestor+0x10 (→ búfer de la base, 0x1F1E0) |
| RFLiGetHDBManager | 0x8009a9a0 | | Inferido | gestor+0x16C |
| RFLiGetLoader | 0x8009a9c0 | | Leído | gestor+0xC0 |
| RFLiIsWorking / RFLiSetWorking | 0x8009a9e0 / 0x8009aa00 | | Leído | gestor+0x1B20 |
| RFLiGetManager | 0x8009aa10 | | Leído | *0x802f5f00 |
| RFLGetAsyncStatus | 0x8009aa20 | `RFLErrcode (void)` | Leído | 6 si trabajando; 5 si flags 4\|8; si no gestor+0x1B2C |
| RFLiGetAccInfo | 0x8009aab0 | `RFLiAccInfo* (RFLiFileType)` | Inferido | gestor+0x1B40+t*0x1E0 |
| RFLiGetCtrlBufManager | 0x8009aae0 | | Inferido | gestor+0x1AAC |
| RFLGetLastReason / RFLiGetLastErrCode | 0x8009ab00 / 0x8009ab20 | | Inferido | +0x1B24 / +0x1B34 (código NAND) |
| RFLiSetFileBroken | 0x8009ab40 | `void (int bit)` | Inferido | gestor+0x1B28 \|= 1<<bit |
| RFLiNotFoundError / RFLiNeedRepairError | 0x8009ab70 / 0x8009ab90 | | Inferido | bit 0 / bit 1 de +0x1B28 |
| RFLGetArcFilePath (?) | 0x8009abb0 | `const char* (void)` | Leído+Cadena | devuelve "/RFL_Res.dat" (0x8020ee08), nombre dentro de RFLRes01.arc |
| RFLiLoadResourceHeader / RFLiGetResource (NAND) | 0x8009b190 / 0x8009b230 | | Leído | solo abren /shared2/FaceLib/RFL_Res.dat si loader+0x98==0; aquí no ocurre |
| RFLiOpenAsync | 0x8009c550 | `RFLErrcode (RFLiFileType, u8 mode, cb)` | Leído | ruta = tabla 0x802f56b8[tipo]: 0 → "/shared2/menu/FaceLib/RFL_DB.dat", 1 → ".../RFL_Res.dat"; NANDPrivateSafeOpenAsync con búfer 0x2000; si no existe y modo≠1 → NANDPrivateCreateAsync |
| RFLiReadAsync | 0x8009cd40 | `(type, void* buf, u32 size, cb, u32 off)` | Inferido | |
| RFLiCloseAsync | 0x8009d040 | | Inferido | |
| RFLSetCoordinate | 0x8009d4a0 | `void (RFLCoordinate up, RFLCoordinate front)` | Inferido | producto vectorial, gestor+0x1F14.. |
| RFLGetModelBufferSize | 0x8009d600 | `u32 (RFLResolution, u32 exprFlags)` | Leído | cuenta bits de expresión; +0x8260 |
| RFLInitCharModel | 0x8009d6e0 | `RFLErrcode (RFLCharModel*, RFLDataSource, RFLMiddleDB*, u16 idx, void* buf, RFLResolution, u32 expr)` | Inferido | RFLiPickupCharInfo + 0x8009d750 |
| RFLSetMtx | 0x8009dac0 | `void (RFLCharModel*, const Mtx)` | Leído | PSMTXCopy + matriz normal |
| RFLSetExpression | 0x8009db10 | `void (RFLCharModel*, RFLExpression)` | Leído | model+0x60 |
| RFLGetExpressionFlag (?) | 0x8009db20 | | Inferido | tabla 0x801e8a38 |
| RFLLoadDrawSetting | 0x8009de90 | `void (const RFLDrawSetting*)` | Inferido | GXClearVtxDesc/SetVtxDesc pos/nrm/tex |
| RFLLoadMaterialSetting (?) | 0x8009df60 | | Inferido | TEV |
| RFLDrawOpaCore (?) | 0x8009e020 | | Inferido | dibuja forma sin textura de cara |
| RFLDrawXluCore (?) | 0x8009e4a0 | | Inferido | carga la textura de la cara (GXLoadTexObj model+0x6C+expr*4) |
| RFL (dibujo con lista propia) | 0x8009f510 | | Inferido | |
| RFLMakeIcon (?) | 0x800a2040 | | Inferido | pickup + 0x800a20c0 |
| RFLiInitDatabase | 0x800a25f0 | | Leído | aloca 0x1F1E0 y formatea |
| RFLiDBLoadDoneCb / RFLiDBReadCb / RFLiDBOpenCb | 0x800a2660 / 0x800a26d0 / 0x800a2800 | | Leído | Open: −12 ⇒ flag «no encontrado» (bit 0); Read: arranca la verificación CRC con OSSetPeriodicAlarm |
| RFLiBootLoadAsync | 0x800a2910 | | Leído | RFLiOpenAsync(DB, lectura, 0x800a2800) |
| RFLiGetOfficialCharData (?) | 0x800a29e0 | `RFLiCharData* (u16 idx)` | Leído | idx<100; createID (+0x18/+0x1C) ≠0; RFLiCheckValidInfo; nombre |
| RFLIsAvailableOfficialData | 0x800a3060 | `BOOL (u16 idx)` | Leído | idx<100 && 0x800a29e0≠0 |
| RFLiCheckDBCrc (alarma) | 0x800a3360 | | Leído | CRC‑16 polinomio 0x1021, valor inicial 0, en trozos de 0x1400 bytes por alarma |
| RFLGetMiddleDBBufferSize | 0x800a37b0 | `u32 (u16 n)` | Leído | n<<6 |
| RFLInitMiddleDB | 0x800a37c0 | `void (RFLMiddleDB*, RFLMiddleDBType, void* buf, u16 n)` | Leído | tipos 0..5 |
| RFLAddMiddleDBStoreData | 0x800a3a30 | `RFLErrcode (RFLMiddleDB*, const RFLStoreData*)` | Inferido | |
| RFLiGetDefaultData (?) | 0x800a3ac0 | | Inferido | copia de 0x801e8b90 + i*0x4A |
| RFLiCheckValidInfo | 0x800a3ae0 | | Inferido | |
| RFLiPickupCharInfo | 0x800a4100 | `RFLErrcode (RFLiCharInfo*, RFLDataSource, RFLMiddleDB*, u16)` | Leído | fuente 0 oficial, 2..5 mandos, 6 por defecto, 7 MiddleDB |
| RFLGetAdditionalInfo (cuerpo) | 0x800a4240 | | Leído | sanea nombres (<0x20 o 0x7F → '?') si r7≠0 |
| RFLGetAdditionalInfo | 0x800a4350 | `RFLErrcode (RFLAdditionalInfo*, RFLDataSource, RFLMiddleDB*, u16)` | Leído (asm) | `li r7,1; b 0x800a4240` |
| RFLiFormatDB | 0x800a4360 | `void (void)` | Leído | 'RNOD' en 0, bit 31 de la palabra en 0x1CEC, 'RNHD' en 0x1D00, u16 0xFFFF en 0x1D04/0x1D06, 10000 entradas ocultas de 0xC desde 0x1D08 |
| RFLGetStoreData, RFLMakeTex, RFLInitMiddleDB‑Async, RFLUpdateMiddleDBAsync | — | | no encontradas | ningún llamador del juego; no se identificaron |

Uso del juego (**Game_MiiInit 0x8006b990**, llamada desde `main`):
1. `Game_LoadRFLRes` 0x8006c270: ResMgr_Get("/RFL/Resource/RFLRes01.arc", heap 4) **del disco**; ARCInitHandle +
   ARCOpen(handle, "/RFL_Res.dat") → guarda ARCGetStartAddrInMem y ARCGetLength.
2. RFLInitRes(work, res, resSize, TRUE) → lee **de la NAND** `/shared2/menu/FaceLib/RFL_DB.dat` (0x1F1E0 bytes con
   NANDPrivateSafeOpenAsync + lectura asíncrona) y comprueba la CRC con una alarma periódica.
3. Recorre los 100 índices con RFLIsAvailableOfficialData y guarda los válidos en 0x80246eb0 (cuenta 0x802f5e9c).
4. Carga "/RFL/RSD/mii_rsd.bin" **del disco** (entradas RFLStoreData de 0x4C) a una MiddleDB tipo 4 en 0x80246f90
   (Miis invitados/CPU).

Formato que la VM debe sintetizar para `RFL_DB.dat` (al menos los primeros **0x1F1E0** bytes; el SDK solo lee esos):
- 0x0000: 'RNOD'.
- 0x0004 + i*0x4A (i = 0..99): RFLiCharData (0x4A): +0x00 u16 flags (sexo, mes, día, color favorito, favorito),
  +0x02 nombre UTF‑16BE[10], +0x16 altura, +0x17 peso, +0x18 createID[8] (debe ser ≠0), +0x20.. rasgos (cara, pelo, cejas,
  ojos, nariz, boca, gafas, vello, lunar), +0x36 creador UTF‑16BE[10].
- 0x1CEC: u32 con el bit 31 puesto (como lo deja RFLiFormatDB).
- 0x1D00: 'RNHD'; 0x1D04/0x1D06: u16 0xFFFF; 0x1D08: 10000 × 0xC (u16 en +8 y +0xA con 0x7FFF).
- 0x1F1DE: CRC‑16/XMODEM (polinomio 0x1021, valor inicial 0, big‑endian) de [0, 0x1F1DE). La rutina de 0x800a3360
  pasa por el archivo entero, CRC incluida, y exige que el resultado sea 0.

---

### 6. IPC / IOS (ipc.a, fs.a, es)

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| IPCInit | 0x80175470 | | Firma | |
| __ios_Ipc2 (IOSSendRequest) | 0x80175af0 | `s32 (IOSRequest*, s32 async)` | Leído | embudo único: cola de 0x30 peticiones en 0x802b2670; síncrono: OSSleepThread(req+0x2C) y devuelve req+4 |
| IOS_OpenAsync | 0x80175d60 | | Leído | cmd 1 (solo ISFS_OpenAsync) |
| IOS_Open | 0x80175e80 | `s32 (const char*, u32 mode)` | Leído | cmd 1, ruta física en +0xC |
| IOS_CloseAsync / IOS_Close | 0x80175fb0 / 0x80176070 | | Firma / Leído | cmd 2 |
| IOS_ReadAsync / IOS_Read | 0x80176120 / 0x80176220 | | Firma / Leído | cmd 3 (DCInvalidateRange) |
| IOS_WriteAsync / IOS_Write | 0x80176330 / 0x80176430 | | Firma / Leído | cmd 4 |
| IOS_SeekAsync / IOS_Seek | 0x80176540 / 0x80176620 | | Firma / Leído | cmd 5 |
| IOS_IoctlAsync / IOS_Ioctl | 0x80176710 / 0x80176850 | | Firma / Leído | cmd 6 |
| __ios_Ioctlv / IOS_IoctlvAsync / IOS_Ioctlv | 0x80176980 / 0x80176ac0 / 0x80176bb0 | | Firma | cmd 7 |
| IOS_IoctlvReboot | 0x80176c90 | | Inferido | la usa ES_LaunchTitle |
| iosCreateHeap / iosAllocAligned / iosFree | 0x80176fc0 / 0x801770f0 (thunk 0x801772f0) / 0x80177300 | | Firma / Inferido | montón IPC *0x802f5b5c (peticiones de 0x40) |
| ISFS_OpenLib | 0x80177900 | | Leído+Cadena | IOS_Open("/dev/fs") (0x802f5b68) → fd 0x802f5b60 |
| ISFS_CreateDir / ISFS_CreateDirAsync | 0x80177bb0 / 0x80177cb0 | | Leído | ioctl 3 |
| ISFS_ReadDir / ISFS_ReadDirAsync | 0x80177db0 / 0x80177f10 | | Inferido | ioctlv 4 |
| ISFS_GetAttr / Async | 0x80178060 / 0x801781c0 | | Firma | ioctl 6 |
| ISFS_Delete / Async | 0x80178300 / 0x801783e0 | | Firma | ioctl 7 |
| ISFS_Rename / ISFS_RenameAsync | 0x801784b0 / 0x801785c0 | | Firma / Inferido | ioctl 8 |
| ISFS_GetUsage | 0x801786d0 | | Firma | ioctlv 0xC |
| ISFS_CreateFile / Async | 0x80178810 / 0x80178910 | | Inferido | ioctl 9 |
| ISFS_Open / Async | 0x80178a10 / 0x80178ae0 | | Firma | |
| ISFS_GetFileStatsAsync | 0x80178ba0 | | Inferido | ioctl 0xB sobre el fd |
| ISFS_Seek / SeekAsync | 0x80178c60 / 0x80178c70 | | Leído / Firma | |
| ISFS_Read / ReadAsync | 0x80178d00 / 0x80178d20 | | Inferido | |
| ISFS_Write / WriteAsync | 0x80178dd0 / 0x80178df0 | | Inferido | |
| ISFS_Close / CloseAsync | 0x80178ea0 / 0x80178eb0 | | Leído / Firma | |
| ISFS_ShutdownAsync | 0x80178f40 | | Inferido | ioctl 0xD |
| ESP_InitLib / ESP_CloseLib | 0x80174e50 / 0x80174eb0 | | Leído+Cadena | IOS_Open("/dev/es") (0x802f5b50) → fd 0x802f5b48 |
| ES_LaunchTitle | 0x80174f00 | | Inferido | ioctlv 8 por IoctlvReboot |
| ES_GetTicketViews | 0x80174fa0 | | Inferido | ioctlv 0x12/0x13 |
| ES_DiGetTicketView | 0x801750c0 | | Inferido | ioctlv 0x1B (DVDInit) |
| ES_DiGetTmd | 0x80175170 | | Inferido | ioctlv 0x39/0x3A (DVDInit) |
| ES_GetDataDir | 0x80175260 | | Inferido | ioctlv 0x1D (NANDInit) |
| ES_GetTitleId | 0x80175300 | | Firma | ioctlv 0x20 |
| ES_GetConsumption | 0x801753a0 | | Inferido | ioctlv 0x16 |
| IUSB_OpenDevice | 0x80198270 | | Leído+Cadena | IOS_Open(sprintf("/dev/usb/%s/%x/%x")) → /dev/usb/oh1/57e/305 (Bluetooth) |

Petición IOS (0x40 bytes): +0 cmd (1 open, 2 close, 3 read, 4 write, 5 seek, 6 ioctl, 7 ioctlv), +4 result, +8 fd,
+0xC..+0x1C argumentos (**direcciones físicas**: virtual − 0x80000000), +0x20 callback `s32 cb(s32 result, void* arg)`,
+0x24 arg, +0x28 relaunch, +0x2C OSThreadQueue (síncrono).

Dispositivos que abre el DOL: `/dev/di` (DVDLowInit), `/dev/es` (ESP_InitLib), `/dev/fs` (ISFS_OpenLib),
`/dev/stm/immediate` y `/dev/stm/eventhook` (OS, 0x80141490), `/dev/net/kd/request` (OSInit vía 0x80142300) y
`/dev/net/kd/time` (0x80142750), `/dev/usb/oh1/57e/305` (IUSB/BTE para los Wiimote). Archivos NAND que toca el SDK
además del juego: /shared2/sys/SYSCONF, /title/00000001/00000002/data/setting.txt, …/play_rec.dat y …/state.dat (OS),
/shared2/sys/NANDBOOTINFO (OSLaunch), /shared2/test2/nanderr.log y dvderror.dat (registros de errores),
/shared2/menu/FaceLib/RFL_DB.dat.

Tabla de errores ISFS→NAND (0x801edf18): −102→−1, −103→−4, −105→−6 (EXISTS), −106→−12 (NOEXISTS), −101→−8, −107→−11,
−108→−9, −109→−10, −110→−16, −111→−14, −115→−13, −116→−15, −118→−3, −119→−128; errores IOS: −1→−1, −2→−6, −4→−8,
−6→−12, −8→−3, −12→−5 (ECC), −22→−2. Los códigos −9, −12, −114, −116, −117 además escriben en nanderr.log.

---

### Notas para isla-vm

**DVD (servir archivos).**
- Corte recomendado: **DVDReadPrio 0x80155f40 + DVDReadAsyncPrio 0x80155e50**. Son las únicas dos entradas de lectura
  que usan el juego, ResMgr, el cargador de REL y nw4r (snd/ut). DVDReadAbsAsyncPrio 0x8015a0e0 solo la llaman ellas y el
  reinicio del OS (0x80139dd0). La capa del juego (0x80037350/0x80035520/0x800361c0) es más alta, pero tiene caché,
  hilos y `.lz`; mejor dejarla nativa.
- La identidad del archivo sale del `DVDFileInfo`: `fi+0x30` = startAddr **en palabras** (offset de la FST, ya >>2) y
  `fi+0x34` = longitud. El offset que pide el juego está en bytes. La VM mapea startAddr → archivo con su propia FST.
- **FST**: ponla en RAM alta, escribe *(0x80000038) = dirección de la FST y *(0x8000003C) = tamaño máximo **antes de DVDInit**.
  Con la FST real del disco (`fst.bin` de la partición) DVDConvertPathToEntrynum y DVDFastOpen corren nativas sin tocar nada.
  También sirve una FST sintética: entradas de 0xC con offsets inventados pero coherentes.
- **DVDInit 0x80156150**: conviene reemplazarla. Abre /dev/di, ES y DVDLow*. Basta con: flag 0x802f63fc=1;
  llamar nativo a __DVDFSInit 0x80155a70; OSInitThreadQueue(0x802f6390); __DVDClearWaitingQueue 0x8015ac50; 0x802f63f8=0.
  Así DVDGetDriveStatus devuelve 0 (no hay bloque en 0x802f6450 ni fatal en 0x802f63cc) y el vigilante de errores de
  disco del juego (0x800305a0) no se dispara.
- **DVDReadPrio(fi, addr, len, off, prio)**: copia `len` bytes desde off; **rellena con ceros** más allá del fin del
  archivo (el juego pide ROUNDUP(len,32) y 0x80035520 exige que vuelva exactamente ese tamaño). Escribe fi+0xC=0 y
  fi+0x20=len, y devuelve len. Hay que invalidar la caché de instrucciones si el destino es un REL (no hace falta en
  un intérprete). −1 = error fatal: el juego suspende el hilo.
- **DVDReadAsyncPrio(fi, addr, len, off, cb, prio)**: haz la copia, fi+0x38=cb, fi+0xC=0, fi+0x20=len, devuelve 1 y
  **difiere** `cb(len, fi)` hasta un punto de «interrupción» (el siguiente retrace o tick). Los dos callbacks reales
  (0x80035440 del juego y 0x8011c3c0 de nw4r) solo ponen banderas, así que llamarlos en el mismo instante también
  funcionaría. No toques fi+0x2C (userData: el juego guarda ahí su petición).
- DVDClose/DVDCancel funcionan nativos si state=0. DVDGetDriveStatus/DVDGetCommandBlockStatus, nativos.
- Montones: la VM no tiene que reservar memoria; el juego aloca con MEM antes de leer.

**NAND (guardado).** Dos niveles posibles:
1. (Recomendado) Un ISFS mínimo en el embudo **__ios_Ipc2 0x80175af0**. Ahí pasa todo: NAND sync/async/safe/private,
   SC, RFL, OS y ES. Lee cmd/fd/args de la petición (direcciones físicas | 0x80000000) y escribe +4=result. Si async≠0,
   llama `cb(result, arg)` diferido; si es síncrono, devuelve result. En ambos casos libera la petición con iosFree
   (0x80177300, montón *0x802f5b5c). Dispositivos:
   - `/dev/fs`: ioctl 3, 4, 6, 7, 8, 9, 0xB, 0xC, 0xD y archivos abiertos con IOS_Open(ruta absoluta).
   - `/dev/es`: ioctlv 0x20 GetTitleId → 0x00010000_53555045; ioctlv 0x1D GetDataDir → "/title/00010000/53555045/data".
   - Los errores se devuelven con códigos ISFS: −106 no existe, −105 ya existe. **No uses −12**: lo traduce a ECC y
     además escribe en el registro.
2. Ganchos directos a NANDOpen/Read/Write/Seek/Close/Create/Delete/Move/Check/GetHomeDir. Para el juego alcanza con los
   síncronos (3.1). RFL y SC, en cambio, usan las variantes Async/Safe con callbacks.
- Contenido del guardado: `/title/00010000/53555045/data/wiiparty.bin` (0x14000 bytes) + `banner.bin` (0xF0A0).
  Partida nueva = NANDOpen devuelve −12 (vía −106) y el menú usa los valores por defecto de 0x80231d68. Para precargar
  progreso: u16[0] = versión de 0x80231d68 y palabra en 0x1063C = suma de las palabras anteriores. La escritura ocurre
  en un hilo propio (prio 0x1E) con /tmp + NANDMove, así que /tmp/ y Rename tienen que funcionar (o el código cae a
  la escritura directa).

**SC.** Lo más simple es sintetizar el SYSCONF (0x4000 bytes): "SCv0", u16 nº de ítems, u16 offsets[n+1], ítems
`(tipo<<5)|(len_nombre−1)` + nombre + valor, "SCed" en 0x3FFC; BYTE = 0x60, LONG = 0xA0. Se puede servir como archivo
NAND (/shared2/sys/SYSCONF) o copiarlo a 0x802aa660 y dejar 0x802f6668=3 antes del primer SCCheckStatus.
Valores mínimos: IPL.LNG = 4 (español → "sp_US" en NTSC) o 1 (inglés); IPL.AR = 0/1; IPL.SND = 1; IPL.E60 = 0;
IPL.SSV = 0; IPL.CB; IPL.DH = 0; BT.SENS = 3; BT.BAR = 0; BT.MOT = 1; BT.SPKV = 0x59; BT.DINF/BT.CDIF con mandos
registrados (frontera WPAD). Lo que falte cae en el valor por defecto de cada getter. Ojo con IPL.LNG: si falta, el
idioma sale de "AREA" en setting.txt (0x80003800, XOR 0x73B5DBFA); sin setting.txt queda en inglés. Alternativa:
enganchar los getters de la tabla 4 y devolver constantes. Mapeo a locale (0x80047780): 0→ja_JP, 1→en_US/en_EU,
2→ge_EU, 3→fr_US/fr_EU, 4→sp_US/sp_EU, 5→it_EU, 6→du_EU, 9→ko_KR (variante _EU si VIGetTvFormat≠NTSC).

**RFL (Mii de los 4 jugadores).** Los recursos vienen del disco (RFLRes01.arc, mii_rsd.bin) y no hay que tocarlos. La
base oficial sale de NAND: la VM debe servir `/shared2/menu/FaceLib/RFL_DB.dat` válido (formato en la sección 5, CRC
incluida). **Si devuelve «no existe», RFLInitRes termina en OK pero con el bit «no encontrado» (gestor+0x1B28 bit 0)**, y
RFLIsAvailableOfficialData da FALSE para todos: solo quedan los invitados de mii_rsd.bin. Para meter 4 Mii: escribe sus
RFLiCharData (0x4A, createID ≠0 y rasgos válidos para RFLiCheckValidInfo) en los índices 0..3. Atajo sin NAND: cuando
RFLInitRes 0x8009a4d0 vuelve dentro de 0x8006b990, escribir en `*(RFLiGetDBManager())` + 4 + i*0x4A y limpiar los bits 0
y 1 de `*(0x802f5f00)+0x1B28` antes del bucle de RFLIsAvailableOfficialData. La verificación CRC corre con
OSSetPeriodicAlarm (0x80136ae0), así que la VM necesita alarmas del OS funcionando, o RFLInitRes se queda girando en
estado 6.

**Frontera (no emular, devolver error o un fd sin efecto):** `/dev/di` (si DVDInit está enganchada nunca se abre),
`/dev/stm/eventhook` (un ioctl asíncrono que no debe completarse nunca), `/dev/stm/immediate` (ioctls de apagado o
reinicio), `/dev/net/kd/*` (el OS tolera el fallo), `/dev/usb/oh1/57e/305` (Bluetooth: emular WPAD/KPAD más arriba),
ES_LaunchTitle / NANDBOOTINFO / OSReturnToMenu (0x80139dd0, reinicio), escrituras de play_rec.dat/state.dat (se pueden
aceptar y descartar).

## Anexo C · GX, VI y bucle principal
Fuentes: `ver.py c/x/d/r/g`, lectura directa de palabras del DOL (secciones del encabezado), `firmas-dsy.tsv`, `nombres.tsv`.
Convenciones del SDK: r13 = 0x802fd440 (SDA), r2 = 0x802fe900 (SDA2). Versión GX: `<< RVL_SDK - GX release build: Dec 11 2009 (0x4302_145) >>` (0x80220440, registrada por GXInit).
Auxiliares del OS que se usan abajo (leídos: `mfmsr/mtmsr`, `sc`, `mtspr 0x399`…): OSDisableInterrupts 0x8013c030, OSRestoreInterrupts 0x8013c070, __OSSetInterruptHandler 0x8013c0a0, OSInitThreadQueue 0x8013f780, OSSleepThread 0x80140820, OSWakeupThread 0x80140910, OSSuspendThread 0x80140690, OSCreateThread 0x8013fd60, OSResumeThread 0x801403f0, OSRegisterVersion 0x80136760, PPCSync 0x80135190 (es una instrucción `sc`), PPCMfhid2 0x80135270, PPCMthid2 0x80135280, PPCMfwpar 0x80135290, PPCMtwpar 0x801352a0. Arena: OSGetMEM1ArenaLo 0x80137350 (lee 0x802f5830), OSGetMEM2ArenaLo 0x80137360 (0x802f5834), OSSetMEM1ArenaLo 0x801373b0, OSSetMEM2ArenaLo 0x801373c0 ([Inferido] por el orden de OSArena.o; getters/setters de 8 bytes).

### 1. GX (gx.a, 0x8014cb70–0x80155240)

#### GXInit.o / GXFifo.o
| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| __GXShutdown | 0x8014cb70 | BOOL __GXShutdown(BOOL final) | [Leído] | Registrada por GXInit con OSRegisterShutdownFunction(0x80220670 = {0x8014cb70, prio 0x7f}); lee el contador de MEM 0xCC00404E, pone callbacks a NULL, llama a __GXAbort |
| __GXInitRevisionBits | 0x8014cce0 | void (void) | [Leído] | VAT A\|=0x40000000, B\|=0x80000000 para 8 formatos; XF 0x1000=0x3f, XF 0x1012=1; BP 0x5800000f |
| GXInit | 0x8014ce10 | GXFifoObj* GXInit(void* base, u32 size) | [Leído] | OSRegisterVersion(GX); pone __cpReg/__piReg/__peReg/__memReg; __GXFifoInit; GXInitFifoBase(0x8028e6a0,…); Set CPU/GP Fifo; __GXPEInit; HID2\|=0x40000000 + WPAR=0x0C008000; devuelve 0x8028e6a0 |
| __GXInitGX | 0x8014d320 | void (void) | [Leído] | Estado por defecto: SetCopyClear, TexCoordGen2×8, ClearVtxDesc, InvalidateVtxCache, SetArray, LoadPos/NrmMtxImm, SetViewport, SetProjectionv(0x80220590), SetScissor, InvalidateTexAll, callbacks de región… |
| GXCPInterruptHandler (estático) | 0x8014dbe0 | void (__OSInterrupt, OSContext*) | [Leído] | Lee CP status (0xCC000000) a gx+0xC; marca de agua alta → OSSuspendThread(__GXCurrentThread 0x802f6364); baja → OSResumeThread; breakpoint → callback 0x802f635c. Registrado en IRQ 0x11 (PI_CP) |
| GXInitFifoBase | 0x8014dd40 | void (GXFifoObj*, void* base, u32 size) | [Firma] | base/top=base+size-4/size/hiWM=size-0x4000/loWM=(size>>1)&~0x1f/rd=wr=base/count=0 |
| GXInitFifoPtrs | no encontrada | — | — | No hay función entre GXInitFifoBase y CPGPLinkCheck; el SDK la deja fuera (dead-strip). GXInitFifoBase pone rd/wr en línea |
| CPGPLinkCheck | 0x8014ddd0 | BOOL (void) | [Firma] | |
| GXSetCPUFifo | 0x8014ded0 | void (GXFifoObj*) | [Leído] | Copia a CPUFifo 0x8028ed44; escribe PI FIFO base/end/wptr en 0xCC00300C/10/14 (__piReg+0xC/0x10/0x14); PPCSync |
| GXSetGPFifo | 0x8014e0b0 | void (GXFifoObj*) | [Leído] | Copia a GPFifo 0x8028ed20; escribe registros FIFO del CP (__cpReg+0x20…+0x3A: base, end, hiWM, loWM, count, wptr, rptr); habilita CP |
| __GXSaveFifo | 0x8014e340 | void (void) | [Leído] | Lee wptr de PI (0xCC003014) y rptr/count del CP a las copias CPU/GP |
| __GXIsGPFifoReady | 0x8014e440 | GXBool (void) | [Leído] | `return *(u8*)0x802f6351` |
| GXGetCPUFifo | 0x8014e450 | GXBool (GXFifoObj*) | [Leído] | si CPUFifoReady: __GXSaveFifo y copia 0x24 bytes de 0x8028ed44 |
| GXGetGPFifo | no encontrada | — | — | No enlazada (solo existe __GXIsGPFifoReady) |
| GXGetFifoCount | 0x8014e4e0 | u32 (GXFifoObj*) | [Leído] | `return fifo+0x1c` |
| GXGetFifoWrap | 0x8014e4f0 | GXBool (GXFifoObj*) | [Leído] | `return fifo+0x20` (u8) |
| GXSetBreakPtCallback | 0x8014e500 | GXBreakPtCallback (GXBreakPtCallback) | [Leído] | intercambia 0x802f635c con interrupciones deshabilitadas |
| __GXFifoInit | 0x8014e550 | void (void) | [Firma] | __OSSetInterruptHandler(0x11, GXCPInterruptHandler); __OSUnmaskInterrupts(0x4000); __GXCurrentThread=OSGetCurrentThread() |
| __GXCleanGPFifo | 0x8014e5d0 | void (void) | [Inferido] | Reinicia los punteros del GP FIFO (rd=wr, count=0) y vuelve a habilitar; lo llama GXAbortFrame |

#### GXAttr.o
| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| GXSetVtxDesc | 0x8014e770 | void (GXAttr, GXAttrType) | [Firma] | |
| GXSetVtxDescv | 0x8014e9e0 | void (const GXVtxDescList*) | [Inferido] | orden del .o / tamaño |
| __GXSetVCD | 0x8014ebf0 | void (void) | [Inferido] | lo llama __GXSetDirtyState con el bit 0x8 |
| __GXCalculateVLim | 0x8014eca0 | void (void) | [Firma] | |
| GXClearVtxDesc | 0x8014f020 | void (void) | [Firma] | |
| GXSetVtxAttrFmt | 0x8014f060 | void (GXVtxFmt, GXAttr, GXCompCnt, GXCompType, u8 frac) | [Leído] | usos `(4,9,0,4,0)` = (fmt, GX_VA_POS, cnt, GX_F32, 0); 30 llamadores |
| GXSetVtxAttrFmtv | 0x8014f200 | void (GXVtxFmt, const GXVtxAttrFmtList*) | [Inferido] | __GXInitGX lo llama con la tabla 0x802204c0 |
| __GXSetVAT | 0x8014f3d0 | void (void) | [Leído] | por cada bit de gx+0x5fb escribe CP 0x70/0x80/0x90+fmt desde gx+0x1c/0x3c/0x5c |
| GXGetVtxAttrFmt | 0x8014f450 | void (GXVtxFmt, GXAttr, …*) | [Inferido] | lo usa GXGetVtxAttrFmtv |
| GXGetVtxAttrFmtv | 0x8014f6b0 | void (GXVtxFmt, GXVtxAttrFmtList*) | [Leído] | recorre attr 9..0x14 y termina con 0xff |
| GXSetArray | 0x8014f730 | void (GXAttr, const void* base, u8 stride) | [Leído] | CP 0xA0+(attr-9) = base&0x3fffffff; CP 0xB0+(attr-9) = stride |
| GXInvalidateVtxCache | 0x8014f770 | void (void) | [Leído] | `stb 0x48 → 0xCC008000` |
| GXSetTexCoordGen2 | 0x8014f780 | void (GXTexCoordID, GXTexGenType, GXTexGenSrc, u32 mtx, GXBool, u32 pt) | [Inferido] | __GXInitGX `(i,1,4+i,0x3c,0,0x7d)` |
| GXSetNumTexGens | 0x8014f9d0 | void (u8) | [Leído] | genMode (gx+0x254) bits 0-3; dirty\|=0x2000004 |

#### GXMisc.o (sincronización, Peek/Poke, interrupciones PE)
| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| GXSetMisc | 0x8014fa00 | void (GXMiscToken, u32) | [Leído] | token 1 → vNum (gx+4); 2 → gx+0x5f9 (dlSaveContext); 3 → gx+0x5fa (abtWaitPECopy) |
| GXFlush | 0x8014fa80 | void (void) | [Leído] | si dirty: __GXSetDirtyState; 8×`stw 0 → 0xCC008000`; PPCSync |
| GXResetWriteGatherPipe | 0x8014fae0 | void (void) | [Leído] | espera PPCMfwpar()&1 == 0; PPCMtwpar(0x0C008000) |
| __GXAbort | 0x8014fb20 | void (void) | [Leído] | espera el contador MEM 0xCC00404E estable; PI 0xCC003018 = 1 → 0 (reset FIFO) |
| GXAbortFrame | 0x8014fc90 | void (void) | [Leído] | __GXAbort + __GXCleanGPFifo + __GXInitRevisionBits + 8 ceros; lo llama el OS (0x8013ab60) |
| GXSetDrawSync / GXReadDrawSync / GXSetDrawDone / GXWaitDrawDone | no existen como funciones | — | — | Nadie escribe BP 0x48 (token); SetDrawDone+WaitDrawDone están en línea dentro de GXDrawDone |
| GXDrawDone | 0x8014fe50 | void (void) | [Firma]+[Leído] | BP `0x61, 0x45000002` (PE_DONE) + flush (8 ceros + PPCSync); DrawDone(0x802f6378)=0; bucle `while(!DrawDone) OSSleepThread(&FinishQueue 0x802f6370)` |
| GXPixModeSync | 0x8014ff20 | void (void) | [Leído] | reescribe peCtrl (gx+0x22c) por BP; bpSentNot=0 |
| GXPokeAlphaMode | 0x8014ff50 | void (GXCompare, u8) | [Leído] | PE+6 |
| GXPokeAlphaRead | 0x8014ff60 | void (GXAlphaReadMode) | [Leído] | PE+8 = mode&3 \| 4 |
| GXPokeAlphaUpdate | 0x8014ff80 | void (GXBool) | [Leído] | PE+2 bit4 |
| GXPokeBlendMode | 0x8014ffa0 | void (GXBlendMode, GXBlendFactor, GXBlendFactor, GXLogicOp) | [Firma] | |
| GXPokeColorUpdate | 0x80150000 | void (GXBool) | [Leído] | PE+2 bit3 |
| GXPokeDstAlpha | 0x80150020 | void (GXBool, u8) | [Leído] | PE+4 |
| GXPokeDither | 0x80150040 | void (GXBool) | [Leído] | PE+2 bit2 |
| GXPokeZMode | 0x80150060 | void (GXBool, GXCompare, GXBool) | [Leído] | PE+0 |
| GXPeekARGB | 0x80150080 | void (u16 x, u16 y, u32* color) | [Leído] | lee `0xC8000000 \| y<<12 \| x<<2` (EFB); sin llamadores |
| GXPeekZ | 0x801500a0 | void (u16 x, u16 y, u32* z) | [Leído] | igual con bit 0x400000; sin llamadores |
| GXPokeARGB / GXPokeZ | no encontradas | — | — | no enlazadas |
| GXSetDrawSyncCallback | 0x801500c0 | GXDrawSyncCallback (GXDrawSyncCallback) | [Leído] | TokenCB 0x802f6380; solo la llama __GXShutdown |
| GXTokenInterruptHandler | 0x80150110 | void (__OSInterrupt, OSContext*) | [Firma] | lee PE token (PE+0xE), llama TokenCB, ack PE+0xA\|=4. IRQ 0x12 |
| GXSetDrawDoneCallback | 0x801501a0 | GXDrawDoneCallback (GXDrawDoneCallback) | [Leído] | DrawDoneCB 0x802f637c; solo la llama __GXShutdown |
| GXFinishInterruptHandler | 0x801501f0 | void (__OSInterrupt, OSContext*) | [Firma]+[Leído] | ack PE+0xA\|=8; DrawDone(0x802f6378)=1; DrawDoneCB; OSWakeupThread(0x802f6370). IRQ 0x13 |
| __GXPEInit | 0x80150270 | void (void) | [Firma] | handlers IRQ 0x12/0x13, OSInitThreadQueue(0x802f6370), unmask 0x2000/0x1000, PE+0xA\|=0xF |

#### GXGeometry.o / GXFrameBuf.o
| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| __GXSetDirtyState | 0x801502e0 | void (void) | [Leído] | despacha gx+0x5fc: 1 SU/TexState, 2 IndTex, 4 genMode BP, 8 VCD, 0x10 VAT, 0xF00 colores XF 0x100a-d, …, 0x8000000 proyección, 0x10000000 viewport |
| GXBegin | 0x80150560 | void (GXPrimitive, GXVtxFmt, u16 nverts) | [Leído] | si dirty → __GXSetDirtyState; si vNumNot==0 → flush prim; `stb type\|fmt`, `sth nverts` a 0xCC008000 |
| GXEnd | — (macro) | — | — | en línea; no genera código |
| __GXSendFlushPrim | 0x801506b0 | void (void) | [Leído] | `0x98, vNum` + ceros; bpSentNot=1 |
| GXSetLineWidth / GXSetPointSize / GXEnableTexOffsets | 0x80150790 / 0x801507d0 / 0x80150810 | | [Inferido] | orden de __GXInitGX `(6,0)`,`(6,0)`,`(i,0,0)×8` |
| GXSetCullMode | 0x80150850 | void (GXCullMode) | [Firma] | |
| GXSetCoPlanar | 0x801508a0 | void (GXBool) | [Inferido] | __GXInitGX(0) |
| GXSetDispCopySrc | 0x80150910 | void (u16 l, u16 t, u16 w, u16 h) | [Leído] | gx+0x230 = BP 0x49; gx+0x234 = BP 0x4A |
| GXSetTexCopySrc | 0x80150950 | void (u16,u16,u16,u16) | [Leído] | gx+0x240/0x244 |
| GXSetDispCopyDst | 0x80150990 | void (u16 w, u16 h) | [Firma] | gx+0x238 = BP 0x4D (stride) |
| GXSetTexCopyDst | 0x801509c0 | void (u16, u16, GXTexFmt, GXBool mip) | [Leído] | gx+0x248/0x24c/0x250 |
| GXSetDispCopyFrame2Field / GXSetCopyClamp | 0x80150ad0 / 0x80150af0 | | [Firma] | |
| GXGetYScaleFactor | 0x80150b20 | f32 (u16 efbH, u16 xfbH) | [Inferido] | Video_Configure lo llama con (efbHeight, xfbHeight) y pasa el resultado a 0x80150d50 |
| GXSetDispCopyYScale | 0x80150d50 | u32 (f32) | [Inferido] | devuelve nº de líneas XFB usado por GXSetDispCopyDst |
| GXSetCopyClear | 0x80150e20 | void (GXColor, u32 z) | [Leído] | BP 0x4F (A,R), 0x50 (G,B), 0x51 (z) |
| GXSetCopyFilter | 0x80150ea0 | void (GXBool, u8[12][2], GXBool, u8[7]) | [Firma] | |
| GXSetDispCopyGamma | 0x80151090 | void (GXGamma) | [Leído] | gx+0x23c bits 7-8 |
| GXCopyDisp | 0x801510b0 | void (void* dest, GXBool clear) | [Leído] | si clear: zmode\|0xF y cmode0&~3; BP 0x49/0x4A/0x4D (gx+0x230/234/238); BP `0x4B000000\|dest>>5`; cpDisp gx+0x23c \| 0x52004000 \| clear<<11 |
| GXCopyTex | 0x801511f0 | void (void* dest, GXBool clear) | [Leído] | igual con gx+0x240..0x24c y 0x52000000 |
| GXClearBoundingBox | 0x80151350 | void (void) | [Leído] | BP 0x550003ff / 0x560003ff |

#### Luz, textura, píxel (las que usa el bucle o que se pidieron)
| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| GXSetNumChans | 0x80151a30 | void (u8) | [Leído] | genMode bits 4-6; dirty\|=0x1000004 |
| GXSetChanCtrl / GXSetChanAmbColor / GXSetChanMatColor | 0x80151a60 / 0x80151870 / 0x80151950 | | [Inferido] | firmas de uso en __GXInitGX y Fader_Draw |
| __GetImageTileCount | 0x80151c40 | | [Inferido] | lo llama GXSetTexCopyDst |
| GXInitTexObj | 0x80151d00 | void (GXTexObj*, void*, u16, u16, GXTexFmt, GXTexWrapMode, GXTexWrapMode, GXBool) | [Inferido] | 8 args en __GXInitGX; 21 llamadores |
| GXLoadTexObjPreLoaded / GXLoadTexObj | 0x80152380 / 0x801524f0 | | [Firma] | GXLoadTexObj llama a texRegionCallback (gx+0x518) |
| GXInitTlutObj / GXInitTlutRegion | 0x80152550 / 0x801526d0 | | [Firma] | |
| GXLoadTlut | 0x80152580 | void (GXTlutObj*, u32 name) | [Leído] | tlutRegionCallback (gx+0x51c); BP tlut0/tlut1 entre __GXFlushTextureState |
| GXInitTexCacheRegion | 0x80152620 | | [Inferido] | GXInit lo llama 3×8 veces con la tabla 0x802205b0 |
| GXInvalidateTexAll | 0x801526f0 | void (void) | [Leído] | BP 0x66001000 y 0x66001100 |
| GXSetTexRegionCallback | 0x80152740 | callback (callback) | [Leído] | intercambia gx+0x518 |
| GXSetTlutRegionCallback | 0x80152760 | callback (callback) | [Inferido] | gx+0x51c (gemela) |
| __GXFlushTextureState | 0x80153250 | void (void) | [Inferido] | rodea escrituras BP de textura en GXInit/GXLoadTlut/InvalidateTexAll |
| GXSetBlendMode | 0x80153df0 | | [Inferido] | orden GXPixel.o |
| GXSetColorUpdate | 0x80153e40 | void (GXBool) | [Leído] | cmode0 (gx+0x220) bit3 |
| GXSetAlphaUpdate | 0x80153e90 | void (GXBool) | [Leído] | cmode0 bit4 |
| GXSetZMode | 0x80153ee0 | void (GXBool, GXCompare, GXBool) | [Firma] | |
| GXSetPixelFmt | 0x80153f50 | void (GXPixelFmt, GXZFmt) | [Leído] | peCtrl gx+0x22c; tabla 0x80220d10 |
| GXSetDstAlpha / GXSetFieldMode | 0x80154070 / 0x801540e0 | | [Firma] | |

#### GXDisplayList.o / GXTransform.o
| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| GXBeginDisplayList | 0x80154860 | void (void* list, u32 size) | [Leído] | si dlSaveContext: memcpy(0x8028f070, gx, 0x600); DLFifo 0x8028eff0; inDispList(gx+0x5f8)=1; GXFlush; GXGetCPUFifo(0x8028f670); GXSetCPUFifo(DLFifo); GXResetWriteGatherPipe |
| GXEndDisplayList | 0x80154920 | u32 (void) | [Leído] | GXFlush; restaura CPU FIFO 0x8028f670 y gxData; devuelve count (0 si desbordó) |
| GXCallDisplayList | 0x801549d0 | void (void* list, u32 nbytes) | [Firma]+[Leído] | dirty → __GXSetDirtyState; `stb 0x40; stw list; stw nbytes` al WGP |
| __GXSetProjection | 0x80154be0 | void (void) | [Leído] | XF 0x1020 (7 palabras) desde gx+0x52c..0x540, gx+0x528 |
| GXSetProjection | 0x80154c30 | void (const Mtx44, GXProjectionType) | [Leído] | guarda en gx+0x528..0x540; dirty\|=0x8000000 |
| GXSetProjectionv / GXGetProjectionv | 0x80154ca0 / 0x80154cf0 | | [Firma] | |
| GXLoadPosMtxImm | 0x80154d30 | void (const Mtx, u32 id) | [Leído] | `0x10, 0x000B0000\|id*4` + 12 floats (psq_st de 8 bytes) |
| GXLoadPosMtxIndx | 0x80154d80 | void (u16 idx, u32 id) | [Leído] | `0x20, …\|0xB000` |
| GXLoadNrmMtxImm | 0x80154db0 | void (const Mtx, u32 id) | [Leído] | `0x10, 0x80000\|0x400+id*3` + 9 floats |
| GXLoadNrmMtxIndx3x3 | 0x80154e10 | void (u16, u32) | [Leído] | `0x28, …` |
| GXSetCurrentMtx | 0x80154e50 | void (u32) | [Firma] | |
| GXLoadTexMtxImm | 0x80154e70 | void (const f32 m[][4], u32 id, GXTexMtxType) | [Leído] | 8 o 12 floats; ids ≥0x40 → 0x500+ |
| __GXSetViewport | 0x80154f30 | void (void) | [Leído] | XF 0x101A, 6 floats desde gx+0x544..0x560 |
| GXSetViewportJitter | 0x80154fc0 | void (f32×6, u32 field) | [Leído] | si field==0 resta medio píxel a top |
| GXSetViewport | 0x80155000 | void (f32 l, f32 t, f32 w, f32 h, f32 n, f32 f) | [Firma]+[Leído] | gx+0x544..0x558; dirty\|=0x10000000 (no escribe al FIFO hasta el próximo GXBegin/CallDL/Flush) |
| GXGetViewportv | 0x80155030 | | [Firma] | |
| GXSetZScaleOffset | 0x80155050 | void (f32, f32) | [Leído] | gx+0x55c/0x560 |
| GXSetScissor | 0x80155080 | void (u32 l, u32 t, u32 w, u32 h) | [Leído] | BP suScis0/1 (gx+0x148/0x14c) con offset 0x156 |
| GXGetScissor | 0x801550f0 | | [Leído] | |
| GXSetScissorBoxOffset | 0x80155140 | void (s32, s32) | [Leído] | BP 0x59 |
| GXSetClipMode / __GXSetMatrixIndex | 0x80155180 / 0x801551b0 | | [Firma] | |

#### Estructura global de GX (`__GXData`)
Puntero constante en SDA2: `*(GXData**)0x802f7c58 = 0x8028e720` (código: `lwz rX, -0x6ca8(r2)`). Tamaño 0x600 (memcpy de GXBegin/EndDisplayList).

| Campo | Desplazamiento | Tipo | Evidencia |
|---|---|---|---|
| vNumNot | +0x000 | u16 | GXSetMisc(1): `= (vNum==0)`; GXBegin manda flush si es 0 |
| bpSentNot | +0x002 | u16 | todos los BP lo ponen a 0; __GXSendFlushPrim a 1 |
| vNum / vLim | +0x004 / +0x006 | u16 | __GXSendFlushPrim usa vNum*vLim |
| cpEnable (sombra de CP 0xCC000002) | +0x008 | u32 | SetCPU/GPFifo, GXCPInterruptHandler |
| cpStatus (lectura de 0xCC000000) | +0x00C | u32 | GXCPInterruptHandler |
| cpClr (sombra de CP 0xCC000004) | +0x010 | u32 | `\|=3` en SetGPFifo |
| vatA[8] / vatB[8] / vatC[8] | +0x01C / +0x03C / +0x05C | u32[8] | __GXSetVAT (CP 0x70/0x80/0x90) |
| ambColor[2]/matColor[2] | +0x0A8..+0x0B4 | u32 | __GXSetDirtyState XF 0x100a..0x100d |
| suScis0 / suScis1 | +0x148 / +0x14C | u32 (BP 0x20/0x21) | GXSetScissor |
| tref[8] | +0x150.. | u32 (BP 0x28+) | GXInit |
| tevc / teva / tevKsel | +0x180 / +0x1C0 / +0x200 | u32[] | GXInit (BP 0xC0+, 0xC1+, 0xF6+) |
| cmode0 (BP 0x41) | +0x220 | u32 | GXSetColorUpdate/AlphaUpdate, GXCopyDisp |
| cmode1 (BP 0x42) | +0x224 | u32 | GXSetPixelFmt |
| zmode (BP 0x40) | +0x228 | u32 | GXCopyDisp (clear) |
| peCtrl (BP 0x43) | +0x22C | u32 | GXPixModeSync, GXSetPixelFmt, GXCopyDisp |
| cpDispSrc (BP 0x49) | +0x230 | u32 | GXSetDispCopySrc → GXCopyDisp |
| cpDispSize (BP 0x4A) | +0x234 | u32 | ídem |
| cpDispStride (BP 0x4D) | +0x238 | u32 | GXSetDispCopyDst |
| cpDisp (BP 0x52) | +0x23C | u32 | GXCopyDisp (`\|0x52004000\|clear<<11`), gamma bits 7-8 |
| cpTexSrc / cpTexSize / cpTexStride / cpTex / cpTexZ | +0x240 / +0x244 / +0x248 / +0x24C / +0x250 (u8) | | GXSetTexCopySrc/Dst, GXCopyTex |
| genMode (BP 0x00) | +0x254 | u32 | NumTexGens/NumChans |
| TexRegion[8]×3 | +0x258 / +0x2D8 / +0x358 | 0x10 c/u | GXInit |
| TlutRegion[20] | +0x3D8 | 0x10 c/u | GXInit |
| texRegionCallback / tlutRegionCallback | +0x518 / +0x51C | fn* | GXLoadTexObj / GXLoadTlut |
| projType / projMtx[6] | +0x528 / +0x52C..+0x540 | u32 / f32 | GXSetProjection |
| vpLeft, vpTop, vpWd, vpHt, vpNearz, vpFarz | +0x544, +0x548, +0x54C, +0x550, +0x554, +0x558 | f32 | **GXSetViewport** |
| zOffset / zScale | +0x55C / +0x560 | f32 | GXInit: zScale = 0x4b800000 (16777216.0) |
| inDispList / dlSaveContext / abtWaitPECopy / dirtyVAT | +0x5F8 / +0x5F9 / +0x5FA / +0x5FB | u8 | GXInit, GXSetMisc, BeginDisplayList |
| dirtyState | +0x5FC | u32 | __GXSetDirtyState (viewport 0x10000000, proyección 0x8000000) |

Otros globales de GX: FIFO principal (GXFifoObj interno, 0x80 bytes) **0x8028e6a0**; CPUFifo 0x8028ed44 (0x24 bytes), GPFifo 0x8028ed20; DLFifo 0x8028eff0; CPU FIFO guardada 0x8028f670; gxData guardado 0x8028f070. Punteros a registros: __piReg *0x802f6328 = 0xCC003000, __cpReg *0x802f632c = 0xCC000000, __peReg *0x802f6330 = 0xCC001000, __memReg *0x802f6334 = 0xCC004000. CPUFifoReady 0x802f6350, GPFifoReady 0x802f6351, __GXOverflowCount 0x802f6354, BreakPtCB 0x802f635c, OverflowSuspend 0x802f6360, __GXCurrentThread 0x802f6364, CPGPLinked 0x802f6368, FinishQueue 0x802f6370, **DrawDone 0x802f6378 (u8)**, DrawDoneCB 0x802f637c, TokenCB 0x802f6380.
GXFifoObj (campos usados): +0 base, +4 top (base+size-4), +8 size, +0xC hiWatermark (size-0x4000), +0x10 loWatermark, +0x14 rdPtr, +0x18 wrPtr, +0x1C count, +0x20 wrap (u8), +0x21/+0x22 bind CPU/GP (u8).

Registros de hardware que toca GX: WGP 0xCC008000 (escrituras de 8/16/32 bits y psq_st/stfd de 8 bytes); PI 0xCC00300C/10/14 (FIFO base/end/wptr), PI 0xCC003018 (reset FIFO en __GXAbort); CP 0xCC000000 (status), +2 (enable), +4 (clear), +0x20..+0x3A (FIFO GP); PE 0xCC001000 (+0 zmode, +2 cmode0, +4 cmode1, +6 alpha, +8 alpha read, +0xA control de interrupciones token/finish, +0xE token); MEM 0xCC00404E (contador para __GXAbort); EFB 0xC8000000 (solo Peek, sin llamadores).

### 2. VI (vi.a, 0x80146740–0x8014b08c)
| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| __VIRetraceHandler | 0x80146740 | void (__OSInterrupt, OSContext*) | [Leído] | **Ghidra no la tiene como función.** VIInit: `__OSSetInterruptHandler(0x18, 0x80146740)`; `retraceCount++` en 0x80146870 (stw -0x713c(r13)); PreCB(count) en 0x80146884; flush de sombras; PostCB(count) en 0x80146c74; OSWakeupThread(r13-0x7160 = 0x802f62e0) en 0x80146c88 |
| VISetPreRetraceCallback | 0x80146f50 | VIRetraceCallback (VIRetraceCallback) | [Leído] | intercambia 0x802f62d8 (llamado justo después de contar) |
| VISetPostRetraceCallback | 0x80146fa0 | VIRetraceCallback (VIRetraceCallback) | [Leído] | intercambia 0x802f62d4 (llamado antes de despertar la cola) |
| getTiming | 0x80146ff0 | timing* (VITVMode) | [Inferido] | lo llaman __VIInit, VIInit y VIConfigure |
| __VIInit | 0x80147110 | void (VITVMode) | [Leído] | `*0x800000CC = mode>>2`; reset VI (0xCC002002=2 → 0); programa la temporización |
| VIInit | 0x80147310 | void (void) | [Leído] | OSRegisterVersion(VI); si VI apagado → __VIInit; retraceCount=0; OSInitThreadQueue(0x802f62e0); handler IRQ 0x18; unmask 0x80; HorVer.black=1 |
| VIWaitForRetrace | 0x80147860 | void (void) | [Firma recomp]+[Leído] | `c=retraceCount; do OSSleepThread(0x802f62e0) while(c==retraceCount)` |
| setFbbRegs | 0x801478c0 | static | [Inferido] | lo llaman VIConfigure/VIConfigurePan/VISetNextFrameBuffer con HorVer |
| setInterruptRegs (o similar) | 0x80147b70 | static | [Inferido] | solo desde VIConfigure |
| setVerticalRegs | 0x80147c50 | static | [Inferido] | VIConfigure/VIConfigurePan/VISetBlack con los campos del timing |
| VIConfigure | 0x80147df0 | void (const GXRenderModeObj*) | [Leído] | Video_Configure lo llama con 0x80247328 |
| VIConfigurePan | 0x801484c0 | void (u16 x, u16 y, u16 w, u16 h) | [Leído] | 0x8013aa40 (OS) llama `(0,0,0x280,0x1e0)` |
| VIFlush | 0x80148820 | void (void) | [Leído] | junta máscaras de cambio (0x802f6288/90/94) en registros sombra 0x8028e510; flushFlag 0x802f6300=1; CurrBufAddr 0x802f62c4 = HorVer.bufAddr |
| VISetNextFrameBuffer | 0x80148940 | void (void* fb) | [Firma] | HorVer.bufAddr 0x8028e630 = fb; setFbbRegs |
| VISetBlack | 0x801489b0 | void (BOOL) | [Leído] | HorVer.black 0x8028e640; setVerticalRegs |
| VIGetRetraceCount | 0x80148a30 | u32 (void) | [Leído] | `return *0x802f6304` |
| VIGetNextField | 0x80148a40 | u32 (void) | [Firma] | lee 0xCC00202C/2E |
| VIGetCurrentLine | 0x80148ae0 | u32 (void) | [Firma] | |
| VIGetTvFormat | 0x80148b70 | u32 (void) | [Firma]+[Leído] | 0x802f62c8 reducido a 0 (NTSC)/1 (PAL)/2,5 |
| VIGetScanMode | 0x80148bd0 | u32 (void) | [Leído] | 0xCC00206C bit0 → 2 (progresivo); si no, 0xCC002002 bit2 |
| VIGetDTVStatus | 0x80148c30 | u32 (void) | [Firma] | |
| VIEnableDimming / __VISet* | 0x80148eb0, 0x80149a00… | | [Firma] | resto de vi.a (i2c/AVE) hasta 0x8014b08c |

Globales VI: **__VIRetraceCount 0x802f6304 (u32)**, cola de retrazo 0x802f62e0, PreCB 0x802f62d8, PostCB 0x802f62d4, tvFormat 0x802f62c8, CurrTiming 0x802f62cc, CurrBufAddr 0x802f62c4, flushFlag 0x802f6300, HorVer 0x8028e600 (bufAddr +0x30 = 0x8028e630, black +0x40 = 0x8028e640), registros sombra 0x8028e510 / 0x8028e588. Registros: VI 0xCC002000 (+2 control, +0x2C/0x2E posición, +0x30/0x34 interrupciones de pantalla, +0x6C progresivo).

### 3. Bucle principal

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| main | 0x800070e0 | void main(void) | [recomp]+[Leído] | init + `do { … } while(true)` (abajo) |
| Sys_Init | 0x8003f340 | void (void) | [Leído] | OSInit, DVDInit…, VIInit, render mode, FIFO 0x20000 en MEM1 ArenaLo, 2 XFB en MEM2 ArenaLo, GXInit, VISetNextFrameBuffer(XFB1), Video_Configure, GXCopyDisp(XFB2,1), hilo de error DVD, G3dInit(1), LytInit |
| Gfx_BeginFrame | 0x8003f470 | void (void) | [Leído] | GXSetViewport (o GXSetViewportJitter con VIGetNextField si rmode.field_rendering), GXInvalidateVtxCache, GXInvalidateTexAll |
| Gfx_EndFrame | 0x8003f540 | void (void) | [Leído] | **fin de cuadro**: SetCopyClear(negro, 0xFFFFFF), SetColorUpdate(1), SetZMode(0,0,1), GXCopyDisp(back,1), GXDrawDone, VISetNextFrameBuffer(back), VISetBlack(0) tras 2 cuadros, VIFlush, espera de retrazos, intercambio XFB |
| Video_SelectRenderMode | 0x80072190 | GXRenderModeObj* (void) | [Leído] | VIGetScanMode/VIGetTvFormat; copia la plantilla a 0x80247328; hz 0x802f5674 = 60 (50 en PAL50) |
| Video_Configure | 0x80072620 | void (GXRenderModeObj*) | [Leído] | G3D SetRenderMode, VIConfigure, VIFlush, 2×VIWaitForRetrace, viewport/scissor, GetYScaleFactor/SetDispCopyYScale, DispCopySrc/Dst, CopyFilter, PixelFmt |
| Video_GetRenderMode | 0x80072800 | GXRenderModeObj* (void) | [Leído] | `return 0x80247328` |
| SetFrameDivisor | 0x80072020 | int (int div) | [labels]+[Leído] | div 0x802f5670; fps 0x802f5ed0 = hz/div; dt 0x802f5ed4 = 1.0/fps; paso 0x802f5740 = 60.0·dt |
| GetFrameDivisor / SecToFrames | 0x800720a0 / 0x80071fe0 | | [labels] | |
| Pad_ReadAll | 0x80066450 | void (void) | [Leído] | por mando: WPADProbe, KPADRead(chan, buf+0xa0, 16, &err), Pad_UpdateButtons, motor |
| Hbm_BlocksCalc / Hbm_BlocksDraw | 0x8003e010 / 0x8003e040 | int (void) | [Leído] | menú HOME (*0x802f5e20) activo y bandera 0x802f5e14 / 0x802f5e18 |
| Hbm_Calc / Hbm_Draw | 0x8003e070 / 0x8003e090 | void (void) | [Leído] | llama a 0x8003e340 / dibuja el HBM con viewport y proyección propios |
| SceneStack_Update | 0x80028d90 | void (void) | [labels]+[Leído] | si la cima de la deque 0x802424d0 ≠ nodo actual *0x802f5d9c: carga `/rel/<nombre>.rel` (0x8002b660) + Rel_LinkAndProlog; si la pila está vacía: Rel_EpilogUnlink |
| SceneStack_Push / SceneStack_PushBack | 0x80029190 / 0x80029270 | void (const char*) | [Leído] | Push vacía la deque y agrega; 0x80029270 solo agrega. main: "menu", "loading", "boot" |
| Task_RunAll (planificador de corrutinas) | 0x80069ee0 | void (int frames) | [Leído] | recorre el árbol de tareas 0x80246d1c/20/24 por prioridad; si wait(+0x20)>0 resta `frames`; si ==0, setjmp(0x80246d28) + longjmp(task+0x30). Tarea actual *0x802f5e70; borra las tareas muertas |
| ThreadTask_ctor | 0x80069af0 | Task* (Task*, u16 prio, u32 stack, u32 heap, int) | [labels]+[Leído] | pila propia; jmpbuf LR = 0x80069d70; SP = pila-8 |
| Task_Trampoline | 0x80069d70 | — | [Leído] | sin función en Ghidra: llama vtable+0xC (Run) de *0x802f5e70; al volver pone wait=-1 y longjmp al planificador |
| Thread_WaitFrame / Thread_Sleep | 0x8006a940 / 0x80069e90 | | [labels]+[Leído] | setjmp(task+0x30) + longjmp(0x80246d28) |
| Res_ProcessPending | 0x8006e300 | void (void) | [Inferido] | OSTryLockMutex(0x80247018) y procesa las listas 0x80246fdc/0x8024700c (cargas asíncronas terminadas) |
| Fader_Init / Fader_Calc / Fader_Draw | 0x80075880 / 0x800758d0 / 0x800759e0 | | [Inferido] | fundido a pantalla completa (alfa 0x802f5ef0, GXBegin quad) |
| Sound_Update | 0x80016ea0 | void (void) | [Inferido] | si *0x802f5d70: 0x80016d20 (llama al área nw4r::snd 0x8010e2e0) |
| Renderer_DrawFrame | 0x8004b350 | void (void) | [Leído] | renderer *0x802f5e68 (new 0x328 en main, ctor 0x80049500): +0x1da=1; 0x8004b4a0; +0x1da=0 |
| Renderer_Draw | 0x8004b4a0 | void (Renderer*) | [Leído] | por cada bit de +0x1d0 (vista/cámara) llama a 0x8004c490 (que hace GXDrawDone cuando necesita copiar EFB) |
| DvdErr_Init | 0x80030480 | | [Leído] | crea el hilo 0x802464e8 (entrada 0x80030570, prio 8, pila 0x4000) |
| DvdErr_Thread / DvdErr_Check / DvdErr_IsActive | 0x80030570 / 0x800305a0 / 0x80030560 | | [Leído] | bucle VIWaitForRetrace + DVDGetDriveStatus; error → *0x802f5dd9=1 y dibuja su pantalla (0x800306a0) |
| Reset_Init / Reset_Poll / Reset_WaitIfPending | 0x8006b640 / 0x8006b7a0 / 0x8006b820 | | [Leído] | callbacks reset/power; si apagado pendiente (0x802f5e8b) el hilo principal duerme 1 ms en bucle |

#### Orden exacto de un cuadro (main 0x800070e0)
```
init: Sys_Init; Pad/…; new Renderer(0x328); Fader_Init; SetFrameDivisor(1);
      Rel "wp_str"(0x80028d40); SceneStack_Push("menu"); PushBack("loading"); PushBack("boot") salvo reset-code bit28
loop:
 1. Reset_WaitIfPending(Reset_IsShutdownPending()==0)        8006b770/8006b820
 2. if DvdErr_IsActive(): se salta el cuadro entero (no hay Calc, Draw ni swap: el hilo de error dibuja)
 3. CALC: Pad_ReadAll (WPADProbe+KPADRead) → (vacío 8003d600) → Hbm_Calc
          si !Hbm_BlocksCalc: SceneStack_Update → Task_RunAll(1) → Res_ProcessPending → Fader_Calc
          Sound_Update
 4. DRAW: (0x80071dd0 stub=0) → Gfx_BeginFrame → si !Hbm_BlocksDraw: Renderer_DrawFrame
          → Fader_Draw → Hbm_Draw
 5. Gfx_EndFrame: GXSetCopyClear → GXSetColorUpdate(1) → GXSetZMode(0,0,1) → GXCopyDisp(back,1)
          → GXDrawDone → VISetNextFrameBuffer(back) → [VISetBlack(0) al 2.º cuadro] → VIFlush
          → si (VIGetRetraceCount() < objetivo+div) { while(<) VIWaitForRetrace(); objetivo+=div } si no objetivo=count
          → back = (back==XFB1 ? XFB2 : XFB1)
```
- Doble búfer XFB: XFB1 `*0x802f5e3c`, XFB2 `*0x802f5e40` (back buffer actual `*0x802f5e38`), los dos en **MEM2 ArenaLo** (0x80137360/0x801373c0), tamaño `((fbWidth+15)&~15)·xfbHeight·2` (640×480 → 0x96000 c/u). FIFO GX: `*0x802f5e30` (0x20000 bytes en MEM1 ArenaLo); GXFifoObj* devuelto `*0x802f5e34` (= 0x8028e6a0). Render mode: 0x80247328.
- Divisor: Gfx_EndFrame usa GetFrameDivisor(): div 1 = 60 Hz (1 retrazo), div 2 = 30 Hz (2 retrazos). Objetivo de retrazo `*0x802f5e44` (inicializado una vez, bandera 0x802f5e48). SetFrameDivisor lo llaman main(1), el HBM (0x8003e4f0: 1 al abrir y restaura al cerrar) y los prolog de los REL (mr001 0x802f8aa0, menu 0x802f8b30 → 1; mr001 tiene más llamadores).
- Contador de cuadros global del juego: **no encontrado**. El ritmo sale de __VIRetraceCount 0x802f6304 y del objetivo 0x802f5e44. Probé incrementos `+1` de globales SDA en todo all.c y nada se llama desde el bucle; los contadores de tiempo van por tarea (wait en +0x20) con `frames=1` fijo.
- Escenas REL: no hay un «Calc/Draw» virtual por escena. El prolog del REL (p. ej. mr001 0x802f8aa0) corre los ctores estáticos, crea un objeto‑tarea (`ThreadTask_ctor`, pila 0x8000, montón 0x20000) y lo guarda en un global del REL. Cada cuadro, `Task_RunAll(1)` reanuda con longjmp la corrutina de la escena (vtable+0xC) hasta su próximo `Thread_WaitFrame`. El dibujo de la escena va por el renderer global `*0x802f5e68` (modelos/layouts registrados), no por un Draw de la escena ([Inferido] en cuanto al registro, [Leído] el recorrido).
- Hilos: el dibujo y el cálculo van en el hilo principal. Hilos aparte: error DVD (0x802464e8, prio 8); descompresión de archivos (por carga, entrada 0x800354b0, prio 0x18, pila 0x4000, creado en 0x800361c0 después de DVDReadAsyncPrio); sonido del HBM (0x800793c0); nw4r::snd (0x801115f0 y 0x801160c0); uno del SDK en 0x80142ec0. No hay hilo de dibujo.

#### nw4r y otras bibliotecas en el DOL (rangos aproximados, [Inferido] salvo las anclas)
| Biblioteca | Rango aprox. | Anclas (evidencia) |
|---|---|---|
| HBM (homebuttonLib, nw4hbm::ut/lyt/snd) | ~0x80079000–0x80094000 | versión `RVL_SDK - HBM` usada en 0x80079e90; ~95 firmas homebuttonLib en 0x8007–0x8009; RLYT/RLAN en 0x80084fd0/0x800852e0 |
| RFL (Mii) | ~0x8009a000–0x800a2000 | versión RFL en 0x8009a130; `RFL_Res.dat`; GXCallDisplayList desde 0x8009e020/0x8009f510 |
| nw4r::ef | ~0x800a5000–0x800c9000 | versión `NW4R - EF` (0x8020ef30) en 0x800a6880; GXBegin desde 0x800bb2a0…0x800c8e00 (dibujo de partículas) |
| nw4r::g3d | ~0x800c9000–0x800f6000 | GXCallDisplayList desde 0x800ce700…0x800d0720; G3DState::SetRenderModeObj 0x800e2b70; G3dInit 0x800f5490 (versión G3D) |
| nw4r::snd | ~0x800f6000–0x8011a000 | RBNK 0x800fbe20, RSEQ 0x80106680 (+ "printvar" 0x80104b20), RSAR 0x8010bb90, versión SND 0x80110ff0, RSTM 0x80111ea0, RWAR 0x80119550, RWSD 0x80119dd0 |
| nw4r::ut (+math) | ~0x8011a000–0x80128c00 | LinkList 0x8011b560, ResFont 0x8011d1a0–0x8011d8e0 (RFNT), TextWriterBase sinit 0x80124620, "<%f, %f>" 0x80126f50 |
| nw4r::lyt | 0x80128c90–~0x80134a00 | LytInit 0x80128c90 (versión LYT); Pane 0x80129080…, RLYT 0x8012a5b0, Material 0x801305b0, RLAN 0x801337f0, lyt_common 0x80134930 |
| EGG | no está | ninguna cadena ni firma "EGG" |

### Notas para isla-vm
- **Captura del FIFO**: todas las órdenes GX salen por el *write-gather pipe* 0xCC008000 (WPAR = 0x0C008000 lo pone GXInit con PPCMtwpar 0x801352a0, y HID2 bit WPE con PPCMthid2). Hay que aceptar `stb/sth/stw/stfs` **y `psq_st`/`stfd` de 8 bytes** a 0xCC008000 (GXLoadPosMtxImm, etc.; Ghidra lo muestra como 0xCC008004). Es más simple tomar cada escritura a 0xCC008000–0xCC008007 como bytes en orden big-endian a un búfer de FIFO de la VM y no escribir en la RAM del FIFO (0x20000 en *0x802f5e30). Las listas de visualización: GXBeginDisplayList cambia la CPU FIFO (PI 0xCC00300C/10/14) a la memoria del DL. Si la VM captura el WGP, también debe seguir PI base/end/wptr (GXSetCPUFifo 0x8014ded0) para mandar esas escrituras a RAM (DL) y no al FIFO de dibujo. Otra opción: enganchar GXBeginDisplayList/GXEndDisplayList. GXCallDisplayList solo escribe `0x40, addr, size`; isla-gx debe leer la DL de la RAM.
- **PPCSync es `sc`** (0x80135190). Lo llaman GXFlush, GXDrawDone y SetCPU/GPFifo. La VM tiene que manejar la llamada al sistema (vector 0xC00 del OS) o reemplazar 0x80135190 por `blr`.
- **GXDrawDone 0x8014fe50**: escribe BP 0x45000002 y duerme en la cola 0x802f6370 hasta que `*(u8*)0x802f6378 != 0`. Hay dos salidas. (a) Gancho completo: vaciar el FIFO capturado a isla-gx, `*(u8*)0x802f6378=1` y `blr`. (b) Al ver `0x61 0x45000002` en el WGP, simular la IRQ PE_FINISH (IRQ 0x13 → GXFinishInterruptHandler 0x801501f0, que pone la bandera y hace OSWakeupThread). Recomiendo (a): no hace falta OSSleepThread ni interrupciones. DrawDoneCB es NULL en la práctica (solo __GXShutdown lo toca). GXDrawDone también lo llaman 0x8004c490, 0x800715a0, 0x80012c90, 0x800349b0, 0x800a15b0 y 0x800a20c0: el gancho tiene que servir en cualquier punto, no solo al final del cuadro.
- No hay GXSetDrawSync (token 0x48): la IRQ de token (0x12) no se usa. Las de FIFO (0x11, GXCPInterruptHandler) solo importan si la VM simula marcas de agua; si se captura el WGP, no se disparan nunca.
- **VIWaitForRetrace 0x80147860**: duerme en la cola 0x802f62e0 hasta que cambie `*(u32*)0x802f6304`. Gancho: `(*(u32*)0x802f6304)++`, llamar a PreCB `*0x802f62d8` y PostCB `*0x802f62d4` si no son NULL (r3 = cuenta; hoy nadie los registra en el DOL, pero revisar los REL), y `blr`. Gfx_EndFrame usa VIGetRetraceCount (0x80148a30, lee el mismo global) contra el objetivo `objetivo+divisor`: con el gancho, a 30 Hz hace 2 llamadas por cuadro. Otros llamadores: el hilo de error DVD (0x80030570) espera en bucle, así que con el gancho síncrono ese hilo nunca bloquea. Hay que dejarlo dormido o reemplazar 0x80030570 por un bucle con OSYieldThread / quitar su creación (0x80030480), para que no acapare la CPU. Video_Configure y DvdErr_Init también llaman 2–3 veces seguidas.
- Si se prefiere el retrazo «real»: el handler está en 0x80146740 (IRQ 0x18, PI_VI); necesita los registros VI 0xCC002030/34 y escribe muchos registros sombra. Es mejor no correrlo.
- **Dejar correr**: GXInit y todo el lado CPU de GX (calculan sombras en `__GXData` 0x8028e720 y emiten al WGP), VIInit/VIConfigure/VIFlush/VISetBlack (solo escriben registros VI; basta con que 0xCC002000–0xCC00207F sean memoria leíble/escribible y que 0xCC002002 bit0 = 1 para no entrar en __VIInit), VISetNextFrameBuffer (guarda el XFB en 0x8028e630).
- **Reemplazar/espiar**: GXDrawDone (arriba), VIWaitForRetrace (arriba), PPCSync (sc), GXResetWriteGatherPipe 0x8014fae0 (lee PPCMfwpar bit0 en bucle: la VM debe devolver 0 o se reemplaza por `blr`), __GXAbort/GXAbortFrame (esperan el contador MEM 0xCC00404E con OSGetTime; solo en apagado/reset).
- **Fin de cuadro para la VM**: dentro de Gfx_EndFrame 0x8003f540, en la llamada a **VISetNextFrameBuffer(back), `bl` en 0x8003f594** (justo después de `bl GXDrawDone` en 0x8003f58c; GXCopyDisp en 0x8003f588, VIFlush en 0x8003f5b8, VIWaitForRetrace en 0x8003f5fc): el FIFO del cuadro ya está completo (incluye el GXCopyDisp a `*0x802f5e38`). Lo más limpio: enganchar la entrada de 0x80148940 VISetNextFrameBuffer(r3 = XFB que se va a mostrar) = «presentar cuadro». Ojo: Sys_Init la llama una vez con XFB1 antes del primer cuadro. Otra opción: el primer VIWaitForRetrace de Gfx_EndFrame. isla-gx puede ignorar el contenido del XFB y presentar su propio render del EFB al ver el GXCopyDisp (BP 0x52 con bit 14 = copia a XFB, dirección en BP 0x4B<<5).
- Pantalla negra: VIInit deja HorVer.black=1; el juego llama VISetBlack(0) en el 2.º cuadro (contador 0x802f5578=2). Si la VM no muestra nada hasta ver VISetBlack(0), que use 0x801489b0.
- Si `*(u8*)0x802f5dd9` (error DVD) queda en 1, main se salta Calc/Draw para siempre. Con DVD simulado, DVDGetDriveStatus debe devolver 0.
- Reset/power: Reset_WaitIfPending 0x8006b820 se queda en bucle con OSSleepTicks(1 ms) si 0x802f5e8b ≠ 0 (apagado pedido). No tocar.
- Corrutinas: Task_RunAll usa setjmp/longjmp (0x801c8a1c/0x801c8b20) con pilas propias de cada tarea (MEM del montón): la VM no debe asumir que r1 está siempre en la pila del hilo principal.

### Notas para isla-gx
- Estado inicial: GXInit + __GXInitGX emiten al WGP todo el estado por defecto (VAT, XF, BP, revision bits). Capturar desde el arranque, antes del primer cuadro.
- Cada cuadro empieza con viewport (XF 0x101A, sale en el primer GXBegin porque GXSetViewport solo marca dirty 0x10000000), `0x48` (invalidar caché de vértices) y BP 0x66001000/0x66001100 (invalidar texturas). Termina con BP 0x4F/0x50/0x51 (color/z de limpieza: negro, 0xFFFFFF), cmode0, zmode, BP 0x49/0x4A/0x4D/0x4B/0x52 (GXCopyDisp con clear=1), BP 0x45000002 y 8 palabras 0 (flush).
- El juego hace copias intermedias (GXCopyTex, BP 0x52 sin bit 14) y GXDrawDone a mitad del cuadro (sombras/capturas en 0x8004c490, Mii/RFL 0x800a15b0/0x800a20c0). isla-gx debe soportar copia EFB→textura en RAM y el clear de esas copias.
- XFB: 640×(efbHeight) en MEM2; dirección en BP 0x4B (`addr>>5`). Las direcciones de XFB y FIFO son las de MEM2/MEM1 (`*0x802f5e3c`, `*0x802f5e40`, `*0x802f5e30`) y se leen en tiempo de ejecución.
- Texturas y TLUT: las regiones TMEM salen de los callbacks por defecto de __GXInitGX (0x8014ca50 tex, 0x8014cb40 tlut). isla-gx solo necesita interpretar BP 0x64/0x65 (load TLUT) y los registros de textura 0x80–0xBB.

## Anexo D · Entrada (WPAD, KPAD, mandos del juego) y sonido (nw4r::snd, capa del juego)
Fuente: DOL `main.dol` (ver.py c/x/d/w/r/s) + RELs descomprimidos `~/WiiPartyRE/x/rel/*.rel` (115) para contar
relocaciones R_PPC_REL24 hacia el DOL (script propio, solo lectura). Marcas: **[Firma]** base Dolphin/dsy, **[Cadena]**,
**[Leído]** C/asm leído y calza con el SDK, **[Inferido]** débil (se dice por qué).
Nota: muchas firmas dsy de funciones chicas en wpad.a son colisiones de hash (p. ej. `WPADGetSpeakerVolume`=0x8017b6c0,
`WPADIsDpdEnabled`=0x8017cbf0/0x8017d790, `WPADGetDpdSensitivity`=0x80004040…); abajo se corrigen leyendo el código.
`FUN_8013c030` = OSDisableInterrupts (par con OSRestoreInterrupts 0x8013c070).

---------------------------------------------------------------------------------------------------------------------
### A. ENTRADA

#### A.1 WPAD (wpad.a, 0x80179050–0x801825b0 + parser HID 0x80182600–0x80188c50)

Cadena de versión: `<< RVL_SDK - WPAD release build: Dec 11 2009 … (0x4302_145) >>` @0x80229130 [Cadena].

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| WPADInit | 0x8017b5a0 | `void WPADInit(void)` | [Leído] | registra shutdown fn 0x80229178, llama WUDiInit-like 0x8018d250 y 0x8017b310; la llama KPADInit |
| __WPADInitCore (interno) | 0x8017b310 | `static void (void)` | [Leído] | arma los 4 control blocks (0x802b7300+i*0xbe0), lee SC (sensibilidad DPD, motor, volumen parlante), alarma periódica de **1 ms** (`busclk/4/1000`) → 0x8017afb0 |
| __WPADAlarmHandler | 0x8017afb0 | `void (OSAlarm*,OSContext*)` | [Leído] | `OSSwitchFiberEx(…,0x8017a560, pila 0x802b62e0+0x1000)` |
| __WPADManage (fibra 1 ms) | 0x8017a560 | `void (void)` | [Leído] | WUDGetStatus, BT/WUD, auto-sleep, borra ACL (función sin entrada en Ghidra) |
| __WPADShutdown (OSShutdownFunction) | 0x80179120 | `BOOL (BOOL final, u32 event)` | [Leído] | puntero en 0x80229178; WUDSetVisibility(0,0), corta enlaces |
| WPADShutdown (pública) | no encontrada | — | — | no hay otra función que ponga a cero el estado global; probablemente no enlazada |
| WPADStartFastSimpleSync | 0x8017b610 | `BOOL (void)` → `b 0x8018d880` | [Inferido] | tail-call a WUD sync (param 0); orden de thunks WPAD.c |
| WPADStartSimpleSync | 0x8017b620 | `BOOL (void)` → `b 0x8018d860` | [Inferido] | idem (param 1) |
| WPADStopSimpleSync | 0x8017b630 | `BOOL (void)` → `b 0x8018d930` | [Inferido] | idem |
| WPADSetSimpleSyncCallback | 0x8017b640 | `cb (cb)` → `b 0x8018d6c0` | [Inferido] | guarda cb y devuelve el viejo |
| WPADRegisterAllocator | 0x8017b650 | `void (alloc, free)` → `b WUDRegisterAllocator` | [Leído] | la llama el juego en 0x80065cf0 antes de KPADInit |
| **WPADGetStatus** | 0x8017b660 | `s32 (void)` → `b WUDGetStatus 0x8018d5c0` | [Leído] | thunk; WUDGetStatus devuelve `(s8)*0x802ba9e8`; KPADRead exige **3** (WPAD_STATE_SETUP) |
| WPADGetRadioSensitivity | 0x8017b670 | `u8 (s32 chan)` | [Firma][Leído] | cb+0xb7b |
| WPADGetSensorBarPosition | 0x8017b6c0 | `u8 (void)` | [Leído] | devuelve `*0x802f673c` (de SC); KPAD lo compara con 1 (barra arriba) |
| WPADSetAutoSleepTime | 0x8017c940 | `void (u8 minutes)` | [Leído] | escribe `*0x802f673e` (init 5); la fibra compara `min*60` s contra cb+0xae8; el juego pone 4 |
| WPADResetAutoSleepTimeCount | 0x8017c980 | `void (s32 chan)` | [Leído] | cb+0xae8 = __OSGetSystemTime() |
| **WPADProbe** | 0x8017c9e0 | `s32 (s32 chan, u32 *devType)` | [Firma][Leído] | 0 = ok, -1 = sin mando (KPAD y juego) |
| **WPADSetSamplingCallback** | 0x8017ca70 | `WPADSamplingCallback (s32 chan, cb)` | [Cadena][Leído] | aviso «Please call KPADSetSamplingCallback»; cb+0x8ec |
| WPADSetConnectCallback | 0x8017cb00 | `cb (s32 chan, cb)` | [Cadena][Leído] | aviso «KPADSetConnectCallback»; cb+0x8e8 (llamado al desconectar con (chan,-1)) |
| WPADSetExtensionCallback | 0x8017cb90 | `cb (s32 chan, cb)` | [Inferido] | cb+0x8e4; recibe (chan, devType) — HBM la usa con 0xff |
| **WPADGetDataFormat** | 0x8017cbf0 | `u32 (s32 chan)` | [Leído] | cb+0x8fc; KPAD la guarda en el byte +0x40 de cada muestra |
| **WPADSetDataFormat** | 0x8017cc40 | `s32 (s32 chan, u32 fmt)` | [Leído] | -1 sin mando, -2 ocupado, 0 ok; envía comando (0x80181c00) y escribe cb+0x8fc |
| WPADGetInfoAsync | 0x8017cd60 | `s32 (s32 chan, WPADInfo*, cb)` | [Leído uso] | juego 0x80067410 pasa pad+0xfa4 y lee batería en +0x14 (pad+0xfb8) |
| **WPADControlMotor** | 0x8017cf80 | `void (s32 chan, u32 cmd)` | [Firma][Leído] | 0 = parar, 1 = vibrar |
| WPADEnableMotor / WPADIsMotorEnabled | 0x8017d050 / 0x8017d090 | `void (BOOL)` / `BOOL (void)` | [Firma] | `*0x802f6738` |
| WPADDisconnect | 0x8017c880 | `void (s32 chan)` | [Inferido] | marca cb+0xb7e y manda comando con cb que termina en btm_remove_acl; la llama HBM |
| WPADSaveConfig | 0x8017d2c0 | `BOOL (cb)` | [Firma] | — |
| **WPADRead** | 0x8017d370 | `void (s32 chan, void *status)` | [Leído] | `memcpy(status, cb+0xa0+sel*0x60, size(fmt))`, sel = (cb[0x90c]==0); si err(+0x29)≠0 copia solo 0x2a |
| WPADSetAutoSamplingBuf | 0x8017d410 | `void (s32 chan, void *buf, u32 len)` | [Leído] | memset; err=0xfc/0xff por entrada; cb+0x8f0/0x8f4/0x8f8 |
| __WPADExcludeButton | 0x8017d570 | `static void (s32 chan)` | [Leído] | quita IZQ+DER / ARR+ABA simultáneos |
| __WPADDispatchSample | 0x8017d690 | `static void (s32 chan)` | [Leído] | copia a auto-sampling buf y **llama cb+0x8ec(chan)** (callback de muestreo) |
| WPADIsSpeakerEnabled | 0x8017d790 | `BOOL (s32 chan)` | [Inferido] | cb+0x83c; HBM lo consulta antes de WPADControlSpeaker |
| **WPADControlSpeaker** | 0x8017d7e0 | `s32 (s32 chan, u32 cmd, cb)` | [Leído uso] | HBM/nw4r la llaman con cmd 0 (OFF), 2 (MUTE), 3 (UNMUTE) |
| WPADGetSpeakerVolume | 0x8017ede0 | `u8 (void)` | [Leído] | `*0x802f6737` (SCGetWpadSpeakerVolume, 0..127); el juego escala volumen remoto con esto |
| WPADSetSpeakerVolume | 0x8017ee20 | `void (u8)` | [Leído] | clamp 0x7f |
| IsBusyStream / WPADCanSendStreamData | 0x8017ee70 / 0x8017efb0 | `BOOL (s32 chan)` | [Firma] | — |
| **WPADSendStreamData** | 0x8017f040 | `s32 (s32 chan, void *p, u16 len)` | [Leído uso] | tras `WENCGetEncodeData(…,40 muestras,…)` envía 0x14 bytes |
| WPADGetDpdSensitivity | 0x8017f250 | `u8 (void)` | [Leído] | `*0x802f673d` (SCGetBtDpdSensibility, clamp 1..5); KPADInit lo usa |
| WPADIsDpdEnabled | 0x8017f290 | `u32 (s32 chan)` | [Inferido] | devuelve cb+0x838 (comando DPD actual); KPAD compara con su tabla |
| **WPADControlDpd** | 0x8017f320 | `s32 (s32 chan, u32 cmd, cb)` | [Leído uso] | KPAD 0x801945e0 la llama con cmd de la tabla 0x8022ab30 y cb 0x80194460 |
| WPADControlBLC (balanza) | 0x801803a0 | `s32 (s32 chan, u8, cb)` | [Inferido] | KPAD la llama solo si devType==3 con 0xaa |
| WPADGetMplsStatus (?) | 0x801805d0 | `u8 (s32 chan)` | [Inferido] | cb+0x906 si cb+0x905∈{5,6,7,0xfa} |
| WPADiControlMpls (?) | 0x801817b0 | `s32 (s32 chan, u8 mode, cb)` | [Inferido] | KPAD MotionPlus |
| WPADGetAccGravityUnit | 0x8017c770 | `void (s32 chan, u32 type, WPADAcc *acc)` | [Leído] | type 0: cb+0x87a..−cb+0x874.. (1g−0g del mando); type 1: cb+0x896−0x890 (nunchuk) |
| WPADiGetStatusSize (interno) | 0x801795b0 | `u32 (u32 fmt)` | [Leído] | tamaño de WPADStatus por formato (tabla abajo) |
| __WPADParseReport (interno) | 0x80185c80 | `s32 (u8 chan, u8 *report)` | [Leído] | report 0x20..0x3f → tabla de parsers 0x802293b8; escribe cb+0xa0+sel*0x60, alterna cb+0x90c, luego 0x8017d570 y 0x8017d690 |
| parser report 0x31 | 0x801883e0 | `void (u8 chan, u8 *rep, WPADStatus*)` | [Leído] | botones `(rep[2]<<8|rep[1])&0x9f1f`; acc = raw10bit − cero (cb+0x874/6/8) |
| WPADiClearQueue | 0x80182450 | — | [Firma] | — |
| WPAD activar «KPAD presente» | 0x801824c0 / 0x801824b0 | `void (BOOL)` / `BOOL (void)` | [Leído] | `*0x802f6728`; activa los avisos de 0x8017ca70/0x8017cb00 |

**Estado por canal (control blocks)** [Leído en 0x8017b310]: tabla de punteros `WPADControlBlock *[4]` @ **0x802b62d0**,
bloques en **0x802b7300 + chan*0xBE0**. Campos útiles:

| Campo | Desplazamiento | Tipo | Evidencia |
|---|---|---|---|
| búfer de reporte doble (WPADStatus/Ex) | +0xa0 + sel*0x60 (sel 0/1) | 2×0x60 bytes | 0x80185c80 escribe `cb[0x90c]`, WPADRead lee el otro |
| selector de búfer en escritura | +0x90c | u8 | `cntlzw(cb[0x90c])>>5` en WPADRead |
| comando DPD actual | +0x838 | u32 | 0x8017f290 |
| parlante habilitado | +0x83c | u32 | 0x8017d790 |
| calibración acc mando 0g / 1g | +0x874 (x,y,z s16) / +0x87a | s16[3] | 0x801883e0 resta +0x874; 0x8017c770 |
| calibración nunchuk 0g / 1g | +0x890 / +0x896 | s16[3] | 0x8017c770 |
| cb extensión / conexión / muestreo | +0x8e4 / +0x8e8 / +0x8ec | fn ptr | 0x8017cb90 / 0x8017cb00 / 0x8017ca70 |
| auto-sampling buf, índice, largo | +0x8f0 / +0x8f4 / +0x8f8 | ptr / s32 / u32 | 0x8017d410 |
| formato de datos | +0x8fc | u32 | 0x8017cbf0/0x8017cc40 |
| estado del enlace (-1 = sin mando) | +0x900 | s32 | 0x8017cc40 |
| tipo de extensión | +0x905 | u8 | 0x8017a2d0, 0x80185c80 copia a muestra+0x28 |
| «listo» (si 0 → err 0xfc) | +0x920 | u32 | 0x80185c80 |
| última actividad (auto-sleep) | +0xae8 | OSTime | 0x8017c980 |
| sensibilidad radio | +0xb7b | u8 | 0x8017b670 |

**Formato WPADStatus (lo que copia WPADRead)** [Leído: 0x801883e0, 0x8017d370, KPAD 0x801934d0]:

| Campo | Desplazamiento | Tipo | Evidencia |
|---|---|---|---|
| button (bits WPAD: ←1 →2 ↓4 ↑8 +0x10, 2 0x100, 1 0x200, B 0x400, A 0x800, −0x1000, HOME 0x8000) | 0x00 | u16 | parser `&0x9f1f`; KPAD `&0x9f1f` |
| accX / accY / accZ (cero-centrado, 10 bits) | 0x02 / 0x04 / 0x06 | s16 | parser resta cb+0x874.. |
| obj[4] DPD: x s16, y s16, size s16, traceId u8, pad | 0x08 + i*8 | 4×8 | rango 0x08–0x27 |
| dev (tipo: 0 núcleo, 1 nunchuk, 2 clásico, 3 balanza, 5–7 MPLS, 0xfd no encontrado) | 0x28 | u8 | 0x80185c80 copia cb+0x905; KPAD compara con 1/2/6/7/0x10–0x13 |
| err (0 ok, 0xfc/-4 no listo, 0xff/-1 sin mando, 0xf9/-7) | 0x29 | s8 | WPADRead/0x8017d410 |
| WPADFSStatus (nunchuk): fsAccX/Y/Z s16, fsStickX/Y s8 | 0x2a/0x2c/0x2e, 0x30/0x31 | | tamaño 0x32 [Inferido SDK] |
| WPADCLStatus (clásico): clButton u16, lstick s16×2, rstick s16×2, trigL/R u8 | 0x2a, 0x2c, 0x30, 0x34 | | KPAD lee u16 @0x2a para dev 2 [Leído] |
| (solo en el anillo de KPAD) formato de datos | 0x40 | u8 | KPAD 0x801945e0 escribe WPADGetDataFormat |

Tamaño por formato (0x801795b0) [Leído]: fmt 0–2 (CORE/ACC/ACC_DPD) **0x2a**; 3–5 (FREESTYLE) 0x32; 6–8, 11, 15, 17, 18
(CLASSIC/guitarra/batería/taiko/tornamesa) 0x36; 9 (DPD_FULL) 0x5a; 10 (TRAIN) 0x2e; 12 (BALANCE) 0x34; 13 (VSM) 0x46;
16 (MOTION_PLUS) 0x3e; 19 (BULK) 0x40. KPAD guarda muestras de **0x42** bytes.

#### A.2 KPAD (kpad, 0x80190000–0x80195400)

Cadena: `<< RVL_SDK - KPAD release build: Dec 11 2009 … >>` @0x8022aa98 [Cadena]. Trabajo por canal `KPADInsideStatus`
@ **0x802bc488 + chan*0x688** (memset 0x1a20 en KPADInit); los primeros 0xF0 bytes son el **KPADStatus actual**.

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| **KPADInit** | 0x80193cf0 | `void KPADInit(void)` | [Leído] | WPADInit; por canal WPADSetConnectCallback(chan,0x80194170), WPADSetSamplingCallback(chan,**0x801945e0**); DPD habilitado por defecto (+0x642=1) |
| **KPADReadEx** (el «KPADRead» de las notas) | 0x801934d0 | `s32 KPADReadEx(s32 chan, KPADStatus *buf, u32 len, s32 *result)` | [Leído] | 4 args; devuelve n.º de muestras (≤len); result 0/-1 sin datos nuevos/-2 sin mando/-3 WPAD no listo/-4 ocupado/-5 sin init |
| KPADRead (3 args) | no enlazada | — | — | el único llamador de 0x801934d0 es el juego (0x80066450) con 4 args |
| __KPADSamplingCallback | 0x801945e0 | `void (s32 chan)` | [Leído] | WPADProbe, **WPADRead(chan, anillo+idx*0x42)**, guarda WPADGetDataFormat en +0x40, OSGetTick en +0x66c/+0x670; decide formato/DPD (tabla 0x8022ab30) → WPADSetDataFormat / WPADControlDpd; calibra con WPADGetAccGravityUnit |
| __KPADConnectCallback | 0x80194170 | `void (s32 chan, s32 reason)` | [Leído] | registrada en KPADInit; encadena al cb guardado en +0x63c |
| KPADSetConnectCallback | 0x80194370 | `cb (s32 chan, cb)` | [Leído] | escribe +0x63c, devuelve el viejo; el juego registra 0x80067800 |
| __KPADControlDpdCallback | 0x80194460 | `void (s32 chan, s32 result)` | [Leído] | +0x643 = WPADIsDpdEnabled, limpia «pendiente» +0x644 |
| KPADDisableDPD | 0x80194420 | `void (s32 chan)` | [Leído] | +0x642 = 0 → tabla elige (DPD off, fmt 1 CORE_ACC) |
| KPADEnableDPD | 0x80194440 | `void (s32 chan)` | [Leído] | +0x642 = 1 → (DPD 3, fmt 2 CORE_ACC_DPD) |
| KPADSetBtnRepeat | 0x80190000 | `void (s32 chan, f32 delay, f32 pulse)` | [Leído] | pulse==0 → 40000; +0x5ec..+0x5f6 |
| KPADSetPosParam | 0x80190090 | `void (s32 chan, f32 play_radius, f32 sensitivity)` | [Leído] | +0xf0/+0xf4 |
| KPADSetHoriParam | 0x801900b0 | `void (s32 chan, f32, f32)` | [Leído] | +0xf8/+0xfc |
| KPADSetDistParam | 0x801900d0 | `void (s32 chan, f32, f32)` | [Leído] | +0x100/+0x104 |
| KPADSetAccParam | 0x801900f0 | `void (s32 chan, f32, f32)` | [Leído] | +0x108/+0x10c |
| KPADGetPosParam | 0x80190110 | `void (s32 chan, f32*, f32*)` | [Leído] | lee +0xf0/+0xf4 |
| KPADReset interno (limpiar estado) | 0x80190170 | `void (s32 chan)` | [Inferido] | KPADReadEx lo llama al perder el mando |
| KPADIsEnableAimingMode | 0x80190330 | `BOOL (s32 chan)` | [Inferido] | +0x649; el cb usa +0x648/+0x649 y WPADGetSensorBarPosition |
| KPADGetSensorHeight (?) | 0x80190350 | `f32 (s32 chan)` | [Inferido] | +0x128 (offset vertical de barra) |
| KPADSetSensorHeight, KPADSetSamplingCallback, KPADSetControlDpdCallback, KPADGetMplsStatus | no encontradas | — | — | no hay escritores de +0x128/+0x5f8/+0x638 fuera de KPADInit/cb: probablemente eliminadas por el enlazador |
| calc botones / repetición | 0x80190520 / 0x80190370 | interno | [Leído] | hold `&0x9fff` + nunchuk Z/C `&0x6000`; trig/release por XOR |
| calc acelerómetro | 0x80190970 | interno | [Leído] | escribe +0x0c..+0x1c, +0x68..+0x78 (FS) |
| calc DPD/puntero | 0x80191c40 (→0x80191660) | interno | [Leído] | escribe +0x20..+0x54, +0x5e |
| calc extensión (clásico/stick) | 0x80192460 | interno | [Leído] | +0x60..+0xac |
| MotionPlus (kmpls) | 0x80196c50 / 0x80196c80, flag 0x80195130 (`*0x802f67f0`) | interno | [Inferido] | solo si MPLS activo |

**KPADStatus (0xF0 bytes, confirmado en KPADReadEx/calc)** [Leído]:

| Campo | Desplazamiento | Tipo | Evidencia |
|---|---|---|---|
| hold / trig / release | 0x00 / 0x04 / 0x08 | u32 | 0x80190520 |
| acc (x,y,z) | 0x0c / 0x10 / 0x14 | Vec | 0x80190970; el juego copia 0xac–0xb4 |
| acc_value / acc_speed | 0x18 / 0x1c | f32 | 0x80190970, juego 0x80066d70 |
| pos (x,y) | 0x20 / 0x24 | Vec2 | 0x80191660; juego 0x80066ef0 (pad+0xc0) |
| vec | 0x28 | Vec2 | juego 0x80066f10 |
| speed | 0x30 | f32 | juego 0x80066f40 |
| horizon | 0x34 | Vec2 | juego 0x80066f50 |
| hori_vec / hori_speed | 0x3c / 0x44 | Vec2 / f32 | 0x80191660 |
| dist / dist_vec / dist_speed | 0x48 / 0x4c / 0x50 | f32 | 0x80191660 |
| acc_vertical | 0x54 | Vec2 | 0x80190840 |
| dev_type | 0x5c | u8 | ReadEx: copia muestra+0x28; 0xfd si sin mando |
| wpad_err | 0x5d | s8 | copia muestra+0x29; 0xff si sin mando |
| dpd_valid_fg | 0x5e | s8 | 0x80191c40 / 0x80191660 |
| data_format | 0x5f | u8 | copia muestra+0x40 |
| ex_status (unión): FS stick Vec2 0x60, acc 0x68, acc_value 0x74, acc_speed 0x78 / CL hold 0x60, trig 0x64, release 0x68, lstick 0x6c, rstick 0x74, ltrig 0x7c, rtrig 0x80 | 0x60–0xa7 | unión | 0x80190520 (CL hold/trig/release = [0x18..0x1a]), 0x80192460 |
| datos MotionPlus / resto | 0xa8–0xef | — | 0x80192460 escribe +0xa8/+0xac [Inferido] |

KPADInsideStatus (resto, para depurar): +0xf0..+0x10f params, +0x110..+0x12c calib DPD, **+0x17a índice de escritura del
anillo**, **+0x17b n.º de muestras nuevas**, **+0x180 anillo de 16 muestras × 0x42**, +0x5a0/+0x5a4 anillo extra (ptr, n),
+0x5f8 cb ControlDpd, +0x5fc..+0x610 unidades de gravedad (1/(1g−0g)), +0x63c cb de conexión del usuario, +0x642 DPD
habilitado, +0x643 DPD real, +0x644 control DPD pendiente, +0x66c/+0x670 ticks de las 2 últimas muestras.

#### A.3 Capa de mandos del juego (0x80065cf0–0x80069a40)

Vector `std::vector<Pad*>` global: begin **0x80246d04**, size 0x80246d08, cap 0x80246d0c (4 objetos de 0xFD8).
Repetición de botones global: retardo `*0x802f5638` s, intervalo `*0x802f563c` s, umbral agitado `*0x802f5644`.

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| PadMgr_Init | 0x80065cf0 | `void (void)` | [Leído] | main: WPADRegisterAllocator, KPADInit, **WPADSetAutoSleepTime(4)** (0x8017c940; Ghidra lo llama «WPADSetSpeakerVolume» por firma errónea), crea 4 Pad (new 0xfd8 + ctor) |
| Pad_ctor | 0x80066590 | `Pad* (Pad*, s32 chan)` | [Leído] | chan@0x90, dev 0xfd, probe −1; 2 rumble de 0x18, swing 0x25f8, historial acc 0x1808; KPADSetConnectCallback(chan,0x80067800); Pos/Hori/Dist/Acc/BtnRepeat params; **KPADDisableDPD** |
| **PadMgr_Update** (por cuadro) | 0x80066450 | `void (void)` | [Leído] | main lo llama una vez por cuadro: WPADProbe(chan,&pad->dev); **KPADReadEx(chan, pad+0xa0, 16, &res)**; n en pad+0xfa0; Pad_UpdateButtons; vibración |
| PadMgr_ResetAll | 0x80066250 | `void (void)` | [Leído] | 112 RELs; reinicia params/vibración, VIEnableDimming(1) |
| PadMgr_Shutdown | 0x800660f0 | `void (void)` | [Leído] | para motores, libera pads |
| Pad_UpdateButtons | 0x800676d0 | `void (Pad*)` | [Leído] | hold/trig/release = kpad[0] `& ~0x6000`; repetición en +0x0c; actualiza swing (0x80068b80) e historial (0x80069200) |
| Pad_OnConnect (cb KPAD) | 0x80067800 | `void (s32 chan, s32 reason)` | [Leído] | reason 0 conectar / −1 desconectar |
| **Pad_Get** | 0x800699d0 | `Pad* (u32 idx)` | [Leído] | `vector::at` sobre 0x80246d04 |
| **Player_PadIndex** | 0x8000fc20 | `s32 (s32 player)` | [Leído] | `((s32*)0x80231980)[player*12]`; los REL hacen `Pad_Get(Player_PadIndex(p))` |
| **Pad_Hold** (antes «Pad_Trig») | 0x80066cc0 | `u32 (Pad*, u32 mask)` | [Leído] | `pad->hold & mask` (+0x00) |
| **Pad_Trig** (antes «Pad_Trig2») | 0x80066cd0 | `u32 (Pad*, u32 mask)` | [Leído] | +0x04 |
| Pad_Release | 0x80066ce0 | `u32 (Pad*, u32 mask)` | [Leído] | +0x08 |
| Pad_TrigRepeat | 0x80066cf0 | `u32 (Pad*, u32 mask)` | [Leído] | `(trig|repeat) & mask` |
| Pad_SetRepeatParam | 0x80066d10 | `void (f32 delay, f32 interval)` | [Leído] | globals 0x802f5638/3c |
| **Pad_GetAcc** | 0x80066d20 | `Vec* (Pad*, Vec *out)` | [Leído] | KPADStatus.acc (pad+0xac) |
| Pad_GetAccValue | 0x80066d60 | `f32 (Pad*)` | [Leído] | pad+0xb8 |
| Pad_GetAccAll | 0x80066d70 | `void (Pad*, Vec*, f32 *value, f32 *speed)` | [Leído] | pad+0xac..0xbc |
| Pad_SetPosParam / Pad_GetPosParam | 0x80066db0 / 0x80066dc0 | `void (Pad*, f32, f32)` / `void (Pad*, f32*, f32*)` | [Leído] | thunks a KPADSetPosParam/KPADGetPosParam |
| Pad_ResetAllPtmf (para cada pad) | 0x80066dd0 / 0x80067020 | `void (u8)` | [Inferido] | recorren vector llamando 0x801c8244 |
| **Pad_SetDpdEnable** | 0x80066e70 | `void (Pad*, BOOL on)` | [Leído] | on → KPADEnableDPD, off → KPADDisableDPD; flag pad+0xfbe |
| Pad_IsDpdEnabled | 0x80066ee0 | `u8 (Pad*)` | [Leído] | pad+0xfbe |
| **Pad_GetPos** | 0x80066ef0 | `Vec2* (Pad*, Vec2 *out)` | [Leído] | KPADStatus.pos (pad+0xc0) |
| Pad_GetPosVec | 0x80066f10 | `Vec2 (Pad*)` | [Leído] | pad+0xc8 |
| Pad_GetPosSpeed | 0x80066f40 | `f32 (Pad*)` | [Leído] | pad+0xd0 |
| **Pad_GetHorizon** (inclinación) | 0x80066f50 | `Vec2* (Pad*, Vec2 *out)` | [Leído] | pad+0xd4 |
| Pad_IsMotorEnabled | 0x80066f70 | `BOOL (void)` | [Leído] | WPADIsMotorEnabled |
| Pad_SetRumbleEnable | 0x80066fa0 | `void (Pad*, BOOL)` | [Leído] | rumble+0x16 |
| **Pad_RumblePulse** | 0x800670c0 | `void (Pad*, s32 pattern)` | [Leído] | patrón de 3 f32 en 0x801df4d0+pattern*12 |
| Pad_Rumble | 0x80067130 | `void (f32, f32, f32, Pad*)` | [Leído] | patrón libre |
| Pad_RumbleStop | 0x80067180 | `void (Pad*)` | [Leído] | WPADControlMotor(chan,0) |
| PadMgr_RumbleStopAll | 0x800671f0 | `void (void)` | [Leído] | — |
| Pad_RumblePulse2 (2.º canal de vibración) | 0x800672c0 | `void (Pad*, s32 pattern)` | [Leído] | pad+0xfc4 |
| Pad_GetPos_Null / Pad_GetAcc_Null | 0x80067330 / 0x80067350 | devuelven ceros | [Leído] | stubs (mg104, mg208…) |
| Pad_GetDevType | 0x80067380 | `u32 (Pad*)` | [Leído] | +0x94 (de WPADProbe) |
| Pad_GetProbeResult | 0x80067390 | `s32 (Pad*)` | [Leído] | +0x98 |
| Pad_GetNumSamples | 0x800673a0 | `s32 (Pad*)` | [Leído] | +0xfa0 (retorno de KPADReadEx) |
| Pad_IsSpeakerOn | 0x800673b0 | `u8 (Pad*)` | [Leído] | +0xfd4; SoundMgr_Update lo usa para RemoteSpeaker on/off |
| **Pad_IsDisconnected** | 0x800673c0 | `BOOL (Pad*)` | [Leído] | `+0xfbd && probe == −1` |
| Pad_GetBattery | 0x800673f0 | `u8 (Pad*)` | [Leído] | 0xff si +0xfbc==0; si no WPADInfo.battery (+0xfb8) |
| Pad_RequestInfo | 0x80067410 | `BOOL (Pad*)` | [Leído] | WPADGetInfoAsync(chan, pad+0xfa4, 0x80067950) |
| **Pad_GetKPADStatus** | 0x80067460 | `KPADStatus* (Pad*, KPADStatus *out, s32 idx)` | [Leído] | copia kpad[idx] completo (incluye dpd_valid_fg +0x5e) |
| Pad_GetKPADArray | 0x800675f0 | `KPADStatus* (Pad*)` | [Leído] | `pad+0xa0` |
| Pad_SetAutoSleepTime | 0x80067600 | `void (u8)` → `b WPADSetAutoSleepTime` | [Leído] | — |
| Pad_ResetSleepCount | 0x80067610 | `void (Pad*)` | [Leído] | WPADResetAutoSleepTimeCount(chan) |
| Pad_SetSwingThreshold | 0x80067620 | `void (f32)` | [Leído] | `*0x802f5644` (≤0 → por defecto) |
| **Pad_IsSwung** («agitar») | 0x80067640 | `u8 (Pad*)` | [Leído] | `*(u8*)pad->swing`; = 0x800680a0 (0/1) calculado cada cuadro en 0x80068b80 sobre acc.z de las muestras |
| Pad_GetSwingPower | 0x80067650 | `f32 (Pad*)` | [Leído] | swing+0x25c4 |
| Pad_GetSwingDir | 0x80067660 | `Vec* (Pad*, Vec *out)` | [Leído] | swing+0x25c8 (x,y,0) |
| Pad_GetSwingCount | 0x80067690 | `s32 (Pad*)` | [Leído] | swing+0x2584 |
| Pad_GetAccHistory | 0x800676a0 | `Vec* (Pad*, Vec *out, s32 idx)` | [Leído] | hist+0xc08+idx*12 |
| Swing_Update / AccHistory_Update | 0x80068b80 / 0x80069200 | `(obj, KPADStatus*, s32 n)` | [Leído] | desde Pad_UpdateButtons |
| Rumble_Update | 0x800679d0 | `u8 (Rumble*, s32 chan)` | [Leído] | devuelve estado del motor |

**Objeto Pad (0xFD8)** [Leído en ctor/Update]:

| Campo | Desplazamiento | Tipo | Evidencia |
|---|---|---|---|
| hold / trig / release / repeat | 0x00 / 0x04 / 0x08 / 0x0c | u32 (bits WPAD/KPAD, sin Z/C 0x6000) | Pad_UpdateButtons |
| contador de pulsación por bit | 0x10–0x8f | u32[32] | idem |
| canal WPAD | 0x90 | s32 | ctor |
| devType (WPADProbe) | 0x94 | u32 | PadMgr_Update |
| resultado WPADProbe | 0x98 | s32 | idem |
| KPADStatus[16] (0 = más reciente) | 0xa0–0xf9f | 16×0xF0 | KPADReadEx(…,pad+0xa0,0x10,…) |
| n.º de muestras leídas | 0xfa0 | s32 | idem |
| WPADInfo (batería +0x14 → 0xfb8) | 0xfa4 | 0x18 | Pad_RequestInfo |
| WPADInfo válido | 0xfbc | u8 | cb 0x80067950 |
| «hubo error»/desconectado | 0xfbd | u8 | res ∈ {0,−1}… |
| DPD activado | 0xfbe | u8 | Pad_SetDpdEnable |
| Rumble* (principal / secundario) | 0xfc0 / 0xfc4 | ptr (0x18) | ctor |
| motor encendido | 0xfc8 | u8 | PadMgr_Update |
| Swing* (0x25f8) / AccHistory* (0x1808) | 0xfcc / 0xfd0 | ptr | ctor |
| parlante remoto activo | 0xfd4 | u8 | 0x800673b0 |
| — puntero válido | KPADStatus+0x5e → pad+0xfe (kpad[0]) | s8 | se lee vía Pad_GetKPADStatus |

**¿Rota la cruceta?** No en la capa común [Leído]: Pad_UpdateButtons solo enmascara `~0x6000`; KPAD tampoco rota. Los
REL llaman `Pad_Trig/Pad_Hold(pad, -1)` (1458/1921 y 367/378 llamadas con máscara −1) y prueban bits WPAD crudos ellos
mismos (p. ej. mg100: `rlwinm. r0,r3,0,0x1d,0x1d` = 0x4 ↓, `…0x1c` = 0x8 ↑, `…0x14` = 0x800 A). Cada minijuego interpreta
la orientación de lado.

**Funciones que llaman los REL** (R_PPC_REL24 a DOL, 115 REL; n.º de llamadas / n.º de REL; hay una **línea base** común
en casi todos los REL —pausa/resultado— que hay que restar):

| Función | Total / REL | Línea base por REL (moda) | Uso discriminante |
|---|---|---|---|
| Pad_Get 0x800699d0 | 5519 / 115 | — | todos |
| Pad_Trig 0x80066cd0 | 1921 / 115 | 15–16 | botones |
| Pad_Hold 0x80066cc0 | 378 / 113 | 2–3 | más = mantener botón |
| Pad_Release 0x80066ce0 / Pad_TrigRepeat 0x80066cf0 | 115 / 154 | 1 / 1 | — |
| Pad_IsDisconnected 0x800673c0 | 1115 / 113 | 10 | — |
| Pad_GetKPADStatus 0x80067460 | 354 / 113 | 3 | >3 = lee KPADStatus crudo |
| Pad_SetDpdEnable 0x80066e70 | 390 / 111 | 3 | >3 → usa puntero |
| Pad_GetPos 0x80066ef0 | 119 / 113 | 1 | ≥2 → puntero (mg… 4 REL con 2, 1 con 3) |
| Pad_GetHorizon 0x80066f50 | 115 / 113 | 1 | ≥2 → inclinación |
| **Pad_GetAcc 0x80066d20** | 32 / 29 | 0 | acelerómetro (mg100,102,103,104,106,109,202,205,212,218,221,224…) |
| **Pad_GetAccValue 0x80066d60** | 12 / 9 | 0 | inst mg107 mg110 mg201 mg224 mg402 mg411 mg424 mr001 |
| **Pad_GetAccAll 0x80066d70** | 11 / 11 | 0 | mg208 mg211 mg302 mg416 mg436 mg439 mr062 mr701 mr711 mr713 mr741 |
| **Pad_IsSwung 0x80067640** | 10 / 10 | 0 | agitar: mg108 mg205 mg214 mg303 mg400 mg405 mg434 mr011 mr062 mr701 |
| Pad_GetSwingPower/Dir/Count 0x80067650/60/90 | 3/7/1 | 0 | mg205 mg214 mg302 mg303 mg405 mg434 mr011 |
| Pad_GetKPADArray 0x800675f0 / Pad_GetNumSamples 0x800673a0 | 5 / 19 | 0 | muestras a 100–200 Hz: mg101 mg219 mg303 mg405 mg416 mg434 mg439 mg445 mg503 mr711 mr713 |
| Pad_GetAccHistory 0x800676a0 | 1 | 0 | mg200 |
| Pad_GetPosVec / Pad_GetPosSpeed | 1 / 1 | 0 | mg424 / mr031 |
| Pad_RumblePulse 0x800670c0 / Pad_RumblePulse2 0x800672c0 | 320 / 117 | — | vibración |

#### A.4 Quién lee por cuadro y frecuencia
- `main` 0x800070e0 bucle infinito: si `*(u8*)0x802f5dd9 == 0` (0x80030560) llama **PadMgr_Update 0x80066450** una vez
  por cuadro (60 Hz, SetFrameDivisor(1)), que hace KPADReadEx(chan, pad+0xa0, 16, &res) para los 4 canales. [Leído]
- Muestreo: no hay alarma de 200 Hz propia. WPAD tiene una alarma de **1 ms** (0x8017afb0) para gestión BT; las muestras
  llegan con cada reporte HID (0x80185c80 → 0x8017d690 → **cb+0x8ec = __KPADSamplingCallback 0x801945e0**), o sea a la
  tasa de reportes del mando (≈100 Hz; 200 Hz con MotionPlus). KPAD guarda hasta 16 en su anillo; KPADReadEx procesa todas
  las nuevas (mín(len, nuevas)) y usa los ticks de las 2 últimas muestras para el intervalo. [Leído]

---------------------------------------------------------------------------------------------------------------------
### B. SONIDO

Archivos: `/sound/wp_sound.brsar` (cadena en **loading.rel**, @0x802f8dc0 de su sección 5) [Cadena];
`/sound/McVoice.brsar` @0x80208cfc (DOL) [Cadena]; streams en `/sound/stream/*.brstm` (BGM `WP_*`, voces de narrador
`V_*`, `*_V_TELOP_*` por idioma). No hay cadenas de nw4r en el DOL (retail); identificación por código/vtables.

#### B.1 nw4r::snd (≈0x800f6000–0x8011c000) y AX/AI

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| SoundSystem::InitSoundSystem(s32 soundPrio, s32 dvdPrio) | 0x80110fa0 | `void (s32, s32)` | [Leído] | arma SoundSystemParam {prio, 0x4000, prio, 0x4000}, mem 0x80273580 tam 0x155e0; juego (2,3) |
| SoundSystem::InitSoundSystem(param, work, size) | 0x80110ff0 | `void (const Param*, void*, u32)` | [Leído] | AxManager::Init, SCInit, SCGetSoundMode→SetOutputMode, RemoteSpeakerManager::Setup, AXGetMaxVoices, TaskThread/SoundThread::Create |
| detail::AxManager::GetInstance / Init / SetOutputMode | 0x800f6f50 / 0x800f7040 / 0x800f7690 | | [Leído] | Init: AXGetAuxA/B/C, AXRegisterAuxA/B/C(0,0), AXRegisterCallback(0x800f7880) |
| AxManager::AxCallbackFunc | 0x800f7880 | `void (void)` | [Leído] | registrada con AXRegisterCallback |
| detail::SoundThread::GetInstance / Create | 0x80111280 / 0x801113b0 | | [Leído] | final de InitSoundSystem |
| detail::TaskThread::Create | 0x80115ff0 | | [Inferido] | (0x80273250, dvdPrio, …) |
| detail::RemoteSpeakerManager::GetInstance / GetRemoteSpeaker / Setup | 0x80106430 / 0x801064d0 / 0x801064e0 | | [Leído uso] | SoundMgr_Update por canal |
| RemoteSpeaker::Setup / Shutdown | 0x80105b20 / 0x80105be0 | `(RemoteSpeaker*, cb)` | [Inferido] | según Pad_IsSpeakerOn; 0x80105c90/0x80105d70 usan WPADControlSpeaker/WPADSendStreamData |
| DvdSoundArchive::DvdSoundArchive | 0x800ff5c0 | ctor | [Leído uso] | SoundMgr+0x10 |
| **DvdSoundArchive::Open** | 0x800ff6a0 | `bool (DvdSoundArchive*, const char *path)` | [Leído] | DVDFastOpen 0x80155db0 + DVDReadPrio; ruta «/sound/wp_sound.brsar» / McVoice |
| DvdSoundArchive::LoadHeader / LoadLabelStringData | 0x800ff9c0 / 0x800ffa50 | `bool (this, void*, u32)` | [Leído] | tamaños de 0x80014c70 / 0x80014c80 |
| SoundArchive::GetSoundLabelString | 0x8010b540 | `const char* (this, u32 id)` | [Inferido] | 0x80014160 le agrega sufijo de idioma y reconvierte |
| SoundArchive::GetSoundType | 0x8010b590 | `u32 (this, u32 id)` | [Leído] | 1 SEQ, 2 STRM, 3 WAVE (0x800176d0) |
| SoundArchivePlayer::SoundArchivePlayer | 0x8010d5f0 | ctor | [Leído] | vtables 0x80210698 (DisposeCallback) y 0x802106ac (SoundStartable @+0xc) |
| SoundArchivePlayer::GetRequiredMemSize / GetRequiredStrmBufferSize | 0x8010dc10 / 0x8010dd60 | `u32 (this, const SoundArchive*)` | [Leído uso] | — |
| **SoundArchivePlayer::Setup** | 0x8010d9d0 | `bool (this, const SoundArchive*, void *buf, u32, void *strmBuf, u32)` | [Leído] | 2 llamadores (wp_sound y McVoice) |
| SoundArchivePlayer::LoadGroup | 0x8010faa0 | `bool (this, u32 groupId, SoundMemoryAllocatable*, u32)` | [Leído] | grupos 0,0x15,1,0x6a,0x6b,0x6c,0x6d,0x6f al inicio |
| SoundArchivePlayer::Update | 0x8010e2e0 | `void (this)` | [Inferido] | SoundMgr_Update por cuadro |
| **SoundArchivePlayer::detail_SetupSound** | 0x8010ea00 (thunk 0x80110000) | `StartResult (this, SoundHandle*, u32 id, bool hold, const StartInfo*)` | [Leído] | vtable SoundStartable+0xc; despacha Prepare Seq 0x8010f440 / Strm 0x8010f7b0 / Wave 0x8010f960 |
| SoundArchivePlayer::detail_ConvertLabelStringToSoundId | 0x8010b440 (thunk 0x8010fff0) | | [Inferido] | vtable SoundStartable+0x10 |
| **SoundStartable::StartSound** | 0x80110f20 | `StartResult (SoundStartable*, SoundHandle*, u32 id, const StartInfo*)` | [Leído] | `detail_SetupSound(); if ok handle->sound->StartPrepared()` |
| detail::BasicSound::StartPrepared | 0x800fc960 | `void (BasicSound*)` | [Leído] | +0x84 = 1 si !+0x85 |
| **detail::BasicSound::Stop** | 0x800fc980 | `void (BasicSound*, int fadeFrames)` | [Leído uso] | Se_Stop/Bgm_Stop/voces |
| BasicSound::Pause | 0x800fcb70 | `void (BasicSound*, bool, int frames)` | [Inferido] | 0x80017100 (pausa por categoría) |
| **BasicSound::SetVolume** | 0x800fda00 | `void (BasicSound*, f32 vol, int frames)` | [Leído] | MoveValue +0xa0..+0xac |
| BasicSound::SetPitch | 0x800fda90 | `void (BasicSound*, f32)` | [Leído] | +0xbc ← slot+0x68 (def. 1.0) |
| **BasicSound::SetPan** | 0x800fdaa0 | `void (BasicSound*, f32)` | [Leído] | +0xb4 ← slot+0x60 (arg f2 de Se_Play, def. 0.0) |
| BasicSound::SetOutputLine | 0x800fdab0 | `void (BasicSound*, int flags)` | [Leído] | +0xc8; bit0 TV, bits1–4 mando 0–3 |
| BasicSound::SetRemoteOutVolume | 0x800fdac0 | `void (BasicSound*, int remote, f32)` | [Leído] | +0xe0+i*4 |
| BasicSound::SetMainSend / SetFxSend | 0x800fdae0 / 0x800fdaf0 | `(BasicSound*, f32)` / `(…, AuxBus, f32)` | [Inferido] | +0xd0 / +0xd4+bus*4 |
| **SoundHandle::DetachSound** | 0x801100c0 | `void (SoundHandle*)` | [Leído] | limpia sound+8/+0xc y el puntero |
| SeqSoundHandle ctor/dtor | 0x80108520 / 0x80108620 | | [Inferido] | rama SEQ de 0x800176d0 |
| StrmSoundHandle ctor/dtor (BRSTM) | 0x80115710 / 0x80115810 | | [Inferido] | rama STRM |
| WaveSoundHandle ctor/dtor | 0x80119c90 / 0x80119d90 | | [Inferido] | rama WAVE |
| SoundHeap ctor / Create / SaveState | 0x80110110 / 0x801101d0 / 0x80110260 | | [Inferido] | SoundMgr+0x830 |
| Sound3DManager ctor / GetRequiredMemSize / Setup | 0x8010af60 / 0x8010afc0 / 0x8010b020 | | [Inferido] | +13 actores 0x6c (0x8010acf0) |
| SeqPlayer / StrmPlayer / WaveSoundPlayer (detalle) | 0x8010f440 / 0x8010f7b0 / 0x8010f960 (Prepare*Impl) | | [Inferido] | llamados desde detail_SetupSound |
| **AIInit** | 0x8015e5d0 | `void (void *stack)` | [Firma][Leído] | SoundMgr ctor `AIInit(0)` |
| AIInitDMA / AIStartDMA / AIRegisterDMACallback | 0x8015e4e0 / 0x8015e560 / 0x8015e490 | | [Firma] | — |
| **AXInit** | 0x8015ea40 | `void (void)` | [Leído] | inicia DSP/AX (llamadas __AX*Init); recomp lo trata como HLE |
| AXGetMaxVoices (?) | 0x80161d50 | `u32 (void)` | [Inferido] | usado para dimensionar voces |
| **AXRegisterCallback** | 0x801609c0 | `cb (cb)` | [Leído] | guarda `*0x802f658c`, devuelve el viejo |
| AXRegisterAuxA/B/CCallback | 0x8015f690 / 0x8015f700 / 0x8015f770 | `void (cb, void*)` | [Leído] | — |
| AXGetAuxA/B/CCallback | 0x8015f7e0 / 0x8015f800 / 0x8015f820 | `void (cb*, void**)` | [Leído] | — |
| WENCGetEncodeData | 0x80170b54 | `s32 (WENCInfo*, u32 flag, const s16 *pcm, s32 n, u8 *out)` | [Firma][Leído uso] | 40 muestras → 20 bytes ADPCM |

#### B.2 Capa de sonido del juego (SoundMgr, 0x80013c80–0x8001b300)

Instancia: `SoundMgr*` en **0x802f5d70** (y 0x802f5d74), objeto de 0xE70 creado por loading.rel (`new(0xe70)` 0x80013dd0 →
ctor **0x800144a0(this, "/sound/wp_sound.brsar")**). Listo si `*(u8*)0x802f5d78 == 1 && *(u8*)0x802f5d79 == 0`.
Contenedores: +0x10 DvdSoundArchive, +0x19c SoundArchivePlayer (+0x1a8 su SoundStartable), +0x830 SoundHeap,
+0xe34 vector de todos los slots, **+0xe40 4 slots BGM**, **+0xe4c 0x60 slots SE**, +0xe58 0x18 slots 3D (0xfc),
**+0xe6c CMikeVoiceManager** (McVoice.brsar). Contador de serial de handles `*0x802f5d7c`.

| Función | Dirección | Firma C | Marca | Evidencia (corta) |
|---|---|---|---|---|
| SoundMgr_ctor | 0x800144a0 | `SoundMgr* (SoundMgr*, const char *brsarPath)` | [Leído] | AIInit(0), AXInit, InitSoundSystem(2,3), Open/Setup/LoadGroup, crea slots, McVoice |
| SoundMgr_Update (por cuadro) | 0x80016d20 (vía 0x80016ea0 desde main) | `void (SoundMgr*)` | [Leído] | RemoteSpeaker on/off por pad, SAP::Update, actualiza slots, voces |
| SoundId_Localize | 0x80014160 | `u32 (u32 id)` | [Leído] | etiqueta + sufijo (0x802f54e8) → id del idioma |
| **Se_Play** | 0x80018e30 | `s32 Se_Play(u32 soundId, s32 delayFrames, f32 volume, f32 pan)` | [Leído] | r3 id, r4 retardo (0 = ya), f1 vol (1.0), f2 pan (0.0); slot libre de +0xe4c; vtable+0x18 Play(…, cat 1, out −1); devuelve serial o −1 |
| Se_PlayCat2 / Se_PlayCat0 | 0x80018f60 / 0x80019090 | igual que Se_Play | [Leído] | categoría 2 / 0 (filtro en 0x80016c30 según pausa/HOME) |
| Se_Play3D | 0x800191c0 | `s32 (u32 id, const Vec *pos, s32 delay, f32 vol)` | [Inferido] | slots +0xe58, vtable+0x1c (0x800187b0) |
| Se_Play3D_2 | 0x800192f0 | | [Inferido] | variante |
| **Se_PlayRemote** | 0x80019420 | `s32 Se_PlayRemote(u32 soundId, u32 outputMask, s32 delayFrames, f32 volume, f32 pan)` | [Leído] | mask → slot+0x14 → SetOutputLine (bit0 TV, 2<<chan mando); mg100 usa `tabla[jugador] | 1` |
| **Se_Stop** | 0x800195d0 | `void Se_Stop(s32 handle, s32 fadeFrames)` | [Leído] | busca slot por serial; BasicSound::Stop(fade) |
| Se_Pause | 0x80019790 | `void (s32 handle, BOOL, s32 frames)` | [Inferido] | 0x80017100(slot,0x10,…) |
| Se_SetVolume / Se_SetPan / Se_SetPitch | 0x80019890 / 0x80019990 / 0x80019a90 | `void (f32, s32 handle)` | [Leído] | slot+0x58 / +0x60 / +0x68 |
| Se_SetPos | 0x80019b90 | `void (s32 handle, const Vec*)` | [Leído] | slot+0x4c |
| Se_GetState | 0x80019cb0 | `s32 (s32 handle)` | [Leído] | 0 nada, 2/3 sonando, 4 parando… |
| SetAuxEffect | 0x80019e10 | `void (f32 mix, s32 aux)` | [Inferido] | reconfigura reverb |
| **McVoice_Talk** (balbuceo del presentador) | 0x80019f20 | `BOOL (u32 seed, s32 durationFrames)` | [Leído] | → CMikeVoiceManager 0x800a4690: elige clips al azar de 76 (tabla de duraciones) hasta ≈duración (≤400) |
| McVoice_Stop | 0x80019fa0 | `BOOL (BOOL immediate)` | [Leído] | → 0x800a4a70 |
| McVoice_Reset | 0x8001a010 | `BOOL (void)` | [Leído] | → 0x800a4b80 |
| **Bgm_Play** | 0x8001a070 | `s32 Bgm_Play(s32 slot, u32 soundId, s32 delayFrames)` | [Leído] | slot 0..3 de +0xe40; Play(id, delay, cat 1, out −1, vol 1.0, pan 0.0) |
| **Bgm_Stop** | 0x8001a0f0 | `void Bgm_Stop(s32 slot, s32 fadeFrames)` | [Leído] | BasicSound::Stop(fade) |
| Jingle_Play | 0x8001a480 | `void (u32 soundId)` | [Leído] | slot BGM 3, flag |=1 |
| SoundMgr_SetPauseAll | 0x8001a7e0 | `void (BOOL)` | [Leído] | bit 6 de +0xaf0, pausa slots |
| CMikeVoiceManager ctor | 0x800a4420 | `(this, "/sound/McVoice.brsar", heap…)` | [Cadena][Leído] | «Cannot open voice brsar file» |
| SoundSlot::Play (vtable+0x18) | 0x80016f00 | `s32 (SoundSlot*, u32 id, s32 delay, s32 cat, s32 outMask, f32 vol, f32 pan)` | [Leído] | guarda params (0x800172b0); si delay<1 arranca ya |
| SoundSlot::SetParams | 0x800172b0 | `void (f32 vol, f32 pan, SoundSlot*, u32 id, s32 delay, s32 cat)` | [Leído] | layout del slot abajo |
| **SoundSlot::Start** | 0x800176d0 | `void (SoundSlot*)` | [Leído] | localiza id, GetSoundType, StartSound (vtable+8 = 0x800178e0), aplica OutputLine (+0xc 0x80017f80) y params (+0x10 0x80018120) |
| SoundSlot::StartSound (vtable+8) | 0x800178e0 | `void (SoundSlot*)` | [Leído] | `SoundStartable::StartSound(mgr+0x1a8, &slot->handle, slot->id, NULL)` |
| SoundSlot::ApplyOutputLine | 0x80017f80 | `void (SoundSlot*, u32 mask)` | [Leído] | volumen remoto = WPADGetSpeakerVolume()/127 × … |
| SoundSlot::UpdateParams | 0x80018120 | `void (SoundSlot*, BOOL force)` | [Leído] | SetVolume/SetPan/SetPitch |
| SoundSlot::Update | 0x80017400 | `void (SoundSlot*)` | [Leído] | retardos, fundidos |

**SoundSlot (0x7C; vtable 0x80208e80 SE/BGM, 0x80208e60 3D)** [Leído]:

| Campo | Desplazamiento | Tipo | Evidencia |
|---|---|---|---|
| SoundHandle (BasicSound*) | 0x00 | ptr | ≠0 = sonando |
| serial (lo que devuelve Se_Play) | 0x04 | s32 | 0x80016f00 |
| soundId (localizado tras Start) | 0x08 | u32 | 0x800176d0 |
| tipo / categoría de volumen (8 SE, 0x20 BGM, 0x10) | 0x0c / 0x10 | s32 | 0x800176d0 |
| máscara de salida (−1 = por defecto TV) | 0x14 | s32 | Se_PlayRemote |
| categoría (0/1/2) | 0x1c | s32 | 0x80016c30 |
| retardo pendiente / frames | 0x2c / 0x30 | u8 / s32 | 0x800172b0 |
| parando / fundido | 0x2d / 0x34 | u8 / s32 | Se_Stop |
| posición 3D | 0x4c | Vec | Se_SetPos |
| volumen pedido / efectivo | 0x58 / 0x5c | f32 | UpdateParams |
| pan | 0x60 | f32 | idem |
| pitch | 0x68 | f32 | idem |
| vtable | 0x78 | ptr | ctor 0x80017900 |

Volumen maestro/categorías en SoundMgr: +0xad4 maestro, +0xad8 BGM(0x20), +0xadc SE(8), +0xae0 (0x10), +0xae4 remoto.

**Parlante del Wii Remote**: (1) nw4r RemoteSpeaker (0x80105b20…) para sonidos con OutputLine de mando (Se_PlayRemote);
(2) módulo aparte 0x80077c50–0x800791b0 que codifica PCM16 con WENCGetEncodeData y envía 20 bytes con
WPADSendStreamData cada alarma; lo usan 0x8007bcd0/0x80082720/0x8007e060 (menú HOME, carpeta `HomeButton2`) [Inferido].

Uso desde REL (llamadas/REL): Se_Play 11099/113, Bgm_Play 246/111, Bgm_Stop 225/106, Se_PlayRemote 221/111,
Se_Stop 436/110, McVoice_Talk 1100/113, Se_PlayCat0 902/113, Se_Play3D 548/113.

---------------------------------------------------------------------------------------------------------------------
### Notas para isla-vm

#### Entrada — dónde enganchar
Recomendado: **nivel WPAD (datos crudos), dejando correr KPAD y la capa del juego**, así el juego calcula puntero,
distancia, horizonte, acelerómetro, agitado y repetición él mismo.
1. `WPADGetStatus` 0x8017b660 (o `WUDGetStatus` 0x8018d5c0) → devolver **3**. KPADReadEx devuelve −3 si no.
2. `WPADProbe` 0x8017c9e0 `(chan, u32 *type)` → 0 y `*type = 0` (núcleo; 1 = nunchuk) para mandos presentes; −1 para
   ausentes (KPAD pone dev_type 0xfd, el juego marca Pad_IsDisconnected).
3. `WPADRead` 0x8017d370 `(chan, void *dst)` → escribir WPADStatus 0x2a bytes (formato 1/2): botones u16 bits WPAD,
   acc s16 **cero-centrado** (≈ g×unidad, p. ej. 1 g = 0x68 cuentas), obj[0..1] = dos puntos de la barra (x 0..1023,
   y 0..767, size, id; para puntos ausentes conviene imitar el SDK —x=y=0x3ff, size 0— [Inferido, no verificado en el
   parser DPD]), dev 0 @0x28, err 0 @0x29.
4. **Dar el muestreo**: nadie llama al callback sin pila BT. Antes de cada `PadMgr_Update` (enganchar entrada de
   0x80066450, o una alarma a 100–200 Hz) llamar por cada canal el puntero guardado en `cb+0x8ec`
   (`*(0x802b62d0[chan]) + 0x8ec`, = 0x801945e0) con r3 = chan, 1–2 veces por cuadro, y avanzar OSGetTick entre
   muestras (KPAD calcula el intervalo con ticks en +0x66c/+0x670). Hacerlo con interrupciones «deshabilitadas» o fuera
   de KPADReadEx (ambos tocan el anillo +0x17a/+0x17b).
5. HLE de control: `WPADGetDataFormat` 0x8017cbf0 → formato guardado; `WPADSetDataFormat` 0x8017cc40 → guardar y 0;
   `WPADIsDpdEnabled` 0x8017f290 → comando DPD guardado; `WPADControlDpd` 0x8017f320 `(chan, cmd, cb)` → guardar cmd,
   devolver 0 y **llamar cb(chan, 0)** (KPAD 0x80194460 limpia el «pendiente»; si no, nunca valida el puntero).
   Tabla de KPAD 0x8022ab30: DPD off → (cmd 0, fmt 1); DPD on (tras Pad_SetDpdEnable 1) → (cmd 3, fmt 2).
   `WPADGetAccGravityUnit` 0x8017c770 `(chan, type, s16 out[3])` → p. ej. {0x68,0x68,0x68} (si da 0 KPAD usa
   constantes por defecto). `WPADGetDpdSensitivity` 0x8017f250 → 3; `WPADGetSensorBarPosition` 0x8017b6c0 → 0/1.
   `WPADControlMotor` 0x8017cf80 `(chan, 0|1)` → vibración del navegador.
6. Alternativa más simple (sin cálculo del SDK): enganchar `KPADReadEx` 0x801934d0 `(s32 chan, KPADStatus *buf, u32 len,
   s32 *res)` y escribir **un** KPADStatus (0xF0) con hold/trig/release, acc, pos (−1..1), dpd_valid_fg (+0x5e = 1/2),
   dev_type 0, wpad_err 0, data_format; devolver 1 y `*res = 0`. Pierde el filtrado/estabilizado de KPAD.
7. No tocar `WPADInit`/BT: con WPADGetStatus=3 y los HLE de arriba, la fibra de 1 ms solo mira WUD; si molesta, anular la
   alarma 0x8017afb0 (OSSetPeriodicAlarm en 0x8017b310).

#### Sonido — dónde enganchar
- Arranque real de todo sonido del archivo: **`SoundStartable::StartSound` 0x80110f20**
  `StartResult (SoundStartable *s, SoundHandle *h, u32 soundId, const StartInfo *info)`. `s == SoundMgr+0x1a8`
  (`*0x802f5d70 + 0x1a8`) → wp_sound.brsar; otro valor → McVoice (voces del presentador). Devolver 0 (éxito) y poner en
  `*h` un BasicSound falso (≥0x100 bytes en RAM de la VM, con +8 = h) para que el juego lo vea «sonando».
  Volumen/pan/pitch/salida llegan inmediatamente después por los setters (enganchar como «setters» del objeto falso):
  `BasicSound::SetVolume` 0x800fda00 `(snd, f32 vol, int frames)`, `SetPan` 0x800fdaa0 `(snd, f32 pan −1..1)`,
  `SetPitch` 0x800fda90 `(snd, f32)`, `SetOutputLine` 0x800fdab0 `(snd, int mask: 1 TV, 2<<n mando n)`,
  `SetRemoteOutVolume` 0x800fdac0; parar: **`BasicSound::Stop` 0x800fc980 `(snd, int fadeFrames)`**. Al terminar el m4a,
  hacer lo que hace DetachSound 0x801100c0 (poner `*h = 0`) para que `Se_GetState`/slots se liberen.
  (Ghidra pierde r4–r6 en 0x80110f20; están en el asm: r3=this, r4=handle, r5=id, r6=info.)
- Más alto con todo junto (solo wp_sound, no voces McVoice): **`SoundSlot::StartSound` 0x800178e0 `(SoundSlot *slot)`**:
  id = `*(u32*)(slot+8)` (ya localizado por idioma), vol = `*(f32*)(slot+0x5c)` (ya × maestro×categoría),
  pan = `*(f32*)(slot+0x60)`, pitch = `+0x68`, máscara de salida = `*(s32*)(slot+0x14)` (−1 TV), serial `+4`.
  Las APIs que llaman los REL: `Se_Play(u32 id, s32 delay, f32 vol, f32 pan)` 0x80018e30,
  `Se_PlayRemote(u32 id, u32 outMask, s32 delay, f32 vol, f32 pan)` 0x80019420, `Se_Stop(s32 handle, s32 fade)` 0x800195d0,
  `Bgm_Play(s32 slot, u32 id, s32 delay)` 0x8001a070, `Bgm_Stop(s32 slot, s32 fade)` 0x8001a0f0 — pero con retardo>0 el
  arranque ocurre después (SoundSlot::Update), por eso conviene enganchar abajo.
- Mapear id → archivo: id de la BRSAR (tabla de sonidos de wp_sound.brsar; tipo con SoundArchive::GetSoundType 0x8010b590:
  1 SEQ (convertir RSEQ a audio fuera de línea), 2 STRM (BRSTM de /sound/stream), 3 WAVE).
- AX/DSP: `AXInit` 0x8015ea40 y `AIInit` 0x8015e5d0 pueden quedar en HLE nulo (recomp ya lo hace); entonces el
  SoundThread de nw4r no avanza: por eso hay que interceptar StartSound (si no, Prepare de STRM no completa y los
  sonidos quedan «preparando»). SoundArchivePlayer::Setup/LoadGroup solo leen DVD y memoria: dejarlos correr.
- Parlante del mando: los sonidos con máscara bit1–4 se pueden tocar por los parlantes del navegador (o paneados);
  ignorar WPADControlSpeaker/WPADSendStreamData (devolver 0 / «no se puede enviar» 0 en WPADCanSendStreamData 0x8017efb0).
