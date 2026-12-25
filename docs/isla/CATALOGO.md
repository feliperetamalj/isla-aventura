# Isla Aventura · Catálogo y reglas de SUPE01

## 1. Modo y evidencia

Isla Aventura corresponde a `mr001.rel` (módulo 4). La tabla de modos en `0x801ddbe0`
tiene registros de siete palabras. El modo 0 admite de una a cuatro personas. La selección
del menú y el traspaso de la partida se describen en [MAPA §§5–7](MAPA.md).
Se verificaron las reglas en el código del DOL y de los REL aportados. Los recuentos
de casillas se contrastaron con los atributos de los modelos de camino y cueva de `map.brres`.

## 2. Selección de minijuegos [Leído]

Las direcciones de `mr001` usan la base de análisis del [mapa](MAPA.md). La comprobación estática de las 88 filas de SUPE01 dio **57 candidatos distintos para Isla**. Los identificadores y las subcategorías coinciden con las 57 fichas revisadas. Son **41 de cuatro jugadores** (13 A, 14 B y 14 C), **11 duelos** y **5 de uno contra tres**. Esto prueba que son elegibles antes del filtro de historial. No implica que se hayan ejecutado los 57.

- `mr001@0x802f93f0`, estado 7, pide 5 al empezar la ronda. `0x80353cd0` lo convierte en tipo 0 para el sorteo y activa el bit `0x40` de `0x802f5d4c`. Ese bit también se usa en la primera ronda. La elección del último tiene su propia condición.
- En una casilla de minijuego, `0x80302980` llama a `0x8032c770`. La rama `0x8032cb9c` traduce 11 a tipo 3 (duelo) y 13 a tipo 2 (uno contra tres). Ninguna de estas rutas solicita dos contra dos.
- El DOL `0x80007a90` recorre 88 registros de 32 bytes desde `0x801dd0e0`. Exige tipo coincidente en `+8` y byte no nulo en `+0x19`. Para modos inferiores a 18 aplica las exclusiones de `0x80208078` salvo en el modo 5 y de `0x80208098` salvo en el 7. En el modo 0 ninguna exclusión quita candidatos de los tres tipos anteriores.
- En `0x80353cd0`, según el contador `0x80240924` sea 0, 1 o al menos 2, hay un 30 %, 70 % o 100 % de probabilidad de **intentar primero una entrada sin marcar**. `0x80354358–68` pasa los argumentos 0 y 1 a `0x80354910`, que consulta `0x8000a3c0`. El byte por fila en `0x802408c0` lo marca `0x8000a370` desde `inst@0x802fb500`. Al confirmar, `mr001@0x80355430` pone el contador a cero si la entrada estaba sin marcar, o lo incrementa si ya estaba marcada.
- Si se omite ese intento o faltan opciones, `0x80354320` prueba umbrales 99, 5, 3 y 1 en orden. `0x80354910` acepta ausentes del historial o índices mayores o iguales al umbral. `0x8000a1c0` busca desde el más reciente y `0x8000a020` registra también el alias si existe. La longitud en `0x801de014 + 4 × tipo` es 20 para la ronda (índice 5), 6 para duelos y 3 para uno contra tres. Con más de dos candidatos, la mezcla consume 20 intercambios aleatorios por candidato antes de `Rand_U32() % n`.
- **Fase final.** Al superar la bola de pinchos, `0x80318a70` marca el éxito y `0x803010a0` deja en cero el umbral del obstáculo. En la siguiente selección de ronda, `0x802fd230 → 0x80308910` lee ese cero. `0x80302050` elige a quien esté más lejos de la puerta. A igual distancia, queda detrás quien tenga más camino pendiente dentro de la cueva. Si persiste el empate, se sortea entre los humanos empatados o, si todos son CPU, entre esas CPU. Incluso un candidato único consume un sorteo.
- **Elección del último.** `0x803539f0` activa `selector+0x308`. `0x80353cd0` pide una opción de cada subcategoría A/B/C. La CPU espera de 12 a 41 evaluaciones a 60 Hz y elige al azar cuando la interfaz queda libre. `0x8035583c` sustituye el ID provisional por el elegido. Los [ensayos de la ruleta](MAPA.md#62-capturas-de-ruleta-retos-y-puerta-final) cubren los empates y el relevo a CPU.

**Contraste con Juego libre.** En el menú en español se identificó cada casilla
por el rótulo que aparece al apuntarla. Al comparar los identificadores por tipo
con la salida de `catalogo.py`, coincidieron los 41 de cuatro jugadores, los 11
duelos y los 5 de uno contra tres, sin duplicados. Para reproducir una selección
hay que usar la página, fila y columna observadas. El orden numérico de los
identificadores no corresponde al de la cuadrícula.

## 3. Reglas del tablero [Leído en mr001]

- **No hay final por número de turnos.** En `0x802f93f0`, estado 5, el contador de ronda en `+0x1ec` se incrementa hasta 99 y se queda en 99. El juego continúa. Al terminar los movimientos, el estado `0x0e` consulta `0x80301ff0` (fin, byte `+0xe8` del gestor). Si sigue la partida, vuelve al estado 5 o al 7 para un minijuego de casilla. `0x802ff3e0` activa el fin cuando `0x80329040` lo indica para la ficha, sin comparar el número de ronda.
- **Historial.** Al volver de un evento se conserva el número de ronda. Desde la ronda 99 se reutiliza la última posición del historial de cada asiento. [Prueba del contador y de los cierres en PowerPC](MAPA.md#62-capturas-de-ruleta-retos-y-puerta-final).
- **Orden y dados.** `0x802f9a60` obtiene el puesto por asiento del DOL `0x8000ff10` y `0x803029c0` fija el orden y el dado extra. `0x80327cc0` guarda puesto y dado en la ficha (`+0x2e0`, `+0x2e4`). El primer puesto recibe oro de 1 a 6, el segundo plata de 1 a 3, el tercero bronce de 1 a 2 y el cuarto solo el dado normal de 1 a 6. `0x80331a00` omite el dado ausente. `0x80333300` obtiene una cara con el generador global (DOL 0x8006b3f0) módulo 6 y `0x80333660` la traduce al valor del dado. En el estado 2 de `0x80330890`, el humano tira con una nueva pulsación de A (`0x800`) o cuando la magnitud de la aceleración leída por `0x80066d60` alcanza 3,0. La CPU espera hasta superar `SecToFrames(0.7)`. A 60 Hz, si controla la ficha desde el principio de la espera, tira en la [evaluación 43 de ese estado](MAPA.md#72-cómo-comprobar-el-relevo-en-el-siguiente-turno). Dos resultados iguales y no nulos en una tirada normal permiten un dado normal más. Se conserva la suma y se desactivan los dobles para esa tirada adicional.
- **Casillas.** El lector `0x80329a40` traduce el atributo `ms_type` antes de guardar el tipo en `nodo+0x40`. La ruta principal tiene 72 casillas numeradas, **35 normales**, 12 de avance (+4, +5 o +6, cuatro de cada), tres de retroceso (−4), seis de minijuego, cuatro de evento, dos de dinosaurio, cuatro de tornado, dos de caída al volcán y cuatro de ovni. La cueva tiene ocho, cinco normales, dos de +4 y una de salida. Se excluyen la partida y los nodos de paso. Los tipos de origen 10 y 11 se convierten en tipos internos 9 y 10. El tipo interno 11 corresponde al efecto temporal de −4.
- **Cueva.** El historial usa el nodo de referencia mientras la ficha está en un nodo con la bandera 0x20000. Caer en el volcán guarda la casilla de caída. Fallar el cruce guarda el nodo situado tres enlaces después del inicio del cruce. Al pasar por el final de la cueva o caer en la casilla de salida, la ficha vuelve a su referencia. [Comprobación en Dolphin y direcciones](MAPA.md#51-tablero-en-memoria-y-traspaso-a-instrucciones).
- **Eventos.** `0x802fb280` registra los manejadores. `0x80307cf0` filtra por fase, tipo y máscara y llama al método virtual `+0x0c`. Avance y retroceso usan `0x8030bb80`. El tipo 4 distingue las estatuas (`0x8031b110`), el cambio temporal del camino (`0x803171c0`) y la salida de la cueva (`0x8031ce20`). `0x8032dc40` sustituye el tipo de las casillas especiales afectadas y `0x80317820` aplica −4. `0x80300f20` cuenta los fines de turno hasta restaurar el camino. Los tipos 5, 6, 7 y 8 activan respectivamente dinosaurio (`0x8030e470`), tornado (`0x8031e940`, excluye rivales en la cueva y en la partida), caída al volcán (`0x8031d4a0`) y ovni (`0x80320a10`).
- **Minijuegos de casilla.** `0x80300750` comprueba empate y victoria de quien inició el reto. Si gana el duelo avanza siete y el rival retrocede siete. Si gana en solitario contra tres avanza diez. Perder o empatar no da desplazamiento.
- **Obstáculos.** Muro desde 4 (`0x80315400`), cruce del volcán desde 3 (`0x8033dc30`). Este cruce con tirada es distinto de caer en una casilla de tipo 7.
- **Bola de pinchos.** Se tira un dado contra un umbral común que empieza en 5. Un fallo cancela los pasos restantes de quien tiró y devuelve todas las fichas del tramo al mismo punto. El umbral baja a 4, 3 y 2 tras los fallos y se mantiene en 2 hasta superar la prueba. Quien lo alcanza o supera sigue avanzando con los pasos pendientes. El umbral queda en cero y en la ronda siguiente se activa la elección del último. Ver `0x80318a70` y `0x803010a0` en [MAPA §6.2](MAPA.md#62-capturas-de-ruleta-retos-y-puerta-final).
- **Puerta final.** Se gana con una suma de al menos 6. Al llegar se tira un dado normal. Si la ficha empieza el turno en la puerta, `0x803290d0` detecta la marca `0x400` y los tres primeros puestos suman su dado extra. Con dobles se tira un tercer dado normal y se conserva la suma anterior. `0x803141c0` compara con 6 y, si se alcanza el umbral, `0x80329030` marca `ficha+0x326`. Véase la [prueba de los dados de la puerta](MAPA.md#62-capturas-de-ruleta-retos-y-puerta-final).
- **Resultados.** Quien abre la puerta queda primero. `0x802fe930` y `0x802fef40` ordenan al resto por distancia a la meta. Con la misma distancia, comparten puesto y se presentan en orden de asiento. Para las fichas de la cueva se usa la referencia del volcán. [Comprobación de empates](MAPA.md#62-capturas-de-ruleta-retos-y-puerta-final).

- **Puente colgante.** `0x802fb620 → 0x803369b0` registra las marcas de los dos extremos. La acción `0x80337890` sigue el primer enlace de salida con `0x800000` o el primero de entrada con `0x1000000` (`0x8032d0c0` y `0x8032d760` respectivamente). Al terminar el cruce, `0x80327d30` coloca la ficha en destino. En el tablero de la ronda 2 se comprobó la conexión del nodo 101 al 103 y la vuelta del 103 al 101.
- **Liana.** `0x802fb620` registra la marca `0x200000` y `0x80336200` muestra la instrucción `m001_120e` cuando corresponde. `0x80334ed0` pide a `0x80327fb0` un solo dado normal sin bonificación. Al terminar, guarda el resultado de `0x80332380` en el evento +0x28. Sigue el primer enlace una vez y luego una vez por punto del dado. Conserva los pasos pendientes de la ficha (+0x300), los pone a cero durante el salto y los repone con `0x80328de0` tras colocarla en destino.
- **Camino de cajas.** En la travesía con elección, `0x80339fb0` llama a `0x8033b460`. La instrucción `m001_130e` indica apuntar y pulsar A. `0x8037bfe0` asigna al selector el canal del asiento y registra dos opciones. `0x8037c650` marca la primera y confirma, `0x8037c660` confirma la segunda. Tras la salida del selector se copia la elección a evento+0x4c. Recién entonces `0x8033a0e0` sortea el lado peligroso entre dos y `0x8033a0ec` el paso entre tres. Si coinciden lado y paso y existe el objeto de caída, se borran los pasos pendientes. La rama sin elección omite esos dos sorteos.

El lector común del puntero consulta la posición en `0x803479e0` y el flanco de botones en
`0x80347a14`. `0x80347b58` aplica la máscara de +0x1fc, inicializada a `0x800` (A) en
`0x80345870`. Falta contrastar en ejecución el salto y la confirmación de cada opción.
Para el cambio de humano a CPU durante la elección, ver [MAPA §7.1](MAPA.md#71-contrato-para-un-abandono-confirmado).

Los tres primeros niveles de CPU están disponibles al comenzar. Las condiciones para Experto,
Maestro y los dos extras están en [MAPA, anexo B §§3.3–3.4](MAPA.md).

## 4. Comprobación por minijuego y rol

La lista con las direcciones y los controles se genera fuera de Git. Desde la raíz del proyecto,
con los datos locales de SUPE01 y la ficha de controles ya generada, ejecutar

```sh
mkdir -p ~/WiiPartyRE/re-isla
python3 -B pipeline/isla/estudio/catalogo.py > ~/WiiPartyRE/re-isla/catalogo.json
```

Si falta la ficha, `node pipeline/isla/input/tabla-controles.mjs` escribe el JSON por la salida
estándar. Guardarlo fuera del repositorio. El verificador admite como argumentos la raíz
del material y la ruta a ese JSON. Por defecto busca `~/WiiPartyRE` y
`~/wsr-assets-isla/input/minijuegos.json`. Solo lee archivos y escribe en la salida estándar.

Para generar la lista de módulos de [MAPA §6.1](MAPA.md) con el índice dinámico
de una compilación propia, definir `BUILD` con su directorio y ejecutar

```sh
python3 -B pipeline/isla/estudio/catalogo.py --wasm "$BUILD/games/wiiparty/modules_index_isla.cpp" > ~/WiiPartyRE/re-isla/modulos.txt
```

Se imprime un nombre por línea, sin extensión. El orden de los descriptores
determina qué binario se carga cuando se comparte código. En H2 se obtuvieron
62 nombres. Comprobar además que cada archivo exista en el paquete. El índice
también enumera módulos que podrían haberse omitido de la compilación.

Para preparar una copia de prueba del disco, generar localmente las dependencias
por escena y la lista de rutas relativas a la raíz del disco extraído.

```sh
python3 -B pipeline/isla/estudio/catalogo.py --carpetas > ~/WiiPartyRE/re-isla/carpetas.txt
python3 -B pipeline/isla/estudio/catalogo.py --archivos > ~/WiiPartyRE/re-isla/archivos.txt
```

`--carpetas` da una línea por escena con su REL y las carpetas propias o
referenciadas por rutas literales en el código. La fila `main` incluye las
carpetas comunes completas, también las miniaturas, idiomas y sonido, porque
hay rutas que se construyen en ejecución. La fila `alineacion` añade archivos
vecinos alcanzados al redondear una lectura a 32 bytes. Para calcularlos se usa
el orden físico de `sys/fst.bin` y el desplazamiento en palabras de cada entrada.
Un vecino leído de esta forma no requiere otro módulo WebAssembly.

`--archivos` reúne esas rutas y `sys/`. En SUPE01 se obtuvieron 4359 archivos
(785 032 342 bytes), incluidos 11 vecinos. El generador conserva los REL que pide
el juego aunque dos escenas usen el mismo binario WebAssembly. La lista cubrió
las 481 rutas distintas de `files/` observadas en cinco registros nativos.
En otros 14 ensayos de Juego libre se revisaron 8697 lecturas de 653 rutas
distintas. Todas estaban en el recorte y ninguna se registró como ausente.
Los registros solo sirvieron para contrastar la selección.

[Medido en Chromium con GPU] Con el disco recortado y 62 módulos WebAssembly,
el guion de 30 000 cuadros llegó a los resultados de *Suerte pirotécnica*.
Coincidieron con la referencia nativa las 223 huellas disponibles. Esta prueba
cubre ese recorrido. Para comprobar los demás, mantener el FST original y
probar el recorte en una copia aparte. Al faltar un archivo, `disc::read`
puede dejar ceros en el destino. Revisar también los avisos de archivos ausentes.

Cada entrada local incluye el nombre, los roles, la dirección exacta de la fila, la subcategoría
y la confirmación de elegibilidad. El verificador compara los IDs y tipos con el DOL y
los 62 pares de rol y pantalla de instrucciones con `inst.rel`, en el orden del original.
También comprueba las tres subcategorías y cuenta las llamadas directas a los accesores
de mando del DOL en cada REL. Las referencias incluyen pausa y resultados.
Una referencia aislada a DPD no demuestra que el minijuego pida apuntar.

La postura y los botones por rol se contrastan con las filas de 24 bytes de `inst.rel` desde
0x769b0, las texturas de instrucciones y los identificadores `MGnnn_cont`. Para estudiar una
diferencia, comparar las llamadas adicionales con la base común del [anexo D §A.3](MAPA.md).
El juego puede consultar muestras crudas de KPAD o acceder al estado indirectamente. La
confirmación en código de cada fila se refiere al sorteo. La prueba física de los controles
es independiente.

De los 57 minijuegos, 24 usan el mando de lado, 12 requieren apuntar y 22 tienen al menos un rol vertical. Un minijuego combina dos posturas según el rol. En total se contrastaron 62 fichas de control.

**Cruceta de lado.** El Wii Remote sostenido de lado (punta a la izquierda) gira la cruceta 90°. La flecha ARRIBA de la pantalla es el bit DERECHA del mando, ABAJO = IZQUIERDA, IZQUIERDA = ARRIBA, DERECHA = ABAJO. Coincide con el mapa de mandos del propio wiiparty-recomp (`engine/src/input/padmap.cpp`, `turned[]`). `CRUZ_LADO` en `web/app/isla/input/entrada.js`.
