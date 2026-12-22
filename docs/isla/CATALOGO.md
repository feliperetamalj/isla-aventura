# Isla Aventura · CATÁLOGO y reglas

Primera versión: isla-opus, 22-12, con un estudio del disco SUPE01 (DOL, `mr001.rel`, `inst.rel`, `map.brres`, `mess_sp.json`).
Etiquetas: **[Visto]** = leído en datos o en el desensamblado; **[Inferido]** = conclusión fuerte sin seguir todo el código;
**[?]** = sin confirmar. isla-re confirma cada fila en código y corrige aquí. Tablas crudas (fuera de git):
`~/WiiPartyRE/re-isla/{mgtable.tsv,ctltable.tsv,board_userdata.json,mapnodes.json}`; herramientas en `pipeline/isla/estudio/`.

## 1. Modos y REL
- Tabla de modos del DOL en `0x801ddbe0` (7 enteros por fila: REL, n.º de modo, ?, mín. y máx. de jugadores, ?, grupo de menú).
  Modo actual en `*(0x80231d68+4)`. [Visto]
- **Isla Aventura = `mr001.rel`** (módulo 4, modo 0, 1–4 jugadores, texto `mn_gtex013`). Datos en `x/mr001/`: `map.brres` (la
  isla, 4,8 MB), `option/op001_dice00..22` (dados: 00 normal, 01 oro, 03 bronce, 10–13 de eventos), `npc/`, `scene/s001_*`,
  `pictures/mr001_t500–t514` (íconos de las 15 casillas); `layout/mr_rule/mr001.arc`, `layout/mr_result/mr001.arc`,
  `layout/mr_telop/mr_adventure_road.arc`. [Visto]
- Otros modos (fuera del encargo): mr011 La ruleta, mr031 Gira mundial, mr041 2 x 3, mr051/052 Barco balanza, mr062 Prueba de
  amistad, mr083 Emparejados, mr7xx fiesta en casa, mr741 Bingo, mr751 Cazatramposos, ms60x minijuegos sueltos.

## 2. Qué minijuegos permite Isla Aventura
- Tabla maestra en el DOL en `0x801dd0e0` (archivo 0x1d91e0): **88 filas de 32 bytes**. `+0` n.º, `+4` alias, `+8` tipo
  (0 = 4 jugadores, 1 = 2 contra 2, 2 = 1 contra 3, 3 = 1 contra 1, 4 = desafío 5xx), `+0x18` subcategoría de los de 4 (0x41,
  0x42, 0x43; 0x20 los demás), `+0x19` = 1 «puede salir al azar» (todos). [Visto]
- Sorteo (`0x80007a90` del DOL, llamado desde mr001 en `0x80353cd0`): toma las filas con el tipo pedido y `+0x19 ≠ 0`; los 2 contra 2
  204, 210, 211, 216, 218, 222, 223 solo en Barco balanza, y 213/219 solo en Prueba de amistad; historial de «recién jugados»
  por tipo (20 para 4 jugadores, 6 para 1 contra 1, 3 para 1 contra 3). [Visto; relajación del historial Inferida]
  **Confirmado en código (isla-re, 22-12):** `Mg_Candidates` 0x80007a90 = filas con `+8 == tipo` y `+0x19 ≠ 0`, quitando
  la lista 0x80208078 si el modo ≠ 5 y la lista 0x80208098 si el modo ≠ 7 (modo en 0x80231d6c, 0 = Isla). Elección en
  `mr001@0x80353cd0`: candidatos → filtro de historial `mr001@0x80354320` (con probabilidad 30 % / 70 % / 100 % según el
  contador 0x80240924 = 0 / 1 / ≥2 — [Inferido]: es el 4.º argumento de 0x80354320, aún sin leer; en la fase final un candidato por subcategoría 0x41/0x42/0x43) → **`Rand_U32() % n`**
  (generador global 0x8006b3f0). Minijuego y tipo quedan en 0x80235d8c / 0x80235d90; `inst` carga `mg%03d`. Ver MAPA §6.
