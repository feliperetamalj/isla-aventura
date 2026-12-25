# Isla Aventura · MAPA del código (SUPE01)

El cuerpo principal describe la integración con la recompilación estática. Los anexos conservan el estudio previo del SDK. Las propuestas de emulación para la VM propia son históricas.
Marcas: **[Leído]** C o asm leído y calza · **[Cadena]** por texto del SDK/juego · **[Firma]** base de firmas de Dolphin
(`Sys/totaldb.dsy`, mismo hash que Dolphin) · **[Observado]** visto en Dolphin · **[Inferido]** conclusión sin seguir todo.
Direcciones de REL = las de Ghidra (REL cargado en **0x802f8820**, código desde 0x802f8900); en RAM el REL cae donde lo
ponga el montón: usar **módulo + desplazamiento** (`mr001@0x80355430` = `mr001.text + (0x80355430 − 0x802f8900)`).

## 0. Fuentes y herramientas
- `main.dol` de SUPE01 = el de **wiiparty-recomp** (sha256 `f8f46694…`): sus 6115 límites de función y ~40 símbolos
  (`games/wiiparty/analysis/`) valen tal cual. Los límites de esa lista no incluyen todas las rutinas. Por ejemplo, 0x8000e760 y 0x8000e880 se verificaron con el desensamblado del DOL.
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
| **`.bss`** | **0x80231980 – 0x802f8808** (0xc6e88; incluye `.sbss`) | cabecera DOL. Incluye la copia de transición del tablero (§5) |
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
La lista local combinada queda en `~/WiiPartyRE/ghidra/out/isla-re/nombres.tsv`. Las coincidencias de firma requieren revisión.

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

### 3.1 Generador y comparación de muestras

[Leído] `Rand_U32` (0x8006b3f0) comparte una semilla u32 en 0x802f5e78.
Si vale cero, toma `OSGetTick() XOR 0xd826bc89`. Para contar avances entre dos
lecturas, dividir la semilla sin signo por 0x1f31d, con cociente q y resto r.
El siguiente valor es `(q × 0xb14 − r × 0x41a7) módulo 2³²` (escritura en
0x8006b44c). Si se parte de cero también hace falta el tick de inicialización.

[Observado] Desde el mismo estado inicial de mg421 en el intérprete de Dolphin,
se compararon dos ejecuciones por punto de captura, con 120 muestras por
ejecución y numeración desde cero. En cada par solo difirió la semilla entre
las cinco regiones leídas. Los bloques de asientos y de minijuego/tipo coincidieron.

| Punto de captura | Primer avance de 8 pasos en ambas | Avance de 2 pasos, primera y segunda ejecución | Muestras distintas | Vuelven a coincidir |
| --- | --- | --- | --- | --- |
| `VISetNextFrameBuffer` (0x80148940) | 2 | 63 y 61 | 61–62 | 63 |
| `SceneStack_Update` (0x80028d90) | 3 | 60 y 64 | 60–63 | 64 |

Los índices cuentan llamadas a cada función. En la primera, r3 apunta al búfer
que se presentará. En la segunda, el juego aún debe ejecutar las tareas del
cuadro y el menú HOME puede inhibir el cálculo. Cambiar de punto de captura
no eliminó el desfase. Para investigar su origen hay que comparar las llamadas
al generador junto con el turno de cálculo y la entrada aplicada. Estas
mediciones no prueban determinismo ni desincronización entre motores web.

## 4. Pila de escenas y carga de REL [Leído]
- Pila = `std::deque<string>` en **0x802424d0** (`+4` tamaño; bloques de 0x55 cadenas de 12 bytes). Escena cargada actual:
  **`*0x802f5d9c`** = `{ +0 objeto REL, +4 nombre (string 12 B), +0x10 siguiente }`; lista de escenas `*0x802f5d98`;
  `*0x802f5da0` (u8) = «recargar aunque el nombre sea el mismo».
- **Lectura del nombre** en 0x80028d90. Si N = `ptr(0x802f5d9c)` es nulo, el cambio está en curso.
  Si el bit alto de `u8(N+4)` está limpio, la longitud está en sus siete bits bajos y el texto
  comienza en N+5. Si está activo, usar la longitud u32 de N+8 y el puntero de N+0xc.
  Comprobar límites de memoria y longitud antes de leer. Para la sección 6 del REL activo
  usar `ptr(ptr(N)+0x10)`. [Observado] Las capturas de menú y práctica dieron los nombres
  esperados en formato corto y pilas de 1 y 4 escenas. En ambas el modo era 0 y el selector
  de idioma interno era 3. El modo aislado no distingue menú, instrucciones y tablero.
- **Destino solicitado.** En 0x80028d90, con D = 0x802424d0, leer palabras u32 BE.
  Si la pila tiene elementos y la capacidad en D+0x14 es positiva, calcular
  `j = u32(D) + u32(D+4) − 1` y `k = (u32(D+0xc) + floor(j/85)) % u32(D+0x14)`.
  La cadena del tope comienza en `ptr(ptr(D+8) + 4×k) + 12×(j % 85)`. Decodificarla
  como la cadena de N+4. El tope permite anticipar la transición. Para cambiar los
  controles, esperar al enlace que se comprueba en §6.1.
- `SceneStack_Replace(nombre)` **0x80029190** (saca el tope si hay y empuja) · `SceneStack_Push(nombre)` **0x80029270** ·
  `SceneStack_Pop(n)` **0x80029330** · `SceneStack_Restart()` 0x800293c0 (pone `*0x802f5da0 = 1`).
- `main` llama a `SceneStack_Update()` **0x80028d90** en cada iteración con el cálculo habilitado. Si el tope cambió, **descarga la escena actual**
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
  (`new(0x1d0)`, corrutina del hilo principal con prioridad de tarea 0x8000 y pila de 0x20000 bytes) y `SetFrameDivisor(1)`.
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
- Vector en 0x80231b0c (+4 cantidad). En 0x80231c24 y 0x80231cb4 hay dos
  colecciones de listas del guardado, con 11 y 13 descriptores de 0xc bytes
  respectivamente (anexo B §3.3). El índice de lista es independiente del asiento.
- **Imagen del guardado** `wiiparty.bin`: **0x80231d68**, 0x10640 bytes (suma de palabras en `+0x1063c`, 0x8000e760);
  se escribe a NAND (0x14000 B, vía `/tmp/wiiparty.bin`) desde el marco común de los REL (mr001@0x8035f190). Dentro:
  `+0x04` **modo** (0x80231d6c; 0 = Isla Aventura; get 0x80007530, set 0x80007520), `+0x08` 0x80231d70,
  `+0x0c` **cantidad de jugadores** (s8 0x80231d74), `+0x0d/+0x0e/+0x0f/+0x10` (0x80231d75…78),
  **minijuego actual** 0x80235d8c (get 0x80007730, set 0x80007720), **tipo del minijuego** 0x80235d90 (tipo solicitado, ver §7. Tipos base 0 = 4 jugadores,
  1 = 2 c/ 2, 2 = 1 c/ 3, 3 = 1 c/ 1; get 0x80007750, set 0x80007740), historial de recién jugados por tipo en
  `+0xe908…` (0x8000a020), marca de minijuego registrado 0x802408c0[fila de la tabla] (0x8000a3c0), contador 0x80240924
  (0x8000a410/0x8000a430), humanos 0x8024238c (0x8000dd70 los cuenta con `+0x0c`).
- Banderas globales **`*0x802f5d4c`** (u32): bit 0 = escena lista para seguir (el menú/tablero esperan con `Thread_WaitFrame`),
  0x04 = omitir el guardado del tablero y de `openmess`,
  0x10 = volver a empezar y 0x20 = salir desde la pausa (anexo B §3.4).
  El bit 0x40 interviene en la conversión de tipos 5/6 a 0/1 para el sorteo,
  0x100 = viene del tablero a un minijuego (mr001 lo pone antes de empujar `inst`), 0x400, 0x2000, 0x8000000.

### 5.1 Tablero en memoria y traspaso a instrucciones

[Leído] En `mr001@0x802f8aa0`, la escena S queda en la sección 6 (BSS del REL) +0x14
(símbolo de Ghidra 0x803eb494). Leer el puntero desde la BSS enlazada. La tarea T es
`ptr(S+0x1c8)`, de 0x8a0 bytes. El constructor 0x803b8d70 también deja T+0x1b8 en BSS+0x24.
Usar enteros big-endian de 32 bits para los punteros y comprobar que la escena siga cargada.

[Disco y Dolphin] En `mr001` sin enlazar, la sección 6 tiene desplazamiento
cero y tamaño `0x505c`, igual a la longitud de la BSS en la cabecera.
El byte de sección en +0x33 todavía vale cero. Tras enlazar, localizar el
módulo M de id 4 en la lista de `0x800030c8` (§6.1). En ambas capturas de
resultados, `u8(M+0x33)` valía 6 y
`(u32(ptr(M+0x10)+0x30) & ~1) >>> 0` coincidía con `ptr(ptr(N)+0x10)`,
con N como en §4. Ambos caminos llevaron a la misma tarea en estado 22.

- Con el tablero activo, B = `ptr(T+0x1d4)`, G = `ptr(B+0x98)`. El contador en B+0xec y el índice
  en G+0x1cc pueden diferir mientras cambia el turno. `0x80325980` busca el asiento en
  G+0x1d0+4×índice y devuelve la ficha F de `ptr(G+0x1c0)` en esa posición. Devuelve cero si
  el índice está fuera de 0…3 o el asiento no está en el arreglo.
- F+0x2dc identifica el asiento. `0x80327cc0` escribe el puesto del minijuego en F+0x2e0 y el tipo
  de dado extra en F+0x2e4. `0x80328ef0 → 0x8032cdf0` lee el ID de casilla en `u8(ptr(F+0x2e8)+0x38)`.
- Al salir, `0x802f9260 → 0x802f9ba0 → 0x803b8dd0(0)` exige T+0x89a a cero, requiere 0x100 y descarta 0x10 en
  las banderas de 0x802f5d4c. Activa 0x400. `0x803b8fd0` copia 0x6b0 bytes desde T+0x1e8.
  `0x803b8f60` guarda longitud y CRC-32 (DOL 0x80143290) en 0x80231d79 y 0x80231d7d.
  El bloque empieza en **P = 0x80231d81**. Estos tres campos están desalineados, usar lecturas
  big-endian que acepten cualquier desplazamiento. Al regreso, `0x802f8d10 → 0x803b8e80`
  consume 0x400 y `0x803b9060` restaura el bloque. Los punteros del REL anterior ya caducaron.

| Campo durante el cambio de escena | Desplazamiento desde P | Evidencia en mr001 |
|---|---|---|
| Ronda, s32 | +4 | 0x802f93f0, estado 5, se satura en 99 |
| Índice del turno, s32 | +8 | 0x80302770 lee B+0xec |
| Retorno de evento, u8 | +0xc | 0x802f93f0, estado 14 |
| Intento pendiente de resolver en la bola de pinchos, u8 | +0x25 | 0x802fd270 lee E+0x11e |
| Umbral de la bola de pinchos, u8 | +0x26 | 0x802fd230 lee E+0x11d |
| Éxito en la bola de pinchos, u8 | +0x27 | 0x802fd250 lee E+0x11f |
| Casilla, palabra por asiento i | +0x30 + 0x1a0×i | 0x802fd290, serializada en 0x802f9ba0 |
| Nodo de referencia, palabra por asiento i | +0x34 + 0x1a0×i | 0x802fd2d0 → 0x80328f10 lee el nodo de F+0x2f0 |
| Byte de la ficha F+0x33d | +0x38 + 0x1a0×i | 0x802fd310 → 0x803290c0, se conserva entre escenas |
| Puesto usado para el dado extra | +0x3c + 0x1a0×i | 0x802f9a60 conserva el puesto al volver de un evento |
| Historial por ronda r y asiento i | +0x40 + 4×r + 0x1a0×i | 0x802f9ea0 |

[Leído] Al cierre ordinario de ronda, `0x802f9ea0(T,0)` registra en
`T+0x228 + 4×r + 0x1a0×i` el valor devuelto por 0x802fcca0. Esa función suma uno
a la distancia recorrida hasta el destino. Si la casilla tiene la bandera 0x20000,
toma el nodo de F+0x2f0. En los demás
casos parte de F+0x2e8. 0x8032c5e0 busca el destino con bandera 0x400 y 0x8032c460
sigue la primera salida de cada nodo, saltando los intermedios de tipo 9.
Al cerrar con victoria, `0x802f9ea0(T,1)` consulta el orden hasta B+0xec con
`0x802fcd70` y la ficha ganadora con `0x802fce00`. Registra la distancia de
quienes ya jugaron, cero para quien ganó y −1 para los asientos que aún no
jugaron esa ronda. Para la casilla actual de una ficha en el tablero, usar F+0x2e8.

[Leído] Al caer en el volcán, `0x8031d4a0 → 0x80327da0` guarda la referencia.
Al volver del minijuego, `0x802f8d10` pasa los dos índices a `0x802fceb0` y
`0x802fcec0`, que los dejan en B+0x74 y B+0x84 con paso de cuatro bytes por
asiento. Con B+0x70 a cero, `0x802fd390` busca ambos nodos con `0x8032afb0`
y los asigna mediante `0x80327d30` y `0x80327da0`. Los índices en B sirven
para inicializar las fichas y pueden quedar atrasados durante el turno.
Con `ptr(B+0x98)` válido, `0x802fced0 → 0x803290b0` repone el byte F+0x33d.
Sin grupo de fichas, 0x802fced0 omite la escritura y 0x802fd310 devuelve 1.
La instrucción de 0x802f9bf4 escribe solo un byte en T+0x220+0x1a0×i.
En el traspaso de la ronda 8, leer una palabra desde P+0x38+0x1a0×i daba
resultados distintos entre asientos aunque el byte valía 1 para los cuatro.
La comprobación de la puerta en `0x803290d0` usa el byte contiguo F+0x33e.

[Medido en ramas PowerPC aisladas] En tres capturas de la ronda 8 se probaron
las 16 combinaciones de ceros y unos de los cuatro asientos. Se aplicó
0x802fced0 por asiento y se ejecutó 0x802f9ba0 hasta 0x802f9c04. En todos
los casos se conservaron los tres bytes siguientes, el byte de la puerta y
los índices de posición y referencia. También se comprobó el caso sin grupo.
El ensayo confirma el formato del campo.

**Qué puente escribe F+0x33d.** [Leído en mr001] Además de la restauración,
hay una llamada directa a `0x803290b0` en `0x80338a90`. Escribe cero
en la acción del puente de troncos (`0x803381a0`, tabla virtual
`0x803c1780`, entrada `+0x14`). La única llamada directa al lector
`0x803290c0` procede de la rutina de traspaso `0x802fd310`.
No se ha identificado una decisión de juego que dependa de este byte.

[Leído y observado en Dolphin, ronda 2] Para comprobar qué acción se usa,
leer `M = ptr(B+0x30)`, el gestor creado en `0x802fb620 → 0x80333910`.
En el evento `0x21`, `0x80333ac0` recorre los `u32(M+0x2c)` objetos
del vector en `ptr(M+0x28)`. Para cada objeto A compara las marcas
de la casilla con `A+0x10` y `A+0x14` mediante `0x8032d710`. Llama a
`ptr(ptr(A)+0x14)` con sentido 0 o 1 según la marca. En la captura había
cinco objetos. Uno era el puente colgante (`0x80337890`, tabla virtual
`0x803c17b0`) y ninguno usaba la acción del puente de troncos. Las cuatro
fichas tenían F+0x33d a 1. Para identificar un cruce, usar la acción y
las marcas de la casilla.

[Observado en Dolphin con cuatro CPU forzadas] En dos capturas de la ronda 4,
J4 estaba en el nodo 124 de la cueva (tipo 9, bandera 0x20000 activa) y su
referencia seguía en el 19 del volcán. Los índices en B aún eran los de la
inicialización anterior. Desde el 124 la primera salida de cada nodo llevó a
un nodo sin salidas antes de alcanzar la meta. Desde el 19 el cálculo dio 47,
justo el valor registrado en el historial de la ronda 4. En tres capturas de
Buscaperlas en la ronda 5 y en la vuelta a instrucciones, P conservaba ambos
índices distintos y el CRC era válido. De regreso en el tablero, en estado 14,
la ficha de J4 y los dos campos de B coincidían con P. El byte F+0x33d
conservaba el valor 1 y el registro de minijuegos ya incluía mg431.
En el turno siguiente de J4 la ficha pasó al nodo 123 de tipo 0. La referencia
siguió en el 19. Al comenzar la ronda 6, tanto el historial del tablero como
el traspaso a Descenso tormentoso indicaban otra vez 47 para la ronda 5.

[Control aislado en PowerPC] Con una copia de esa captura, `0x802fcca0`
reprodujo los cuatro valores de la ronda 4. Al sustituir la referencia de J4
por la posición de cada una de las otras tres fichas, su distancia pasó a
coincidir con la de esa ficha en los tres casos. Asignar la referencia al volcán
a las fichas de la ruta principal dejó intactas sus distancias.

**Salida de la cueva.** [Leído y contrastado con los manejadores enlazados en
Dolphin] `0x802f9fc0` distingue el paso por un nodo (mensaje 0x21,
`0x80301950`) de la llegada (0x23, `0x80301770`). Ambos caminos pasan por
`0x80307cf0`. Para comprobar el método elegido, recorrer los punteros desde
`ptr(E+0xc)`, con E = `ptr(B+0x9c)` y cantidad en E+0x10. En cada objeto
comparar fase, tipo y máscara en +0xc, +4 y +8 y leer el método en +0xc
de su tabla virtual.

- Al pasar por un nodo de tipo 9 con máscara 0x80000, la fase 0 ejecuta
  `0x8031c9c0`. Al caer en la casilla de tipo 4 con máscara 0x100000,
  la fase 1 ejecuta `0x8031ce20`. Las dos funciones recuperan la referencia
  con `0x80328f10` y recolocan la ficha con `0x80327d30`. Esta última actualiza
  el nodo actual, copia su ID a F+0x2f4 y, si quedan pasos en F+0x300, llama
  a `0x803281b0`. El avance de casilla tiene su propia comprobación de
  0x80000 en `0x8030bb80`.
- [Observado en Dolphin, ronda 6] Tras Descenso tormentoso, J4 partió del
  nodo 123. Su primer enlace llevaba al 132 de tipo 9, con la marca de paso.
  En el gestor de dados D = `ptr(G+0x1bc)`, D+0x35 y D+0x36 daban 4 y 1, D+0x6c sumaba
  5 y D+0x39 identificaba a J4. Cinco pasos desde la referencia 19 llevaban
  al 25, donde ya estaba la ficha. F+0x2f4 aún valía 19. Al comenzar el turno
  siguiente J4 estaba en el 30. Para leer la posición en vivo usar el nodo
  de F+0x2e8. El ID en F+0x2f4 puede quedar atrasado y la referencia en
  F+0x2f0 puede persistir fuera de la cueva.
- [Observado en Dolphin, ronda 8] Al volver de Helicópteros rivales, J3
  estaba una casilla antes que J4 en el ejemplo anterior. Desde el 122, el
  primer paso llevaba al 123 y el siguiente enlace al nodo de paso 132.
  Con dados 3 y 5, J3 llegó al 47, a siete pasos de su referencia 114.
  F+0x300 ya estaba en cero y F+0x2f4 aún indicaba 114. La cuenta coincide
  con gastar un paso dentro de la cueva y ninguno en el nodo de paso.
- [Leído y observado] En el cruce, `0x8033dc30` pide otro dado. Si sale
  menos de tres, coloca la ficha en el nodo con marca 0x40000 y guarda
  como referencia el resultado de seguir tres veces la primera salida desde
  el inicio del cruce (`0x8032d0c0` y luego `0x80327da0`). En el turno de J3
  hubo dobles de 2 antes del cruce. En el cruce la ficha estaba en el 81,
  quedaban ocho pasos y el dado individual dio 1. Al cambiar el turno J3
  estaba en la cueva, sin pasos pendientes y con referencia 114, la prevista
  por esos tres enlaces. El dato de D+0x6c correspondía al dado del cruce.
  Para identificar la tirada hay que comprobar también el evento activo.

[Comprobación del historial] Antes de cerrar la ronda 6, el cálculo desde
la referencia de J3 dio 29 y desde la posición actual de J4 dio 37. En la
transición a Carritos y globitos, P ya indicaba ronda 7 y su CRC era válido.
Las dos entradas de la ronda 6 coincidieron con la predicción. Usar la
referencia de J4 fuera de la cueva habría dado todavía 47.

[Observado en Dolphin] En la presentación del tablero y al anunciar la primera ronda,
las dos rutas para localizar T dieron el mismo puntero. Desde B y G se pudieron recorrer
las cuatro fichas, con su asiento correcto y en la salida. El estado de la tarea pasó de
2 a 6 y el contador de ronda de 0 a 1. Estos estados corresponden al inicio de la partida.
No se ha comprobado una reanudación desde NAND.

[Observado en Dolphin con cuatro CPU forzadas] En el estado 8, al entrar en
`SetCurrentMg` desde `mr001@0x803559b0`, r3 ya indicaba mg418 y 0x80235d8c aún
contenía mg406. T indicaba la ronda 2 y P conservaba la ronda 1 con CRC válido. B+0xec
había vuelto a cero y G+0x1cc seguía en 3. El recorrido de los nodos reprodujo las
cuatro distancias del historial de la ronda 1. Al entrar en `OSLink` (0x8013ce00)
para `inst`, el tope de la pila ya era `inst`, el ID en 0x80235d8c era mg418 y tanto N como la cabeza de módulos
eran nulos. P ya indicaba ronda 2, con longitud y CRC válidos. Las cuatro casillas,
los cuatro puestos y las cuatro entradas de historial coincidieron con los valores
del tablero. La única marca de minijuego activa en RAM era la de mg406. Un CRC
válido acredita la integridad de P. Para saber a qué ronda corresponde, leer P+4
y verificar también en qué fase está la escena.

## 6. Flujo de Isla Aventura [Leído salvo que diga otra cosa]
1. Arranque: pila `menu, loading, boot` → `boot` → `loading` → `menu` (REL `menu`).
2. En `menu@0x8031ab10` se elige el modo con 0x80007520. Para Isla, modo 0.
   `menu@0x802fd830(n)` pone CPU en los asientos i ≥ n. `0x802fe0c0` fija el total (0x80007560)
   y los humanos (0x8000dd50), busca el REL por modo en 0x80389880 y pasa su nombre a 0x802fdc40.
   `0x8032d5f0` guarda el nivel elegido con 0x80007700. `0x802fdc40` lo lee de 0x80231d78
   y lo copia a 0x802f5d50 vía 0x800075e0. `menu@0x802f8a40` empuja la escena con 0x80029270.
3. **Tablero `mr001`** (módulo 4). Secuencia de minijuego `mr001@0x80355430`:
   - Elegir: `mr001@0x80353cd0(this, tipo, …, forzado)` → candidatos del tipo con `0x80007a90` (tabla del DOL
     0x801dd0e0, 88 filas de 32 B; excluye los de solo-modo-5 0x80208078 y solo-modo-7 0x80208098) → filtro por historial
     `mr001@0x80354320` (en la fase final, uno por subcategoría 0x41/0x42/0x43) → **`Rand_U32() % n`** (0x8006b3f0, el
     generador global del juego, semilla `*0x802f5e78`). Resultado en `this+0x300`; la ruleta (`mr001@0x803596a0`,
     `vt+0x348`) devuelve el elegido a `this+0x300` (= `param_1[0xc0]`), tipo en `this+0x2fc`.
   - Antes de comprobar el salto, activa 0x100 y limpia 0x80 en `*0x802f5d4c`.
     `0x803559b0` llama a `SetCurrentMg(mg)` (0x80007720) y `0x803559b8` a `SetMgType(tipo)` (0x80007740).
   - Si el byte +0x307 está activo, es duelo (tipo 3) y todos los participantes son CPU,
     ofrece saltarlo (`mg_skip00`). Si se acepta, decide el ganador con `Rand_Mod_b(2)` y retorna.
   - Al jugarlo llama a `0x8000a020(mg, tipo, 1)` (historial) y después a
     **`SceneStack_Push("inst")`** (pantalla de instrucciones que carga `mgNNN`).
4. **`inst`** (instrucciones; tarea `inst@0x80304330`, estados en `this+0x1cc`): en el estado 1, `inst@0x80304590`
   pone el **nivel de cada CPU = `0x800075f0() × 20`** (= `*0x802f5d50` × 0x14, salvo modo 0x16) y lo recorta a 0–99
   (`Player_SetCpuSkill`), y hace **`SceneStack_Push(sprintf("mg%03d", Game_GetCurMg()))`** (`"mg%03d"` en inst@0x803728a8).
   Pila durante el minijuego: `… mr001, inst, mgNNN` (solo `mgNNN` cargado). Al volver, `inst` (estado 2/3) hace
   `SceneStack_Pop(1)`, `Players_Pop` y limpia 0x8000a7f0/0x8000a820; `inst@0x802f8d50` saca 1 (o 2 si salieron desde la
   pausa, bit 0x20). Luego se recarga `mr001`. Nombre de archivo del minijuego para textos: `"MG%03d"` (0x80007e30).

### 6.1 Identificar el REL activo y la postura de cada asiento

