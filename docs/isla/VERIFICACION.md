# Isla Aventura · Verificación

Cada celda empieza en **—** (pendiente). Usar **OK** al comprobarla o **Falla** si hay una diferencia. En notas, indicar la versión, el entorno y la evidencia reproducible o la incidencia. Mantener capturas, audio, volcados y huellas fuera del repositorio.

Comprobar la entrada y la salida de la escena en WebAssembly, comparar la imagen del mismo cuadro con la referencia nativa o Dolphin y verificar el audio con la salida silenciada. Probar postura y botones por asiento, incluidos ambos roles en uno contra tres. En línea, comprobar que todos los clientes terminan sincronizados. El análisis estático de [CATALOGO](CATALOGO.md) no acredita estas pruebas.

**Comparaciones parciales del renderizador.** El [banco WebGL2](GX.md) reproduce una grabación
de comandos gráficos y elige el cuadro de Dolphin con la menor diferencia media. Por píxel
toma la mayor diferencia absoluta entre los canales rojo, verde y azul. En Chrome, el menú
principal obtuvo 2,26/255 entre 326 candidatos. La selección de jugadores de Isla y la
comparación del mismo cuadro en el juego completo siguen pendientes.

## Tablero (28)

| Escena o minijuego | Carga y termina en wasm | Imagen = nativo/Dolphin | Sonido | Controles (pose y botones) | En línea | Notas |
|---|---|---|---|---|---|---|
| Menú de Isla y selección de jugadores | — | — | — | — | — | — |
| Selección de Mii y dificultad | — | — | — | — | — | — |
| Presentación del tablero y reglas | — | — | — | — | — | — |
| Inicio de ronda y sorteo ordinario | — | — | — | — | — | Banco WebGL2, ronda 1. Media de 7,27/255 en Chrome entre 104 candidatos. Falta alinear cámara y agua en el mismo cuadro. Distinguir el sorteo automático de la elección del último. |
| Instrucciones y práctica | — | — | — | — | — | — |
| Regreso al tablero y orden de juego | — | — | — | — | — | En Dolphin, tras mg426 se enlazaron inst y mr001. Comprobar que la postura vuelve a la del tablero aunque siga presente el ID del minijuego. |
| Tirada normal, dados extra y dobles | — | — | — | — | — | — |
| Casilla de avance | — | — | — | — | — | — |
| Casilla de retroceso | — | — | — | — | — | — |
| Duelo | — | — | — | — | — | — |
| Uno contra tres | — | — | — | — | — | — |
| Estatuas | — | — | — | — | — | — |
| Cambio temporal del camino | — | — | — | — | — | — |
| Dinosaurio | — | — | — | — | — | — |
| Tornado | — | — | — | — | — | — |
| Caída al volcán y salida de la cueva | — | — | — | — | — | Dolphin, ronda 4 con cuatro CPU. J4 cayó a la cueva. La distancia del historial se calculó desde el volcán. [Posición y referencia](MAPA.md#51-tablero-en-memoria-y-traspaso-a-instrucciones). Falta observar la salida. |
| OVNI | — | — | — | — | — | — |
| Muro | — | — | — | — | — | — |
| Liana | — | — | — | — | — | Comparar los pasos pendientes antes y después del salto con dado normal. |
| Camino de cajas | — | — | — | — | — | Probar ambas opciones con puntero y A. Registrar la elección antes del sorteo del peligro y repetir con CPU según [MAPA §7.1](MAPA.md#71-contrato-para-un-abandono-confirmado). |
| Cruce del volcán | — | — | — | — | — | — |
| Bola de pinchos | — | — | — | — | — | — |
| Fase final, ruleta y elección del último | — | — | — | — | — | [MAPA §6.2](MAPA.md#62-capturas-de-ruleta-retos-y-puerta-final) describe cómo preparar las capturas de ruleta, retos y puerta. |
| Puerta final | — | — | — | — | — | [Prueba aislada del cierre](MAPA.md#62-capturas-de-ruleta-retos-y-puerta-final). En dos capturas, 16 victorias simuladas por captura identificaron al ganador correcto. Falta pasar la puerta en el juego completo. |
| Pausa entre turnos y reanudación | — | — | — | — | — | Dolphin, ronda 2 con cuatro CPU. Se observaron dos cambios de turno ordinarios. Falta probar pausa y reanudación. Ver [MAPA §7](MAPA.md#7-pausa-y-sustitución-en-línea). |
| Desconexión y relevo por CPU | — | — | — | — | Falla | En Node persistió una sacudida tras el corte y una entrada futura reactivó el canal. Tras corregir la espera de archivos, las ocho exportaciones conservaron el relevo. [Casos y prueba aislada del dado](MAPA.md#72-cómo-comprobar-el-relevo-en-el-siguiente-turno). Pendiente repetir en sala con el juego completo. |
| Resultados y desbloqueos | — | — | — | — | — | [Prueba aislada de las cuatro condiciones y la suma](MAPA.md#35-prueba-aislada-de-los-cuatro-desbloqueos) sobre dos capturas. Falta verificar la victoria, el guardado y los logros por cuenta en la partida completa. |
| Guardado y regreso al menú | — | — | — | — | — | — |

## Cuatro jugadores (41)

| Escena o minijuego | Carga y termina en wasm | Imagen = nativo/Dolphin | Sonido | Controles (pose y botones) | En línea | Notas |
|---|---|---|---|---|---|---|
| mg400 · Carrera de caballos | — | — | — | — | — | — |
| mg401 · Fotógrafo | — | — | — | — | — | — |
| mg402 · Pica que pica | — | — | — | — | — | — |
| mg403 · Camina y adivina | — | — | — | — | — | — |
| mg404 · Equilibrio de regalos | — | — | — | — | — | — |
| mg405 · Carrera de obstáculos | — | — | — | — | — | — |
| mg406 · Salto de esquí | — | — | — | — | — | Banco WebGL2, inicio en Chrome. Media de 2,20/255 entre 315 candidatos. El 2,99 % de los píxeles superó 8/255. Falta el mismo cuadro en el juego completo. |
| mg407 · Alunizaje | — | — | — | — | — | — |
| mg408 · Latas arriba | — | — | — | — | — | — |
| mg410 · Mii rompecabezas | — | — | — | — | — | — |
| mg411 · Todos por la bandera | — | — | — | — | — | — |
| mg412 · Fotógrafo canino | — | — | — | — | — | — |
| mg413 · Suerte pirotécnica | — | — | — | — | — | — |
| mg414 · Ovni infraganti | — | — | — | — | — | — |
| mg415 · Laberinto del revés | — | — | — | — | — | En Dolphin, ronda 3, inst se enlazó antes de que hubiera escena activa. Se confirmó mg415 en tres capturas y su registro como jugado al volver al tablero. |
| mg416 · Desafío de golf | — | — | — | — | — | — |
| mg418 · El vil barril | — | — | — | — | — | — |
| mg419 · Mii a la carta | — | — | — | — | — | — |
| mg420 · Goles a montones | — | — | — | — | — | — |
| mg421 · Cronómetro mental | — | — | — | — | — | — |
| mg422 · Helicópteros rivales | — | — | — | — | — | — |
| mg423 · Reconfigura | — | — | — | — | — | — |
| mg424 · Plumas al viento | — | — | — | — | — | — |
| mg426 · Juntos y revueltos | — | — | — | — | — | Dolphin, ronda 2 con cuatro CPU. Se observó la carga, el módulo activo y el regreso al tablero. Falta repetir en wasm. |
| mg427 · Disparejos | — | — | — | — | — | — |
| mg428 · ¡Puños fuera! | — | — | — | — | — | — |
| mg430 · Evade al zombi | — | — | — | — | — | — |
| mg431 · Buscaperlas | — | — | — | — | — | Dolphin, ronda 5 con cuatro CPU. El tablero recuperó la posición de J4 en la cueva y su referencia al volcán. El registro ya incluía mg431. Falta repetir en wasm. |
| mg432 · Pillos con martillos | — | — | — | — | — | — |
| mg433 · Bolas choconas | — | — | — | — | — | — |
| mg434 · Columpio de la selva | — | — | — | — | — | — |
| mg436 · Lucha intergaláctica | — | — | — | — | — | — |
| mg437 · Descenso tormentoso | — | — | — | — | — | Dolphin, ronda 6 con cuatro CPU. Coincidieron el minijuego solicitado y el módulo cargado. El traspaso conservó el avance de J4 en la cueva. |
| mg438 · Carrera intergaláctica | — | — | — | — | — | — |
| mg439 · Canción de cuna | — | — | — | — | — | En Dolphin, ronda 4, se observó el minijuego activo y su registro al volver al tablero. |
| mg440 · Rebaño revoltoso | — | — | — | — | — | — |
| mg441 · Arrebato de estrellato | — | — | — | — | — | — |
| mg442 · Domina las dominadas | — | — | — | — | — | — |
| mg443 · Vías de la suerte | — | — | — | — | — | — |
| mg445 · Carritos y globitos | — | — | — | — | — | — |
| mg446 · Retaguardia | — | — | — | — | — | En tres ejecuciones nativas se enlazó y se volvió al tablero. Ver [MAPA §6.1](MAPA.md#61-identificar-el-rel-activo-y-la-postura-de-cada-asiento). |

## Duelo (11)

| Escena o minijuego | Carga y termina en wasm | Imagen = nativo/Dolphin | Sonido | Controles (pose y botones) | En línea | Notas |
|---|---|---|---|---|---|---|
| mg100 · Cuenta de pasajeros | — | — | — | — | — | — |
| mg101 · Tala con maña | — | — | — | — | — | — |
| mg102 · A toda pizza | — | — | — | — | — | — |
| mg104 · Atajo para abajo | — | — | — | — | — | — |
| mg106 · Sintonía sincronizada | — | — | — | — | — | — |
| mg107 · Plaza de rebotes | — | — | — | — | — | — |
| mg108 · Como borregos | — | — | — | — | — | — |
| mg109 · Duelo en vuelo | — | — | — | — | — | — |
| mg110 · Carrera a la bandera | — | — | — | — | — | — |
| mg111 · Pistoleros | — | — | — | — | — | — |
| mg112 · Memoria tutifruti | — | — | — | — | — | — |

## Uno contra tres (5)

| Escena o minijuego | Carga y termina en wasm | Imagen = nativo/Dolphin | Sonido | Controles (pose y botones) | En línea | Notas |
|---|---|---|---|---|---|---|
| mg300 · Frutas voladoras | — | — | — | — | — | — |
| mg301 · Troncazos | — | — | — | — | — | — |
| mg302 · Hombre al agua | — | — | — | — | — | — |
| mg303 · Aeróbics idénticos | — | — | — | — | — | — |
| mg304 · Las escondidas | — | — | — | — | — | Se enlazó en tres ejecuciones nativas. Los registros terminan sin mostrar la salida. Ver [MAPA §6.1](MAPA.md#61-identificar-el-rel-activo-y-la-postura-de-cada-asiento). |