- **No hay lista propia de Isla Aventura:** Isla pide minijuegos de **4 jugadores** al comenzar cada ronda [Inferido por textos
  m001_006, 200–202], **1 contra 1** en las casillas de duelo y **1 contra 3** en las casillas 1 contra 3 [Visto: `ms_type 3`,
  valor `minigame` 11/13 → tipos 3/2, código `0x8032cb9c`]. **Nunca pide 2 contra 2.**
- **Total en Isla Aventura: 57 minijuegos = 41 de 4 jugadores + 11 de 1 contra 1 + 5 de 1 contra 3.**
- Fuera de la tabla (recortados): 103 y 417 (nombres aún en japonés), 105, 207, 217, 220, 225–234, 399, 409, 425, 429, 435, 444.
- REL sin carpeta propia: mg110 ≡ mg411, mg111 ≡ mg417, mg215 ≡ mg408, mg418 ≡ mg103 (usa `x/mg103/`), mg508 ≡ mg509 ≡ mg507;
  mg503 usa los datos de mg404 y mg422, mg505 los de mg213. Son entradas alternativas del mismo juego. [Visto por sha1 y rutas]
- Fase final: «ya casi en la cima» (m001_700h) y desde ahí **el último elige el minijuego** entre 3 (uno de cada subcategoría
  a/b/c, m001_701h). [Inferido; el punto exacto donde empieza: ?]

## 3. Reglas del tablero
- **Sin límite de turnos: es una carrera a la cima de la isla** (m001_005, m001_008); el HUD cuenta «Ronda [0]»
  (mr001_re011). No hay texto que ofrezca elegir la cantidad de turnos. [Inferido; isla-re lo confirma en el menú de reglas]
- **Ronda:** empieza con un minijuego de 4 que fija el orden y los dados extra (m001_006, 012d, 014d): 1.º dado de oro 1–6
  (200d), 2.º dado de plata 1–3 (201d), 3.º dado de bronce 1–2 (202d), 4.º nada [Inferido]. El dado extra se usa en el turno (071e).
- **Tirada:** un dado normal + el extra; se tira con A o agitando (010f); dobles = dado adicional (011e).
- **Casillas** (`ms_type` en el hueso de `map.brres`, cargador de mr001 `0x80329cac`; ruta principal `m001_77` con 72 casillas,
  cueva del volcán `m001_78` con 8): 0 normal (34) · 1 avanza +4/+5/+6 (4/4/4) · 2 retrocede −4 (3) · 3 minijuego (6: duelo en
  msh37, 48, 58; 1 contra 3 en msh12, 25, 45) · 4 objeto/evento (estatua azul msh26/28 adelante, roja msh42 atrás, volcán msh33
  «−4 llena el camino», salida msh104) · 5 dado de dinosaurio (pterodáctilo adelante, T-rex atrás, m001_020) · 6 tornado
  (030–034; no afecta a quien está en el volcán ni en la partida) · 7 entrada al volcán (necesitas 3–6, si no, cueva; 140e/150f) ·
  8 OVNI (cambias de lugar con quien muestra el dado, 060–064) · 10 paso · 11 partida. [Visto los tipos; el reparto 4–8 Inferido por el switch `0x80323a64`]
- **Duelo (1 contra 1):** eliges rival (no uno en el volcán); el que gana avanza 7 y el que pierde retrocede 7; si pierde quien
  desafió, nadie se mueve (080–088). **1 contra 3:** si gana el solitario avanza 10 (100–103).
- **Obstáculos:** muro (4–6, 110), volcán (3–6, 140e), bola de pinchos (5–6 y baja a 4+, 3+, 2+ con cada fallo, 160–169),
  liana (vuelves a tirar, 120e), camino de cajas/barriles (eliges con el puntero o caes al agua, 130e).
- **Final:** en la puerta final hace falta **6 o más** para el tesoro (070e); «¡El juego ha terminado!» y ganador (900/901);
  resultados «Meta» / «A: [0]» (mr001_re000/001).
- **CPU:** Novato, Intermedio, Avanzado, Experto, Maestro (mn26_010–050, at_play010–014). Si Maestro se desbloquea: ? (el
  guardado sintético debe reproducir lo que tiene un juego recién comprado salvo que Felipe pida otra cosa).