[Observado en tres ejecuciones nativas en inglés de 45 000 cuadros, dos estáticas y una dinámica] El registro de módulos muestra
`mr001 → inst → mg446 → inst → mr001 → inst → mg304`, omitiendo las transiciones sin
módulo. En las seis cargas de tablero se leyeron además 12 bytes de `mr011` sin que
apareciera enlazado. [Inferencia] Según la posición de ambos archivos en el FST, redondear
la longitud de lectura de `mr001` a 32 bytes alcanza exactamente esos 12 bytes del archivo
siguiente. Para decidir qué código cargar y qué controles mostrar, distinguir las lecturas
del disco virtual de los enlaces efectivos.

**Referencia en español.** [Observado] Con `language es`, las dos entradas a
minijuegos fueron `mg438` y `mg446`. El registro de módulos muestra la tercera
carga de `mr001` después de la muestra 45 000. En las tres cargas se volvieron
a leer 12 bytes de `mr011` sin enlazarlo. Los totales difirieron de los de la
serie inglesa desde la primera muestra. Comprobar el idioma del perfil antes
de comparar dos motores y mantener separadas las referencias.

**Cómo comparar las ejecuciones.** En `game.log`, emparejar por el número que sigue a
`determinism retrace` y leer el valor que sigue a `total`. Exigir las 375 muestras de 120
en 120 hasta 45 000, sin repeticiones. En las tres ejecuciones coincidieron el tiempo virtual,
el total y los 88 bloques de cada muestra (`chunks` y `chunkz`, 44 cada uno). Los tres archivos
auxiliares `hashes.txt` originales repetían solo los rótulos de las columnas. El ancho
de la hora del registro varía. `pipeline/isla/recomp/correr.sh` ahora extrae el número y
los 16 dígitos hexadecimales por expresión regular en `huellas.txt`. Las 375 parejas de
la referencia española corregida coincidieron con las de su registro original. El cálculo de
`engine/src/core/determinism.cpp` omite las páginas de 4 KiB marcadas por escrituras del DSP.
Esta comparación no verifica el sonido, la imagen ni los cuadros entre muestras.

**Lectura desde JavaScript.** La interfaz `wp_huella` devuelve el total en dos mitades.
WebAssembly entrega cada `i32` a JavaScript con signo. Convertir **ambas** a enteros sin
signo antes de unirlas. Leerlas en el mismo punto de pausa, sin avanzar la simulación.

```js
const alta = BigInt(M._wp_huella(1) >>> 0)
const baja = BigInt(M._wp_huella(0) >>> 0)
const total = ((alta << 32n) | baja).toString(16).padStart(16, '0')
```

[Prueba de conversión] Se separaron los 375 totales nativos y se pasaron las dos mitades
por `WebAssembly.Global` de tipo `i32`. Se recuperaron los 375 originales. Sin la conversión
sin signo fallaron 272. Si la mitad baja es negativa, la extensión de signo al aplicar OR
oculta cualquier diferencia en la mitad alta. En la serie española se recuperaron
también las 375 muestras y fallaron 289 al omitir la conversión en ambas mitades.
Probar también que las parejas (1, −1) y (2, −1) se distingan.

**Reanudación tras varias interrupciones en un mismo sondeo.** [Medido en nativo,
pila única con los parches 1 a 3 y `WP_FRAME_STEP=1`] Con la entrada de referencia
en español, las dos ejecuciones coincidieron hasta la séptima muestra y se detuvieron
en el menú antes de la octava. Para reproducir la primera dirección de retorno errónea,
observar `g_poll_resume` al entrar en `poll_interrupts` y el tercer argumento de
`save_interrupted` en cada entrega.

En el retrazado 854 del runtime, el hilo esperaba en 0x8013fc20 dentro de 0x8013fad0.
Durante la interrupción de IPC, 0x801757f0 llamó a 0x80175590 y esta a
`DCInvalidateRange`. Su sondeo anidado escribió 0x8013795c antes de comprobar
`g_in_interrupt`. La siguiente entrega del mismo sondeo guardó esa dirección interna
con los registros del hilo que esperaba en 0x8013fc20. Más tarde, la continuación
de IPC en 0x801756fc terminó con LR cero. Los contadores del runtime y de VI del
juego avanzan por separado. En una ejecución de control, omitir solo las escrituras
anidadas de `DCInvalidateRange` dejó el mismo fallo en el retrazado 873 del runtime
(853 en el juego). El bucle de vectores de IPC también tiene un sondeo en 0x801756c4.

[Control con depurador] Desde el retrazado 845 se conservó el tercer argumento
de cada `save_interrupted` y se repuso en `g_poll_resume` al entrar en
`restore_interrupted`. Con dos partidas temporales independientes se corrigieron
787 direcciones por ejecución hasta el retrazado 1200. Coincidieron las diez
muestras entre ambas ejecuciones y las siete disponibles de la ejecución sin
corregir.

[Resultado comunicado por el equipo del motor] Con los parches 1 a 5 y otra
grabación de entrada, el motor nativo completó 17 000 retrazados. Coincidieron
221 de 221 muestras entre ejecuciones. Al volver atrás y repetir desde los cuadros
1200 y 6000 coincidieron 120 de 120 y 240 de 240 huellas, respectivamente.
El parche 5 guarda también las entradas y la posición de lectura de la grabación.
En WebAssembly con Node/V8, las 50 muestras de 3000 cuadros coincidieron
con el nativo. Al repetir 120 cuadros en WebAssembly coincidieron las 120
huellas. En la prueba web de [ESTADO-WASM](ESTADO-WASM.md), Chromium y WebKit
ejecutaron 1800 cuadros de la grabación. En cada navegador coincidieron con Node
las 30 huellas tomadas a intervalos de 60 cuadros. Esto cubre esas muestras del
arranque. Sigue pendiente la comparación durante una partida completa.
Queda repetir el caso en español sin depurador en nativo y WebAssembly y verificar
que cada entrega de un sondeo usa la dirección exterior.

**Carga dinámica y controles.** En `engine/src/core/modules.cpp`, `find_descriptor` usa la
primera firma coincidente. Con el parche 0006, el índice incluye todos los descriptores aunque
`WP_MODULES` limite los binarios compilados. En los índices nativo y WebAssembly examinados,
los 57 nombres de Isla resuelven a 56 binarios. Tres búsquedas cambian de nombre y dos de
los destinos quedan fuera de los 57. En cada pareja los REL son idénticos byte por byte.
Para comprobar un paquete, resolver cada juego contra el índice que se va a distribuir y
verificar que exista el archivo del descriptor elegido. Mantener el ID solicitado para la
ficha de control, el rol y los logros.

**Alcance del paquete de Isla.** El recorrido desde el arranque hasta volver al menú
incluye seis escenas comunes. A las cinco de §6 se suma `openmess`, que el tablero
solicita al confirmar Salir en la pausa (anexo B §3.4). Con los 57 minijuegos se
obtienen 63 nombres de escena. En el índice dinámico de H2 corresponden a
**62 módulos WebAssembly distintos**. El [generador local](CATALOGO.md) resuelve
el orden del índice y comprueba que los alias correspondan a archivos idénticos.
El alcance excluye navegar desde el menú común a otros modos. Para el disco virtual
hay que conservar los nombres solicitados y los recursos compartidos. La lista de
binarios tampoco cubre los archivos vecinos leídos por alineación, como `mr011`.

[Comprobado en H2] En la compilación de 115 módulos se recorrió la sección
de exportaciones de los 62 archivos seleccionados. En todos estaba el símbolo
global de `wp::g_descriptor_<nombre>` que busca `load_module`, incluidos
`mg413` y `openmess`. Esta comprobación cubre los archivos locales. Para
acreditar cada escena hay que verificar la descarga, el enlace y la ejecución.

[Diagnóstico reproducible] En una ejecución nativa estática con once módulos,
el registro mostró la lectura completa de `mg413` y cuatro bytes de `mg414`.
Al llamar al prólogo desde 0x8002b580 (retorno 0x8002b5cc), el motor no reconoció
el módulo. Su ID y su firma coincidían con la entrada de `mg413` del índice
completo. En esa compilación `WP_MODULES` omitía el juego y `WP_DYNAMIC_MODULES`
estaba desactivado. La repetición en WebKit con el índice completo superó ese punto.

**Repetición en WebKit.** [Observado en H2 con memoria fija y 115 módulos]
El guion de Isla en español recorrió 44 999 cuadros sin dibujo y con la salida
de audio desactivada. Las 223 muestras de memoria hasta el cuadro 26 760
coincidieron con la ejecución nativa de once módulos. Ahí termina esa referencia.
La referencia española anterior de 375 muestras ya difiere en la primera.
Para comparar, conservar también la versión del motor y la configuración del perfil.

Se contó desde 1 después de cada llamada a `wp_cuadro`. Al entrar por primera
vez al tablero, el módulo ya figuraba en la lista en el cuadro 23 862 y su nodo
activo apareció en el 23 926. En las instrucciones, esas lecturas se dieron en
26 742 y 26 754. En `mg413` se dieron en 26 835 y 26 899. Tanto las instrucciones
como el minijuego indicaron tipo 5 y cuatro grupos distintos. Al salir del
minijuego se confirmó `inst` en 29 818 y `mr001` en 30 129. En 40 082 se confirmó
`inst` para `mg419`. El guion terminó en instrucciones. Estos límites describen
esta reproducción y no fijan una espera para activar los controles.

**Prueba de entrega de módulos comprimidos.** En H2, el trabajador registra cada
archivo de `rel/` con `FS.createLazyFile`. Al abrirlo, `LazyUint8Array.cacheLength`
consulta el tamaño por `HEAD`. Esta versión de Emscripten mide la respuesta
completa si detecta `gzip` o si no recibe una longitud. Cuando recibe `br` y la
longitud comprimida, `writeChunks` limita la lectura a ese número de bytes aunque
el navegador ya haya descomprimido el contenido. El archivo puede estar presente
y aun así fallar al abrirse.

[Control aislado] Con el lector de H2 en Node y solicitudes simuladas, un módulo
sintético de 4107 bytes comprimido a 28 con Brotli devolvió solo 28 bytes y falló
en `WebAssembly.validate`. Ocurrió con y sin anuncio de rangos. Al omitir
`Content-Length` en la respuesta a `HEAD` para Brotli se recuperaron los 4107
bytes exactos. También pasaron los controles con gzip y sin compresión.

[Navegadores] Con el mismo lector en un trabajador y un servidor HTTP local,
Chromium y WebKit de Linux reprodujeron el truncamiento y la recuperación.
Cada navegador hizo cinco pares de solicitudes `HEAD` y `GET`, sin rangos.
También se obtuvo un módulo válido al anunciar el tamaño original sin codificación
en `HEAD` y entregar el cuerpo entero con Brotli en `GET`. El servidor de prueba
forzó Brotli también en WebKit, que en esta conexión solo anunciaba gzip y deflate.
Para verificar el despliegue, comprobar la lectura desde el trabajador y la entrada
al prólogo de un módulo secundario. La descarga del ejecutable principal usa otra vía.

La biblioteca de `mr001` se abrió una vez en la ejecución dinámica y el juego entró dos veces
al tablero. `load_module` conserva el descriptor por nombre. Además, `watch_modules` consulta
la lista como máximo una vez cada 100 ms del reloj del anfitrión y conserva la última coincidencia
por ID. Puede omitir la transición sin módulo o anunciar otro nombre en un duelo. Para fechar
el cambio de escena, usar la comprobación siguiente en cada cuadro.

**Desde el runtime, sin modificar el juego.** En el límite de cuadro, leer N y el nombre
de §4. El objeto O es `ptr(N)` y la cabecera del módulo M es `ptr(O+0xc)`. Confirmar que M
pertenece a la lista de módulos enlazados cuya cabeza está en 0x800030c8 y cuyo siguiente
está en M+4. Validar los punteros antes de seguirlos y limitar el recorrido a 64 entradas,
como en `engine/src/core/modules.cpp`. Si falta N, O o M, o el módulo todavía no figura
en la lista, esperar a que se estabilice. No conservar punteros entre cuadros.

[Observado en Dolphin] Durante la carga de mg426 en la segunda ronda, el tope de
la pila ya decía `mg426`, el ID solicitado era 426 y el bloque de traspaso tenía
longitud y CRC válidos. Tanto N como la cabeza de módulos eran nulos. En las
seis capturas siguientes coincidieron el nombre activo y el ID solicitado.
El módulo enlazado era el 81. Al terminar se enlazaron `inst` y después `mr001`.
En el tablero, 0x80235d8c todavía indicaba 426 incluso durante el cuarto turno
de la ronda. Usar solo ese número activaría la postura del minijuego antes de la
carga y la mantendría después del regreso.

En la tercera ronda se observó otra etapa de la carga. El tope de la pila decía
`inst`, el módulo 106 ya figuraba en la lista y el ID solicitado era 415, pero N
aún era nulo. En las dos capturas siguientes, N y el tope indicaban `mg415` y el
módulo activo era el 72. La lista por sí sola tampoco confirma la escena activa.

En la ronda 9, `mg401` (Fotógrafo) tenía el módulo 59 tanto en la escena
activa como en la cabeza de la lista. Filtrar por números de módulo a partir
de 64 excluiría un juego válido.

[Nativo, Juego libre] Al leer el REL de `mg110`, el registro de módulos
mostró `mg411`. Al leer el de `mg111`, mostró `mg417`. Se comprobó
que los archivos REL descomprimidos de cada par son idénticos. Las
partidas de `mg110` y `mg411` que volvieron a instrucciones guardaron
marcas distintas, cada una en la fila del minijuego elegido. La captura
de `mg111` terminó antes del regreso. Para interpretar una traza, cotejar
el nombre del archivo solicitado con la selección y el tipo de partida.

1. Para una escena con nombre `mg` y tres dígitos, comprobar que el número coincide con
   `u32(0x80235d8c)`. Ese es el minijuego activo. El ID del encabezado REL es otro número.
   `wp::loaded_module_names()` toma la primera coincidencia de ID. Hay alias, incluso entre
   un duelo y un juego de cuatro. La dirección de carga también se reutiliza.
2. En `inst` el mismo campo identifica el juego anunciado. Permite adelantar la postura
   durante las instrucciones. Distinguir este aviso del enlace efectivo de `mgNNN`.
   Volver al control de tablero al salir de esa secuencia. Un ID retenido en memoria no
   demuestra que el minijuego siga cargado.
3. Para cada índice i de 0 a 3, leer el canal y el grupo como s32 BE en
   `0x80231980 + 0x30×i` y cuatro bytes más adelante. El grupo se valida en
   `mr001@0x80354f20` y se escribe con 0x8000fca0 tras guardar la configuración anterior.
   `inst@0x803046c0` separa al solitario del trío. `inst@0x80307ac0` consulta la postura por
   ID y rol. **El grupo y el rol de la ficha usan numeraciones distintas.**

| Tipo solicitado en 0x80235d90 | Validación del grupo | Rol para la ficha del mando |
|---|---|---|
| 0 o 5, cuatro jugadores | Una persona por grupo de 0 a 3 | 0 para las cuatro |
| 2, uno contra tres | Un asiento en grupo 0 y tres en grupo 1 | 0 para el solitario, 2 para el trío |
| 3, duelo | Un asiento en grupo 0, otro en 1 y dos con grupo negativo | 0 para los dos activos, sin rol para quienes miran |

[Observado en Dolphin] Se contrastaron cuatro pares de estados, uno en instrucciones y
otro dentro de cada minijuego. En los ocho estados la cabecera del REL activo coincidió
con la cabeza de la lista de módulos, el tipo solicitado fue 5 y los cuatro grupos eran
distintos. El ID anunciado en cada par coincidió con el nombre de la escena de juego.
La longitud y el CRC del bloque de §5.1 fueron válidos en los ocho estados. Uno de los
sorteos fue natural y tres se fijaron para la prueba. Falta comprobar el reparto en
duelos y uno contra tres en ejecución.

**Lector de diagnóstico.** [`leerEscena`](../../pipeline/isla/estudio/escena.mjs)
recibe una función de lectura big endian de 1 o 4 bytes, por ejemplo
`leerEscena(M._wp_leer)` en la compilación que la exporta. Consultarlo entre
cuadros. Devuelve `null` durante una transición sin escena confirmada. En el
tablero devuelve solo el nombre, aunque se conserve el ID anterior. En instrucciones
y en el minijuego devuelve también `mg`, `tipo` y `roles` por asiento. Si el reparto
está incompleto, `roles` es nulo. Dentro de un reparto válido, un elemento nulo
indica que esa persona mira el duelo. Para elegir la ficha, comprobar antes que
el ID figura en el catálogo de Isla.

[Control] En cinco capturas de Dolphin se identificaron menú, tablero y
`mg406` con cuatro roles 0. El arranque y la transición que ya anunciaba 418
devolvieron `null`. El tablero todavía conservaba 406. Se comprobaron aparte
91 casos sintéticos, incluidos los cuatro posibles solitarios, los doce pares
ordenados de duelistas, una lista circular y una cadena fuera de memoria.

[Integración propuesta] Emitir desde la interfaz del runtime únicamente el cambio confirmado de
escena, ID y roles por asiento. Distinguir el estado de espectador del rol 0. Resolver la ficha
del mando mediante `fijarMinijuego(mg, rol)` por asiento. Si la entrada mantiene una única
postura global, la última actualización pisa a las demás. La prueba de regresión es una partida
con un solitario de pie y tres personas apuntando. Comprobar también el relevo de una persona
distinta de J1, la salida a tablero y la restauración tras rollback.

### 6.2 Capturas de ruleta, retos y puerta final

Las observaciones en Dolphin, las pruebas por tramos y los casos pendientes se distinguen abajo.
Usar una copia desechable de la partida y un perfil de prueba aislado. Anotar cada intervención
en la captura. Recalcular A, inicio de `mr001.text`, tras cada enlace. Todos los puntos siguientes
detienen la CPU **antes** de ejecutar la instrucción indicada.

**Bola de pinchos y fase final.** [Leído] Con E = `ptr(B+0x9c)`, leer el umbral
en E+0x11d mientras está activo el tablero. El valor inicial es 5. Con cero,
0x80318a70 omite el obstáculo. En otro caso, activa E+0x11e y pide un dado.
Si el resultado alcanza el umbral, mantiene los pasos pendientes y pone a 1
E+0x11f. Al resolver el intento, 0x803010a0 desactiva E+0x11e. Deja el umbral
en cero tras el éxito o lo reduce en uno hasta un mínimo de 2 tras un fallo.
La selección de la ronda siguiente consulta el umbral, no el último dado.

Si falla, 0x80318a70 toma el nodo actual de cada ficha con 0x80328ef0.
La incluye si 0x8032d710 encuentra cualquiera de las marcas 0x80, 0x100 o
0x200. Borra los pasos pendientes de la ficha activa con 0x80328de0.
Para hallar el destino común, 0x8032b180 busca la marca 0x200 y 0x8032d7a0
toma el primer enlace de retroceso del nodo encontrado. La colocación de
cada ficha afectada pasa por 0x80327d30.

Los tres bytes de §5.1 se copian en 0x802f9ba0. En la vuelta, 0x802f8d10
los restaura con 0x802fd0d0, 0x802fd090 y 0x802fd0b0, respectivamente.
El bloque P puede conservar la ronda anterior incluso con un CRC válido.
Comprobar que E existe antes de interpretar un cero. Si falta, los tres
lectores de §5.1 devuelven cero.

[Observado en Dolphin con cuatro CPU forzadas] En la ronda 8, J2 tenía
cinco pasos pendientes al llegar al nodo 113. La tabla de eventos enlazada
asociaba la fase de paso, el tipo 9 y la máscara 0x80 con 0x80318a70.
El dado individual dio 1 frente al umbral 5. El intento seguía pendiente
y el indicador de éxito estaba a cero. J1 y J3 estaban en casillas con
la marca 0x100. J4 estaba fuera del tramo. El único nodo con la marca 0x200
era el 102 y su primer enlace de retroceso llevaba al 114.

Al anunciar la ronda 9, J1, J2 y J3 compartían el nodo 114. E+0x11d ya
valía 4 y E+0x11e y E+0x11f valían cero. P aún indicaba ronda 8 y umbral 5.
Al enlazar Fotógrafo, P pasó a ronda 9 y umbral 4. El historial de la ronda
8 coincidió con el de T para los cuatro asientos. Ambos bloques de traspaso
pasaron la comprobación de CRC. Falta observar el éxito y la primera elección
del último en una partida completa.

**Ruleta de fase final.** Empezar antes del sorteo de una ronda ordinaria posterior a la primera.
En `A+0xcf0` (0x802f95f0), poner r3 a cero una vez. Es el retorno de `0x802fd230`, que salta
sin cambiar LR a `0x80308910` para consultar el byte `ptr(B+0x9c)+0x11d`. Así se simula la
consulta con el obstáculo superado durante esa selección. El juego conserva la elección del
último por `0x80302050`. `0x803539f0` activa la elección y `0x80353cd0` prepara tres opciones.
Comprobar en `0x803554b4` que el byte `r30+0x306` sea cero y en `0x8035558c` que `r30+0x308`
sea distinto de cero. La llamada de `0x803557d0` construye la ruleta en `0x803596a0`.
El tipo de reto de una casilla por sí solo no activa esa rama.

En las tres capturas de la presentación de ronda 1, `u32(T+0x1bc)` era 6, antes del sorteo.
Para ensayar desde ahí, además de intervenir en `A+0xcf0`, dejar avanzar los mensajes y
parar en `A+0xde4` (0x802f96e4). Solo si r18 = 5, r17 ≠ 0 y r0 = 1, poner r0 a 2 para omitir
la espera exclusiva de la primera ronda. El contador de ronda queda intacto. Esto permite
probar la interfaz, pero no acredita la transición natural a fase final. Las dos capturas
de ronda 2 ya estaban en estado 8, después de esa decisión.

**Quién elige.** [Leído y probado por separado] `0x80302050(B)` compara primero
la distancia a la puerta de `G+0x1f4+4×i` y, solo si coincide, la distancia dentro de la
cueva de `G+0x214+4×i`. La primera viene de `0x80326a60(G,0)` y usa la referencia al
volcán para las fichas dentro de la cueva. La segunda viene de `0x80326bf0(G)` y vale
cero fuera de ella. Queda último quien tenga el mayor par de distancias en ese orden.
Si hay humanos entre los últimos, solo ellos entran al sorteo. En caso contrario
entran las CPU empatadas. Los candidatos se recorren por asiento. Incluso con uno
solo, el juego consume un avance del generador. Al volver, r3 cuenta las fichas que
quedaron por delante y r4 identifica el asiento elegido, de 0 a 3.

**Cómo seguir la elección.** [Leído] En este apartado S designa al selector,
`ptr(T+0x1d8)`. Al entrar a `0x803596a0` con LR = `A+0x5ced4`, r30 apunta a S.
El asiento está en r4 y S+0x30c, el puesto
(r3 de la clasificación más uno) en S+0x310. r5 apunta al vector en S+0x318, con
puntero a las opciones y cantidad en S+0x31c. r6 vale −1 para la elección libre.
Al volver del constructor, `0x803557e4` guarda el puntero de la nueva ruleta
en S+0x32c. Con R = `ptr(S+0x32c)` válido, comprobar el asiento en R+0x390
y las opciones en el vector R+0x39c. Mientras R+0x394 valga −1, falta la elección.
Los manejadores `0x8035af70`, `0x8035af90` y `0x8035afb0` escriben el ID en
R+0x394 y el índice de icono en R+0x398. Al terminar la interfaz, `0x8035a530`
devuelve el ID y `0x8035583c` sustituye el provisional en S+0x300.

[Dolphin, ronda 10 dirigida] Se cambió una sola respuesta de la consulta del
umbral, de 4 a 0. El valor del obstáculo en memoria seguía en 4. Al entrar
al constructor, LR coincidió con `A+0x5ced4`. En la captura, T estaba en estado 8,
los cuatro asientos eran CPU y J4 iba cuarto, a 20 pasos frente a los 18 de
cada rival. Las cuatro distancias de cueva eran cero. En S, los bytes +0x306
y +0x308 valían 0 y 1. El asiento era 3, el puesto 4 y la elección libre.

S+0x32c aún era nulo. Para contrastar esta captura se identificó el objeto
en construcción por su tabla virtual (`mr001@0x803c4a88`), los métodos +0x344
y +0x348, el asiento y las tres opciones, que coincidían con las de S. R+0x37c
estaba en 0, R+0x384 en 27 y R+0x394 en −1. Descartar el índice R+0x398
hasta que se escriba una elección válida.

En el cuadro 5 del FIFO de 250 cuadros aparecían de izquierda a derecha
Suerte pirotécnica, Desafío de golf y Mii rompecabezas, en el mismo orden A/B/C
de los dos vectores. El puntero de J4 señalaba la opción central en el cuadro 40.
Los cuadros 65, 120 y 240 confirmaron **Desafío de golf (mg416)**. Durante la
construcción, S+0x300 daba mg410 y 0x80235d8c aún daba mg401. Para cambiar
la postura del mando, esperar al módulo activo según §6.1. La grabación
termina en el anuncio y no acredita que se haya jugado mg416.

