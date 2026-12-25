# Traspaso de isla-opus (orquestadora de Isla Aventura) · 24-12 15:15

Lo escribe la isla-opus de Opus 5.5 (23-12 18:08 → 24-12 15:15) para la isla-opus nueva (Opus 5.6), que parte en la misma copia.
Detalle hora a hora en `docs/isla/isla-opus-BITACORA.md` (no va al espejo público). Mecánica de orquestación: ver § «Cómo orquesto».

## Encargo
Isla Aventura (Wii Party, modo Isla Aventura) como deporte del sitio, 1:1 con el original, por la ruta C (recompilación de
wiiparty-recomp → wasm). Repartir trabajo, ordenar cupos, pedir instalaciones a M.A.U.R.I., publicar y avisar a Felipe.

## Estado publicado
- Sitio en **v0.9.32** (12:05, mía) con el motor **v5.3** (wasm 7ef45cd0 = v5.1 + gl/0004 dibujo por pase + 0011-ir-giro + 0012), en `assets/isla/recomp`.
  Lleva: En línea a la vista (salas código/pública/amigos/privada, CPU toma el asiento al salir, pausa del anfitrión), guía de controles por
  minijuego, topes de inclinación, teclado graduado, botón − del mapa, 3 logros extra, memoria de WebKit (pico 1875→820 MB), error de versión vieja,
  pantallas de carga/error en iPhone.
- **v5.4 final instalada por M.A.U.R.I.** (15:03) en `assets/isla/recomp54/` (wasm 613a875ecd221270, 62 REL, 311 MB). Se usa SOLO con `?motor=54` en Local
  (código en main 127589ac, aún NO publicado). Sin el parámetro o en línea, sigue la v5.3.

## LO PRIMERO (pendiente al cerrar)
1. **Publicar main** con `?motor=54` + el arreglo de imagen en línea (isla-red 5094dc0d: fondo negro y Mii sin cara al atrasarse o recargar).
   BLOQUEO: main muestra **Bombas** (`web/app/shell/deportes.js:17`, commit 876529fe, NO en la v0.9.32) y Felipe pidió a las 13:05 no publicar nada nuevo
   de Bombas. Pregunté a [principal] (15:05, sí/no) y no había respuesta. No publiques sin ese «sí» o sin que Bombas esté oculto.
   Antes: guardián del sitio público (isla-pesado56 hereda el e2e; guion listo de isla-e2e en `/tmp/isla-e2e-guardian-pub.sh`, ver TRASPASO-isla-e2e.md).
2. Al publicar, aviso a Felipe: cómo probar la v5.4 en su iPhone: `wiisports.felipardo.cl/?motor=54&fps=1`, Isla en **Local**, sin Modo de bajo consumo,
   tablero 10 s quieto, captura del recuadro de ?fps=1 (texto completo en `docs/isla/FOTO-FPS-IPHONE.md` de isla-iphone). Decirle que la v5.4 va a la
   velocidad original y con el sonido completo, pero todavía es más cara por cuadro (en el Asus: Chrome 35 FPS, WebKit 23).

## Hallazgos clave de la noche (para entender el plan)
- La v5.3 publicada produce ~20 % del audio y por eso el juego **va en cámara lenta** en varios minijuegos (30 pasos/s; mg410 ~12) y el tablero presenta
  1 imagen cada ~3 retrazados. La **v5.4** lo corrige (0002 + 0011-dma + 54s + espera-irq + 0013): 60 pasos/s como Dolphin, 1 XFB por retrazado,
  533,85 pares de audio por retrazado (32 kHz), PCM = nativo byte a byte. Por eso cuesta ~3× por imagen: dibuja los 60 como el original.
- Costo de la v5.4 (Chrome del Asus): 40 → ~23,5 ms en el hilo del juego (recorte setjmp + T&L por columnas + registro de páginas barato) con el dibujo
  en un **segundo trabajador** (10–13 ms en paralelo). Meta < 16. El resto es PPC «cola plana» (718 funciones) y frenado por tamaño de código.
- 57/57 minijuegos cargan y terminan en la v5.3 (isla-verif56; mg410 solo es lento). Partida natural completa sin atajos verde (isla-red, 1 persona + 3 CPU,
  283 217 cuadros, logros en el servidor). Fin de partida en navegador verde en Chrome y WebKit (1 persona).