## 4. Controles por minijuego
Tabla de `inst.rel` (archivo 0x769b0, filas de 24 bytes `{mg, rol, contNNN}`; el rol 2 solo en 1 contra 3) + texturas de
`layout/inst/contNNN`: `cont1xx` = **de lado con las dos manos** (`both_*`), `cont010–020` = **apuntando**, `cont041–054` =
vertical **agitando/moviendo**, `cont021/102/103/111–116/118/122` incluyen **inclinar**. Los botones exactos (A, B, 1, 2, cruceta)
salen de las texturas `*_button` de cada `contNNN` y de los textos `MGnnn_cont`; isla-re/isla-ctrl completan la columna.
Resumen del modo: **24 de 57 usan la pose de lado en al menos un rol** (necesitan 1, 2 y cruceta en el celular), **12 apuntan** y el resto va vertical.

### 4 jugadores (todos contra todos) · minijuego de cada ronda (41)

| mg | Nombre (mess_sp) | English | Subcat. | Pose (contNNN) | Cómo se sostiene |
|---|---|---|---|---|---|
| 400 | Carrera de caballos | Derby Dash | c | cont042 | vertical con movimiento |
| 401 | Fotógrafo | Smile Snap | a | cont001 | vertical (botones) |
| 402 | Pica que pica | Chop Chops | a | cont054 | vertical con movimiento |
| 403 | Camina y adivina | Walk-Off | c | cont071 | vertical (girar) |
| 404 | Equilibrio de regalos | Shifty Gifts | c | cont122 | de lado (2 manos) |
| 405 | Carrera de obstáculos | Flap Hurdles | c | cont051 | vertical con movimiento |
| 406 | Salto de esquí | Jumbo Jump | a | cont041 | vertical con movimiento |
| 407 | Alunizaje | Moon Landing | a | cont102 | de lado (2 manos) |
| 408 | Latas arriba | Popgun Posse | b | cont012 | apuntando |
| 410 | Mii rompecabezas | Friendly Face-Off | c | cont018 | apuntando |
| 411 | Todos por la bandera | Flag Fracas | c | cont053 | vertical con movimiento |
| 412 | Fotógrafo canino | Shutterpup | a | cont120 | de lado (2 manos) |
| 413 | Suerte pirotécnica | Lucky Launch | a | cont019 | apuntando |
| 414 | Ovni infraganti | Saucer Snap | a | cont001 | vertical (botones) |
| 415 | Laberinto del revés | Maze Daze | b | cont101 | de lado (2 manos) |
| 416 | Desafío de golf | Quicker Chipper | b | cont022 | vertical con movimiento |
| 418 | El vil barril | Barrel Daredevil | a | cont001 | vertical (botones) |
| 419 | Mii a la carta | Face Flip | c | cont012 | apuntando |
| 420 | Goles a montones | Goal Getters | c | cont042 | vertical con movimiento |
| 421 | Cronómetro mental | Stop Watchers | a | cont001 | vertical (botones) |
| 422 | Helicópteros rivales | Chopper Hoppers | b | cont115 | de lado (2 manos) |
| 423 | Reconfigura | Puzzle Pick-Up | c | cont016 | apuntando |
| 424 | Plumas al viento | Feathered Frenzy | c | cont012 | apuntando |
| 426 | Juntos y revueltos | Follow Your Face | c | cont019 | apuntando |
| 427 | Disparejos | Strategy Steps | a | cont005 | vertical (botones) |
| 428 | ¡Puños fuera! | Tropical Punch | b | cont108 | de lado (2 manos) |
| 430 | Evade al zombi | Zombie Tag | b | cont101 | de lado (2 manos) |
| 431 | Buscaperlas | Pearl Plunder | b | cont121 | de lado (2 manos) |
| 432 | Pillos con martillos | Hammer Heads | b | cont108 | de lado (2 manos) |
| 433 | Bolas choconas | Crash Balls | b | cont114 | de lado (2 manos) |
| 434 | Columpio de la selva | Rope Sling | c | cont052 | vertical con movimiento |
| 436 | Lucha intergaláctica | Space Brawl | b | cont117 | de lado (2 manos) |
| 437 | Descenso tormentoso | Dicey Descent | a | cont107 | de lado (2 manos) |
| 438 | Carrera intergaláctica | Cosmic Capers | b | cont119 | de lado (2 manos) |
| 439 | Canción de cuna | Cry Babies | c | cont106 | de lado (2 manos) |
| 440 | Rebaño revoltoso | Ram Jam | c | cont101 | de lado (2 manos) |
| 441 | Arrebato de estrellato | Spotlight Fight | b | cont101 | de lado (2 manos) |
| 442 | Domina las dominadas | Chin-Up Champ | a | cont003 | vertical (botones) |
| 443 | Vías de la suerte | Risky Railroad | a | cont005 | vertical (botones) |
| 445 | Carritos y globitos | Balloon Buggies | b | cont118 | de lado (2 manos) |
| 446 | Retaguardia | Back Attack | b | cont108 | de lado (2 manos) |