Para reproducir la prueba con MEM1 propio, usar el entorno de §7.2 y ejecutar
`python3 pipeline/isla/estudio/probar_relevo.py --ruleta "$MEM1"`.
En cada captura de las rondas 2, 8, 9 y 10 se verificaron 960 sorteos (15 grupos
posibles de últimos, 16 repartos humano/CPU y cuatro semillas). En otros cuatro
casos se colocó por turno una ficha en la cueva y las otras en el volcán.
Con la misma distancia principal, eligió siempre la ficha de la cueva.
Se sustituyó la gestión de memoria de los dos vectores temporales. El código
enlazado calculó las distancias, el puesto, el asiento y la semilla siguiente.

**Preparación de una ficha.** Al volver de un minijuego de ronda, detenerse en `A+0x4a90`
(0x802fd390) con LR en `A+0x11e4`, r4 y r5 a cero. B está en r3. Exigir `u8(B+0x70) = 0`
y `u32(B+0xec) = 0`. Tomar el primer asiento `i = u32(ptr(B+0x98)+0x1d0)` y comprobar
que esté entre 0 y 3 y tenga puesto 0 en F+0x2e0. Escribir el mismo ID de nodo inicial en
`B+0x74+4×i` y `B+0x84+4×i` como dos palabras big-endian. Esto prepara una ficha
en la ruta principal. Para reproducir una caída en la cueva, conservar la referencia
al volcán en el segundo campo (§5.1). Dejar intactos P y su CRC.
`0x8032afb0` busca por el byte de ID del nodo. `0x80327d30` reconstruye la posición y el
siguiente enlace, `0x80327da0` restaura la referencia de F+0x2f0 y `0x803290d0` comprueba
la marca de puerta. Descartar la prueba si el ID leído en `ptr(F+0x2e8)+0x38` no coincide.

**Tirada visible.** Para los dos dados de esa ficha, parar en `A+0x3ac28` (0x80333528).
Leer el tipo en `u32(r30+0x15c)` y fijar r0 una vez por dado. El juego ya consumió el
número aleatorio y va a guardar el índice de cara en `r30+0x162`. Ese índice determina la
orientación y el valor que `0x8033381c` guarda en el byte +0x1c0. Quitar el punto al completar
la pareja. Empezar cada caso desde una copia independiente, con el camino normal activo.

- **Uno contra tres y duelo.** Usar como origen respectivamente el ID decimal 71 o 27.
  Elegir r0 = 0 en el dado normal (tipo 0) y r0 = 4 en el de oro (tipo 1). Se espera 2 + 1,
  sin dobles. `0x8032d420` filtra los destinos activos por el byte +0x5c de cada nodo.
  `0x80328360` descuenta un paso por nodo salvo los de tipo 9. Tras tres pasos
  los destinos previstos son los ID 3 y 30 respectivamente. Ambos tienen tipo interno 3.
  `0x80302980 → 0x8032c770` distingue el atributo del reto y devuelve 2 o 3. Para capturar
  un duelo completo, incluir un participante humano o rechazar la opción de saltarlo.
- **Puerta final.** Usar el ID decimal 96, único nodo con la marca 0x400 en el recorrido
  examinado. Esperar `u8(F+0x33e) = 1`. Elegir r0 = 5 en el normal y r0 = 4 en el de oro.
  Debe verse 6 + 1. En `A+0x1b660` (0x80313f60) observar r22 antes de comparar con 6.
  Seguir `0x80329030`, el byte de victoria F+0x326 y el fin de partida en B+0xe8.
  Cambiar únicamente r22 invalidaría la comparación visual de los dados.

**Entrada en la puerta.** [Leído] Si la ficha comienza allí, 0x80327e60 inicia el
turno con F+0x304 a cero. En 0x80327520, con F+0x324 a cero y F+0x33e activo,
el estado de F+0x2fc pasa de 1 a 10. Con F+0x31d a cero, escribe el mensaje 0x23
en F+0x334 y pasa a 11. 0x80328840 entrega el nodo de F+0x2e8. La ruta de llegada
de §5.1 despacha el evento. En las capturas de rondas 2, 8 y 9, el nodo 96 y el
manejador de fase 1 coincidieron en tipo 0 y máscara 0x400. El método enlazado era
0x803137c0. La espera del tablero en 0x80325a70 consulta F+0x304. Para localizar
una espera antes de la tirada, registrar también F+0x2fc y D+0x30 por separado.

**Dados de la puerta.** [Leído] Al llegar durante la marcha, 0x80313e68 solicita
solo el dado normal. Si la ficha empezó el turno en la puerta (F+0x33e), 0x80313e88
solicita además el dado de F+0x2e4, ausente para el cuarto puesto. La preparación
en 0x80331f40 habilita los dobles en D+0x74. Las dos llamadas desde 0x80313e8c
limpian D+0x76 y D+0x77 y dejan intacto D+0x74.

0x803337fc convierte el índice de cara según el tipo de dado. 0x80330ba0 suma
los valores en D+0x6c. Si coinciden dos valores no nulos, 0x80330c30 marca los
dobles en D+0x75. En 0x80330fa4, r8 lleva la suma a la tirada de un único dado
normal. 0x80330fa8 desactiva los dobles. En 0x80313f60, r22 conserva la suma
completa. La decisión en 0x803141c0 usa r21, limitado a 6. Con menos de 6 salta
a 0x80315024. Al ganar, 0x80314fa0–0x80314fb4 marca F+0x326 y fija F+0x2fc en 15.

**Cómo leer la tirada.** En 0x80313ed4, r3 apunta a D. Comprobar el asiento
en D+0x39 y leer los bytes de valores desde D+0x35 junto con la suma de D+0x6c.
Si hubo dobles, 0x80331ec0–0x80331ee4 borra los tres valores y repone la suma
anterior al iniciar el tercer dado. Después de resolverlo, D+0x74 vale 0,
D+0x75 vale 1 y solo queda el tercer valor en D+0x35. Cada dado de la pareja
valía `(suma − tercer valor) / 2`. Exigir una diferencia positiva y par y que
el valor sea posible en ambos dados. Esto recupera los valores, no los índices
de las caras. Descartar la lectura si ya comenzó otra tirada o cambió el evento.

[Prueba aislada] Con la instalación de §7.2 y una captura propia del tablero
con cuatro fichas a 60 Hz, ejecutar

```sh
python3 pipeline/isla/estudio/probar_relevo.py --puerta "$MEM1"
```

En tres capturas de las rondas 2, 8 y 9 se obtuvieron los mismos 210 casos por
captura. Hubo seis al llegar y seis para el cuarto puesto. Para cada uno de los
tres primeros puestos hubo 30 pares sin dobles y seis pares con dobles, cada uno
con seis continuaciones. Los 18 pares con dobles dieron lugar al tercer dado,
incluso cuando la suma ya alcanzaba 6. En las 108 continuaciones se reconstruyó
la pareja original tras el borrado. En los 139 éxitos, la rutina de confirmación
guardó el puntero a la ficha ensayada y activó el byte de victoria. En los 71 fallos
ambos campos quedaron a cero. Estas cantidades no miden la probabilidad de ganar
porque solo los dobles se desglosan en seis continuaciones.
La prueba usa dados de ensayo con índices de cara elegidos, ejecuta tramos del
módulo y omite las esperas y animaciones. Queda por observar la secuencia completa.

**Confirmación del ganador.** [Leído] Con `mr001` enlazado (módulo 4), detenerse en
`A+0x708c` (0x802ff98c). En ese punto r28 contiene B y r29 contiene F. Tras consultar
F+0x326 con 0x80329040, 0x802ff984 escribe el byte 1 en B+0xe8 y 0x802ff988 guarda
el puntero F en B+0x11c. Una vigilancia de la primera escritura se dispara antes de
que el puntero esté disponible.

[Propuesta] En un cuadro confirmado, exigir `u8(B+0xe8) = 1` y buscar `ptr(B+0x11c)`
entre las cuatro fichas de §5.1. Para la coincidencia en el índice i, comprobar
`u32(F+0x2dc) = i` y `u8(F+0x326) = 1`. Emitir el resultado una sola vez por partida.
Descartar las referencias al descargar el módulo. Para contrastar el resultado con los
desbloqueos, 0x802febe0 carga esa misma ficha y 0x80327c90 obtiene el asiento.
Al volver de 0x8000dd10 en `A+0x62f0` (0x802febf0), comprobar que el byte temporal
en `0x802f5d48+i` vale 1 (anexo B §3.4). La victoria por sí sola no acredita un desbloqueo.

[Observado] En cinco capturas de las rondas 1 y 2, tanto el byte como el puntero y
las cuatro marcas estaban a cero. En el primer turno tras mg406, leer una palabra
big-endian en B+0xe8 daba 2 por el contenido de B+0xeb. Esa lectura daría un falso
positivo al comprobar si la palabra es distinta de cero. 0x802fa180 y 0x802fa18c
inicializan por separado los bytes de victoria y de evento.

[Observado en Dolphin, partida intervenida] Al volver de mg401 en la ronda 9
con cuatro CPU, se colocó a J3 en el nodo 96 para el primer turno y se fijaron
los índices 5 y 4 en los dados normal y de oro. La traza pasó de estado 14 sin
victoria a 22 con victoria. El turno siguió en 0. Los dos estados guardados
corresponden a resultados, después de la escritura del puntero.

En ambos, T+0x1bc valía 22 y B+0x11c apuntaba a la ficha de J3. Solo esa ficha tenía F+0x326
activo y solo su asiento tenía la marca temporal. D+0x39 identificaba a J3,
los valores eran 6 y 1, la suma 7 y la marca de dobles estaba a cero.
F+0x2fc valía 15 y el nodo seguía siendo el 96. El traspaso P aún indicaba
el 114 para esa ficha y su CRC era válido. El registro pasó de ocho a nueve
minijuegos al incluir mg401. Los cuatro indicadores de premios continuaban a
cero en memoria. Falta comprobar el archivo final en NAND.

**Resultados.** [Leído] De 19 se pasa por 20 a 21 sin esperar un cuadro entre
20 y 21. En 0x802f98ec, 0x802fe930 registra el primer puesto. Al volver se activa
T+0x899 y se entra en 22. Este estado comprende dos etapas.

1. 0x802fedb0 abre la primera pantalla. En 0x802fee08 comprueba los cuatro
   asientos una sola vez para elegir entre esperar A o avanzar automáticamente.
   Si hay humanos, cada vuelta consulta solo sus canales válidos y exige una
   pulsación nueva de A (0x800). Si todos son CPU, espera `SecToFrames(3.0)`.
   El salto de 0x802feeb8 vuelve a 0x802fee40 y conserva la decisión inicial.
   Si en esa espera se retira el último humano, convertirlo en CPU no inicia
   el temporizador. La sala debe cerrar por abandono al quedar sin jugadores.
2. 0x802fef40 prepara la gráfica en `R = ptr(B+0x58)` con la ronda inicial y
   el historial hasta la ronda en curso. En 0x802ff2e8 comprueba el objeto
   `C = ptr(R+0x210)`. Para salir exige C+0x174 activo y que 0x80342560 devuelva
   verdadero (sin objeto en C+0x17c o con su byte +0x149 activo). Al volver se
   pasa a 25 y luego a 26. 0x802f9964 activa T+0x89a y excluye el traspaso de §5.1.

**Cómo salir de la gráfica con cuatro CPU.** En las dos capturas de la
misma ronda, la diferencia entre las lecturas de `VIGetRetraceCount`
fue de 350 refrescos de vídeo. En ambas T estaba en 22. En la primera,
la pila volvía a `0x802f9988` y R aún era nulo. En la segunda, volvía a
`0x802ff324` y después a `0x802f9918`. Ya se estaba esperando una acción
en la gráfica. Los refrescos de vídeo no dan el número exacto de veces
que se ejecutó la tarea ni la duración total del estado 22.

[Unicorn, segunda captura] En este punto, el mando que consulta la
gráfica es el de `u32(ptr(C+0x154)+0x120)`, canal 0 en la captura.
Sin apuntar, con `s32(R+0x200) = −1` y `u8(C+0x13d) = 0`, pulsar A
no cerró la gráfica. En un control aparte, alternar A y soltar durante
300 consultas tampoco la cerró. La secuencia de abajo y A por el canal
1 dejó intacta la selección. Para continuar desde ese estado con el
canal 0, seguir estos pasos.

1. Pulsar y soltar **abajo** (`0x0004`) seis veces. La primera selecciona
   la flecha. Las cinco siguientes llevan el índice de −1 a 4. En el
   extremo, `0x803416f0` y `0x80341f50` pasan la selección a la salida
   (`u32(C+0x144) = 2`, con `u8(C+0x13d) = 1`).
2. Pulsar **A** (`0x0800`). En `0x803424d4` se activa C+0x174. El
   botón `D = ptr(C+0x17c)` pasa de estado 3 a 4 en D+0x134. En otro
   ensayo, simular que el puntero estaba sobre el botón permitió
   confirmar con A sin mover la selección con la cruceta.
3. Seguir ejecutando cuadros. En `0x80340ad4` se consulta si terminó
   la animación. Solo entonces `0x80340b3c` activa D+0x149 y la tarea
   pasa de la espera en `0x802ff320` al cierre en `0x802ff328`.

**También se puede mantener abajo.** Con una muestra válida por consulta
a 60 Hz, `Pad_UpdateButtons` (0x800676d0) activó la repetición en las
muestras 1, 31, 37, 43, 49 y 55. La última seleccionó el botón.
Diez consultas sin muestra después de la primera desplazaron la selección
a la consulta 65. Conviene comprobar los dos campos de selección antes
de soltar abajo y pulsar A. Mantener A desde el principio no confirmó.

Al seleccionar el botón, C+0x140 recibió 90. Mientras el cursor de la
cruceta está activo, `0x80341444–0x8034144c` descuenta una unidad por actualización.
Con el puntero fuera, la actualización 90 borró C+0x13d en `0x80341478`
y dejó C+0x144 en 2. Un flanco de A después de 89 actualizaciones
confirmó la salida. Tras 90, el mismo flanco ya no la confirmó.

**Orden de lectura en el cuadro límite.** [Unicorn, segunda captura]
El planificador `0x80069ee0` eligió la escena S antes que la tarea T.
Con el juego sin pausa, S llamó a `0x80063cb0` desde `0x802f8a58`.
El recorrido de tareas de la escena en `0x800640cc` despachó primero
el selector C (`0x80342590`) y luego el botón D (`0x803425b0`).
Cuando T reanuda la lectura de la gráfica en `0x802ff324`, el selector
ya descontó esa actualización. Si el contador empieza el cuadro en 1
y el puntero sigue fuera, A llega tarde.

Para repetir la ruta sin puntero, capturar entre cuadros la partida de
cuatro CPU sin pausa, con la gráfica recién abierta, el botón disponible
y las corrutinas S y T a la espera de entrada. Ejecutar
`python3 pipeline/isla/estudio/probar_relevo.py --grafica "$MEM1"`.
La primera parte recorre ambos planificadores sin cambiar de pila, inyecta
muestras KPAD y ejecuta por tramos las rutinas de botones y selección
en el orden observado. Simula el puntero y el final de la animación y
omite las demás tareas, el dibujo, el sonido y la vibración. Queda
comprobar la escritura posterior en NAND en una partida continua.

Para distinguir la entrada en resultados de la salida del tablero, observar también
`mr001@0x802f8a40`. En 0x802f8a64 consulta 0x802f9e60(T), que exige T+0x899
activo y T+0x898 a cero. En ese caso llama a 0x803b7ea0 y pone T+0x898 a 1
mediante 0x802f9e90. Estos bytes señalan una solicitud ya atendida una vez.
Para acreditar un desbloqueo sigue haciendo falta la transición del guardado
del anexo B. Dejar de consultar T al cambiar de módulo.

**Ganador, cierre de sala y guardado.** En ambas capturas de resultados,
el bit 0 de 0x802f5d4c seguía a cero y el hilo de guardado estaba inactivo.
`0x803b7f80` espera ese bit y el fin del fundido antes de procesar la salida.
En la ruta de victoria, el estado 26 activa el bit. Por tanto, en 22 ya se
puede identificar al ganador, pero todavía hacen falta cuadros y entradas
para completar los resultados. En `server/isla/salas.js`, el consenso de
`il.fin` detiene el reloj de la sala y devuelve a los jugadores al vestíbulo.
La partida en línea usa un perfil común. El consenso permite registrar
la clasificación y cerrar la sala sin esperar a que el juego escriba el
archivo. El guardado de cuenta y sus desbloqueos corresponden al juego
local, donde hay que verificar la escritura por separado.

[Dolphin, dos capturas] La pila de la escena permite situar con más
precisión ese intervalo. En ambas, el contexto guardado de la corrutina
de la escena S tenía como dirección de retorno del DOL `0x8006a958`
y en su pila figuraba `mr001@0x803b7fd0`, justo después de ceder el
cuadro. Es la espera del bit de salida, anterior a la petición en
`0x803b84c0`. La tarea T de resultados ya estaba en 22. La clasificación
y la escritura, por tanto, requieren observaciones separadas.

**De la gráfica a la solicitud de guardado.** [Unicorn, segunda captura]
La segunda parte de `--grafica` recupera de la captura las pilas y los
registros enteros guardados por S y T. Simula un cuadro de espera de
la animación de cierre, la gestión de recursos y la creación de avisos.
En esta ruta sin premios adicionales se observaron tres pasos.

1. Mientras espera la animación, T sigue en 22. Al terminar, borra
   B+0x58 en `0x802ff3a8`, pasa a 25 y cede el cuadro en `0x802f9984`.
   Tanto T+0x89a como el bit 0 de `0x802f5d4c` siguen a cero.
2. En su siguiente ejecución, T pasa a 26 y activa ambas señales.
   Como S se ejecuta antes que T, solo puede ver el bit a partir de
   la siguiente pasada del planificador.
3. Con el fundido terminado, S borra el bit en `0x803b8034` e incrementa
   la cuenta de partidas en `0x803b8138` (anexo B §3.3). Al llegar
   a `0x803b84c0`, con r3 = 1, T sigue en 26, T+0x89a vale 1 y se
   conserva el ganador en B+0x11c. El hilo de guardado sigue inactivo.

Un muestreo espaciado puede perder el estado 25 o el bit de salida.
Mantener la detección de resultados en 22. La prueba se detiene antes
de ejecutar la llamada de guardado. Para acreditar la escritura en NAND
hay que comprobar el resultado del hilo según el anexo B §3.3.

**Diálogo posterior al guardado.** [Leído en `mr001`] En la ruta normal,
tras la espera de escritura descrita en el anexo B §3.3, 0x803b8518 inicia el
cierre de la tarea de avisos y 0x803b855c espera a que termine. En 0x803b856c
se llama a 0x803b8a30 con la escena S de §5.1. Solo en esta fase, leer
`Q = ptr(ptr(S+0x1bc)+8)`. En 0x803b8af8 se instala el diálogo de 0x3a0 bytes.
El constructor inicializa la opción `s32(Q+0x380)` a −1, la confirmación
`u8(Q+0x384)` a cero y el estado `s32(Q+0x39c)` a cero.

- Al entrar en estado 2, 0x8039a6e0 consulta `Player_IsCpu` para el asiento
  de Q+0x390. La llamada de 0x803b8ae0 elige el asiento 0 y habilita el avance
  en Q+0x398. **Si J1 ya es CPU, se confirma la opción 2 aunque J2 sea humano.**
  Las escrituras están en 0x8039a704 y 0x8039a708. Esto sucede después de la
  gráfica y es independiente de la espera de A del estado 22.
- En 0x803b8b50 el tablero espera mientras el estado del diálogo sea menor
  que 4 y el bit 0 de 0x802f5d4c siga a cero. Al terminar lee la opción y borra
  el puntero en 0x803b8bc4, antes de destruir Q. Si la opción sigue en −1,
  conserva el valor inicial 2 de 0x803b8a50.
- La opción 0 pone a uno S+0x1c1 y llama a `SceneStack_Restart` en 0x803b8c7c.
  Las opciones 1, 2 y 3 llaman a `SceneStack_Pop(1)` en 0x803b8cc8, 0x803b8d08
  y 0x803b8d48. En la red, conservar el resultado confirmado del estado 22
  y distinguir la recarga del regreso al menú. El diálogo también puede
  aparecer tras omitir la escritura o tras un fallo. Su presencia por sí sola
  no sirve para conceder logros.

**Reconocer el diálogo final desde el trabajador.** [Leído en `mr001`,
SUPE01] En modo 0 y con la escena activa comprobada según §6.1, leer
`tabla = ptr(REL+0x10)`. Las bases enlazadas de código y datos son
`A = (ptr(tabla+8) & ~1) >>> 0` y `D = (ptr(tabla+0x28) & ~1) >>> 0`.
Validar los punteros antes de seguir cada enlace. En la captura de ronda 2
se comprobó `ptr(S) == D+0x68` y `ptr(T) == D+0x170`. Si `ptr(S+0x1bc)`
o Q son nulos, no hay un diálogo que identificar en ese instante.

1. Registrar al ganador en el estado 22 según los controles anteriores.
   Para la salida por victoria, `0x802f9954` cambia el estado a 26,
   `0x802f9960` activa el bit 0 de `0x802f5d4c` y `0x802f9964` pone a
   uno `u8(T+0x89a)`. **No exigir ese bit al aparecer el diálogo.**
   `0x803b8034` lo limpia antes de la decisión de guardado.
2. La única llamada directa a `0x80399a20` en el código de este REL
   está en `0x803b8ae0`. El constructor instala en `0x80399a94` la
   tabla virtual de la ventana. Comprobar `ptr(Q) == D+0x13358` y
   `ptr(ptr(Q)+8) == A+0xa1c50`. La segunda dirección corresponde al
   destructor `0x8039a550`. Mientras espera una respuesta, el estado
   de Q está entre 0 y 3. El puntero se borra antes de llamar al destructor.
3. Para asociar esa ventana a una victoria, exigir la misma partida y
   conservar el asiento confirmado, sin reutilizar punteros después de la
   descarga. Incluso con el REL en memoria, al destruir S se llama al
   destructor de T en `0x802f89cc`. Este libera B en `0x802f92cc` y pone
   `T+0x1d4` a cero en `0x802f92d8`. Si se rehacen cuadros, rehacer
   también la detección. Al restaurar una instantánea, recuperar la señal
   que correspondía a ese punto. El diálogo puede haberse retirado
   antes de la próxima lectura.

[Unicorn, ocho casos por tramos] En una copia de MEM1 de la ronda 2,
se forzó la marca de llegada de cada una de las cuatro fichas con el bit
0x04 de omisión de guardado activo e inactivo. Se ejecutaron el registro
del ganador, el paso al estado 26, la limpieza del bit de salida y la
inicialización e instalación de Q. La ficha ganadora y su asiento seguían
accesibles en los tramos probados. Se omitieron el fundido, la creación
de recursos, la E/S y la ejecución de otras tareas entre tramos. Falta
observar esa continuidad en una partida completa. Reproducir con
`probar_relevo.py --premios` (anexo B §3.5).

**Otra partida en la misma pantalla local.** [Leído en `mr001`] Tras
registrar una victoria, esperar a reconocer la introducción del tablero
antes de admitir otra en la misma escena. Con la tarea T validada, buscar
**estado 2 y ronda 0** (`u32(T+0x1bc)` y `u32(T+0x1ec)`). Emitir una
sola vez el aviso de partida nueva y asignar otro identificador al
siguiente resultado. Una lectura sin clasificación también ocurre al
salir de los resultados de la partida anterior.

- Sin traspaso, `0x802f8e28` pone a uno el byte de inicio en T+0x1e8 y
  `0x802f8e4c` pone la ronda a cero. `0x802f9b20` selecciona el estado 1,
  `0x802f9b28` borra el byte y `0x802f9490` selecciona el estado 2.
  Durante la introducción ya es tarde para consultar ese byte.
- Al volver de un minijuego, `0x803b8e80` consume el bit 0x400 y
  `0x803b9060` restaura el bloque de §5.1. Con el byte de inicio a cero,
  `0x802f9b64` selecciona el estado 13 y conserva la ronda.

[Unicorn, dos capturas de resultados] Se ejecutaron por tramos ambas
ramas del constructor y la selección del estado, simulando la reserva
de memoria y omitiendo la carga de recursos. Sin traspaso se llegó al
estado 2 en ronda 0. Con traspaso se restauraron los 0x6b0 bytes y se
llegó al estado 13 en ronda 9. En Dolphin, solo la introducción cumplió
las dos condiciones en diez capturas, incluidas tres de la primera ronda,
dos de resultados y dos fuera del tablero.

[Dolphin y Unicorn, 60 Hz] Incluso al saltar la introducción con A,
el hilo cede **al menos 60 cuadros** en estado 2 y ronda 0. En la
captura, la pila vuelve de la espera a `0x802fdb90` y de la introducción
a `0x802f949c`. El bucle de `0x802fdac0` presenta el aviso al contar 60.
Del 61 al 324 inclusive, un flanco de A de cualquier humano con canal
válido lleva a `0x802fdb58`. Sin ese flanco, sale por `0x802fdb94` tras
323 esperas. Estas cifras cubren solo ese bucle. Para repetir los 14
casos con una captura propia durante la introducción, ejecutar
`python3 pipeline/isla/estudio/probar_relevo.py --intro "$MEM1"`.
Se simulan el mando, la presentación del aviso y la espera del hilo.

[Node, control con motor simulado] Se repitió dos veces la secuencia
de introducción y resultados en una pantalla local. Con avisos de
prueba basados en el estado y la ronda, el perfil registró dos partidas
distintas y mantuvo el segundo puesto compartido en ambas. En la versión
ensayada el trabajador local todavía no emitía estos avisos. Queda
verificar el reinicio continuo con la opción 0 del diálogo.