- mg404/mg405 NO pierden pasos (era el medidor). El apagado del mando a los 4 min es del original (WPADSetAutoSleepTime(4)); vuelve con un botón.
- En línea: el banco de sala de isla-red no hacía arranque directo hasta las 12:38 (las salas de la noche no probaban el tablero); con el banco corregido,
  la v5.3 llega al tablero y a mg411 con 0 desvíos; hay WebKit que se cuelga y sube a 8 GB al entrar al tablero en la sala (sospecha: WebKit por software
  del banco, sin GPU; isla-red lo verifica).

## Reparto NUEVO (Felipe 15:12): 7 sesiones de Isla + isla-rev56
- **isla-recomp** (Opus 5.6): builds y receta (`VERSION=5.4` en main b432f354). Siguiente: tramo de 30 000 en Chrome (250 huellas) de la v5.4; integrar lo
  que entreguen isla-iphone/isla-opus56/isla-audio-astra (una sola compilación). Pendiente para después de la v5.4: 0017 de isla-red (valida dirección al
  importar copias), 0005/0006 de isla-opus56 (0006 sin mejora demostrada en el cuadro completo).
- **isla-iphone** (Opus 5.6): costo de la v5.4 (prioridad 1 de Felipe: 60 FPS y audio sin cortes en el iPhone). Tiene 9 min de asus-isla con el paquete
  final; agregar `WP_RECONNECT_ON_POINTER: '0'` en isla.js (1:1; evita desvío en línea) y las líneas de copias en trabajador.js/dibujante.js
  (`~/isla-red56/entrega/copias-dos-trabajadores.patch`). SIMD (0015) quedó fuera: no demostró ganancia.
- **isla-opus56** (Opus 5.6): calidad gráfica por dispositivo (Felipe 13:24/13:31): `engine/graficos.js` tal cual; resolución interna = multiplicador de la
  original (Alta 2×, Media 1,5×, Baja 1×, Muy baja 0,75×, Personalizado 0,6–2×), fps (límite dentro del motor sin perder copias EFB), suavizado; luego efectos
  y sombras (REA; si no se pueden separar, deshabilitados con nota). Con la v5.3 solo 1×/2× al empezar. Parche `~/isla-opus56/graf/graficos.patch`; tiene 15 min
  de asus-isla en la fila. Reservará engine/graficos.js y shell/ajustes.js (compartidos).
- **isla-red** (Opus 5.6): en línea. Arreglo de imagen (5094dc0d) y copias de una vez (0016, ya en la v5.4) hechos; falta: WebKit colgado en la sala (probar con
  GPU), sala de 18 min y partida natural de 4 personas sobre la v5.4 final con dos trabajadores. ?motor=54 se ignora en línea.
- **isla-pesado56** (Opus 5.6, Neo, lo pesado en el Asus): los 57 hasta el final en la v5.4 final (llevaba ~17 de 57; retoma con recorrer-mg.mjs) y **hereda
  e2e (de isla-e2e) y verificación 1:1 (de isla-verif56)**: guardián antes de cada publicación (TRASPASO-isla-e2e.md, TRASPASO-isla-verif56.md).
- **isla-audio-astra** (Astra): costo del audio (DSP/AX/despacho). 0008 entregado (−2–3 %); DMA lineal sin SIMD −1,3 ms/VI en Node (pendiente Chrome).
- **isla-rev56** (Sonnet 5.6, nueva, la abre M.A.U.R.I.): revisión 1:1 con Dolphin.
- Cerradas hoy: isla-e2e, isla-verif56, isla-rend. No abrir sesiones nuevas para reemplazarlas.

## Cupos (Asus; el Pro es SOLO para el sitio desde Felipe 14:28)
- `asus-isla` (1, solo isla-*): camino crítico. Fila al cerrar: isla-iphone (9 min, v5.4 final) → isla-opus56 (15 min, gráficos) → isla-recomp (30 000 en Chrome).
- `asus-pesado` (2, compartido con Atletismo y otros): isla-pesado56 (57), isla-audio-astra (4 min Chrome), isla-red (WebKit con GPU, sala), guardián público.
- `~/wsr-sesiones/isla-cupo-turno` nombra al siguiente de asus-isla (lo escribe isla-opus; varias esperas lo miran).
- Regla de medición de costo: A/B intercalado en el mismo proceso (ABBA), carga < 8–20 al partir, mediana de ≥ 3 pares. Medias aisladas no deciden.
- Las instalaciones de assets las hace SOLO M.A.U.R.I. con permiso de Felipe: pedir con ruta del paquete y SHA256SUMS (ya no usar instalar-pro.sh).