### 1 contra 1 · casilla de duelo (11)

| mg | Nombre (mess_sp) | English | Subcat. | Pose (contNNN) | Cómo se sostiene |
|---|---|---|---|---|---|
| 100 | Cuenta de pasajeros | Commuter Count | — | cont001 | vertical (botones) |
| 101 | Tala con maña | Timber Topple | — | cont042 | vertical con movimiento |
| 102 | A toda pizza | Delivery Duel | — | cont118 | de lado (2 manos) |
| 104 | Atajo para abajo | Roll to the Goal | — | cont102 | de lado (2 manos) |
| 106 | Sintonía sincronizada | Channel Changers | — | cont012 | apuntando |
| 107 | Plaza de rebotes | Spring Time | — | cont105 | de lado (2 manos) |
| 108 | Como borregos | Jangle Wranglers | — | cont121 | de lado (2 manos) |
| 109 | Duelo en vuelo | Poppin' Pilots | — | cont114 | de lado (2 manos) |
| 110 | Carrera a la bandera | Flag Footrace | — | cont053 | vertical con movimiento |
| 111 | Pistoleros | Pop-Up Bandits | — | cont012 | apuntando |
| 112 | Memoria tutifruti | Fruit Focus | — | cont019 | apuntando |

### 1 contra 3 · casilla 1 contra 3 (5)

| mg | Nombre (mess_sp) | English | Subcat. | Pose (contNNN) | Cómo se sostiene |
|---|---|---|---|---|---|
| 300 | Frutas voladoras | Flying Fruit | — | cont002, cont011 | vertical (botones) / apuntando |
| 301 | Troncazos | Lumber Whacks | — | cont042, cont043 | vertical con movimiento |
| 302 | Hombre al agua | Splash Bash | — | cont116, cont102 | de lado (2 manos) |
| 303 | Aeróbics idénticos | Poserobics | — | cont004, cont004 | vertical (botones) |
| 304 | Las escondidas | Hide-and-Peek | — | cont012, cont010 | apuntando |

## 4b. Controles exactos por minijuego (isla-ctrl)
La tabla (pose, botones y movimiento de cada minijuego y rol) se genera del disco con `pipeline/isla/input/tabla-controles.mjs` (inst.rel + textos `MGnnn_cont` + texturas `layout/inst/contNNN`) y, por ser derivada del juego, vive fuera de git (`~/wsr-assets-isla/input/minijuegos.json`, y en el Pro bajo `assets/isla/input/`); el sitio la baja con la sesión (`web/app/isla/input/tabla.js`). Resumen [Visto]: 24 minijuegos de lado, 12 apuntando y el resto de pie; ninguno usa A con 1 o 2; el B de las pantallas de apuntar (cont012/016/018) es del modo Tramposo.
**Cruceta de lado:** el Wii Remote sostenido de lado (punta a la izquierda) gira la cruceta 90°: la flecha ARRIBA de la pantalla es el bit DERECHA del mando, ABAJO = IZQUIERDA, IZQUIERDA = ARRIBA, DERECHA = ABAJO. Coincide con el mapa de mandos del propio wiiparty-recomp (`engine/src/input/padmap.cpp`, `turned[]`). `CRUZ_LADO` en `web/app/isla/input/entrada.js`.