**Seguimiento entre cuadros.** A partir del primer resultado, llamar a
[`leerCierre(M._wp_leer)`](../../pipeline/isla/estudio/escena.mjs) tras
cada cuadro, incluso cuando la clasificación deje de estar disponible.
La sonda devuelve `null` si no puede validar el tablero y su tarea.
Registrar los cambios junto con el número de cuadro.

- `estado`, `ronda` y `salida` corresponden a T+0x1bc, T+0x1ec y T+0x89a. En `banderas`
  se conservan solo los bits 0x01 y 0x04 de la palabra de salida.
- `escribiendo` y `retorno` son los bytes del hilo y de su resultado
  (anexo B §3.3). Una escritura breve puede ocurrir entre dos muestras.
  Para probar persistencia, comprobar también el archivo en la cuenta.
- `dialogo` vale `null` si no se reconoce Q. Si se reconoce, entrega
  su estado y la opción con signo, incluido el valor inicial −1.

[Node] En las dos capturas de Dolphin se observó el estado 22 sin
escritura en curso ni diálogo. En los ocho recorridos por tramos, Node
leyó la memoria de Unicorn tras la instalación de Q en una dirección de
prueba de MEM2. Detectó el estado 26, la salida activa, el bit de omisión
correspondiente y el diálogo en estado 0 con opción −1.

**Control de una victoria corregida por la red.** [Node, reloj virtual, dos
clientes y servidor de salas del sitio, juego simulado] Ejecutar desde el sitio
`node pipeline/isla/estudio/probar_fin.mjs`. Se espera una sola victoria de J1
en ambos recorridos. Los asientos en la salida del programa empiezan en cero.

La versión actual guarda la clasificación junto con la huella y vuelve
a calcular ambas al rehacer cuadros. Con y sin demora, las dos pantallas
votaron por J1 en el cuadro 59, la primera huella que incluía la victoria
del 53. En cada prueba la sala registró el resultado una vez y volvió
al vestíbulo.

La versión anterior fallaba con esta secuencia.

1. Sin demoras, ambas pantallas comunicaron la victoria de J1 en el cuadro 53.
2. Se retuvo la entrega a J1 desde el cuadro 24 hasta el 38. La entrada de J2
   para el 26 desplazó la victoria prevista de J1 en el 27 a J2 en el 34.
   Al confirmar el 29, `red.js` conservó el 27 en `finF` y envió el resultado
   del 34 con esa fecha anterior.
3. Al entregar en el 39 la entrada de J2 para el 33, los dos simuladores
   acabaron con J1 ganador en el 53. `finDicho` impidió rectificar el primer
   voto. Coincidieron las huellas de 29, 59 y 89, pero al cuadro 122 la sala
   seguía en partida con votos distintos.

En un ensayo aparte se compararon 280 pares de ejecuciones con y sin demora.
Se variaron la primera victoria prevista (25–29), la segunda (31–37), el
cuadro de entrega (38, 39, 43 o 49) y la presencia de una segunda corrección.
La versión ensayada adelantó el aviso en los 280 pares y cambió el ganador
comunicado en 140. Como control, se guardó una copia del resultado junto a
cada huella, se recalcularon ambos al repetir cuadros y se envió el resultado
del cuadro confirmado. Coincidieron los 280 pares. Con ese mismo control,
la prueba de dos pantallas cerró la sala con dos votos por J1 en el 59.
La prueba inicial usó un control temporal. La prueba de dos pantallas
ya pasa con el cliente del sitio.

**Salida de J2 al votar J1.** [Node, dos clientes y servidor del sitio,
juego y reloj simulados] Para reproducir sin captura, ejecutar
`node pipeline/isla/estudio/probar_fin.mjs --salidas`. La prueba entrega
el voto de J1 del cuadro 59 y la salida de J2 en el mismo instante.
Se varía el orden de entrega y si J2 sale con `il.leave` o pierde
la conexión antes de votar.

En la versión ensayada, si el servidor recibía primero la salida,
registraba una victoria de J1 y volvía al vestíbulo con `sala.frente = 60`.
En el orden inverso seguía en partida con `sala.frente = 3714`, pasado
el plazo de reconexión, sin registro ni desvíos. Ocurrió con ambos tipos
de salida. El servidor evaluaba el consenso al recibir `il.fin` y
`finDicho` impedía enviar otro voto. En un control externo, al entregar
dos veces el mismo voto de J1, las cuatro salas cerraron con
`sala.frente = 60` y un solo registro cada una.

**Clasificación y empates.** 0x802fea84 y 0x802fef58 llaman a 0x80326a60(G,0).
Esta función guarda en G+0x1f4+4×i la distancia a la puerta. En la cueva toma
la referencia de F+0x2f0. El ganador de B+0x11c ocupa el índice 0 incluso si
otras fichas esperan en la puerta. Para cada rival se calcula 1 más el número
de otros rivales con menor distancia. Con distancias iguales se comparte ese
índice. Al formar la lista para presentar los resultados, las fichas empatadas
ocupan las primeras posiciones libres en orden de asiento.

**Si hay varias fichas en la puerta**, G+0x1e4+4×i puede dar cero para más
de un asiento. Ese campo cuenta cuántos jugadores están más cerca de la meta.
En cambio, ambas rutinas de resultados apartan a quien abrió la puerta antes
de comparar a los otros tres. Por ejemplo, si los cuatro esperan allí y gana
J3, los cuatro índices de distancia valen cero. El orden visual es J3, J1,
J2, J4 y los puestos que se muestran por asiento son 2, 2, 1, 2.

En las 108 configuraciones dirigidas de `--puerta`, los índices de G+0x1e4
difirieron de los puestos finales de base cero en los 76 casos con otra ficha
en la puerta. Elegir el primer índice cero habría dado un ganador incorrecto
en 43 casos. Estos recuentos describen el conjunto de prueba.

**Ejemplo de lectura durante los resultados.** Usar después de confirmar modo
0 y `mr001` enlazado (§6.1), con T, B, G y el vector de fichas validados en el
cuadro actual (§5.1). `leer(dirección, bytes)` lee en big-endian. Convertir
también T, B y G a enteros sin signo al tomarlos del módulo WebAssembly.

```js
function clasificarIsla(leer, T, B, G) {
  const u32 = p => leer(p, 4) >>> 0
  if (u32(T + 0x1bc) !== 22 || leer(B + 0xe8, 1) !== 1) return null
  const lista = u32(G + 0x1c0), ficha = u32(B + 0x11c)
  if (!lista || !ficha || u32(G + 0x1c4) !== 4) return null
  const asientos = [0, 1, 2, 3]
  const ganador = asientos.find(i => u32(lista + i * 4) === ficha)
  if (ganador === undefined || u32(ficha + 0x2dc) !== ganador ||
      leer(ficha + 0x326, 1) !== 1) return null
  const distancia = asientos.map(i => u32(G + 0x1f4 + i * 4))
  const resto = asientos.filter(i => i !== ganador)
  resto.sort((i, j) => distancia[i] - distancia[j] || i - j)
  const orden = [ganador, ...resto]
  const puesto = asientos.map(i => i === ganador ? 1 :
    2 + resto.filter(j => distancia[j] < distancia[i]).length)
  return { orden, puesto, distancia }
}
```

`orden` enumera los asientos de 0 a 3 en el orden de presentación.
`puesto[i]` es el número que ve el jugador del asiento i, empezando en 1.
`distancia[i]` cuenta las casillas que le faltan. Este ejemplo lee una
clasificación en el estado 22. La confirmación en red y la salida del tablero
siguen los pasos anteriores.

[Control del ejemplo en Node] Se leyeron palabras de cuatro bytes con signo
para reproducir la entrega de `i32` a JavaScript. Con el filtro de módulo y
modo, las dos capturas de resultados dieron la misma clasificación. Se
descartaron diez capturas de arranque, menú, transición, minijuego y tablero
sin victoria. En una copia de cada resultado se probaron por separado ocho
controles negativos, entre ellos un puntero de ganador ausente, otra ficha,
un asiento incoherente y la marca de victoria a cero. Todos devolvieron
`null`. Las 108 combinaciones de puestos descritas arriba coincidieron en
ambas copias.

[Control del adaptador en Node] Se repitió la lectura con `finIsla` de
`simwasm.mjs`. Coincidieron las dos clasificaciones y los diez descartes.
En cada captura de resultados se comprobaron 14 alteraciones que debían
devolver `null` y 108 combinaciones de ganador y distancias. En el adaptador,
`puestos` equivale a `orden` en el ejemplo. Para los empates por asiento
se usa `puesto`, en singular.

[Control del adaptador de red en Node] `clasificarIsla` de
`web/app/isla/net/simwasm.js` coincidió con las dos capturas y descartó
cinco estados previos. Por captura se comprobaron 14 alteraciones que
invalidaban la clasificación y 108 combinaciones de ganador y distancias.

En la versión ensayada, `simWasm` conservó el resultado al avanzar de 22
a 26 y al restaurar un punto local. Al exportar e importar el mismo
estado 26, `fin()` devolvió `null` incluso tras otro cuadro. La cabecera
de 12 bytes transportaba el cuadro y las dos máscaras de relevo. Al
importar, el adaptador borraba la clasificación. Solo se recuperó cuando
el siguiente cuadro todavía estaba en 22. Se usó el adaptador de red con
un puente de memoria simulado y un cambio dirigido del estado de T.

Se repitió con dos instancias de `crearRollbackIsla` y una instantánea
tras el cuadro 29. Si el último cuadro en 22 era el 28 o el 29, al
consultar el cuadro 59 solo el emisor conservaba el resultado. Si era
el 30, ambos lo conservaban. Los números de cuadro y la huella del
motor eran simulados.

**Pantalla atrasada durante el consenso.** [Node, dos pantallas y servidor
de salas del sitio] Se usaron `crearRedIsla`, `simWasm` y
`createIslaSalas` con transporte en memoria. Se simuló el reloj, la
huella del motor y el paso por el estado 22 desde el cuadro 20. La
clasificación se leyó en dos capturas propias de resultados. J1 votó
en el cuadro 29. J2 mantuvo la conexión y dejó de procesar mensajes
y cuadros a partir del 16. Se obtuvieron los mismos resultados con
ambas capturas.

| J2 vuelve en | Último cuadro en 22 | Instantánea tras el cuadro | Voto de J2 | Registros de la sala |
|---:|---:|---:|---:|---:|
| 316 | 180 | Ninguna | 29 | 1 |
| 317 | 180 | 299 | Ninguno | 0 |
| 355 | 330 | 329 | 359 | 1 |
| 355 | 329 | 329 | Ninguno | 0 |
| 355 | 328 | 329 | Ninguno | 0 |

Con 300 cuadros de atraso el cliente repitió las entradas. Con 301
superó `ATRASO_MAX` y pidió una instantánea. Cuando el primer cuadro
posterior a la importación ya había salido de 22, J2 siguió sin votar
hasta el final del ensayo (cuadro 710). La sala seguía en partida pese
a 13 pares de huellas iguales para la instantánea de 299 y 12 para la
de 329. En un control fuera del cliente se adjuntó a la instantánea el
resultado del punto exportado. Los diez recorridos registraron una
victoria y volvieron al vestíbulo. Falta observar la secuencia en vivo.

Para repetir el diagnóstico con una captura propia de MEM1 de 24 MiB en
estado 22 y con ganador, ejecutar desde el árbol del sitio
`node pipeline/isla/estudio/probar_fin.mjs --resultados "$MEM1"`.
Se admite `-` para leer de la entrada estándar. La prueba exige que cada
sala registre exactamente una vez la clasificación de la captura.

[Observado en Dolphin] En el primer estado guardado, B+0x58 todavía era nulo.
En la repetición de los comandos gráficos, cuadros 120 y 170, J3 aparecía
primero, J1 y J2 compartían el segundo puesto a 28 casillas y J4 figuraba
cuarto a 33. Coincidían los puestos en G+0x1e4+4×i y las distancias en G+0x1f4+4×i.
En el segundo estado ya existía R. La fila de cada asiento, que 0x80305050
guarda en R+0x1c8+4×i, reproducía ese orden, con filas distintas para J1 y J2.

R+0x120 valía 10. Cada vector en `ptr(R+0x128+12×i)` coincidía con las diez
palabras del historial de §5.1. Las nueve primeras de cada asiento se conservaron
desde el traspaso. En la ronda 9 figuraban cero para J3 y −1 para los otros tres,
que aún no habían jugado. En ambas capturas T+0x899 estaba activo y T+0x89a
a cero. T+0x898 pasó de cero a uno entre ambas.

[Prueba aislada] `--puerta` compara ambas listas y sus índices antes de 0x802febe0
y 0x802ff0b8. En la ronda 2, las dos capturas de resultados y la ruleta final
coincidieron 108 casos por rutina y captura
(cuatro ganadores y tres ubicaciones posibles para cada rival). En las 16
combinaciones de control, solo cuatro CPU desde el inicio activaron el avance
automático en la evaluación 180 a 60 Hz. Las otras 15 mantuvieron la espera de
A al cambiar todos los asientos a CPU después de elegir la rama.

**Prueba aislada del cierre de ronda.** Usar la instalación de §7.2 y una captura
propia de MEM1 durante un turno ordinario, con T en estado 14, sin pausa,
victoria ni evento. El comprobador trabaja sobre una copia en memoria.

```sh
python3 pipeline/isla/estudio/probar_relevo.py --rondas "$MEM1"
```

- En `0x802f94b8–0x802f94dc`, con r16 = T y r24 = 99 como en 0x802f9444,
  comprobar cada contador de 0 a 99 con y sin retorno de evento. T+0x1f4
  activo conserva el valor. En caso contrario se suma uno hasta el tope.
- Para las rondas 5 y 99, combinar cada turno con ambos valores de victoria y
  evento. Simular la marca de la ficha mediante 0x80329030 y ejecutar desde
  0x802ff970 hasta 0x802ff98c o 0x802ff990. Comprobar B+0xe8 y B+0x11c.
- Retomar en 0x802f9864 y parar antes de la espera en 0x802f9984. Con victoria
  se pasa a 19 aunque esté activo el evento. En otro caso, el evento lleva a
  7 sin escribir el historial y el cierre ordinario lleva a 5. Comparar los
  0x6b0 bytes de traspaso de §5.1. La ronda 99 de J4 ocupa exactamente la
  última palabra (+0x6ac). Otra ronda en el tope reutiliza la misma posición.
- Para cada victoria, vaciar las marcas temporales con 0x8000dd30 y ejecutar
  0x802febe0–0x802febf0 con r30 = B. Exigir una sola marca en el asiento
  ganador. La prueba omite la tirada de la puerta, las animaciones y la
  escritura en NAND.

[Medido en las ramas aisladas] En cada una de dos capturas de la ronda 5
pasaron 200 casos del contador y 32 cierres. En los 16 cierres con victoria
coincidieron la ficha, el asiento y la marca temporal. El orden de turno
difería del orden de los asientos. En ocho cierres se forzaron a la vez
victoria y evento para comprobar la prioridad de las ramas.

## 7. Pausa y sustitución en línea

**Distinguir la escena del modo.** El modo en 0x80231d6c puede seguir en cero durante todo el
recorrido de §6. Consultar la escena cargada de §4 y tratar un puntero nulo como transición.
El tipo en 0x80235d90 puede conservar el valor de solicitud 5 durante un minijuego de cuatro
[Observado]. Para la categoría usar la fila del ID en 0x80235d8c. El bit 0x40 por sí solo
tampoco identifica la fase final.

**Dónde detenerse.** [Leído] Hay dos llamadas a `mr001@0x80300f20`, ambas después de
0x803010a0. Estos puntos de retorno preceden al incremento de B+0xec.

| Camino | Llamada | Retorno en Ghidra | Retorno desde el inicio de .text |
|---|---|---|---|
| Turno ordinario, 0x802ff3e0 | 0x802ffbac | 0x802ffbb0 | +0x72b0 |
| Tras un minijuego de casilla, 0x80300750 | 0x80300d84 | 0x80300d88 | +0x8488 |

[Propuesta] En modo 0 y escena `mr001`, detectar ese retorno con `u8(B+0xe8)`
a cero (sin ganador). 0x80301ff0 lee un solo byte. Si la sonda devuelve cuatro
bytes desde ahí, tomar el primero para no incluir el evento de B+0xe9.
Para un turno intermedio, B+0xec es aún el índice saliente, de 0 a 2.
El juego cambia de ficha con 0x80325ad0 o 0x80325970. Para cerrar la ronda, esperar la transición
14 → 5 de 0x802f93f0, después de que 0x80301ff0 y 0x80302000 hayan descartado victoria y evento.
La llamada concreta en 0x802f98c4
escribe 5 en T+0x1bc mediante 0x803b8dc0 y el bucle cede en `Thread_WaitFrame`.
El retorno es 0x802f98c8 (.text+0xfc8). El estado 5 aislado también aparece al empezar.
Señalar el evento una sola vez al runtime.
La pausa de red debe detener el avance en el mismo límite de cuadro confirmado en todos los
clientes. Falta comprobar que ese límite preceda a la primera entrada del turno siguiente.

**Cómo distinguir un evento de casilla de un cambio de turno.** [Leído] El byte
B+0xe9 se activa en 0x802ffac4. Si 0x8032c770 devuelve 3 y 0x802ffd50 devuelve
cero, 0x802ffb40 lo borra y el turno sigue por el camino ordinario. En las ramas
que salen antes, la tarea consulta ese byte con 0x80302000 en 0x802f9894 tras
descartar la victoria. Si sigue activo, pasa al estado 7 y vuelve a consultarlo
en 0x802f9560. Allí copia la condición a T+0x1f4 (0x802f956c o 0x802f9588).

Al entrar al estado 14, 0x802f983c lee T+0x1f4. Si está activo, 0x802f9848
lo borra **antes** de llamar a 0x80300750 en 0x802f9854. A continuación,
0x802f9860 llama a 0x802ff3e0. Para clasificar el recorrido, registrar la rama
al entrar o distinguir los dos retornos de la tabla. Al cambiar la ficha,
T+0x1f4 ya puede valer cero en ambos caminos. Ninguna de las dos banderas
basta para ordenar una pausa.

**Lectura al final del cuadro.** [Leído] En un turno intermedio, 0x802ffbb8 o
0x80300d90 escribe el nuevo índice en B+0xec. La ruta ordinaria incrementa G+0x1cc
en 0x80325ad0. Al volver de una casilla, 0x80300da0 llama a 0x80325970 con el nuevo
índice en r4. Ambos caminos llaman a 0x80302ba0 desde 0x802ffcd8 y 0x80300eb4,
respectivamente, antes de `Fade_In`. Las reubicaciones de `.text+0xa3b0` y
`.text+0xa3c0` apuntan a `Thread_WaitFrame` (DOL 0x8006a940). Entre ambas cesiones
solo se actualiza la cámara con 0x80020a70. El último turno salta esta rama.

[Observado en Dolphin] En la ronda 2 con cuatro CPU, la sonda de
[`turno.py`](../../pipeline/isla/dolphin/turno.py) registró dos paradas en
`.text+0x72b0` y diez muestras de `SceneStack_Update` después de cada una.
En el primer turno B+0xec y G+0x1cc pasaron juntos de 0 a 1 y en el segundo
de 1 a 2. En ambos casos el nuevo índice ya estaba en la primera muestra y
se mantuvo en las nueve siguientes. En las 22 lecturas T+0x1bc valía 14,
sin ganador ni suspensión. La máscara de BSS+0x4714 cambió en la tercera
muestra del primer turno y permaneció igual en el segundo. Esperar un cambio
de máscara omitiría el segundo relevo.

**Momento de la lectura.** [Leído] En `main`, 0x8000717c lee los mandos antes
de que 0x80007194 llame a `SceneStack_Update` y 0x8000719c a `Task_RunAll`.
Para comprobar el cambio antes del próximo muestreo de mando, observar el
retorno de `Task_RunAll` en **0x800071a0** del cuadro saliente. La traza
compara una parada dentro del turno con la siguiente actualización de escena.
No incluye dos finales de cuadro consecutivos alrededor del cambio, la pila
guardada ni la primera entrada de un jugador humano.

**Límite de la recompilación.** [Leído] La versión de una sola pila conserva
el retorno de `main` en 0x800071a0. En el [parche del runtime](../../pipeline/isla/recomp/estado/2-runtime-una-pila-y-estado.patch),
`poll_interrupts` solicita la detención al llegar el retrazado vertical y
`pause_at_poll` devuelve el control a `run_frame` en un sondeo posterior fuera
de la interrupción. Esa salida puede ocurrir en otra parte del cálculo. Si la
tarea T sigue activa, su contexto guardado puede ser el de la espera anterior.
Observar el cambio en 0x800071a0, cuando `Task_RunAll` ya ha puesto a cero la
tarea actual en 0x802f5e70. Si se comunica el evento al terminar `run_frame`,
conservarlo con el cuadro de simulación y restaurarlo en el rollback.

Para asociar una huella al cuadro, registrar el contador de retrazados al entrar y salir
de `run_frame` y comprobar que sube en uno. En la ruta de una sola pila del parche 2,
`poll_interrupts` incrementa el contador antes de la interrupción de vídeo. Si el
replanificador carga otro contexto durante `dispatch_external`, `unwind_to` salta al
bucle exterior y puede omitir la presentación, la muestra de `determinism::retrace` y
`netplay::frame_done`. Usar los índices explícitos de las muestras. En dos registros
nativos de esta ruta con intervalo 60, la primera muestra disponible fue la 120.
Coincidieron hasta la 540 inclusive y difirieron en la 600. La ausencia de la muestra
60 por sí sola no identifica la causa.
El [parche 3](../../pipeline/isla/recomp/estado/3-sondeo-intervalo.patch) mueve
la presentación, la muestra y el aviso a la red antes de la interrupción de vídeo
en la ruta de una pila. También repone el intervalo aunque todavía no haya retrazado.
La huella se toma antes de que el manejador de vídeo pueda cambiar de hilo.

[Propuesta pendiente de prueba en red] Si solo se dispone de lecturas por cuadro, buscar en dos
cuadros consecutivos de la misma tarea y tablero el cambio B+0xec de k a k+1 con k en
0…2, estado 14 en T+0x1bc y sin ganador. En el segundo cuadro exigir G+0x1cc igual
a k+1 y una ficha válida según §5.1. Emitir una vez por transición. Descartar el historial
al cambiar de escena y restaurarlo junto al cuadro si hay rollback. Un índice estable,
un salto al recargar el tablero o el reinicio a cero no acreditan un relevo. Para validar
el detector, comparar el primer cuadro que cumple estas condiciones con la primera cesión
en 0x80302cb0 en ambos caminos y con la primera lectura de entrada del turno nuevo.

**Cómo reconocer la primera espera sin interrumpir el juego.** [Leído] Al terminar
el cálculo del cuadro, con `mr001` activo, leer la tarea T de §5.1. La escena S
tiene su propia pila. `Thread_WaitFrame` guarda el retorno de su llamador en
0x8006a948 y llama a `setjmp(T+0x30)` en 0x8006a954. El DOL guarda LR y r1 en
0x801c8a24 y 0x801c8a2c. La recompilación de una sola pila conserva ambos campos
mediante `save_jump` y `store_jump` de `engine/src/core/threads.cpp`.

1. Exigir `u32(T+0x30) == 0x8006a958`. Leer `W = ptr(T+0x38)`, el r1 guardado.
   Validar alineación de ocho bytes y cada lectura de la pila dentro de la memoria
   del juego y del intervalo `[ptr(T+0x18), ptr(T+0x24))` que establece 0x80069af0.
   Comprobar `ptr(W) == W+0x10` y `ptr(W+0x10) == W+0x40`. Son los marcos de
   0x8006a940 y 0x80302ba0.
2. Comparar los retornos como desplazamientos en la sección 1 de `mr001`. En
   Dolphin, restar la base de código enlazada, `u32(ptr(M+0x10)+8) & ~1`, con
   M de §6.1. En la versión de una sola pila revisada, el emisor escribe LR como
   `0x01000000 + desplazamiento`. Comprobar el prefijo de sección y la escena
   antes de restarlo. Estos identificadores no se desreferencian. El retorno
   del DOL del paso 1 es igual en ambos entornos.
3. En W+0x14 exigir **+0xa3b4** para la primera espera. **+0xa3c4** identifica
   la segunda. En W+0x44 comprobar quién llamó a 0x80302ba0. El retorno **+0x125c**
   corresponde a la preparación del tablero en 0x802f9b58 y debe excluirse.
   Para comprobar la cadena completa, usar la fila que corresponda.

| Camino | Retorno en W+0x44 | Puntero guardado en W+0x40 | Retorno al bucle de T |
| --- | --- | --- | --- |
| Ordinario | +0x73dc | W+0x190 | +0xf64 en W+0x194 |
| Tras una casilla | +0x85b8 | W+0xc0 | +0xf58 en W+0xc4 |

[Observado] En cinco capturas de las dos primeras rondas, las diez pilas de S
y T respetaron sus límites. Las dos tareas esperaban en 0x8006a958. El retorno
de S fue +0xbf6d0 en las cinco. El de T fue +0xc40 en tres capturas del estado 6
y +0x1088 en dos del estado 8. Las tres llamadas anteriores a esos retornos
se reubican a `Thread_WaitFrame`. Ninguna de estas cinco capturas de pila corresponde a un relevo.
El detector debe cotejarse con el cambio de índice descrito arriba y con la
entrada del turno siguiente antes de habilitar la pausa en línea.