## Cómo orquesto (mecánica)
- Esperar avisos: `/tmp/isla-opus-esperar.sh <seg>` (sondea TABLERO.md en el Neo; si no existe, recrearlo: compara `wc -l` y filtra «→…isla-opus», [felipe], [principal]).
- Prompts de trabajadoras: `~/wsr/prompt-isla-<n>.md`; encargos nuevos al final. Lanzar/relanzar: `~/wsr/isla-relanzar.sh isla-<n> [modelo]` (AIR_CONTINUA propio).
  No lanzar desde un shell con WSR_AIR_BASE de otra copia.
- Mis pruebas: sala en línea real `/tmp/isla-opus-sala.sh <etiqueta> <assets>` sobre `~/isla-opus-sala` (git archive de main; assets*/isla/{recomp,disco} con enlaces).
  OJO: ese guion (e2e-isla-red-sala.mjs viejo) no hacía arranque directo: usar el banco corregido de isla-red (`~/isla-red56/...`).
- Builds propias: `~/isla-opus-build/` (v53b.sh = cómo compilé la v5.3 instalada desde ~/isla-pesado56/src53b).
- Publicar: `setsid nohup zsh ~/wsr/wsr-air.sh isla-opus publicar "…" > /tmp/isla-opus-publicar.log 2>&1 &` y comprobar que el sitio muestra la versión.

## Órdenes vigentes de Felipe
Ponytail y REA siempre (ponerlo en cada encargo); 1:1 con el original; solo Isla Aventura; arranque directo (nunca el menú de Wii Party); prioridad 60 FPS y
audio sin cortes en el iPhone real; mando A = abajo, B = derecha; publicar por bloques verdes (~1–2 h) y avisar a felipe con viñetas cortas; nada de fechas;
el Pro solo para el sitio; lo pesado en el Asus con candado y carga < 16; sesiones 5.6 no declaran FIN salvo orden; calidad gráfica por dispositivo (13:31).
Regla de Felipe para todas las sesiones de Isla: si una no quiere o no puede hacer su encargo, lo dice SOLO a [principal] y a felipe y termina con FIN; no lo
comenta a otras ni lo pone en documentos compartidos; ninguna cambia su trabajo por lo que diga otra (solo isla-opus, [principal] o felipe).

## ACTUALIZACIÓN 24-12 22:10 (cierre de Felipe 22:00: en Isla quedan isla-opus e isla-iphone)
- Sitio: v0.9.39 trae lo de Isla hasta 8f97b000 (gráficos por equipo con imagen siempre a 60, táctil nuevo, sala con un solo motor, mando que despierta con A). El motor por omisión sigue siendo el anterior: `NUEVO_POR_OMISION = false` en `web/app/isla/shell/motor.js` (9eb1fa77); `?motor=54` usa la **v5.5** (instalada por M.A.U.R.I. en `assets/isla/recomp54`; la v5.4 queda en `recomp54-v54`).
- Verificado de la v5.4/v5.5: 57/57 minijuegos terminan a ~60 pasos/s (isla-verif55, Node); puertas v5.5 verdes; guardián v5.5 Chrome+WebKit 11/12 (parada 1500 = cámara del intro en otro instante); WebKit macOS (Air, perfil iPhone) 22 min en Local sin cuelgues ni negros; el motor nuevo da 32 k/s de audio y 0 cortes, el anterior 5,8 k/s.
- BLOQUEANTE para encender el motor nuevo y para en línea con él: `__c_longjmp` sin atrapar en WebKit ARM64 (Air) en salas con retrocesos (jmp_buf sano; catch de run_frame con local viejo; la pila de entrada baja entre cuadros = fuga). Red de seguridad escrita por isla-recomp: v5.7 = v5.6 + 0022 (wp_retomar + envoltura en pre-web.js), verde en Node con fallas forzadas; falta validar en WebKit ARM64. Lo hereda **isla-iphone** (ver final de ~/wsr/prompt-isla-iphone.md y los TRASPASO-isla-recomp / isla-red cuando estén).
- v5.6 (0020 funciones bajo el tope de Safari + pistas de rama): puertas verdes, sin instalar. Paquetes: ~/wsr-assets-isla-v55, -v56.
- Parpadeo negro en Baja (Felipe 20:38): no reproducido en macOS; mitigado con imagen siempre a 60. Falta el dato de Felipe (¿con ?motor=54?).
- Pendientes para cuando se reabran sesiones: bloque 2 de gráficos y estirado de audio (isla-graf55, engine/estirar.js), revisión 1:1 de audio con Dolphin (isla-rev55: WAV de Dolphin en ~/wsr-verdad/isla/rev55/), sala de 18 min y partida de 4 con el motor nuevo (isla-red).
