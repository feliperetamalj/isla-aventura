# Modo MINIJUEGOS (Felipe 25-12 19:39) — plan

Flujo: Minijuegos → Local / En línea → jugadores (1–4, lo resuelve preparar.js con asientos) → tipo (4 jugadores, 1 contra 3, 1 contra 1; 2 contra 2 no existe en Isla: sus REL mg2xx no están instalados) → lista (nombre + imagen) → entra DIRECTO al minijuego → resultado → vuelve a la lista. Más ranking de minijuegos (por minijuego y general).

## Lo que ya existe
- Arranque directo de Isla: engine/src/core/arranque.cpp (pipeline/isla/recomp/estado/11-acumulado-4a11.patch): wp_arranque + interceptar() de menu@8030e5c0 → 80007520 (modo 0) … → 802fe0c0 (elige REL por modo con la tabla 0x80389880).
- Minijuego suelto en pruebas: recorrer-mg.mjs escribe tras el primer sorteo del tablero: minijuego 0x80235d8c, tipo 0x80235d90 (0 = 4J, 1 = 2c2, 2 = 1c3, 3 = 1c1), grupo de cada ficha 0x80231980 + 0x30·i + 4, grupos con gente 0x80235d94. 57/57 terminan.
- Fichas: 8 × 0x30 desde 0x80231980 (canal +0, grupo +4, nivel +8, CPU +0xc, Mii +0x10, puntaje +0x24, puesto +0x28).
- Tabla de minijuegos 0x801dd0e0 (88 × 32 B); modos 0x801ddbe0 (28 × 7).
- Juego libre del original: menu → inst → mgNNN → inst (resultados) → menu. Modo, banderas y casilla elegida: SIN documentar.
- Datos de la lista: /assets/isla/input/minijuegos.json (cargarTabla, input/tabla.js), 57 con nombre, tipo y roles. Imágenes: no hay; en el disco layout/inst/mgNNN.arc.lz (timg) → instalar vía M.A.U.R.I. Sin imagen: ilustración propia.

## Decisión
- Fase B (la buena): wp_arranque_mg(mg, tipo, grupos[4]) en arranque.cpp, con el modo del Juego libre del propio juego, para entrar directo (inst → mgNNN → inst) sin tablero. Requiere REA del modo libre + build + instalación por M.A.U.R.I.
- Fase A (respaldo si la B tarda): mismo flujo con el tablero escondido ~17 s tras la pantalla de carga y la escritura de recorrer-mg.mjs desde el trabajador. Solo web.
- El UI (shell/minijuegos.js, tarjeta en menu.js, ruta en main.js, params.mg en preparar.js) sirve para las dos fases.
- En línea: il.mg → start.mg (igual que il.nivel en net/sala.js y server/isla/salas.js).

## REA estática del Juego libre (25-12 20:20; las notas completas están fuera del repo)
- 0x802fe0c0 en modo 0x12 se CUELGA: la tabla 0x80389880 no tiene 0x12 (no llama a 802fdc40). Fila 0x12 de 0x801ddbe0 = [999, 0x12, 5, 1, 1, 1, 3] (sin tablero, categoría 5, clase 3 → el nivel de la CPU vale aunque jueguen solo humanos).
- Flujo original: selector 0x80326260 (80007520(0x12), 802fe550(0x12)) → cuadrícula 0x80327150 → 802fddf0(mg) (pone mg, tipo nativo 80007740(80007960(mg)): 4xx → 5, 1xx → 3, 3xx → 2; 0x80235d94 = participantes: 4 en 4J y 1c3, 2 en 1c1; grupos 4J → i, 1c1 → {0,1,−1,−1}; 1c3 lo pone 0x8032a620: solitario 0, demás 1) → 0x803277b0 → 0x802fdf50 (total 4, categoría 5, |= 0x100 en 0x802f5d4c, fundido que CEDE el hilo, 80008590, 802fdc40("inst")) → 0x802f8a40 SceneStack_Push("inst").
- Secuencia propuesta en interceptar(): 80007520(0x12); menu 802fe550(0x12); asientos/Mii/nivel/802feba0 como hoy; menu 802fddf0(mg); 1c3: 8000fca0(i, i==solo?0:1); 1c1: 8000fca0(i, 0/1/−1) y 80007760(2); armado = kEnMinijuego, cierre = 1; lr = vuelta; call menu 802fdf50 (AL FINAL: cede en el fundido).
- Vuelta: resultados inst@0x803021b0 en 0x12 muestra 3 opciones: 0 = repetir (re-empuja mgNNN), 1/2 → 0x802f5d5c = 2/1, SceneStack_Pop(1) y se recarga «menu» → [Inferido] se vuelve a llegar a 0x8030e5c0: ahí avisar a la web. Relanzar: [Inferido] gestor+0x1f8 = 0 desde antes_del_cuadro.
- Riesgos: guardado NAND tras cada resultado en 0x12 con ID < 500 (marca de fila, +4 = 0x12, tipo) → evitable con bit 0x04 de 0x802f5d4c (decidir: ¿queremos que cuente como jugado?); 0x802f5d58 debe ser 0 (si no, rama en línea del menú); la bandera 0x800 no se pone.
- Confirmar en Node: modo/categoría/total/mg/tipo/participantes/grupos/humanos/nivel/banderas tras lanzar; pila 0x802424d0 con inst encima (tamaño 2); al volver 0x80231b2a = [01 ff], 0x802f5458 = 0, 0x802f5d5c ∈ {1,2}; Pausa → Salir dentro del minijuego; «repetir»; aviso de guardado.