**Control negativo de la pausa.** [Observado] En seis capturas espaciadas de los
cuatro turnos posteriores a mg406, T estaba en 14 y la tarea actual en 0x802f5e70
era nula. La pila de T contenía los retornos +0x7040 y +0xf64. El primero corresponde
a la espera de 0x802ff3e0 tras iniciar la ficha con 0x803259e0. En una captura de
cada asiento, el dado ya estaba en estado 3. Comparar solo los índices de dos de
estos turnos consecutivos daría un relevo tardío. Excluir +0x7040 aunque los dos
índices hayan avanzado juntos. Al perder un cuadro de cálculo, descartar el par.

**Abandono.** [Leído] El botón de la pausa nativa alterna el control de un asiento
de J2 a J4. Para asignar la CPU de forma explícita, usar `0x8000fc60(i,1)`.
Esta función solo escribe
el byte en `0x8023198c + 0x30×i`. Conserva el Mii y el canal. El nivel individual en
`0x80231988 + 0x30×i` lo vuelve a calcular `inst` (§6). La cantidad de humanos en 0x8024238c
queda en caché. 0x8000dd70 y 0x800075f0 solo cuentan de nuevo si vale cero. Si coincide con
el total, el nivel efectivo en Isla es 0. Cambiar la cuenta también afecta a los desbloqueos.
Para reproducir el camino nativo, conservar esa distinción y verificar el nivel efectivo
al pasar por instrucciones. §7.2 prueba la decisión del dado de forma aislada.
Queda por validar el relevo en una partida en línea y durante un minijuego.

### 7.1 Contrato para un abandono confirmado

[Leído] El menú inicializa 0x8024238c con 0x8000dd50. En el tablero el diálogo de
juego automático (`0x80398f80`) recorre los índices desde cero hasta ese límite.
Puede restaurar el control con 0x8000fc60 y deja intacta la cuenta.
En el reinicio, 0x803b7f80 y 0x803b8a30
reconstruyen el reparto comparando el índice con esa misma cuenta. Si abandona J2 en una
partida de cuatro personas, reducir el límite a tres dejaría a J4 fuera del recorrido.

**Qué permite la pausa original.** [Leído] `mr001@0x80365ba0` limita la máscara a
`0x0e` y escribe un u32 en BSS+0x4714 (Ghidra 0x803efb94). El bit i corresponde al
asiento i, contando desde cero. Al preparar el turno, 0x80302ba0 llama a 0x802fce60
con el asiento de la ficha activa (F+0x2dc) y excluye también su bit. Esto ocurre
**después** de las dos cesiones de §7. En el corte de cuadro hay que comprobar la
ficha entrante porque la máscara aún puede ser la del cierre del turno anterior.

- 0x80364db0 comprueba la disponibilidad del menú, incluidos el límite de humanos
  y la intersección de la máscara con los asientos configurados. 0x803985a0 guarda
  el byte de CPU de cada asiento al abrir el diálogo. J1 queda fuera de la selección.
  Hacer que J1 abandone y siga jugando una CPU es una extensión del sitio que
  requiere una prueba propia, incluida la reanudación con los demás mandos.
- 0x80398f80 puede restaurar el byte que recibió al abrir el diálogo (llamada en
  0x8039932c). Además, al volver al menú de pausa, 0x80364db0 puede devolver
  temporalmente el control humano a quien abrió la pausa y reponer la CPU al
  continuar (0x80365170 y 0x803653a0). En cambio, `Players_Pop` (0x800104d0)
  restaura solo canal, grupo y nivel. Deja intacto el byte de control en +0x0c.
- Al abrir la pausa, 0x80364db0 llama a 0x8006a800(1) y al salir llama a
  0x8006a800(0). Esta función pasa la máscara 2 a 0x8006a820, que actualiza los
  hilos y el u16 de 0x802f5e74 (escritura en 0x8006a8e8). Usar ese bit como
  veto. Por sí solo no identifica el diálogo ni acredita un cambio de turno.

[Observado] En presentación y en las dos capturas de inicio de ronda 1, la máscara
permitía J2 a J4 y el bit de suspensión estaba a cero. Falta observar la pausa abierta.

**Desconexión dentro del diálogo.** [Leído] Al abrirlo, `0x803985a0` copia
la máscara a U+0x38c (u16), donde U es el objeto del diálogo. Guarda el control
inicial en U+0x3a0+i (u8) y la opción en U+0x390+4×i (u32). La opción es 0
para J1 o un canal fuera del límite, 1 si el bit está apagado y 2 si está
encendido. En la tabla de 0x803cea30, el método de cada botón es
`0x80399910 + 0x40×i`. Lee el control actual y escribe su inverso. La entrada
para J1 existe en la tabla pero el diálogo omite su botón.

En el estado 2 de U+0x3b8, `0x80398f80` revisa los asientos en orden.
`Pad_IsDisconnected` exige a la vez el byte del mando +0xfbd activo y
el resultado de sondeo −1 en +0x98. Al entrar en un aviso se guarda el
índice en U+0x388. La primera condición aplicable decide la salida.

| Condición | Estado siguiente | Efecto |
|---|---|---|
| J1 desconectado, o bien opción 1 con control inicial humano y mando desconectado | 6 | Espera la reconexión antes de cerrar el aviso |
| Opción 1 con el control cambiado | 9 | 0x8039932c repone el byte de apertura |
| Opción 2, ahora humano, mando desconectado y control inicial CPU | 8 | 0x8039940c repone la CPU |
| Opción 2, ahora humano, mando desconectado y control inicial humano | 6 | Espera la reconexión |

**Prueba aislada en PowerPC.** Usar la instalación de §7.2 y una captura
propia del tablero con cuatro mandos. El ensayo prepara en memoria los campos
del diálogo, ejecuta la inicialización desde 0x803986e4 y el recorrido desde
0x80399130. Omite la creación y animación de los avisos y comprueba las
escrituras de control, el asiento y la rama de espera.

```sh
python3 pipeline/isla/estudio/probar_relevo.py --pausa "$MEM1"
```

[Medido] En una captura de la ronda 2 y dos de la 7 pasaron, por captura,
48 combinaciones de asiento, control inicial, permiso, pulsación y desconexión.
En J2, dos pulsaciones devolvieron el control humano. Dos llamadas a
`0x8000fc60(1,1)` mantuvieron la CPU. Al reabrir con J2 ya en CPU, el
recorrido detectó la desconexión de J4 con cuenta 4 y la omitió con cuenta 3.
El control de J1 entró en la rama de espera únicamente con los dos indicadores
de desconexión activos. Queda probar la interfaz completa en sala.

[Observado en una prueba forzada] Al comparar el comienzo de la primera ronda con
cuatro humanos y la variante con cuatro CPU de `flujo.py cpus`, solo cambiaron los
campos de nivel y control de los cuatro registros. El límite siguió en cuatro y el
nivel global en cero. El 40 de cada asiento lo escribe la herramienta. Para probar
el abandono nativo hay que repetir con la escritura de control sola.

[Propuesta para la red] Mantener separados el número de conexiones de la sala y el límite
original del juego. Aplicar el abandono confirmado una vez por asiento y cuadro. Para
un asiento inactivo usar los cortes de §7. Si quien abandona debe tirar, ver la
espera de entrada que se describe a continuación. Si
`u16be(0x802f5e74) & 2` está activo, aplazar el evento hasta otro corte válido.

1. Validar el índice 0…3 y que el asiento siga siendo humano. Si la cuenta vale cero,
   llamar a `0x8000dd70()` **antes** de la sustitución. Su equivalente es contar los cuatro
   bytes de CPU iguales a cero y guardar esa cuenta inicial en 0x8024238c. Si ya está
   inicializada, conservarla.
2. Usar `0x8000fc60(i,1)` o su única escritura u8 en `0x8023198c + 0x30×i`. Conservar el
   resto de la ficha, la cuenta y el nivel global. Si la partida empezó con cuatro humanos,
   el nivel efectivo 0 es coherente con 0x800075f0. Recalcular la cuenta después de la
   sustitución cambiaría las condiciones de desbloqueo.
3. Registrar el abandono en la secuencia de entradas. Si se restaura un cuadro anterior,
   reproducir el evento al volver a ese cuadro. Si se reinicia la partida y la sala conserva
   la baja, comprobar el reparto reconstruido antes de retomar. Evitar una segunda escritura
   si el asiento ya quedó como CPU.

**Si el cambio queda pendiente.** `crearRollbackIsla` guarda el estado al inicio
del cuadro y llama a `sim.cpu(i)` una sola vez, en el cuadro del evento. Después
envía `null` al canal. Si el corte seguro llega más tarde, conservar los asientos
pendientes tanto en `guardar/restaurar` como en `exportar/importar`. Una máscara de
cuatro bits basta. Comprobarla por separado si queda fuera de la memoria que cubre la
huella. Borrar el bit al aplicar el relevo.

[Control en Node sobre `simwasm.mjs` con las funciones del motor simuladas]
Se probaron los 15 conjuntos no vacíos de bajas con cuatro humanos y cuenta
inicial 0 o 4. Con el veto activo se avanzó un cuadro, se guardó un punto y se
exportó el estado. Se retiró el veto en tres recorridos por caso, directamente,
tras restaurar y tras importar. En los 90 recorridos el adaptador aplicó las
bajas previstas, conservó la cuenta 4 y dejó la máscara vacía.

En la versión ensayada, `huella()` combinaba solo los dos valores de
`_wp_huella`. Al mantener igual el estado del motor con el veto activo, las
30 máscaras pendientes dieron la misma huella que la máscara vacía en cada
caso. Para verificar la sincronización durante la pausa, comparar también
la máscara de JavaScript. Esta prueba no ejecutó el módulo WebAssembly.

**Entrada al restaurar un cuadro.** [Leído] `crearIsla` conserva la última
muestra de cada asiento en JavaScript. `restaurar(punto)` envía el punto al
trabajador, pero deja esas cuatro muestras intactas. Antes de repetir cada
cuadro, el adaptador de red debe entregar las cuatro entradas vigentes para
ese cuadro, incluidos los canales desconectados. En `trabajador.js`, un canal
con `null` llama a `_wp_entrada(a, 0)`. El parche 0007 borra la muestra del
canal. La asignación a CPU sigue siendo una operación aparte.

[Medido en Node con `crearIsla` y un trabajador simulado, sin ejecutar wasm]
Para cada asiento se mandó una muestra, se guardó el punto y se desconectó
el canal. Tras restaurar, se repitió un cuadro sin reenviar la muestra y otro
reenviándola. En los cuatro asientos, los mensajes del primer cuadro repetido
conservaron `null` y los del segundo recuperaron la entrada humana. El ensayo
cubre el contenido de los mensajes. Falta verificar el relevo en el motor real.

[Medido en Node con el adaptador simulado] Se programó la baja de J2 en el cuadro 3,
una captura al inicio del 5 y un corte seguro en el 7. Se repitió desde la captura
por una entrada tardía en el 6 y se resincronizó otro cliente con el estado posterior
al 4. Al guardar la máscara, ambos aplicaron el cambio una vez. Al omitirla, ambos
lo perdieron. Mover la baja al 5 ocultó el error porque el evento se volvió a ejecutar.

**Escrituras reversibles.** [Medido en nativo con memoria sintética y `WP_PAGE_LOG`]
Usar el código del juego o `wp::wr8` para ambas escrituras. La cuenta y las fichas
ocupan páginas distintas de 4 KiB. Con cuatro asientos y la cuenta inicialmente
vacía o en cuatro, se recuperó el estado original en 8 de 8 casos tras deshacer dos
marcas sucesivas. Se registraron dos páginas con la cuenta vacía y una con la cuenta
ya inicializada. Al escribir directamente en el búfer, se recuperó el asiento en
0 de 8 casos. Escribir antes en un byte vecino de cada página mediante `wr8` ocultó
el fallo en los ocho casos. Escribir en esos vecinos después del relevo no lo corrigió.

La validación en sala sigue pendiente. Comprobar J2 con J4 aún conectado y una
partida que ya tenía CPU. En ambos casos comprobar el siguiente turno, el nivel
al entrar en `inst` y la identidad de los asientos tras volver.

**Vida de las capturas.** [Medido con `crearRollbackIsla` y el gestor nativo
de estados sobre memoria sintética] Se modificó una página por cuadro, con una
marca cada cinco cuadros y ventana de 180. Tras 3600 cuadros, exportar el 3569
y rehacer los últimos 180, quedaron 721 marcas y 720 páginas registradas.
Podar el índice de JavaScript por sí solo deja el historial en el motor.
En la prueba de control quedaron 37 marcas y 37 páginas. Para reproducirla,
pasar a `olvidarAntes` el identificador de la marca más antigua que aún se
necesita cada vez que cambia. Al restaurar, descartar las marcas posteriores
del índice y reutilizar la marca base. El gestor nativo invalida las posteriores
en `rewind`. Estas cuentas miden la retención del historial con una carga
artificial. Falta medir la memoria del juego en el dispositivo.

[Repetido con la corrección de red] La traza de operaciones de la versión
que llama a `olvidarAntes` dejó 37 marcas al avanzar y 38 marcas con 37
páginas después de exportar y repetir. La diferencia de una marca frente al
control se debe a que se vuelve a guardar la base al simularla.

**Abandono mientras se espera la tirada.** [Leído] Aplazar siempre el cambio hasta
el final del turno propio puede bloquear la partida. Sin un flanco de A y con el
mando en reposo, la rama humana del estado 2 vuelve a esperar sin incrementar el
contador de la CPU. 0x80330904 consulta de nuevo el control en cada evaluación.
Las dos ramas que aceptan la tirada ocultan el aviso y borran D+0x7c y D+0x78.

[Propuesta para probar en sala] Tras confirmar el abandono, comprobar en el mismo
límite de cálculo de todos los clientes que `mr001` sigue enlazado, T está en 14,
el turno ordinario espera en +0x7040, no hay victoria, evento de casilla ni pausa,
y B+0xec y G+0x1cc coinciden en 0…3. Exigir que la ficha activa esté en estado 5
(`u32(F+0x2fc)`), los dados en espera (`u8(D+0x30) = 2`) y el asiento que se fue
coincida con F+0x2dc y D+0x39. Probar ahí los pasos 1–3 antes de la siguiente
evaluación de los dados. El estado 3 ya aceptó la tirada. Esta excepción se limita
a la espera del dado ordinario. Mantener la pausa voluntaria entre turnos en §7.

**Relevo con el camino de cajas abierto.** [Leído] Es un caso para probar el límite
de turno. Si el asiento ya es CPU, 0x8033b798 sortea su elección antes de construir
el selector. Para un humano se guarda −1 en selector+0x390. Mientras el estado
en +0x394 vale 2, 0x8037c498 vuelve a consultar el byte de CPU del asiento de +0x38c.
Si ahora es CPU y falta una elección válida, al vencer el contador y habilitarse
el selector se sortea una opción en 0x8037c54c. El contador en +0x380 parte de
`SecToFrames(0,5 s)` en 0x8037bfe0.

Las dos llamadas usan respectivamente 0x8006b590 y 0x8006b500 con límite 2.
Ambas avanzan el generador de 0x802f5e78. Para repetir el ensayo, usar el entorno
de §7.2 con una captura propia del tablero para cuatro mandos.

```sh
python3 pipeline/isla/estudio/probar_relevo.py --cajas "$MEM1"
```

[Medido en ramas PowerPC aisladas] Se comparó la CPU desde la apertura con el
relevo después de tres evaluaciones humanas. Se preparó el selector con el contador
en 30 y se simuló la respuesta de la interfaz. Las evaluaciones humanas conservaron
el contador. La CPU consultó la disponibilidad en la evaluación 30. Si estaba
ocupada, volvió a consultar en la siguiente sin consumir otro sorteo durante la espera.

Con 64 semillas repartidas entre los cuatro asientos, las elecciones coincidieron
en los 64 pares. Al insertar una llamada a `0x8006b500(2)` justo antes de que la
interfaz aceptara la elección en ambas ejecuciones, cambiaron **34 de 64** elecciones.
Dentro de cada par coincidieron el estado final del generador, el lado peligroso y
el paso de caída. Se cubrieron las seis combinaciones de lado y paso. La llamada
intercalada fue un control del ensayo. Falta observar si ocurre en una partida.

