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
| Tirada normal, dados extra y dobles | — | — | — | — | — | Dolphin, ronda 6. Se observaron 4 y 1 para J4 y dobles de 2 para J3. Falta capturar la tirada adicional antes del cruce. |
| Casilla de avance | — | — | — | — | — | Dolphin, ronda 6. J4 llegó a una casilla de avance y apareció cinco casillas más adelante al cambiar el turno. |
| Casilla de retroceso | — | — | — | — | — | — |
| Duelo | — | — | — | — | — | — |
| Uno contra tres | — | — | — | — | — | — |
| Estatuas | — | — | — | — | — | — |
| Cambio temporal del camino | — | — | — | — | — | — |
| Dinosaurio | — | — | — | — | — | — |
| Tornado | — | — | — | — | — | — |
| Caída al volcán y salida de la cueva | — | — | — | — | — | Dolphin con cuatro CPU. J4 cayó en la ronda 4 y salió en la 6 por el nodo de paso. [Posición y referencia](MAPA.md#51-tablero-en-memoria-y-traspaso-a-instrucciones). Falta observar la salida al caer en la casilla de evento. |
| OVNI | — | — | — | — | — | — |
| Muro | — | — | — | — | — | — |
| Liana | — | — | — | — | — | Comparar los pasos pendientes antes y después del salto con dado normal. |
| Camino de cajas | — | — | — | — | — | Dolphin, ronda 7. J4 pasó de la entrada con cinco pasos pendientes a la salida sin pasos. Falta capturar la elección. Probar ambas opciones con puntero y A y verificar el relevo según [MAPA §7.1](MAPA.md#71-contrato-para-un-abandono-confirmado). |
| Cruce del volcán | — | — | — | — | — | Dolphin, ronda 6. J3 sacó 1, perdió los pasos restantes y pasó a la cueva. Falta comprobar el éxito. |
| Bola de pinchos | — | — | — | — | — | Dolphin, ronda 8. J2 sacó 1 contra 5. J1, J2 y J3 retrocedieron al mismo punto y el umbral bajó a 4. Falta comprobar el éxito y el mínimo de 2. |
| Fase final, ruleta y elección del último | — | — | — | — | — | [MAPA §6.2](MAPA.md#62-capturas-de-ruleta-retos-y-puerta-final) describe cómo preparar las capturas de ruleta, retos y puerta. |
| Puerta final | — | — | — | — | — | Dolphin con cuatro CPU. Tras colocar a J3 en la puerta se activó la victoria y se pasó a resultados. Faltan las caras y el puntero de la ficha ganadora. [210 casos aislados por captura](MAPA.md#62-capturas-de-ruleta-retos-y-puerta-final). |
| Pausa entre turnos y reanudación | — | — | — | — | — | Dolphin, ronda 2 con cuatro CPU. Se observaron dos cambios de turno ordinarios. En [la prueba aislada del diálogo](MAPA.md#71-contrato-para-un-abandono-confirmado) pasaron 48 casos por captura. Falta pausar y reanudar en sala. |
| Desconexión y relevo por CPU | — | — | — | — | Falla | En Node persistió una sacudida tras el corte y una entrada futura reactivó el canal. Tras corregir la espera de archivos, las ocho exportaciones conservaron el relevo. [Casos y prueba aislada del dado](MAPA.md#72-cómo-comprobar-el-relevo-en-el-siguiente-turno). Pendiente repetir en sala con el juego completo. |
| Resultados y desbloqueos | — | — | — | — | — | Dolphin llegó al estado 22. [108 clasificaciones y 16 configuraciones de control](MAPA.md#62-capturas-de-ruleta-retos-y-puerta-final) por captura en pruebas aisladas. [Cuatro condiciones y suma](MAPA.md#35-prueba-aislada-de-los-cuatro-desbloqueos). Falta contrastar la presentación, el guardado y los logros por cuenta. |
| Guardado y regreso al menú | — | — | — | — | — | — |

## Cuatro jugadores (41)

| Escena o minijuego | Carga y termina en wasm | Imagen = nativo/Dolphin | Sonido | Controles (pose y botones) | En línea | Notas |
|---|---|---|---|---|---|---|
| mg400 · Carrera de caballos | — | — | — | — | — | — |
| mg401 · Fotógrafo | — | — | — | — | — | Dolphin, ronda 9. Coincidieron el módulo activo y el solicitado. El traspaso conservó el nuevo umbral de la bola y el historial de las cuatro fichas con CRC válido. |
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
| mg422 · Helicópteros rivales | — | — | — | — | — | Dolphin, ronda 8. El módulo activo coincidió con el solicitado y el CRC fue válido. La marca de juego apareció en inst antes del regreso al tablero y se conservó en mr001. |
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
| mg437 · Descenso tormentoso | — | — | — | — | — | Dolphin, ronda 6 con cuatro CPU. Coincidieron el minijuego solicitado y el módulo cargado. Al volver, el registro incluía mg437 y J4 conservó la posición en la cueva. |
| mg438 · Carrera intergaláctica | — | — | — | — | — | — |
| mg439 · Canción de cuna | — | — | — | — | — | En Dolphin, ronda 4, se observó el minijuego activo y su registro al volver al tablero. |
| mg440 · Rebaño revoltoso | — | — | — | — | — | — |
| mg441 · Arrebato de estrellato | — | — | — | — | — | — |
| mg442 · Domina las dominadas | — | — | — | — | — | — |
| mg443 · Vías de la suerte | — | — | — | — | — | — |
| mg445 · Carritos y globitos | — | — | — | — | — | Dolphin, ronda 7. Coincidieron el minijuego solicitado y el módulo activo. Se conservaron las distancias previstas de J3 y J4 y el registro incluyó mg445 al volver al tablero. |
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