En sala, repetir desde el mismo cuadro anterior al abandono. Comparar el cuadro
del relevo, cuál de las dos llamadas se ejecuta, la elección y los dos sorteos
del obstáculo descritos en [CATALOGO §3](CATALOGO.md#3-reglas-del-tablero-leído-en-mr001).

**Relevo durante la ruleta de fase final.** [Leído y probado en ramas PowerPC]
El constructor prepara en R+0x384 una espera de `12 + Rand_Mod(30)` a 60 Hz,
también para un humano. En estado 2 de R+0x37c, `0x8035aabc` vuelve a consultar
`Player_IsCpu` para el asiento de R+0x390 en cada evaluación. El humano conserva
la espera. La CPU descuenta una unidad. Cuando el contador llega a cero o menos
y R+0x364 está a cero, puede pedir el icono. Con R+0x388 = −1, `0x8035ab34`
llama a `0x8006b500(3)` en ese momento. Un índice prefijado de 0 a 2 evita ese sorteo.

En cada captura de §6.2, `--ruleta` cubrió las 30 esperas de 12 a 41 evaluaciones.
Tras tres evaluaciones humanas se cambió el asiento a CPU. Se mantuvo ocupada
la interfaz al vencer el contador y se liberó en la evaluación siguiente. El
generador avanzó una sola vez para elegir, al quedar libre la interfaz. Se
comprobaron los tres iconos y la entrega del ID al selector con opciones de
prueba. Se simuló la pulsación invocando el manejador de cada icono. En sala
falta comparar el cuadro del relevo, el contador y el ID elegido en todos los clientes.

### 7.2 Cómo comprobar el relevo en el siguiente turno

[Leído en `mr001`] La ficha y los dados consultan el control individual en momentos
distintos. Para contrastar el corte de §7, seguir el próximo turno del asiento afectado.

1. Al comenzar el turno ordinario, 0x802ff658 llama a 0x80328d80 para la vibración.
   Esta función consulta 0x80365df0, que pasa el índice de F+4 a `Player_IsCpu`
   (0x8000fc40). En 0x802ff934 se prepara la ficha que indica el orden de G.
   0x80327e60 vuelve a consultar el control y pone el byte F+0x328 a 1 para humano
   o a 0 para CPU. Es transitorio. El estado 3 de 0x80327520 también lo borra.
2. El objeto de dados es `D = ptr(G+0x1bc)`. En el estado 4 de la ficha, 0x803277e8
   llama a 0x80331a00 con el asiento de F+0x2dc. Se consulta el control en 0x80331e00
   y se guarda el asiento en el byte D+0x39. Al esperar la tirada (byte D+0x30 igual
   a 2), 0x80330904 vuelve a llamar a `Player_IsCpu` con ese asiento. La rama humana
   consulta el mando y la de CPU espera el plazo descrito en [CATALOGO](CATALOGO.md).
3. 0x803323f0 da por terminada la tirada en el estado 14 de los dados o en el 15
   si el byte D+0x3e es distinto de cero o el byte D+0x68 es cero. Este estado de
   los dados es independiente del estado 14 de la tarea T. El asiento de D+0x39
   puede quedar retenido una vez terminada la tirada.

[Observado] En cinco capturas de las rondas 1 y 2, `ptr(BSS+0x40)` coincidió con G
y los índices F+4 y F+0x2dc coincidieron en las cuatro fichas. En dos momentos del
primer turno tras mg406, la tarea T seguía en 14 y D+0x39 indicaba J4. En la primera
captura D+0x30 valía 3 y en la segunda valía 15 con D+0x68 a cero. El movimiento
de la ficha había comenzado sin cambiar de turno. En el sorteo de la
segunda ronda, D+0x30 aún indicaba tirada terminada. La variante de un humano y
tres CPU forzadas conserva el límite de cuatro humanos. Sirve para contrastar los
registros, pero falta observar la sustitución de un solo asiento durante la partida.

**Cómo distinguir quién lanzó los dados.** [Leído] En 0x80330890, el estado 1
pasa a 2 y pone a cero el contador D+0x28. A partir de la siguiente evaluación,
el lugar donde se escribe 3 en D+0x30 permite identificar la rama que aceptó
la tirada. Registrar también el asiento de D+0x39.

- **Humano, 0x803309fc.** 0x803309bc obtiene el canal del asiento. En
  0x803309cc se consulta `Pad_Trig` (0x80066cd0) y se prueba el bit 0x800.
  Mantener A pulsado sin un nuevo flanco no basta. Si falta el flanco,
  0x803309e0 lee la magnitud de la aceleración en Pad+0xb8 y acepta desde
  3,0 inclusive. La llamada al sorteo de cada dado está en 0x80330a1c.
- **CPU, 0x80330938.** D+0x28 aumenta antes de comparar. Con control CPU
  desde el inicio de la espera y frecuencia de cálculo de 60 Hz, la tirada
  se acepta en la **evaluación 43 del estado 2**. `SecToFrames` redondea el
  producto en precisión simple (0x80072004, `fmuls`) antes de truncarlo
  (0x80072008). El límite es 42 y 0x8033092c exige superarlo. Truncar el
  producto en doble precisión con la constante de entrada f32 adelantaría
  la tirada una evaluación. El sorteo se llama en 0x80330958.

[Leído] Al reanudar, distinguir una muestra en reposo de la ausencia de
muestras. Con resultado −1 y cero muestras, `KPADReadEx` conserva el primer
registro anterior (0x80193c4c–0x80193c90). 0x800676d0 borra los flancos y
la repetición, pero la consulta de aceleración de los dados no comprueba el
contador Pad+0xfa0. Para diagnosticar una tirada al reanudar, comparar ese
contador, el flanco de A y la magnitud antes y después de la pausa.

[Observado] En cinco capturas del tablero la frecuencia configurada era
60 Hz. En los 20 registros de mando, la magnitud coincidió con la norma de
los tres ejes dentro de 0,00001. Todos tenían muestras y estaban por debajo
del umbral, sin pulsación de A. Falta observar el instante de aceptación.

**Prueba aislada de la decisión.** Con un volcado propio de MEM1 de 24 MiB a
60 Hz, capturado en el turno ordinario durante la espera o al aceptar la tirada,
usar Python con `unicorn==2.1.4` en un entorno separado. Se pueden pasar varios
archivos. Conservar los volcados fuera del repositorio.

```sh
python3 pipeline/isla/estudio/probar_relevo.py "$MEM1"
```

El comprobador reconstruye en una copia el estado 2 con contador cero, simula
los repartos con dos a cuatro humanos que incluyen al asiento activo y ejecuta
las instrucciones PowerPC desde 0x80330900 hasta la espera o la escritura de 3.
Incluye los accesores de mando, el cambio de control y la conversión a cuadros.
Quedan fuera el muestreo físico, la animación, el sorteo de caras y la red.

[Medido en la rama aislada] Con una captura por asiento tras mg406 hubo nueve
combinaciones de asiento y reparto. Con la cuenta inicializada y con la cuenta
vacía consultada antes del cambio, las 18 pruebas siguieron en espera durante
300 evaluaciones humanas neutras. Solo cambió el byte de control entre los cuatro
registros de jugador. La CPU aceptó en la evaluación 43. Con cuatro humanos y
nivel configurado 2, invertir el orden y consultar la cuenta vacía después del
cambio dio tres humanos y nivel efectivo 2 en lugar de cuatro y nivel 0.
En cada captura se aceptaron por separado un flanco de A y una magnitud de 3,0.
El botón B por sí solo y la magnitud de precisión simple inmediatamente inferior
a 3,0 dejaron el dado en espera.

**Casos de desconexión para la sala.** [Medido en Node con las funciones de
`salas.js`, el empaquetador de entrada y `crearRollbackIsla`, con simulador de
prueba] Hay tres casos que deben comprobarse en la sala.

- Cortar durante el pico positivo de una sacudida. `aquietar` borró los botones
  y mantuvo movimiento válido de 3,5 g en los cuatro cuadros observados tras
  el corte. Al soltar el mando se espera una muestra de reposo. Comprobar en
  el juego si el filtrado deja la magnitud por encima del umbral de tirada.
- Con el frente en 3 y una entrada humana ya aceptada para el cuadro 5,
  abandonar en 3. Se llamó a `sim.cpu` en 3 y el simulador recibió el canal
  ausente en 3 y 4. Volvió a recibir A y la sacudida humana en 5 y 6. El mismo
  resultado se reprodujo al entregar tarde el cambio y rehacer los cuadros.
  Sin la entrada futura el canal permaneció ausente en los cuatro cuadros.
  En un corte temporal, probar también que el asiento quede en reposo hasta
  que se reconecte.
- Con `crearRedIsla`, transporte y reloj simulados, avanzar a 42 y entregar
  tarde la baja de J2 para el cuadro 16 y la confirmación del 29. Al rehacer
  desde 15, simular que falta un archivo justo antes de ejecutar el 30.
  La huella del 29 ya reflejó la CPU. La exportación del mismo cuadro aún
  mostraba un humano o pedía una marca inválida si restaurar descartaba las
  posteriores. Al aplicar el control de §7.1 y guardar el inicio del 30
  aunque falte el archivo, coincidieron huella y estado en ocho ensayos
  (espera en 30, 31, 35 o sin espera, con los dos tipos de restauración).
  Al repetir los ocho ensayos con la corrección de `rollback.js`, las ocho
  exportaciones conservaron el relevo. También pasaron las dos pruebas de
  `rollback.test.js`. Falta comprobar este corte con el juego en sala.

## 8. Mii e idioma

[Leído] `menu@0x803125f0` asigna el Mii humano y `menu@0x802feba0` participa en la selección
de CPU. El DOL 0x800100d0 escribe el identificador de 32 bits en jugador+0x10 y ocho bytes
en +0x14. En 0x8006c4e0 la mitad alta del identificador elige la fuente y la baja el índice.
Fuente 0 usa el índice compacto de 0x80246eb0 para localizar un Mii oficial. Fuente 1 usa los
predeterminados y 2/3 usan las bases intermedias de 0x80246f90 con paso 0x20. La consulta termina
en RFLGetAdditionalInfo (0x800a4350). Para fuentes 0 y 1, 0x8000e9a0 busca o crea un registro
en el guardado por sus ocho bytes de identidad. Hay 106 registros de 0x198 desde +0x4038, cada
uno con un byte de uso y luego la clave. Mantener la identidad entre partidas y cargar la base
RFL antes de 0x8006b990 (anexo B §5).

[Leído] Configurar `system.language=es` o `WP_LANGUAGE=es` antes del arranque
(`engine/src/ios/nand.cpp`). Si se usa el perfil de red de la recompilación, fijar también
`WP_NET_LANGUAGE=es`. `engine/src/net/online_profile.cpp` sustituye el idioma y prescinde
del guardado y los Mii locales. Verificar la NAND efectiva de ese perfil antes de usarlo en sala.
`SCGetLanguage` (0x80170570) lee el byte IPL.LNG = 4. En 0x800476a0 y 0x80047780 el selector
en 0x802f5588 parte en 11 y se resuelve una vez. Para español con VI NTSC (0) queda en 3,
con los otros formatos en 6. HOME toma la misma opción de SC en 0x8003db00.

### 8.1 Comprobar la base de Mii de la cuenta

**Cuándo cargarla.** [Leído en la recompilación de una pila] Con reloj
determinista, `online::configured()` comprueba si existe la variable
`WP_DETERMINISM_PROFILE`. Asignarle la cadena `0` también activa el perfil.
Sin red nativa, al pasar `/nand/nand` a `wp_iniciar`, `app/main.cpp::prepare`
llama a `net/online_profile.cpp::prepare`. Este último crea una sesión limpia
y monta **`/nand/online/check/nand`**. Con otras opciones de red la raíz puede
cambiar. Estas rutas pertenecen al sistema de archivos virtual del trabajador.

En la interfaz web, pasar a `crearIsla` un objeto `archivos` que asigne a
cada ruta relativa su `Uint8Array`.
`trabajador.js` hace las copias al iniciar y toma la firma del guardado
después de copiarlas. Así, importar una partida no genera por sí solo
un aviso de guardado nuevo.

1. Esperar a que `wp_iniciar` devuelva éxito. Copiar en la raíz efectiva
   `shared2/menu/FaceLib/RFL_DB.dat` y, si existe, el guardado de la cuenta
   (anexo B §3). Usar la misma raíz al comprobar la escritura posterior.
2. Terminar ambas copias antes del primer `wp_cuadro`. En `core/threads.cpp`,
   `init_threads` prepara la CPU y `run_frame` entra en el programa por primera
   vez. En `ios/nand.cpp`, la apertura consulta la ruta bajo la raíz montada.
3. En el menú, comprobar `u32be(0x802f5e9c)`. Es la cantidad de Mii oficiales
   admitidos, que devuelve también `0x8006c480(0)`. Para cada índice compacto
   `i` menor que esa cuenta, `u16be(0x80246eb0 + 2*i)` es la posición original
   en la base. Un archivo transferido al trabajador todavía puede fallar al
   abrirse o al validarse.

**Dos perfiles temporales.** [Node, `u2-wasm`, 1640 cuadros por perfil]
Tras `wp_iniciar` y antes del primer cuadro, se instaló la misma base con
dos Mii sintéticos en dos ubicaciones distintas. Ambos compartían los
cuatro bytes del ID de creación y diferían en el sistema de origen.

- En la raíz entregada como argumento, el juego no leyó la base. La cuenta
  quedó en cero y se activó el bit 0 de `R+0x1b28`.
- En la raíz efectiva del perfil se observó la primera lectura en el cuadro
  30 y se cotejaron los 0x1f1e0 bytes de la cabecera. El cursor de la CRC
  avanzó 24 veces a partir del cuadro 32 y llegó a 0x1e000. La cuenta
  alcanzó dos en el 59. Al terminar, ambos bits estaban a cero y los índices
  eran 0 y 1. Esta segunda instancia también recibió la partida del primer
  perfil sin su banner (anexo B §3.2).

La sonda cotejó los bytes leídos dentro de `wp_cuadro` y tomó las muestras
de memoria después de cada cuadro. Son medidas de este arranque. Para
saber si el juego ya aceptó la base, comprobar la cuenta y los índices.

**Si la lista queda vacía.** [DOL] `0x8006bce8` pone la cuenta a cero.
El bucle de `0x8006be30…0x8006be60` consulta los 100 registros mediante
`0x800a3060 → 0x800a29e0`. Con `R = ptr(0x802f5f00)` válido, comprobar en
solo lectura `u8(R+0x1b28) & 3`. Cualquier bit activo impide aceptar todos
los registros (`0x8009ab70` y `0x8009ab90`). Con ambos a cero, el juego
consulta la base de `ptr(R+0x10)`, descarta identidades de ocho bytes a
cero y aplica las validaciones de `0x800a3ae0` y `0x800a3f50`.

**Distinguir apertura, lectura y verificación.** [DOL, con R válido]

- Si la apertura devuelve −12, `0x800a28a4…0x800a28b4` activa el bit 0
  de `R+0x1b28` y deja a cero `u32be(R+0x1b2c)`. Ese cero también aparece
  tras una verificación correcta.
- Tras leer `0x1f1e0` bytes, `0x800a271c…0x800a274c` prepara la CRC.
  Comprobar el tamaño en `R+0x74` y la función de cierre `0x800a2660`
  en `R+0xb8`. En cada tramo incompleto, `0x800a33a4…0x800a33ac` guarda
  el cursor en `R+0x78`, los bytes procesados en `R+0x7c` y la CRC
  parcial de 16 bits en `R+0x80`.
- **El contador puede quedar en `0x1e000` al terminar.** Hay 24 tramos
  de `0x1400` y uno de `0x11e0`. El último entrega el resultado directamente
  a la función de cierre (`0x800a34cc…0x800a34e8`). Si la CRC falla,
  `0x800a2688…0x800a2698` escribe 3 en `R+0x1b2c` y activa el bit 1
  de `R+0x1b28`. Otros errores de lectura también pueden activar ese bit.
  Para confirmar la aceptación de los Mii, comprobar la cuenta y los
  índices en el menú.

[Unicorn, copia de la memoria de la ronda 2] Se ejecutó el bucle después
de la inicialización, simulando en memoria una base ya cargada. Con los
dos bits a cero admitió 0, 1, 2 y 4 Mii generados por `baseMiis` y conservó
el orden de los índices 0, 2 y 99 en una prueba con huecos. Con los valores
1, 2 y 3 descartó los cuatro Mii válidos. Esta prueba aísla la enumeración.
La apertura de la NAND y la comprobación de la CRC ocurren antes.

### 8.2 Cómo conserva el juego el historial de cada Mii

**Usar los ocho bytes de identidad del Mii** (registro RFL, de `+0x18` a
`+0x1f`). Dos Mii pueden compartir los cuatro primeros y distinguirse por
el sistema de origen. Asignar la clave según el orden de los asientos puede
intercambiar sus historiales al volver a jugar.

[DOL] La ficha `i` está en `0x80235da0 + i*0x198`, con `0 ≤ i < 106`.
El byte `+0` indica si está ocupada y `+1…+8` contiene la identidad.

- Al cargar la partida, `menu@0x803510b4` llama a `0x80009d60`. Para cada
  ficha ocupada busca la identidad entre los Mii oficiales
  (`0x80009dd0…0x80009e78`) y luego entre los seis predeterminados
  (`0x80009efc…0x80009fa4`). Si falta el Mii, conserva la ficha.
  Si encuentra un Mii oficial, la llamada en `0x80009ff0` a `0x80007230`
  actualiza solo el nombre en `+0x0a…+0x1f` (11 unidades UTF-16BE,
  incluido el terminador).
- Al solicitar la ficha, `0x8000e9a0` compara la clave entera
  (`0x8000ea24…0x8000eacc`) antes de buscar espacio libre. Si no hay
  coincidencia, inicializa el primer hueco. Con todas las fichas ocupadas
  devuelve un puntero nulo en `0x8000eb94` y conserva los datos.

[Unicorn, RFL ya inicializado] Con tres pares de Mii sintéticos, incluido
un par que solo difería en el identificador de sistema, se ensayó invertir
el orden, dejar solo al segundo Mii y cambiarle el nombre. En los nueve
casos el segundo recuperó su ficha. Los dos primeros ensayos de cada par
dejaron las 106 fichas idénticas y el tercero solo cambió el nombre.
Se comprobó además cada byte de la clave por separado, tres coincidencias
tras huecos, la última plaza libre y la tabla llena. Estas pruebas cubren
la búsqueda y la actualización en memoria. La carga desde la NAND se
comprueba aparte (§8.1).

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
| Save_VerifyChecksum | 0x8000e880 | `BOOL (const u32* save)` | Leído | suma u32 de las palabras [0, 0x418E) == palabra 0x418F (desplazamiento 0x1063C) |

Datos: **ruta = `<home>/wiiparty.bin` y `<home>/banner.bin`**, home = `/title/00010000/53555045/data` (ES_GetDataDir del
título 00010000-'SUPE'). wiiparty.bin ocupa 0x14000 bytes (5 bloques de 16 KB); los primeros 0x10640 son la estructura
global en 0x80231d68 (u16 de versión al inicio, suma en +0x1063C). La carga ignora el resto. banner.bin ocupa 0xF0A0 bytes
('WIBN', 8 íconos). Se lee **solo en el menú al arrancar** (0x80351000) y se escribe desde un hilo de guardado
en `menu` y en `mr001` (tablero de Isla). Usa la API no privada (rutas relativas → home).

**Restauración de una cuenta sin `banner.bin`.** [Leído en `menu`] Tras
validar `wiiparty.bin`, 0x8035107c copia 0x10640 bytes a la estructura global.
Si el banner falta o su contenido difiere, 0x8035114c marca la reparación
pendiente y 0x803511c0 llama a `Save_WriteBanner`. Solo el éxito de esa
escritura limpia la marca en 0x803511d4 y permite continuar por 0x803111a8.

[Node, `u2-wasm`] Se copió únicamente `wiiparty.bin` de la primera ejecución
de §3.3 a la carpeta de datos de un segundo perfil. La lectura empezó
en el cuadro 307. Dos lecturas cubrieron los 0x14000 bytes del archivo.
En el 308 coincidieron los 0x10640 bytes de la estructura en memoria.
El banner alcanzó 0xf0a0 bytes en el 319. Al terminar el cuadro 1640 la
partida seguía idéntica al archivo importado. No se observaron cambios
de inodo, tamaño ni fecha de modificación del guardado entre cuadros.

Si la reparación falla, `Save_LoadAtBoot` devuelve cero aunque ya haya
cargado una partida válida en memoria. La comprobación de 0x80351738 lleva
al diálogo de error en 0x80310fb8. Al terminar el diálogo, 0x80311034 llama
a `Save_DeleteAll`, que intenta borrar también el guardado si puede abrirlo.
Mantener la NAND temporal escribible y proteger la revisión de la cuenta
frente a una partida reiniciada por este error.

[Unicorn, 9 recorridos] La prueba parte de una partida válida ya copiada.
Si el banner coincide, el menú continúa sin reescribirlo. Para un banner
diferente o ilegible se probaron los cuatro cruces entre el resultado de
la reapertura y el de la escritura. Si la reapertura tiene éxito, el menú
intenta borrar el banner anterior en `0x803511a8`. Con ambos resultados
de reapertura, lo que decide el retorno es el éxito de la escritura.
Se comprobaron también la marca de reparación y la rama elegida por el menú.

**Qué pasa tras el diálogo.** [Unicorn, 7 casos con NAND simulada] Desde
`0x80311034`, si falla la apertura de la partida, la rutina termina sin
intentar borrar ninguno de los dos archivos. Si la abre, intenta borrar
primero el banner cuando puede abrirlo y después la partida en `0x80350fc4`,
incluso si falló la apertura o el borrado del banner. En este recorrido
el resultado de la rutina depende del último borrado. La prueba intercepta
las llamadas a la NAND y comprueba sus argumentos y el retorno al menú.

#### 3.2.1 Retroceso durante la creación del guardado

[Reproducido en Node] En la versión del motor con el parche 7, la instantánea
de `engine/src/ios/nand.cpp` guarda los archivos abiertos, sus posiciones y el
siguiente identificador. Un archivo creado después del punto de retorno sigue
en el disco al restaurar ese punto. Esto cambia el resultado de una llamada de
IOS aunque coincidan la entrada repetida y la memoria previa de las dos pantallas.

Para reproducirlo, usar dos perfiles temporales independientes y el ensayo de
[ESTADO-WASM §2b](ESTADO-WASM.md) que admite `SIN_CPU` y `DIAG`. Definir
`WASM_JS` con el módulo para Node y `SESION` con la grabación local
`session1.wpin`. La prueba usa puntos de restauración cada cinco cuadros.

```sh
WP_DETERMINISTIC=1 WP_DETERMINISTIC_TURBO=1 \
PRELUDIO="$SESION" CUADROS_PRELUDIO=1200 CADA_HASH=5 \
SIN_CPU=1 ABANDONO=300 RETARDO=8 DIAG=364 \
node pipeline/isla/recomp/estado/red-real.mjs "$WASM_JS" 400 6 3
```

1. Al cuadro 309, la entrada de J2 queda fija sin transferir el asiento. En
   el primer paso por 362 ambas pantallas crean `/tmp/wiiparty.bin` en la NAND
   emulada y obtienen éxito. La segunda retrocede del inicio de 364 a 360.
   Queda en su perfil el archivo temporal vacío.
2. Al rehacer 362, `ISFS_CreateFile` devuelve −105 (ya existe) en esa pantalla.
   La primera diferencia de huellas se observa al final de 364. En esta corrida
   el bloque IOS de 0x935e0080 tenía respuesta 8, comando original 6 y operación
   9. El resultado en +4 era cero en una pantalla y −105 en la otra. La dirección
   puede cambiar al reutilizarse un bloque (anexo B §6).
3. Comparar los archivos antes y después de cada retroceso. En el control con
   creación correcta, al volver de 370 a 365 hay que recuperar el temporal
   vacío tras haber escrito 0x14000 bytes. Al exportar el cuadro 364 desde
   400 hay que deshacer también el traslado al archivo definitivo.

[Control aislado] En una copia del ensayo se guardaron los nombres y bytes de
los archivos del perfil de cada pantalla en cada punto desde el cuadro 300.
Antes de restaurar la memoria se retiraron los archivos nuevos y se repusieron
los que habían cambiado o desaparecido. Con las mismas 77 y 106 correcciones
por pantalla, las huellas comparables pasaron de **29/36 a 36/36**. Al repetir
con el relevo de J2 en 309 y el mando presente en reposo también coincidieron
36/36. El control solo cubre el intervalo medido. La versión que se distribuya
debe superar la prueba sin esa intervención y restaurar la NAND al importar
otro estado. Para logros y persistencia por cuenta, esperar el guardado definitivo
de un cuadro confirmado.

[Relevo con desconexión] En una copia del adaptador que entrega `null` al
canal de J2 desde 309, el guardado empezó antes. En 355 se creó el temporal,
en 356 se escribieron 0x14000 bytes y en 358 terminó el cierre. En 361 el
servicio de archivos trasladó el temporal al destino. Tras retroceder de 364
a 360, la segunda pantalla repitió el traslado y recibió −106 (origen ausente).
En 364 la petición en 0x935e00e0 indicaba respuesta 8, comando original 6 y
operación 8 (`ISFS_Rename`). En +4 quedó cero frente a −106. Al restaurar
también los archivos, esta variante pasó de 29/36 a 36/36 coincidencias.

**Comprobación entre perfiles.** El equipo de la VM repitió la prueba de dos
pantallas con el parche 8 integrado en Node. Con y sin relevo obtuvo 36/36.
Para comprobar además el traspaso a una pantalla nueva se usó la revisión
que serializa las rutas abiertas relativas a la raíz de la NAND. Conservar
la posición de lectura y resolver la ruta bajo la raíz del receptor al reabrir.

[Medido en Node, antes de incluir el núcleo DSP y los registros de E/S en la
restauración en frío] Dos instancias usaron carpetas temporales independientes.
La emisora ejecutó 1200 cuadros de entrada grabada y luego dos mandos simulados
con retardo de ocho cuadros. Se cuentan las llamadas posteriores al preámbulo
desde 1. Al importar en la segunda instancia en 366, el temporal de guardado
estaba abierto una vez en cada carpeta. En 380 ya se había cerrado y trasladado.
Los archivos de guardado coincidieron byte a byte en ambas pruebas. Sin embargo,
las dos mitades combinadas de `wp_huella` difirieron al importar en la pantalla
recién inicializada y en los 60 cuadros siguientes a la segunda importación.

[Prueba posterior del equipo de la VM] Con el núcleo DSP y tres bloques de
registros de E/S de 64 KiB, `red-real.mjs` obtuvo 59/59 comparaciones iguales
con `ENTRA=380` y 51/51 con `ENTRA=420`. El parámetro indica cuándo se suma
la pantalla. Se importa un estado confirmado anterior y se repiten las entradas
pendientes. El recuento incluye las demás pantallas y excluye el instante de
importación de la nueva.

**Control directo del instante de importación.** [Node, misma revisión con
núcleo DSP y registros] Se usaron dos receptoras independientes y dos carpetas
de NAND distintas de la emisora. Una recibió el estado al terminar el cuadro
366, con el temporal abierto en posición 0. La otra lo recibió en 380, con el
archivo ya cerrado. Se compararon ambas mitades de la huella en cada cuadro,
desde la importación hasta el 440 inclusive.

| Preparación de las receptoras | Importación en 366 | Importación en 380 |
|---|---|---|
| Sin cuadros previos | 72/75 iguales. Difieren 366…368 | 59/61 iguales. Difieren 380 y 381 |
| Mismos 1200 cuadros iniciales que la emisora | 75/75 iguales | 61/61 iguales |

En ambas pruebas coincidieron los 88 MiB completos de MEM1 y MEM2, los
192 KiB de registros, los nombres y contenidos de los archivos y las posiciones
de los descriptores abiertos. Estos controles se hicieron al importar y en
los cortes posteriores aplicables de 367, 368, 372, 380, 400 y 440.

[Diagnóstico] En esta versión, `state_hash()` solo depende de esos 88 MiB
y de `g_dsp_pages`. La memoria ya coincidía en el instante de importación.
`note_dsp_write` acumula marcas de 4 KiB que excluyen páginas de la huella
(§6.1). Restaurar el núcleo DSP deja fuera esas marcas locales. Para comparar
desde el primer cuadro, conservar también la máscara al exportar, importar y
rebobinar. El tiempo de convergencia observado en este recorrido no establece
una espera segura para otras escenas.

Para localizar una diferencia, obtener el mapa de los subsistemas en el mismo
punto restaurado en cada instancia. Las colas de tamaño variable desplazan los
campos. En 364 quedaron seis tramos distintos en el estado interno incluso
con la memoria de la Wii idéntica. En el ensayo sin relevo fueron nueve
campos de 64 bits y con desconexión fueron diez. La diferencia absoluta de
cada campo coincidió con el desfase entre los orígenes de reloj de las dos
instancias. Se localizaron en el DSP, Bluetooth y los mandos.

**Reconexión con las marcas del DSP restauradas.** [Node, prueba de la VM]
En una corrida de 460 cuadros con `ENTRA=380`, la tercera pantalla recibió
el estado del 359. Coincidieron las 279 huellas comparadas entre pantallas.
Al comparar los estados exportados de la primera y la tercera, el cuadro
360 resultó idéntico. En el 420 difirió un byte del estado interno.
Para identificar el campo, repetir con `DIAG=360,420 MAPA=1` y conservar
las líneas `estado:` de ambas pantallas. La longitud de la cola IPC puede
desplazar el inicio de la sección NAND.

**Generación local de la NAND.** [Parche 8, prueba aislada en C++]
Los primeros ocho bytes de esa sección guardan `g_generation`. Al restaurar
un punto, `g_last_generation` conserva el máximo alcanzado. La próxima
operación que llame a `changed()` asignará un número nuevo, incluso al
repetir una operación con el mismo resultado.

Con las rutinas del motor y una carpeta temporal vacía, guardar un punto,
crear el archivo `temporal` y exportar la NAND produjo 38 bytes. Tras
restaurar el punto y repetir la creación, solo cambió el primer byte
(generación 2 a 3). Intentar borrar un archivo ausente también avanzó el
contador. Para distinguir este caso de un cambio de partida, comparar
las rutas, los contenidos y los descriptores abiertos de las dos pantallas.
El ensayo explica cómo puede aparecer una diferencia de un byte. La
atribución del cuadro 420 sigue pendiente.

**Límite de restauración de la NAND.** [Mismo ensayo aislado]
Los puntos locales guardan el número de generación. La copia de los
archivos se conserva aparte, en `g_contents`. Al capturar una generación
nueva, el parche 8 conserva las 64 de mayor número. Deshacer una creación
y repetirla puede ocupar otra entrada aunque se vuelva al mismo cuadro.
Con un punto inicial y 63 creaciones deshechas todavía se pudo volver a
ese punto. Al capturar la siguiente generación se perdió su copia.

Al importar un estado completo, `import_all` descarta los puntos anteriores
de la receptora. Su caché de archivos sigue ocupada. Para probar el efecto,
importar una NAND de generación 1, marcar el primer punto, crear un archivo,
marcar otro punto y restaurar el primero. Se varió el número de generaciones
posteriores a la 1 que ya tenía la receptora antes de importar.

| Generaciones posteriores en la receptora | Parche 8 | Control con caché vaciada al importar |
|---|---|---|
| 0, 1, 10, 61, 62 | 5 de 5 restauraciones | 5 de 5 |
| 63, 64, 80 | 0 de 3 restauraciones | 3 de 3 |

El control vació `g_contents` solo al cargar un estado completo, justo
antes de insertar los archivos recibidos. El límite local tras 64 cambios
se mantuvo. Los ensayos usaron archivos sintéticos. Falta medir cuántas
generaciones siguen en uso durante una partida con reconexión.

---

#### 3.3 Verificación del archivo de una cuenta

[Leído] `0x80011970` inicializa 0x10640 bytes y en 0x800119e4 escribe la versión **u16 BE 0x1640**.
En el contenedor de 0x14000 bytes, sumar las palabras u32 big-endian de **[0, 0x10638)** módulo
2³². Se procesan 699 grupos de 24 palabras y seis palabras finales, en total 0x418e.
**Se omite la palabra en +0x10638**. El escritor 0x8000e760 con segundo argumento distinto de
cero guarda la suma en +0x1063c. El lector 0x8000e880 compara allí (0x8000e988).
El banner y el CRC de §5.1 son independientes. Validar el archivo definitivo después de cerrar
o mover el temporal. La suma detecta errores accidentales y no acredita al ganador.

**Partidas de Isla.** [DOL, menú y tablero] El contador de Isla es un
entero de 16 bits en orden big-endian en `+0x10520` (`0x80242288` en
memoria). El cierre normal llama a `0x80007f20(-1)` desde
`mr001@0x803b8138`. El −1 elige el modo actual, que en Isla es 0.
La cuenta aumenta una vez y se detiene en 999. El menú en
`menu@0x802ff190` consulta `0x80007ff0(0)`. Se comprobaron siete
lecturas, incluido el paso de 255 a 256.

Con las máscaras `0x10`, `0x20` o `0x400` de `0x802f5d4c`, la escena
toma otra salida antes del incremento. En cambio, `0x04` por sí sola
permite incrementar la cuenta en memoria y omite la solicitud de
guardado posterior. Por eso el valor en RAM no acredita la persistencia.
Una partida de cuatro CPU también sumó una unidad sin otorgar logros.

[Unicorn, §6.2] Al comparar el escritor iniciado desde la gráfica en 22
con el iniciado tras el cierre en 26, en los doce pares solo cambiaron
el contador (de 0 a 1) y la suma. Se cruzaron tres órdenes de ejecución
del hilo, dos longitudes de escritura y dos condiciones de espacio para
el banner. Con NAND simulada y SQLite en memoria, el servidor aceptó los
dos archivos completos del caso de dos sondeos y rechazó ambos cortos.
Para repetir la comprobación del incremento usar `--grafica` y para
los límites del contador, `--premios` de `probar_relevo.py`.

**Listas copiadas antes de la suma.** [DOL y REL] En la carga,
`menu@0x803510a0` llama a `0x800121f0(0)`. Al guardar, `mr001@0x8035f1b0`
llama a `0x800121f0(1)` antes de actualizar la suma en `0x8035f1c0`.
Las dos colecciones ocupan intervalos contiguos en la estructura.

| Acceso al descriptor de 12 bytes | Base en memoria | Listas | Intervalo en la partida, fin excluido |
|---|---|---:|---|
| `0x8000a930(i)` | `0x80231c24` | 11 | `[+0xedf8, +0xf848)` |
| `0x8000be70(i)` | `0x80231cb4` | 13 | `[+0xf848, +0x10478)` |

Cada descriptor contiene puntero, cantidad y capacidad. Cada lista ocupa
0xf0 bytes en el archivo, diez entradas de 0x18 bytes. Al guardar se copia
el byte inicial y las cinco palabras de +4 a +0x17. Quedan intactos los
bytes +1 a +3 y las entradas que exceden la cantidad actual. Al cargar
se reconstruyen diez entradas por lista. En dos capturas de resultados,
con cantidades de ensayo 10, 3 y 0 en todas las listas, se comprobaron los
0x10640 bytes completos. Se copiaron 240, 72 y 0 entradas respectivamente.
La lectura posterior recuperó los 240 registros en ambas capturas.

`0x80007820(id)` busca la fila del minijuego y usa su campo +0x0c como
índice de la segunda colección. Si el índice es −1 o la palabra +0x14
es cero, devuelve cero. En los demás casos devuelve la palabra +4 de la
primera entrada si su byte inicial está activo, o cero si está inactivo.
Se probaron las 88 filas con la marca activa e inactiva en ambas capturas.
De las 13 filas con lista habilitada, cuatro pertenecen al catálogo de
Isla, tres de cuatro jugadores y una de duelo. El registro de participación
en un minijuego se consulta por separado (§3.4).

**Lectura parcial.** [Unicorn, 20 casos con la rutina de suma del DOL]
`menu@0x80351c1c` comprueba el signo del resultado de `NANDRead`. Acepta
también cero y el resultado de `NANDClose` no modifica esa decisión.
Después se comprueban versión y suma en `0x80351058` y `0x80351064`.
Con el búfer inicialmente a cero y una suma sintética terminada en 1,
las lecturas de 0, 1, 2 y 0x1063f bytes llegaron al diálogo de error.
Las de 0x10640, 0x13fff y 0x14000 llegaron a la copia de la estructura
completa. Entre los errores de lectura simulados, −5 y −15 llevaron al
diálogo y −12 pasó a `0x80311038` sin mostrarlo. Se repitió cada caso
con cierre correcto y fallido. La prueba con el validador de la cuenta
aceptó únicamente el contenedor de 0x14000 bytes de esas siete longitudes.
Conservar esa comprobación de tamaño al importar y al guardar.

**Recarga del contador.** [Unicorn, dos capturas] Con `--resultados`,
`probar_openmess.py` entrega a `menu@0x80351000` las cuatro salidas del
escritor en cada captura. Simula la lectura correcta y rellena con ceros
el final del búfer cuando faltan bytes. Tanto la versión como los datos
que entran en la suma y la propia suma caben en los primeros 0x10640
bytes. Por eso el menú aceptó incluso las dos salidas cortas de cada
captura. Se comprobó la copia de los 0x10640 bytes y la consulta de la
cuenta de partidas en `0x802ff190`. Al invertir un bit del contador sin
actualizar la suma, el menú rechazó las ocho copias alteradas y conservó
intacto el bloque anterior.

[Seis cuentas locales, SQLite en memoria] Cada cuenta partía de una
revisión válida con el contador a cero. Se probó el archivo generado
tras cerrar la gráfica de cuatro CPU (§6.2) y se devolvió al menú el
archivo recuperado de cada cuenta. Las dos escrituras completas dieron
una partida, incluso cuando faltó espacio para el banner. En las dos
escrituras cortas (422), la omisión del envío y el envío con revisión
desactualizada (409), el menú volvió a leer cero. Se usaron los
manejadores del servidor con la NAND simulada.

**Primer guardado.** [Leído] Cuando falta el archivo, `menu@0x80351200` crea
primero el destino y después intenta escribir el temporal. Pueden existir dos
archivos vacíos durante el arranque. En la ruta habitual, el cierre del temporal
precede a `NANDMove`. Si la vía temporal falla, el juego intenta escribir directamente
en el destino. Estos son los puntos de llamada dentro de cada REL.

| Operación | Menú | Tablero | Salida por pausa (`openmess`) | Instrucciones (`inst`) |
|---|---|---|---|---|
| Abrir para escribir | 0x80351cb0 | 0x8035fb60 | 0x80308280 | 0x8031cb90 |
| Escribir | 0x80351ccc | 0x8035fb7c | 0x8030829c | 0x8031cbac |
| Cerrar tras escribir | 0x80351cec | 0x8035fb9c | 0x803082bc | 0x8031cbcc |
| Mover la partida al directorio del título | 0x80351458 | 0x8035f3e8 | 0x80307b08 | 0x8031c418 |

En los cuatro REL, `Save_WriteFile` considera satisfactoria una devolución no negativa
de `NANDWrite`. El resultado del cierre no interviene en esa decisión. Para guardar
por cuenta, verificar los bytes definitivos tras el movimiento o tras el cierre de
una escritura directa. Si la validación falla, conservar la última revisión válida
y omitir la evaluación de logros. La mera creación del destino no confirma el guardado.

[Node, sistema de archivos simulado] En `crearIsla` y `trabajador.js`,
importar la partida y escribir el temporal dejaron `alGuardar` en silencio.
Al sustituir el destino dos veces, incluso con igual fecha y tamaño,
cada cambio de inodo produjo un aviso. Si el destino vacío quedó visible
durante un cuadro antes del movimiento, también hubo un aviso de cero
bytes.

**Contraste del guardado web con el nativo.** En Juego libre, los registros
de WebKit de `mg423`, `mg424`, `mg428`, `mg430`, `mg431` y `mg432` mostraron
el regreso a `inst` y la apertura del temporal. Los seis resúmenes informaron
743 coincidencias con la referencia de pila única. Solo conservan el
recuento. En un ensayo sintético, `e2e-isla-verif.mjs` informó 123/123
al sustituir la última muestra por una copia de la primera. Para verificar
la cobertura de un tramo, exigir la misma cantidad de muestras y comparar
cada par de cuadro y huella en el orden de la referencia.

Los registros tampoco contienen los bytes del destino. Para comprobarlos,
esperar a que termine el cuadro en curso y comprobar que el último aviso de
`alGuardar` llegó después de iniciar el minijuego. Comparar sus 81 920 bytes
con el archivo definitivo del nativo para el mismo guion. Si solo se observó
el guardado inicial, falta el aviso de resultados. Para comprobar además la
cuenta, esperar la cola de envíos y volver a leer la revisión guardada.

[Node, trabajador del sitio con motor y NAND simulados] Los 27 archivos
nativos de §3.4 llegaron intactos a `alGuardar`. El cotejo por tamaño
y SHA-256 detectó una copia vacía, otra corta y 27 cambios de un bit
en el último byte, fuera del intervalo cubierto por la suma del juego.

[Node, motor WebAssembly y NAND temporal] En el perfil sin partida,
el destino apareció vacío en el cuadro 307. El primer archivo válido de
0x14000 bytes apareció en el 323 y el banner en el 336. En el 1581 se
registró otra escritura válida. Ninguna tenía desbloqueos. Los cuadros
corresponden a esta ejecución de `session1.wpin` con 1200 cuadros de la
grabación y 440 de entrada de prueba. Falta comprobar los tiempos del
juego en el navegador.

[Node, seis casos con trabajador, motor simulado, cola de `play.js` y
rutas con SQLite en memoria] Se ensayó un archivo de 0, 0x10640 o 0x13fff
bytes en el cuadro 307 y uno válido en el 323, con y sin revisión previa.
El archivo vacío provocó un 400 por la cadena vacía en base64 y un aviso
en la interfaz. Los dos archivos parciales recibieron 422 sin ese aviso.
Los rechazos dejaron intactas la revisión y la marca previa y no ejecutaron
el callback de logros. El siguiente guardado válido se aceptó en los seis
casos. Si este último contenía una partida nueva sin la marca previa,
la marca se perdió. Una suma correcta no garantiza continuidad del progreso.
Filtrar el archivo vacío antes de enviarlo evita el aviso del primer cuadro.

**Dos pantallas con la misma cuenta.** La revisión usada para guardar debe
corresponder a la partida que se cargó en el juego. Para probarlo, abrir la
revisión 1 en A y B, guardar desde A y esperar que B reciba un conflicto
HTTP 409 al guardar. Repetir con otro guardado de B ya en cola y con uno
posterior al conflicto. En ambos casos debe persistir la revisión 2 de A.

[Node, rutas de guardado y SQLite en memoria] En la versión probada,
tras el 409 la pantalla B leyó la revisión 2 sin cargarla en el juego.
Así pudo sobrescribir el progreso de A como revisión 3 en ambos ensayos.
Para conservar la partida de A, suspender también los envíos pendientes
de B hasta que la partida del servidor se cargue de nuevo.

**Salir y volver a entrar en el mismo dispositivo.** [Node, dos instancias
sucesivas del bloque de guardado de `play.js`, rutas reales y SQLite en
memoria] Se retuvo el último envío de A con una marca de minijuego sintética.
Al iniciar B antes de liberar ese envío, B cargó la revisión 1. A completó
la revisión 2. El primer envío de B recibió 409 y el segundo borró la marca
al escribir la revisión 3. Al esperar la cola `guardando` de A antes de
leer la partida en B, se cargó la revisión 2 y ambos envíos posteriores
conservaron la marca sin conflictos. Se controló el orden de las llamadas.
Falta medir este cruce al navegar en el sitio.

[Observado] Seis archivos locales de la recompilación pasaron tamaño, versión y suma. Incluir la
palabra omitida hizo fallar los seis. Los cuatro indicadores de premios descritos abajo partían
a cero. El guardado debe crearlo el juego con sus valores iniciales.

[Contraste con Dolphin] El archivo del perfil de la prueba de §6.2 era anterior
a la partida. Pasó las tres comprobaciones y tenía cero minijuegos registrados.
La estructura de trabajo en memoria tenía ocho registros durante mg401 y nueve
en ambas capturas de resultados. En las tres, la suma almacenada en memoria
difería de la calculada. La captura de resultados no acredita una escritura
persistente ni permite concluir que el archivo esté dañado.

**Fin de la escritura en el tablero.** [Leído en `mr001`] Con la marca 0x04
activa en 0x802f5d4c, la rama de 0x803b84b8 omite la petición. En caso contrario
0x803b84c0 llama a `0x8035f5c0(1)`. El hilo 0x8035f150 pone a uno el byte
0x802f5e8a, llama a `Save_Write` y en 0x8035f16c escribe su resultado en
`u8(BSS+0x4580)`. Solo después limpia el byte de actividad en 0x8035f174.
Usar la BSS de la instancia activa de `mr001` según §5.1.

El retorno cero de la petición puede indicar que el hilo sigue trabajando.
El bucle en 0x803b8504 espera mientras está ocupado y continúa por 0x803b8510
tanto si la escritura terminó bien como si falló. Un byte de actividad a cero
aislado tampoco demuestra que el hilo haya arrancado. Para el diagnóstico,
observar la petición y la escritura del resultado en la misma instancia.
El resultado incluye el tratamiento del banner, que ocurre después de escribir
la partida. Para los logros, validar siempre el archivo definitivo de la cuenta.

**Distinguir las dos esperas.** [Leído en `mr001`] Tras crear el hilo en
`0x8035f61c` y reanudarlo en `0x8035f624`, la petición consulta la actividad
en `0x8035f630`. El lector del DOL `0x8006b760` devuelve el valor actual
del byte. Mientras lea cero, vuelve a `VIWaitForRetrace` en `0x8035f62c`.
En esta primera espera todavía no consulta el resultado de la escritura.

Una vez que ve el byte activo, la petición del tablero vuelve a leerlo en
`0x8035f664`. Si el hilo terminó, devuelve el resultado de BSS+0x4580.
Si sigue activo, devuelve cero. Con ese cero, el tablero comprueba la
actividad en `0x803b8504` y cede el cuadro en `0x803b8500` mientras lee
uno. Para diagnosticar una espera, registrar la dirección de la consulta
y las escrituras del byte en la misma instancia del módulo.

En ambas capturas de resultados, la lista activa de `OSThread` contenía
cinco hilos. El principal (prioridad efectiva y base 16) dormía en la
cola de retrazado de `0x802f62e0`, con retorno a `0x8003f600` en
`Gfx_EndFrame`. El escritor se crea después, con prioridad 30.
Las prioridades 0x8000 y 0x8001 de las corrutinas de escena y tablero
pertenecen al planificador de tareas del juego. Para interpretar el orden
de ejecución de los hilos del sistema, consultar el anexo A.

**El resultado de la escritura y la revisión de la cuenta.** [Unicorn y Node]
En dos capturas de resultados se retomó el tablero en `0x803b84ac` y se
ejecutó la entrada del hilo `0x8035f150` con otra pila sobre la misma
copia de MEM1, con el destino existente y sin banner. Se simularon la
planificación, las esperas, el almacenamiento, la asignación de búferes,
el contenido del banner y la operación de caché. El DOL y el REL ejecutaron
la preparación del guardado, la suma, la copia y las decisiones de escritura
y traslado.
Cada captura dio los mismos cuatro resultados.

| Bytes escritos en el temporal de la partida | Espacio para el banner | Resultado en BSS+0x4580 | Ruta de la cuenta |
|---:|---|---:|---|
| 0x14000 | Insuficiente | 0 | Aceptado |
| 0x14000 | Suficiente | 1 | Aceptado |
| 0x10640 | Insuficiente | 0 | Rechazado, 422 |
| 0x10640 | Suficiente | 1 | Rechazado, 422 |

En las dos escrituras cortas se simuló que `NANDWrite` devolvía la
cantidad escrita. El juego movió el temporal en los cuatro casos. Al
faltar espacio para crear el banner, `0x8035f794` devolvió cero después
del traslado. En el contraste local con las rutas de la cuenta y SQLite
en memoria, se recuperaron los dos archivos completos byte por byte,
con nueve minijuegos registrados y sin nuevos desbloqueos. Los rechazos
conservaron la segunda revisión. Falta observar la petición del hilo y
el guardado durante una partida continua.

En una segunda pasada por cada captura, un motor simulado entregó al
trabajador del sitio primero un archivo vacío y luego los cuatro archivos
anteriores. La cola de `shell/play.js` recibió 400, 200, 200, 422 y 422.
Solo el 400 produjo un aviso al jugador. Los 422 dejaron una advertencia
en consola y se conservó íntegra la revisión 2.

**Prueba de orden de ejecución.** Se repitieron los cuatro casos con tres
momentos de finalización del hilo en cada captura. Los archivos y el
resultado de `Save_Write` coincidieron para los tres órdenes.

- Si terminó entre las dos consultas de la petición, esta devolvió el
  resultado de la escritura. Si terminó después de la segunda, el tablero
  cedió el cuadro y luego comprobó el fin. Los 16 casos llegaron a
  `0x803b8510`.
- En los ocho casos restantes se hizo que toda la escritura ocurriera
  entre dos lecturas de la primera espera. Aunque el archivo ya se había
  movido, ambas lecturas dieron cero. Se observaron cuatro vueltas más
  por `VIWaitForRetrace` sin alcanzar la segunda consulta. Es un orden
  impuesto por la prueba. Falta comprobar si se produce en Dolphin o
  en el motor WebAssembly.

**Duración mínima en la ruta normal del motor.** [Lectura de código]
El DOL envía peticiones síncronas para crear y renombrar el archivo
(`0x801788c8` y `0x80178578`, operaciones 9 y 8), escribirlo y cerrarlo.
`IOS_Ioctl`, `IOS_Write` e `IOS_Close` pasan cero en r4 a `0x80175af0`.
En `0x80175d00` el hilo duerme en la cola de la petición hasta la respuesta.

En las versiones con fibras y con una sola pila, `engine/src/ios/ios.cpp`
asigna 3 170 000 ticks a cada actualización del superbloque y 300 000
a cada bloque escrito de 0x4000 bytes. Escribir 0x14000 bytes en un
temporal nuevo ocupa cinco bloques y obliga a actualizar el superbloque
al cerrar. Crear, escribir,
cerrar y renombrar suman al menos `3 × 3170000 + 5 × 300000 + 4 × 2700`
ticks, incluido el coste fijo de esas cuatro peticiones. `ios/ipc.cpp`
programa cada respuesta en el reloj virtual.

Con 60 750 000 ticks/s y 16 683 µs por periodo NTSC
(`core/runtime.cpp` y `core/interrupts.cpp`), son **181,41 ms virtuales**,
más de diez periodos. La creación por sí sola supone 52,23 ms. Si el
solicitante consulta en cada retrazado, la escritura completa por esta
ruta no cabe entre dos consultas sucesivas. La cota excluye errores
tempranos y rutas alternativas. Queda por medir cuándo se reanuda el
solicitante en una partida continua.

Para repetir la parte PowerPC, usar una captura propia de MEM1 de 24 MiB
en el estado 22 del tablero con victoria confirmada y guardado habilitado.
Los archivos de prueba se mantienen en memoria.

```sh
python3 pipeline/isla/estudio/probar_openmess.py "$DIR_REL" --resultados "$MEM1"
```

#### 3.4 Desbloqueos que se pueden conseguir en Isla

Lectura estática de SUPE01. Cada desplazamiento corresponde a un byte de `wiiparty.bin` desde el inicio del archivo, con base `0x80231d68` en memoria. El inicializador `0x80011970` pone a cero la estructura antes de rellenar los valores iniciales. Hay cuatro desbloqueos alcanzables desde el tablero en las rutas examinadas.

- **Experto** se abre cuando gana un humano con la CPU en Avanzado (nivel efectivo 2). Si `+0x104a5` está a cero, pasa a 1 y `+0x10486` pasa a 1.
- **Maestro** se abre cuando gana un humano con la CPU en Experto (3). Si `+0x104a6` está a cero, pasa a 1 y `+0x10486` pasa a 2.
- **Equilibrio de regalos en Desafío** (MG503) se abre al quedar registrado el minijuego MG404. La comprobación lee `+0xeb82` y cambia `+0x10481` de 0 a 1. El aviso usa `mr_re160`.
- **Cazatramposos** se abre cuando están registrados los 41 minijuegos de cuatro jugadores. El byte `+0x104b8` pasa de 0 a 2. El menú en `menu@0x80325100` exige al menos 2. El aviso usa `mr_re150`.

**Umbral de Cazatramposos.** [Medido en PowerPC] En una copia de MEM1 con
`menu` activo, variar solo el byte de 0x80242220. Ejecutar desde 0x80325d74
hasta 0x80325d88 (disponible) o 0x80325db0 (bloqueado). Repetir desde
0x80336ab8 hasta 0x80336adc o 0x80336acc, respectivamente. Las dos ramas
coincidieron en los 256 valores. Interpretan el byte **con signo** y exigen
`readInt8(0x104b8) >= 2`. El 1 y los valores de 128 a 255 quedan bloqueados.
Son controles sintéticos. La ruta de Isla observada en el código escribe 2
directamente. Al comparar dos guardados, aplicar el mismo umbral a ambos.

**Victoria y dificultad.** En `mr001@0x802fe930` el primer puesto se marca con `0x8000dd10(i,1)`. Los cuatro bytes temporales en `0x802f5d48+i` se limpian con `0x8000dd30`. Al terminar, `mr001@0x803b7f80` llama a `0x80360c10 → 0x80360450`. Esta rutina exige que `0x8000e240(-1)` devuelva 0 (se cumple en Isla) y que algún asiento tenga tanto `Player_IsCpu(i) == 0` como marca de victoria distinta de cero (`0x8000dd20`). Consulta `0x800075f0`, que devuelve 0 cuando la cuenta de humanos en `0x8024238c` coincide con el total en `0x80231d74`. La cuenta se recalcula si vale cero. Una partida de cuatro humanos no habilita niveles.

El selector `menu@0x8032d6a0` ofrece 3, 4 o 5 niveles según `+0x10486` valga 0, 1 o 2. Los accesores de escritura y lectura son `0x8000db50/70` para el selector, `0x8000db90/b0` para Experto y `0x8000dbd0/f0` para Maestro. Al escoger uno de los dos niveles nuevos, `menu@0x8032d5f0` escribe 3 en su marca individual. Para los logros conviene detectar la primera transición de cero a un valor habilitado en un guardado válido y evitar repetir el premio al pasar de 1 a 3. Las marcas son globales al archivo. Para atribuir una victoria a una cuenta se necesita identificar al ganador durante la partida.

**Registro de minijuegos.** Al volver del minijuego, en la rama con `(*0x802f5d4c & 0x180) == 0`, `inst@0x802f8980 → 0x802fb500` toma el ID actual con `0x80007730`. La función `0x8000a370` busca la fila en `0x801dd0e0` y pone a 1 el byte `+0xeb58 + índice de fila`. La primera entrada desde el tablero lleva 0x100 y sigue 0x802f9af0. En la captura de práctica la marca todavía estaba a cero. No comprueba quién ganó. Esta marca tampoco habilita la participación en la ruleta. El sorteo aplica sus propios filtros.

**Alcance de las marcas.** El escritor y el lector recorren 88 filas
(`0x8000a374` y `0x8000a3c4`). El intervalo del guardado es
`[+0xeb58, +0xebb0)`, con último byte en `+0xebaf`. Cada fila tiene una
sola marca, aunque se juegue varias veces o desde modos distintos.
El filtro de [CATALOGO §2](CATALOGO.md) admite 57 filas repartidas por
ese intervalo. Siete de ellas quedan después de `+0xeb9f`. Para contar
solo los minijuegos del catálogo, usar el índice de fila de cada entrada
admitida. Las marcas por sí solas no identifican el modo de origen.

[API local, guardados sintéticos] En dos cuentas independientes se probaron
9, 10, 24 y 25 marcas. Una usó solo filas del catálogo y la otra solo filas
ajenas al tablero. En una versión de prueba con premios por 10 y 25
minijuegos, ambas recibieron 0, 1, 1 y 2 logros, respectivamente. Al
repetir los ocho casos en la versión con solo los cuatro desbloqueos
del juego, las marcas aisladas no otorgaron ningún logro.

[Nativo, Juego libre] Se contrastaron 39 ejecuciones terminadas con una
lectura del REL elegido y un módulo activo verificado. En 17 se registró
una nueva apertura del archivo temporal después del regreso a `inst`.
El guardado final contenía una sola marca y coincidía con la fila de la
selección en los 17 casos (8 duelos y 9 juegos de cuatro). Otras 21 trazas
acabaron antes del regreso. En `mg438` se registró el regreso, pero la
traza acabó antes de una nueva apertura del temporal. Esos 22 archivos
conservaban cero marcas. El campo de modo en `+0x04` valía `0x12` en los
17 archivos con marca y cero en los otros 22. Por tanto, el modo leído
del archivo puede ser anterior al de la partida en curso. Los 39 pasaron
las comprobaciones de tamaño, versión y suma del servidor y ninguno tenía
premios activos. Se excluyeron cuatro trazas sin confirmación del módulo activo.

[Nativo, segunda pasada] De 25 ejecuciones, 22 volvieron a `inst`,
abrieron el temporal y guardaron la marca correcta. Las 25 pasaron la
validación del servidor y ninguna activó premios. Quince repitieron una
selección de la primera pasada con un guion más largo. En 14 apareció
la marca que faltaba, incluida `mg427` con el guion de 40 127 cuadros.
En `mg437` el archivo quedó idéntico al anterior. La traza terminó
después del regreso y antes de abrir el temporal. Las trazas de `mg303`
y `mg304` incluidas en esta muestra acabaron antes de volver a `inst`.
La ausencia de marca por sí sola no permite decidir si terminó el
minijuego. Los guiones también cambiaron la entrada del jugador.

**Cómo leer la selección guardada.** Las 64 ejecuciones cubrieron 49 de
las 57 selecciones del catálogo. Hubo 39 archivos con marca, todos de
selecciones distintas. En cada uno, el modo fue
`0x12` y el ID en `+0x4024` coincidió con el REL solicitado y con la fila
marcada. El campo `+0x4028` guarda el **tipo solicitado** (§7). En los
28 juegos de cuatro valía 5, aunque el tipo base de la fila era 0.
En los ocho duelos valía 3 y en los tres de uno contra tres valía 2,
igual que en sus filas. Ambos campos son enteros de 32 bits en orden
big-endian. Para identificar la fila, usar el ID. En los 25 archivos
sin marca, el modo, el ID y el tipo seguían a cero. Estas mediciones
corresponden a Juego libre y no prueban una escritura al volver a Isla.

**Contraste entre motores nativos.** En la segunda pasada de Juego libre
se revisaron 27 ejecuciones de pila única para 25 selecciones, incluidas
dos duraciones de `mg437` y `mg443`. En cuentas locales independientes
se recuperaron los 27 archivos de 81 920 bytes sin cambios. El menú
aceptó los 27 bloques y rechazó las 27 copias con la suma desactualizada
en la prueba de §3.3. Hubo 23 archivos con una marca (19 de cuatro y
4 de uno contra tres). El contador de Isla quedó en cero en los 27,
sin desbloqueos.

Se emparejaron 23 ejecuciones con otras de la versión con fibras por
selección y último cuadro muestreado. En 20 pares ambos motores volvieron
a `inst`, abrieron el temporal y produjeron archivos idénticos con marca.
Los otros tres pares muestran por qué hay que comprobar también la escena.

- En `mg302` y `mg443` solo la versión con fibras había vuelto a `inst`
  y guardado la marca. La de pila única seguía en el minijuego.
- En la ejecución corta de `mg437` los archivos eran idénticos y sin
  marca. Solo la versión con fibras había vuelto a `inst`, todavía sin
  abrir el temporal. Al prolongar el guion de pila única de 7 000 a
  10 500 cuadros desde la orden de comenzar, `mg437` volvió y grabó.
  Con la misma ampliación, `mg443` seguía en el minijuego. En cada caso
  coincidieron todas las muestras comunes de las dos duraciones de pila
  única, 121 en `mg437` y 128 en `mg443`.

El cotejo entre motores mide la persistencia. Para comparar huellas con
WebAssembly se necesita la referencia de pila única del mismo árbol,
como indica [RECOMP](RECOMP.md).

**Qué archivo comprobar.** En las 39 ejecuciones con marca, el motor
nativo creó un respaldo después de volver a `inst` y **antes** de abrir
el temporal. Ese respaldo aún tenía cero marcas. La marca nueva estaba
en el archivo definitivo de la NAND. En la primera ejecución de `mg438`
el respaldo era anterior a la carga del minijuego y ambos archivos tenían
cero marcas. El cliente web desactiva estos respaldos con
`WP_SAVE_BACKUPS=0`.

[API local, SQLite en memoria] En 40 cuentas independientes se envió
primero el respaldo y luego el archivo definitivo de la misma ejecución.
Se recuperaron las 80 revisiones byte por byte, sin nuevos desbloqueos.
Los 40 intentos de volver a enviar el respaldo con la revisión 1
recibieron 409 y conservaron intacta la revisión 2.

**Guardado en instrucciones.** [Leído en `inst`] La llamada a
`0x8000a370` en `0x802fb5c0` registra la selección en memoria. El REL
tiene dos rutas de escritura. **El regreso normal al tablero de Isla
omite ambas**, aunque el minijuego ya figure en memoria.

- **Resultados.** `0x802ff024` llama a `0x803021b0`. El selector consulta
  el ID con `0x80007730` y el modo con `0x80007530`. En Juego libre
  (modo `0x12`) y con ID menor que 500 pasa por `0x80302338`. El modo
  `0x17` usa `0x80302fc4`. Ambos caminos llaman a `0x80301450`, que
  solicita guardar en `0x80301a64`. En modo cero, `0x80302468` salta
  a `0x803030a8` y evita esas dos llamadas.
- **Salir desde las instrucciones.** Al entrar, `0x802f8a44` guarda
  en el byte `+0x1c4` del objeto si estaba activo algún bit de `0x180`
  en `0x802f5d4c`. La escena conserva ese dato al limpiar las banderas.
  Al salir, `0x802f8dd8` comprueba `0x20` y `0x802f8dfc` lee el byte
  conservado. Solo cuando se cumplen ambas condiciones, `0x802f8e3c`
  llama a `0x802f8eb0`, que solicita guardar en `0x802f94c4`. Después
  `0x802f8e80` retira dos escenas si había orden de salir y una en
  caso contrario.

Ambas solicitudes comprueban antes la máscara `0x04` de `0x802f5d4c`
y omiten la escritura si está activa. De lo contrario llaman a
`0x8031c5f0(0)` y esperan tanto el inicio como el fin del hilo
`0x8031c180`. El hilo escribe el resultado en `0x8031c19c` antes de
quitar la marca de actividad en `0x8031c1a4`.

[Nativo, pila única] En el guion en español de 45 000 cuadros, las dos
aperturas del temporal precedieron al primer enlace de `mr001`. La
secuencia `mr001 → inst → mg413 → inst → mr001 → inst` transcurrió sin
otra apertura de `wiiparty.bin`. Al terminar en instrucciones, el archivo
de la NAND pasó la validación y aún tenía cero marcas. Esta comprobación
cubre el regreso al tablero. El guion no llegó a los resultados de Isla.

[Observado en Dolphin, cuatro CPU forzadas] Durante mg426 solo estaba registrado
mg406. Al volver al tablero ya figuraban los dos. El registro seguía igual al
entrar en las instrucciones de la tercera ronda y durante mg415. Al volver al
tablero por tercera vez ya figuraban los tres. El CRC del traspaso fue válido
en las once capturas y los cuatro indicadores de premio seguían a cero.
En la cuarta ronda, tres capturas durante mg439 mantenían las tres marcas y
tres capturas posteriores en el tablero ya incluían la cuarta. En la ronda 8
se pudo acotar el cambio. En tres capturas durante Helicópteros rivales había
siete marcas. Al regresar a `inst` ya figuraba la octava, correspondiente a
mg422. Continuó activa en dos capturas tras volver a `mr001`. Los cuatro
indicadores de premio siguieron a cero. Esta prueba observa el registro en
memoria antes de guardar.

En `mr001@0x803601b0`, llamado por `0x80360c00`, se comprueban los desafíos con `0x8000a3c0` y `0x8000c6c0`. Se usa `0x8000c6a0(2,1)` para MG503. Los otros tres desafíos dependen de minijuegos de dos contra dos, fuera de la selección de Isla. Para Cazatramposos, `0x800078d0(0)` recorre las 88 filas y exige una marca para cada fila de tipo 0. El estado se lee con `0x8000dc30(0x11)` y se escribe con `0x8000dc10(0x11,2)`. También hay comprobaciones en `inst@0x802f8eb0` y `inst@0x80301450`, esta última compara el ID actual para los desafíos. Los premios de `mr001@0x8035fcb0` exigen los modos 5, 6 o 22 y quedan fuera de Isla.

**Cuándo se guarda.** [Leído] En la salida normal, `mr001@0x803b7f80` evalúa los desbloqueos antes de solicitar el guardado en `0x8035f5c0(1)` si el bit `0x04` de `0x802f5d4c` está limpio. El traspaso a otra escena con 0x400 omite esa llamada. La pausa también tiene dos salidas que omiten el guardado de resultados del tablero. `0x80364db0` confirma la opción con `0x80364730` y activa el bit 0 junto con el de la acción.

| Acción en Isla | Confirmación | Bits activados | Camino en 0x803b7f80 |
|---|---|---|---|
| Reiniciar | `pause100` | 0x11 | Restaura la configuración y solicita la recarga de la escena con 0x800293c0 |
| Salir | `pause101` | 0x21 | Retira la escena con 0x80029330(1) y empuja `openmess` con 0x80029270 |

[Observado] En las tres ejecuciones de §6.1, la última apertura de `wiiparty.bin` con marca de tiempo precedió a la primera entrada al tablero. Las tres volvieron de mg446. Los guardados finales eran idénticos, con suma válida y las 88 marcas de minijuegos a cero. Para los logros, comparar guardados definitivos válidos. El regreso de un minijuego no demuestra persistencia.

**Salir desde la pausa del juego.** [Leído] El guardado corresponde a
la escena siguiente. En `mr001`, `0x80365484` activa la máscara `0x21`.
El despacho limpia `0x01` en `0x803b8034` y `0x500` en `0x803b80bc`.
Conserva el valor previo de `0x04`. En `0x803b80dc…0x803b80e8` retira el
tablero y solicita `openmess`.

**Origen de la máscara `0x04`.** [Leído] La palabra `0x802f5d4c` arranca
en cero. El bucle del DOL en `0x80004300…0x8000433c` limpia la región
descrita en `0x80006704`, que empieza en `0x802f5d40` y mide `0xbbc` bytes.
La escritura directa en `0x800121a0` activa el bit alto. En los 115 REL
se localizaron 2348 cargas y 1046 escrituras con reubicación directa
a esa palabra. Al seguir el registro escrito hasta la carga previa se
encontraron máscaras y operaciones AND y OR que nunca ponen `0x04` a uno
si estaba a cero. El análisis no cubre escrituras por puntero o copias
de bloques. La omisión del guardado se verificó con la bandera inyectada.
Queda por demostrar que ocurra en una partida normal.

**Secuencia en `openmess`.** Las direcciones siguientes pertenecen a ese REL.

1. La tarea `0x802f89f0` llama a `0x80309360`, `0x80309350` y
   `0x80309340`. Antes de guardar, revisa las condiciones de los premios.
   `0x80308ba0` comprueba la victoria humana y la dificultad.
   `0x80308900` comprueba los desafíos y la colección de minijuegos.
2. En `0x802f8a30` llama a `0x80307ce0(0)`. Si está activo el bit
   `0x04` de `0x802f5d4c`, devuelve 1 sin escribir. Si está limpio,
   crea el hilo `0x80307870` y espera tanto el inicio como el fin
   de la operación mediante `0x8006b760` y `VIWaitForRetrace`.
3. El hilo llama a `0x803078b0`. En `0x803078e0` actualiza la suma
   de la estructura global. Copia `0x10640` bytes desde `0x80231d68`
   y pide escribir `0x14000` bytes en el temporal. Si falla la vía
   temporal, vuelve a copiar la estructura e intenta escribir directamente
   en el destino (`0x80307b58…0x80307b68`).
4. En `0x802f8a34` la tarea descarta el resultado de la llamada. Espera
   los avisos pendientes y retira la escena en `0x802f8a68`. Que la escena
   termine tampoco demuestra que el guardado haya tenido éxito.

**Salir por HOME.** [Leído en el DOL] La opción 1 en `0x8003e5f8`
solicita volver al menú con `0x8006b730`. La opción 2 solicita reiniciar
con `0x8006b6f0`. El despachador `0x8006b7a0` llama a `0x8006b8a0`.
Tras la primera sincronización vertical, `0x8006b8d8…0x8006b8e4` espera
otra por cada lectura no nula de `u8(0x802f5e8a)`, el mismo byte que
actualiza el hilo de guardado. Luego cierra los subsistemas y llama a
`OSReturnToMenu` en `0x8006b960` o a `OSRestart` en `0x8006b94c`.
Esta ruta espera la escritura en curso sin solicitar otra.

**Pausa del sitio.** La referencia para salir del sitio es HOME.
Avisar de la posible pérdida del avance sin guardar y permitir que
termine cualquier escritura o envío en curso antes del cierre.
[Leído en la web] En la versión examinada,
`shell/play.js` detiene los cuadros al abrir la pausa. Su botón de salida
navega a la pantalla de Isla y `destroy()` cierra el trabajador. Así se
omite el paso por `openmess` y pueden perderse las marcas que solo estaban
en memoria. Falta medir en navegador la salida tras volver de un minijuego
y comparar la revisión de la cuenta al volver a entrar.

**Orden de cierre.** [Node, trabajador real con motor y NAND simulados,
SQLite en memoria] Se retuvo la respuesta de un cuadro después de leer
un guardado válido y antes de entregarlo a la página. El segundo punto
de espera fue la escritura de la cuenta. Se observó la marca de minijuego
en el servidor al cerrar y tras liberar los envíos pendientes.

| Espera antes del cierre | Envíos | Marca al cerrar | Marca al terminar los envíos |
|---|---:|---|---|
| Ninguna | 0 | Ausente | Ausente |
| Solo la cola de guardado | 0 | Ausente | Ausente |
| Solo el cuadro en curso | 1 | Ausente | Presente |
| Primero el cuadro y luego la cola actualizada | 1 | Presente | Presente |

`isla.cuadro()` llama a `alGuardar` al recibir la respuesta del
trabajador. Leer `guardando` antes de esa respuesta puede devolver la
promesa anterior, ya resuelta. Al salir, detener los cuadros nuevos,
esperar al que ya se pidió y recién entonces consultar la cola de envíos.
El ensayo controla el orden de entrega. No mide la frecuencia del cruce
en un navegador ni cubre una escritura que requiera más cuadros del juego.

**Confirmar Salir en WebKit.** [Linux, 844 × 390, sin sonido] Se ejecutaron
`renderIslaPlay`, el menú de pausa, su diálogo de confirmación y el trabajador
del sitio con un motor y una API de cuenta simulados. El archivo sintético
pasaba tamaño, versión y suma. Se retuvo el mensaje del trabajador después
de leer el archivo o se demoró la respuesta de la cuenta. En los tres
casos siguientes se confirmó la salida desde el mismo diálogo.

| Momento de la confirmación | Al navegar a Isla | Tras liberar la espera |
|---|---|---|
| El trabajador aún tiene el mensaje | Ningún envío | La marca no llegó |
| La página ya inició el envío | Una solicitud sin confirmar | La marca llegó |
| La cuenta ya confirmó el envío | Marca presente | Se mantuvo la marca |

En el cuarto caso se entregó primero un archivo vacío y se simuló la respuesta
400 de §3.3. La interfaz notificó un error una vez. El archivo válido posterior
llegó con su marca. Estos ensayos comprueban el orden del cierre en WebKit.
Se repitieron los cuatro casos en WebKit con un servidor HTTP local que
llamaba a los manejadores de `server/isla/guardado.js` sobre SQLite en
memoria. Cada caso comenzó sin partida. Con el mensaje retenido, la cuenta
siguió en revisión 0. Con la solicitud demorada, pasó de 0 al cerrar a 1
después. Con la escritura confirmada ya estaba en 1 al cerrar. El envío
vacío seguido del completo produjo respuestas 400 y 200, un solo aviso y
la revisión 1. En los tres casos con escritura, el archivo coincidió byte
por byte con el original sintético. Se mantuvo el motor simulado.
Queda medir con el juego real cuándo coincide una escritura con la salida.

[Unicorn, 161 controles] Se probaron 8 salidas del tablero, 16 combinaciones
de bandera, resultado y espera del hilo, 13 recorridos de escritura con
destino existente y 8 combinaciones de longitud y cierre por cada uno de
los tres REL de partida. Con `--inst` se añaden 16 entradas y salidas,
22 controles de solicitud, espera y resultado y 8 de escritura y cierre.
Con `--dol` se incluyen 6 casos de HOME con 0, 1 y 3 esperas adicionales,
20 de lectura en el menú, 9 de reparación del banner y 7 de borrado simulado
(§3.2 y §3.3).
Juntas, las dos opciones añaden además 12 decisiones de resultados con
los lectores del DOL, incluidos los ID de prueba 499 y 500.
Se simularon el sistema operativo, los avisos y la NAND. La prueba no abre
partidas de usuario. Usar Capstone y Unicorn 2.1.4 con el DOL y los REL propios.

```sh
python3 pipeline/isla/estudio/probar_openmess.py "$DIR_REL" --dol "$DOL" --inst
```

#### 3.5 Prueba aislada de los cuatro desbloqueos

Usar la misma instalación de Unicorn 2.1.4 que en §7.2 y un volcado propio de
MEM1 de 24 MiB con `mr001` activo, cuatro asientos y 60 Hz. Sirve una captura
anterior al sorteo. El comprobador trabaja sobre una copia en memoria.

```sh
python3 pipeline/isla/estudio/probar_relevo.py --premios "$MEM1"
```

[Medido sobre dos capturas] El comprobador prepara los asientos y las marcas
de victoria, ejecuta las decisiones PowerPC y se detiene antes de los avisos.
Prueba por separado las dos ramas de 0x803601b0. Quedan fuera la llegada a la
meta, la presentación de resultados, la escritura en NAND y los logros del sitio.

En las capturas de la ronda 2, los resultados de la ronda 9 y la ruleta de la
ronda 10, `--premios` también verificó la omisión por 0x04, la espera con el hilo
ocupado y la continuación tras los dos resultados posibles. Se ejecutaron por
tramos el hilo y su llamador, sustituyendo la llamada a `Save_Write` por 0 o 1.
En ambos casos el resultado se actualizó antes de que el hilo indicara el fin.

En la captura anterior al sorteo de la ronda 2 se ensayó también la decisión
de salida con un diálogo simulado y el código del módulo en memoria. Las ocho
combinaciones de control de J1, control de J2 y permiso de avance corroboraron
la selección automática. En otras 40 pruebas se cruzaron los estados 0, 3, 4 y 5,
los dos valores del bit de salida y las opciones de −1 a 3. Se verificaron la
espera, la retirada del puntero y la rama elegida. Antes de saltar el
destructor se comprobó su dirección en el registro CTR. El comprobador
verifica por separado los argumentos del reinicio y del retorno.
Queda observar la secuencia completa en Dolphin.

| Prueba por captura | Resultado |
|---|---|
| 200 cierres simulados, de uno a cuatro humanos, cinco niveles, cuatro ganadores posibles o ninguno, cuenta vacía o inicializada | 24 cambios de nivel, todos por victoria humana. Ninguna victoria de CPU ni cierre sin ganador concedió un nivel. |
| 12 victorias con el premio ya marcado como 1 o 3 | Se conservaron la marca y el selector. |
| 8 pares con cuatro humanos iniciales y relevo de J4 por CPU | Al contar antes del relevo no se concedió ningún nivel. Al contar después hubo seis premios indebidos, uno por cada combinación de J1 a J3 con dificultad 2 o 3. |
| 87 registros, desde ninguno hasta los 41 completos | MG404 bastó para MG503. Quitar cualquiera de los 41 impidió Cazatramposos. Con los 41 registrados, la rama cambió 0 a 2 y conservó 1, 2 y 3. El valor 1 fue un control artificial y el menú exige al menos 2. |
| Suma del DOL frente a una suma independiente y diez cambios de un bit | Coincidieron las sumas. El verificador aceptó los dos cambios en los extremos de la palabra omitida y rechazó los otros ocho, incluidos los cuatro indicadores de premio. |

---

#### 3.6 Del guardado de resultados a los logros de la cuenta

[Prueba por tramos, dos capturas de resultados] Se prepararon las victorias
y los registros en copias de MEM1. Las ramas PowerPC de §3.5 actualizaron
las banderas. En cada paso se ejecutó el escritor de `mr001` con el
planificador y la NAND simulados, como en §3.3. Se envió el archivo al
manejador de guardado y se llamó a `logros.revisar` con SQLite en memoria.
Se simuló la entrega de avisos. La prueba empieza con una cuenta ya
revisada y sin logros de Isla.

| Paso dirigido | Logros nuevos |
|---|---|
| Captura inicial con nueve registros | Ninguno |
| Victoria de J4, controlado por la CPU, en Avanzado | Ninguno |
| Victoria humana de J3 en Avanzado | Experto |
| Marcar Experto como usado y repetir la victoria humana en ese nivel | Maestro |
| Registrar MG404 | Equilibrio de regalos |
| Completar 40 de los 41 juegos de cuatro | Ninguno |
| Registrar el último de los 41 | Cazatramposos y platino |

Las dos capturas dieron la misma secuencia de cuatro avisos. El último
incluyó dos logros porque el sitio añade el platino al completar los cuatro
desbloqueos del juego. En cada paso se probó primero un archivo truncado
a `0x10640` bytes. Los 14 intentos recibieron 422 y conservaron la revisión
anterior. Los 14 archivos completos se recuperaron byte por byte.

Volver a guardar el último archivo y repetir la revisión no duplicó los
logros. En otra cuenta, recibir ese archivo antes de su primera revisión
generó un solo aviso de recuperación de cinco logros. Una tercera cuenta
sin guardado siguió sin premios.

[Juego real en Node, recorrido continuo] Se partió de una partida entera
jugada por la CPU y detenida en los resultados, con J1 en primer lugar.
Se cambiaron dos valores, quién es humano (control del asiento y cuenta de
humanos) y el nivel de la CPU. El juego hizo el resto: cerró la gráfica con
A, dio el premio y escribió `wiiparty.bin` antes de 520 cuadros. Cada
archivo se envió después al servidor de prueba, con una cuenta nueva.

| Gana | Nivel de la CPU | Logros de la cuenta |
|---|---|---|
| Humano | Intermedio | Equilibrio de regalos |
| Humano | Avanzado | Equilibrio de regalos y Experto |
| Humano | Experto | Equilibrio de regalos y Maestro |
| Humano | Maestro | Equilibrio de regalos |
| CPU, con un humano en otro asiento | Avanzado y Experto | Equilibrio de regalos |

En los seis casos la cuenta de partidas del juego pasó de 0 a 1.

[Juego real en Node, partida natural] Una persona simulada y tres CPU en
Avanzado jugaron una partida entera desde el arranque directo, sin tocar
la memoria (`partida-humanos.mjs`, semilla 1, motor 5.3). La persona usó
solo los controles de la pantalla táctil. La partida se retomó dos veces
desde un estado exportado y duró 283 217 cuadros, 13 rondas y 14
minijuegos, sin trabas. Ganó la persona. El servidor de prueba aceptó el
`wiiparty.bin` que escribió el juego y dio Equilibrio de regalos, Nivel
Experto y Calentando motores. El archivo tiene 14 marcas de minijuegos,
tantas como los que se jugaron. Falta verlo en el navegador, hasta el
aviso del logro.

Los seis archivos de la CPU traen 17 marcas de minijuegos (§ 3.4). El
sitio suma tres logros que no son desbloqueos del original: 10 y 25
minijuegos distintos, contados en las 88 marcas, y terminar una partida
en línea. Este último sale del resultado por consenso, no del guardado.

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
| Lectura / escritura de registro IPC | 0x80175510 / 0x80175520 | | Leído | Dirección 0xcd000000 + 4 × índice |
| Interrupción IPC / respuesta | 0x801757f0 / 0x80175590 | | Leído | 0x80175828 entra en la respuesta. El registro IPC 2 da la dirección física de la petición. En el alias de memoria con caché, +0x20 contiene la función de retorno que se carga en 0x80175768 y se llama en 0x80175778. Si es nula se despierta la cola de +0x2c. |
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

**Cómo interpretar una diferencia en el resultado de una petición.** Leer también
la cabecera, los vectores y la función de retorno del mismo cuadro. Al reservar
0x40 bytes alineados a 0x20, `IOS_IoctlvAsync` (0x80176ac0) escribe 7 en +0 y el
descriptor en +8. Deja intacto +4. `__ios_Ioctlv` (0x80176980) prepara los
argumentos y traduce los punteros. En la respuesta, +0 pasa a 8 y +8 contiene
el comando original. En 0x80175590 se recuperan las direcciones con caché y se
llama al retorno con el resultado de +4 y el argumento de +0x24.

[Observado en Dolphin] En cuatro capturas con el menú, el tablero, instrucciones
y un minijuego, el bloque en 0x935e00e0 correspondía a Bluetooth. Se observó
tanto pendiente como contestado. Con el retorno 0x801980d0 y dos vectores de
entrada y uno de salida, el primer vector indica el canal USB. Para los datos
entrantes ACL (0x82) se observó el retorno 0x8019ba00 y para los eventos (0x81),
0x8019b850. Se obtiene leyendo el primer puntero del contexto en +0x24.
Una nueva petición puede ocupar el mismo bloque y conservar en +4 el tamaño de
una transferencia anterior hasta que IOS conteste.

[Leído en el motor] En `engine/src/input/bluetooth.cpp`, `deliver` encola el
tamaño entregado. `ios::take_completion` escribe ese resultado en +4, y
`ipc::reply` vuelve a escribirlo antes de cambiar la cabecera. En el camino
síncrono la primera escritura corresponde a `ios::send`. Al investigar una
desincronización, seguir los bloques reutilizados y anotar la primera respuesta
distinta. Una dirección aislada de MEM2 no identifica al dispositivo que la usó.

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
  progreso: u16[0] = versión de 0x80231d68 y palabra en 0x1063C = suma u32 BE de [0, 0x10638). La escritura ocurre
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
- Escenas REL. El prolog de `mr001` pasa a `0x803b7a60` la prioridad de tarea 0x8000, una pila de 0x20000 bytes y cero para el montón propio. En `0x803b7a7c` llama a `ThreadTask_ctor` con esos argumentos. El DOL guarda la prioridad en +0x1e y los límites de pila en +0x18 y +0x24. En las dos capturas de resultados, S tenía esos valores y T tenía prioridad 0x8001 y pila de 0x10000 bytes. El puntero de montón en +4 era nulo en ambas tareas.
- Cada cuadro, `Task_RunAll(1)` reanuda con longjmp la corrutina de la escena (vtable+0xC) hasta su próximo `Thread_WaitFrame`. El dibujo pasa por el renderer global `*0x802f5e68` ([Inferido] el registro de modelos y layouts, [Leído] el recorrido).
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
| **Pad_GetAcc 0x80066d20** | 32 / 29 | 0 | aceleración por eje |
| **Pad_GetAccValue 0x80066d60** | 12 / 9 | 0 | magnitud de la aceleración |
| **Pad_GetAccAll 0x80066d70** | 11 / 11 | 0 | lectura conjunta de aceleración |
| **Pad_IsSwung 0x80067640** | 10 / 10 | 0 | detección de sacudida |
| Pad_GetSwingPower/Dir/Count 0x80067650/60/90 | 3/7/1 | 0 | parámetros de sacudida |
| Pad_GetKPADArray 0x800675f0 / Pad_GetNumSamples 0x800673a0 | 5 / 19 | 0 | muestras a 100–200 Hz |
| Pad_GetAccHistory 0x800676a0 | 1 | 0 | historial |
| Pad_GetPosVec / Pad_GetPosSpeed | 1 / 1 | 0 | desplazamiento del puntero |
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
