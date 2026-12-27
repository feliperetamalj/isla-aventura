# Isla Aventura · en línea de 4 con rollback

Encargo de isla-red (H4 del ROADMAP, PLAN § 5). Modelo: Tanques BR (`docs/tanques/BR-EN-LINEA.md`) con una diferencia de fondo: **el
servidor no corre el juego** (el Pro es el servidor del sitio; el juego es el wasm de wiiparty-recomp). El servidor es un
**secuenciador**: fija el cuadro final de cada entrada, la reparte y cierra los cuadros; las pantallas comparan sus huellas entre sí
(consenso en el servidor) y el estado para reparar o volver lo sube la pantalla de referencia.

Archivos: `server/isla/salas.js` (salas + secuenciador, mensajes `il.*`), `web/app/isla/net/rollback.js` (rollback sobre el simulador),
`web/app/isla/net/red.js` (pantalla: WebSocket + instantáneas por HTTP), `web/app/isla/net/simfalso.js` (simulador falso con la
misma interfaz que el wasm), `server/isla/red.test.js` (prueba de punta a punta en tiempo virtual, en `npm test`).

## Contrato del simulador (lo que el adaptador del wasm tiene que dar)
| | |
|---|---|
| `cuadro(entradas, rehecho)` | corre hasta el próximo retrace. `entradas[s]` = `Uint8Array(15)` de `frame_input.h` (el `entrada.paquete` de isla-ctrl) o `null` (canal sin mando: CPU). `rehecho` = cuadro de un rollback (no hace falta dibujar ni sonar) |
| `huella()` | u32 del estado (memoria de la Wii + runtime). Cada 30 cuadros |
| `guardar()` / `restaurar(t)` | punto para el rollback (una ficha cualquiera: con `WP_PAGE_LOG` de isla-vm puede ser el id de `state::mark`). Uno cada 5 cuadros, hasta ~3 s atrás |
| `olvidarAntes(t)` (opcional) | el rollback ya no volverá a puntos anteriores a la ficha `t` (la más vieja que queda): el wasm los libera (`wp_olvidar_antes`). Restaurar una ficha invalida las posteriores (como `state::rewind`): el rollback las suelta y las rehace |
| `exportar()` / `importar(bytes)` | estado COMPLETO en bytes (reparar un desvío, volver tras un corte o una recarga). Raro: al comienzo y al pedirlo el servidor (§ Instantáneas) |
| `partes(punto)` (opcional) | lo mismo que `exportar()` desde un punto guardado y de a trozos (generador): la red pide uno por paso y el juego no se detiene. Termina en `false` si el punto ya no está |
| `cpu(asiento)` | desde este cuadro la CPU del juego juega ese asiento (MAPA.md § 7: `IsCpu = 1` en `0x8023198c + 0x30·i`; si es su turno, el adaptador lo aplica en cuanto el turno termine, de forma determinista) |
| `falta()` | nombre del archivo que el juego pide y que esta pantalla aún no tiene (o `null`) |
| `fin()` | resultado de la partida (JSON corto) cuando el juego terminó, o `null`. Con el wasm (`net/simwasm.js`, `clasificarIsla`): en el estado 22 de los resultados de `mr001` (MAPA § 5.1 y «Ejemplo de lectura», isla-re-astra) `{ orden, puesto, distancia }`; queda pegado al estado (va en `guardar`/`restaurar`) |

## Cómo funciona
- **Entradas**: cada pantalla registra la suya para el cuadro presente + `R` (retardo de entrada, adaptativo: § Costo), **solo si
  cambió**, como `[f, hex]` (los 15 bytes en hexadecimal, más hasta 4 muestras extra de acelerómetro al agitar (6 bytes c/u, `wp_entrada_acel`), con puntero y acelerómetro cuantizados sin pérdida: § Costo). El servidor la pone en su cuadro final (si ese ya está cerrado, el siguiente libre; `il.mov` al dueño) y la
  reparte en el acto. Las demás predicen repitiendo la última entrada y corrigen con rollback.
- **Frente**: el servidor cierra los cuadros a la hora del reloj − `HOLGURA` (8 cuadros); lo cerrado ya no cambia. Cada 30 cuadros
  manda `il.cf {f, a, l}` (acuse por asiento y lo temprano que llegó la entrada más temprana).
- **Reloj**: el de Tanques BR (cotas seguras con `il.cf`) más una: si hasta la entrada más temprana llegó tarde, la pantalla va
  atrasada al menos eso y se adelanta. Sin esto, con ida larga y reloj atrasado sus entradas se movían siempre y nunca podía avalar
  una huella (aquí las huellas son de las pantallas, no del servidor).
- **Huellas y consenso**: tras `il.cf f`, cada pantalla que ya tiene todo lo propio hasta f en su cuadro final manda `il.h {f, h}`.
  Cuando están todas (o pasan 60 cuadros), gana la mayoría (empate: la de mejor racha). Las distintas reciben `il.desvio` y esperan el
  estado. Huellas viejas que vengan en camino después de servirle el estado se ignoran.
- **Instantáneas**: el servidor le pide a la **referencia** (conectada, sin esperar estado, mayor racha de huellas coincidentes)
  `il.sube`; ella exporta su estado tras su última huella avalada y lo sube por HTTP (`POST /api/isla/instantanea?partida&f`,
  comprimido con gzip y mandado desde un trabajador de un solo uso, sin `Blob` (`net/gzip.js`): en WebKit los ~100 MB sueltos de un `Blob`
  viven en el proceso de red hasta que se recolecta; el servidor lo guarda opaco, máx. 64 MB). Quienes esperan reciben `il.snap {f, regs, a}` y lo
  bajan (`GET /api/isla/instantanea?partida`, cabecera `X-Isla-Cuadro`). Si la referencia no empieza a subir en 8 s (20 s si sigue mandando su atraso con `il.va`; o no termina en 45 s: `llegaInstantanea`; son 20–25 MB), se le pide a otra (la que llegue tarde también vale si es más nueva que la guardada); si no hay
  ninguna, sirve la última guardada (o el comienzo, f = −1: la pantalla rehace desde su estado inicial). Con una sola persona
  conectada sube además una por minuto de juego (su vuelta tras recargar); con varias, cada 5 minutos, solo para acotar los registros guardados. Exportar la devuelve a esa huella y rehace hasta el presente:
  si con eso queda más de 300 cuadros atrás, se pone al día sola y no pide el estado de otra (que se atrasaría igual al subirlo).
- **Pantallas que no alcanzan 60 cuadros/s**: cada pantalla dice su atraso y su cuadro cada 0,5 s (`il.va {atraso, c}`) y la partida va al ritmo de la
  más lenta, sin bajar de 30 cuadros/s: el servidor corre la hora de comienzo a lo más la mitad del tiempo que pasó desde la última vez
  (`il.sigue {startsAt, ritmo, suave, desde}`, desde 12 cuadros de atraso). Ese freno se descuenta de a poco (`SUAVE_MS`; `suave` = lo que falta, `desde` =
  la hora del servidor en que empezó) con la misma cuenta en el servidor y en las pantallas: de golpe, la que va al día se detenía. Mientras hay
  freno la pantalla no recorta su adelanto (la holgura dura más y parece que sobra). Si van TODAS atrás, esa parte se corre entera y de golpe.
  A la que corre a menos de 30 cuadros/s (el servidor lo mide cada 2 s con `c`) no se la espera, y la partida va al ritmo de la más lenta de las otras:
  esperarla bajaba a las demás a 37 y ella igual se saltaba partes. Esa pide el estado de otra (`il.snap {atraso, c}`) cuando pasan 20 s sin bajar su atraso a la mitad (y no lo carga si es más
  viejo que lo suyo). Si ninguna va 60 cuadros más adelante que ella (más lo que avanzó la última que pidió, mientras el estado subía), el servidor
  contesta `il.solo` y nadie sube nada: sigue con lo que tiene. Una versión vieja de la pantalla no manda `il.va` y cuenta como al día.
  Ese atraso sale del reloj de la pantalla: el servidor lo compara con el que calcula con su propia hora y el cuadro `c`, y usa el menor (con un
  reloj 8 % rápido la hora se corría de más, el frente se detenía y la partida retrocedía).
- **Carga tapada**: el juego parte en negro y sin sonido hasta que la escena está lista (`simwasm.tapado()`). Esos cuadros se corren con todos los
  mandos quietos en todas las pantallas, así que no dependen de nadie: van a toda velocidad, sin esperar su hora, y la pantalla de carga sigue
  puesta hasta la hora del primer cuadro destapado (`rb.quietos`). Un relevo por la CPU anterior a ese cuadro se aplica en él, y los estados que se
  suben son del último tapado en adelante. Las entradas viajan igual durante la carga, aunque ahí no cuenten: así el retardo ya está ajustado al
  destaparse. Si antes de esa hora sobran más de 2 s, además **calienta**: corre los 12 cuadros siguientes sin dibujo ni sonido y vuelve
  (la primera vez que se corren cuestan el doble). Al rehacer desde el comienzo vale lo mismo.
- **Cargas de disco**: si el juego pide un archivo que la pantalla no tiene, no simula ese cuadro y manda `il.falta`; el servidor
  detiene el frente en frente + 20 (`il.pausa {f, motivo: 'falta:s'}`) y, cuando llega `il.listo`, sigue con una nueva hora de
  comienzo (`il.sigue {startsAt}`: el cuadro de la pausa cae 3 s después).
- **Pausa** (entre turnos): `il.pausa {pausa: true|false}`; la del anfitrión vale sola, la de los demás por mayoría. Mismo mecanismo
  que la carga. La sostienen los menús abiertos: sigue al cerrarlo el anfitrión, al dejar de haber mayoría, si la mayoría lo pide, o cuando
  quien la sostenía se va, vuelve de un corte o pierde su asiento a los 60 s. La pantalla decide si el juego está entre turnos antes de ofrecerla.
- **Corte**: el asiento queda quieto (su último paquete sin botones, acelerómetro en 0 y sin la bandera de movimiento: el Wii Remote
  emulado pone su reposo, `wiimote.cpp`; el puntero queda donde estaba) y tiene **60 s** para volver (`il.snap`); si no, abandono.
  Quien vuelve después (o tras un reinicio del servidor) recibe `il.fin {motivo: 'fuera'}` y la pantalla se lo dice. Con el celular fuera
  del navegador sin que se corte el WebSocket (4 y 20 s, también con el reloj monótono detenido) la partida sigue al volver, sin desvíos.
- **Abandono** (`il.leave`, o corte sin vuelta): registro `[f, 'cpu']` → todas las pantallas llaman `sim.cpu(s)` en ese mismo cuadro.
  El `il.leave` lo manda la pantalla (`shell/play.js`, `irse`), una sola vez, al salir, al cancelar la carga o con un error; no el
  trabajador, que al salir ya está cortado.
  El quieto y el relevo van **después del último registro ya repartido** del asiento (si no, uno futuro, p. ej. A + 3,5 g, reactivaba
  el canal; isla-re-astra 22-12 18:05). La sala sigue mientras quede una persona; si no queda ninguna, `il.fin {motivo: 'abandono'}`. Quien se va pierde: la
  partida queda escrita en su perfil en el acto, en el último puesto (`estadisticas.abandono`; el resultado por consenso de después no la cambia).
- **Final**: el rollback guarda con cada huella el resultado de ese cuadro (`sim.fin()`, se recalcula al rehacer) y la pantalla manda
  `il.fin {f, r}` con el de la primera huella avalada que lo tenga (nunca el de un cuadro predicho: un rollback podía cambiar el ganador,
  isla-re-astra 23-12, `pipeline/isla/estudio/probar_fin.mjs`); el servidor lo da por
  bueno (y llama `alTerminar`, para logros y estadísticas) cuando todas las conectadas mandaron el mismo resultado. El consenso se
  revisa también cuando alguien se va o se corta (si no, quien faltaba por votar dejaba la sala en partida para siempre), y el
  resultado ya visto viaja en la cabecera de la instantánea (`simWasm.exportar`: 16 bytes + JSON), para que quien vuelve después del
  estado 22 también vote.
- **Reloj de pared del servidor**: el frente usa `Date.now()`; si salta (el WSL del Asus lo corrige de golpe ~1,2 s), las pantallas
  (reloj monótono) quedan adelantadas y la calibración las trae de vuelta en un `il.cf`. El límite de 120 mensajes por segundo del
  hub (`server/hub.js`) medía su ventana con el reloj de pared: tras un salto atrás no se reiniciaba en ~2 s y **descartaba
  entradas** (desvío). Ahora usa `performance.now()`.

## Protocolo (`il.*`)
Cliente → servidor: `il.create {visibility, motor, modo}`, `il.join {code, motor}`, `il.leave`, `il.list`, `il.ready {ready}`, `il.invite {username}`,
`il.ping {rtt}`, `il.nivel {nivel}` (anfitrión, en la sala: 0 Novato, 1 Intermedio por omisión, 2 Avanzado), `il.mg {mg}` (anfitrión, en una sala de Minijuegos), `il.start` (anfitrión), `il.in {partida, d: [[f, hex], …] (≤ 8)}`, `il.h {partida, f, h}`, `il.snap {partida}`,
`il.pausa {partida, pausa}`, `il.falta {partida, f}`, `il.listo {partida}`, `il.fin {partida, f, r}`.

Servidor → cliente: `il.state {sala}`, `il.pings`, `il.salas {salas, mia}`, `il.left`, `il.invited`, `il.start {partida, seed, startsAt,
holgura, cada, humanos, nivel, mg, motor, asientos: [{username, name, mii} | {cpu: true}]}` (personas en los asientos 0…humanos−1; canal k = asiento k),
`il.in {partida, s, d}`, `il.mov {partida, de, a}`, `il.cf {partida, f, a, l}`, `il.desvio {partida, f}`, `il.sube {partida}`,
`il.snap {partida, f, regs, a, startsAt, pausa}`, `il.espera | il.vuelve | il.sale {partida, s}`, `il.pausa {partida, f, motivo} | {votos, quiere}`,
`il.sigue {partida, startsAt}`, `il.solo {partida}`, `il.fin {partida, motivo: 'fin'|'abandono'|'fuera', resultado}`. `WSR_ISLA_RED=0` lo apaga.

## El mismo motor
Dos motores distintos se desvían y uno no lee el estado del otro. Cada pantalla manda al crear o entrar la marca del suyo (`net/version.js`: carpeta del
motor + reglas de la red + ETag de `wiiparty.wasm`, que cambia sola al instalar otro; `REGLAS` se sube a mano cuando cambia qué entrada se aplica en
cada cuadro) y la sala guarda la de quien la creó. Con otra marca, `il.join` responde `otro_motor` y la
pantalla muestra el aviso y vuelve a la lista. Una página anterior a esto no manda marca: solo entra con otras iguales. `il.start` lleva la marca: quien
recarga después de instalarse otro motor no vuelve a la partida, ve el aviso y la CPU toma su asiento. Las salas usan el mismo motor que en
local (`baseEnLinea()` en `shell/motor.js`, hoy `recomp54`) y `version.js` pregunta por esa misma carpeta. `?motor=53` vuelve al anterior también en línea:
tienen que abrir esa dirección todas las pantallas de la sala, porque con la normal reciben el aviso y no entran. A diferencia de local, si el motor falta no hay respaldo.

## Para la presentación
```js
import { crearRedIsla } from './net/red.js';
const red = crearRedIsla({ ws: app.ws, start /* il.start */, yo /* asiento */, sim /* adaptador del wasm */,
  entrada: (f) => entrada.paquete(yo + 1, f), reanudar /* true si vuelve tras recargar */ });
red.paso();                 // una vez por cuadro de 60 Hz
red.on('aviso', (a) => …);  // { tipo: 'corte' | 'espera' | 'vuelve' | 'sale' | 'desvio' | 'carga' | 'espera-carga' | 'pausa' | 'voto' | 'sigue', s? }
red.on('fin', (m) => …);    // il.fin del servidor
red.pausa(true); red.atraso(); red.salir(); red.cerrar(); red.dbg;
```

## En el sitio (23-12)
- **Entrar y la sala** (`web/app/isla/net/sala.js`, rutas `islaOnline` e `islaSala` en `main.js`, invitación `il.invited`): molde de
  Tanques BR con los paneles de `shell/online.js` (crear pública/amigos/privada, código, salas abiertas, volver a la partida en curso) y
  una caja por asiento (Mii, listo, ping, «Tu control», invitar). Al `il.start` abre `islaPlay` con los asientos de la partida (mismos
  Mii en el mismo orden en cada pantalla) y `{ enLinea: { start, yo, reanudar } }`.
- **Motor en línea** (`web/app/isla/net/enlinea.js`, `islaEnLinea({ isla, ws, start, yo })`): misma interfaz que el motor de
  `shell/motor.js` (play.js no cambia). Con el simulador (`isla.sim` + `isla.dibujar`) la red corre en la página. Con el wasm la red
  corre **dentro del trabajador** (`net/trabajadorRed.js` + `net/simwasm.js`, versión del navegador del `simwasm.mjs` de isla-vm): el
  rollback llama al juego síncrono y la página solo reenvía los `il.*`, la muestra propia y lo que la red manda al servidor
  (`isla.red(tipo, datos)`). Probado en `server/isla/red.test.js` (dos pantallas por el puente, con copia estructurada como `postMessage`).
- **De a uno** (`recomp/fila.js`): el juego lee el disco con XHR síncrono dentro de `wp_cuadro`, y WebKit puede hacer sonar un
  temporizador durante esa espera. Mensajes, temporizador de la red e instantánea bajada pasan por la fila: nadie corre un cuadro
  con otro a medias (el de afuera volvía al punto del de adentro y la partida quedaba negra).
- **Enganchado**: `recomp/trabajador.js` atiende `red.*` con `simWasm`, `isla.red()` lleva la red al trabajador, `shell/play.js` usa
  `islaEnLinea` si hay `params.enLinea` y el menú muestra «En línea» con `?isla=enlinea`.
- **Modo Minijuegos** (sala con `modo: 'minijuegos'`): el anfitrión elige el minijuego y `il.start` lo trae en `mg`; cada pantalla entra
  directo (`wp_arranque_mg`). En los de 1 contra 3 el asiento que juega solo es `seed % humanos`; en los de 1 contra 1 no se empieza con
  más de dos personas. El resultado son los puestos que deja el juego en sus fichas (`clasificarMinijuego`, `null` = no jugó), por el mismo
  consenso que la partida entera; al terminar se vuelve a la sala. El ranking guarda el minijuego de cada partida: se ve por minijuego, el
  general de todos o el de Isla Aventura (`/api/isla/ranking?minijuegos=`).
- **Avisos**: la pantalla recibe `{ tipo: 'red', aviso: { tipo, s } }` (corte, espera, vuelve, sale, desvío, carga, pausa, voto).
- **Arranque directo** (ESTADO-WASM § 4): las pantallas piden lo mismo (`shell/arranque.js`); la red avisa `{ tipo: 'arranque', estado }`
  al cambiar y no suena hasta que el tablero (`mr001`) está enlazado. Quien vuelve con un estado exportado no lo pide.

**Pantalla lenta** (23-12, juego real v5 en el tablero): cada paso de la red corre a lo más los cuadros que caben en ~100 ms (mínimo 2,
máximo 30) y dibuja el último; el temporizador de «pantalla dormida» cuenta desde que el paso termina (antes, un paso de más de 200 ms
mandaba la entrada quieta del propio jugador). En línea `play.js` pide un paso por refresco.

## Costo del rollback (23-12)
isla-vm midió (22-12 22:16) que con entrada analógica la predicción falla siempre y se rehacían ~5,5 cuadros por cuadro: no cabe en el
iPhone (3–4 cuadros del juego por cuadro, isla-rend). Cada registro ajeno que llega `t` cuadros tarde cuesta `t` cuadros rehechos (más
lo que haya hasta el punto de rollback anterior). Cuatro cambios en `net/red.js`:
1. **Adelanto mínimo.** La calibración del reloj (la de Tanques) dejaba a la pantalla en cualquier punto de una franja de `R + H`
   (~10) cuadros: cada cuadro de adelanto de más es un cuadro rehecho por cada registro ajeno. Ahora el servidor manda en `il.cf`
   también `m` (lo más tarde que llegó un registro de cada asiento en la ventana) y la pantalla va lo más atrás que puede: el registro
   más tardío llega `MARGEN` (2) cuadros antes del frente (si llega tarde, se adelanta en el acto; si sobra más de 3 en 4 ventanas, se
   atrasa).
2. **Retardo de entrada adaptativo** (como Boxeo y Básquet, pero medido): con el adelanto mínimo, un registro ajeno llega a una
   pantalla `≈ 2·ida − R` cuadros tarde (solo depende de la ida de ESA pantalla y de su `R`). Cada pantalla mide esa tardanza (p75 de
   los registros ajenos) y ajusta su `R` para dejarla en **0** en los minijuegos y en el tablero
   (ver «Fluidez»; el rollback queda solo de red de seguridad). La tardanza se mide contra la hora de la partida (menos 2 cuadros de holgura), no
   contra el cuadro propio: la pantalla atrasada los veía llegar temprano, bajaba su `R` y al ponerse al día rehacía más. `R` entre 2 y 12 (200 ms) en minijuegos y
   20 en el tablero; al cambiar `R` la pantalla se corre lo mismo (el registro propio sigue cayendo en el mismo cuadro del servidor:
   ningún registro movido). `sim.tablero()`: en el wasm, la escena activa no es un `mg…` (`net/simwasm.js`, `escena()`).
3. **Cuantización sin pérdida** (`cuantizar` en `net/rollback.js`): puntero y acelerómetro viajan (y se predicen) a la resolución que
   el Wii Remote emulado del runtime realmente usa: puntos de la cámara IR `lround(512 − x·225,5)` / `lround(486 + y·225,5)` y cuentas
   del acelerómetro `lround(512 + a·104)` de 0 a 1023 (`wiimote.cpp`). Comprobado con 300 000 muestras al azar: los mismos puntos IR
   visibles y las mismas cuentas que sin cuantizar (el juego ve exactamente lo mismo), y es idempotente. La entrada propia también
   entra cuantizada (es el mismo registro), así que todas las pantallas usan la misma muestra.
4. **Rehacer sin dibujar**: `simWasm.cuadro(entradas, rehecho, dibuja)` llama `wp_dibujar(1)` solo en el último cuadro de cada paso
   (los rehechos y los nuevos intermedios de una puesta al día no se dibujan; los nuevos sí suenan).
5. **Ritmo** (isla-opus56 23-12: Safari redondea el reloj a 1 ms y el cuadro presente avanza 0 o 2 a destiempo): la pantalla va con
   un cuadro de holgura y muestra **exactamente uno nuevo por paso** mientras vaya de 1 a 3 cuadros atrás; de 4 a 30 se pone
   al día de a 3 por paso como máximo (ver «Fluidez») y más atrás, de una vez. En la red virtual (reloj de ms enteros, como Safari), desde el comienzo: pasos con 0 / 1 / 2+ cuadros nuevos 58 / 7 696 /
   174 → 12 / 7 776 / 140 (10 ms) y 86 / 7 695 / 178 → 47 / 7 755 / 158 (60 ms); lo que queda de 2+ son los ajustes de R y del reloj.
   Como va un cuadro más atrás, también se rehace menos.
Además, un **punto de rollback cada 2 cuadros** (antes 5: el rollback vuelve al punto anterior a la tardanza, en promedio
`(cadaSnap − 1)/2` cuadros de más) y la ventana de puntos baja de 180 a 120 cuadros (2 s: lo más viejo que se exporta es la última
huella avalada, ~30–60 cuadros atrás). Con un punto por cuadro baja ~0,4 más; decidir con la memoria del wasm en el A18 (isla-rend).

Medido (`ISLA_RED_MEDIR=1 node --test --test-name-pattern=medir server/isla/red.test.js`; 4 pantallas, simulador falso con 3 rondas,
bot con puntero y acelerómetro que cambian en cada cuadro = el peor caso; ida ± 10 ms de vaivén; promedio de las 4 pantallas):

| Ida | Antes (R = 2, punto cada 5, sin holgura) | Ahora (por omisión) | Tablero | Minijuegos | R | Punto cada cuadro |
|---|---|---|---|---|---|---|
| 10 ms | 2,14 | **0,03** | 0,04 | 0,03 | 4 | 0,02 |
| 30 ms | 4,93 | **1,44** | 0,51 | 1,55 | 5 | 1,00 |
| 60 ms | 8,31 | **1,57** | 1,16 | 1,63 | 9 | 1,22 |
| 100 ms | 12,95 | **1,71** | 1,94 | 1,68 | 14 | 1,28 |

(cuadros rehechos por cuadro simulado; R al final, en el tablero; 0 registros movidos y 0 desvíos en todas). Lo que queda en el
tablero es el comienzo de la partida (R arranca en 2 y sube en la primera ventana); después las tardanzas del tablero quedan en −1/−2
(nada que rehacer). Solo con el adelanto mínimo y el retardo ya baja a 3,4–3,9; la cuantización casi no cambia este bot (cambia de
verdad en cada cuadro), sí con el ruido fino de los sensores del teléfono. Barrido `ISLA_RED_SEMILLAS=1-40`: 40/40 sin fallas.
**El precio:** el retardo de entrada de cada pantalla ≈ su ida y vuelta (p. ej. 100 ms de ida → ~200 ms en los minijuegos).

**La pantalla real** (`scripts/e2e-isla-red-sala.mjs`, Asus, 23-12 10:55, `WSR_LAG_MS=100` `WSR_JITTER_MS=20`): menú → «En línea» →
crear sala → la otra entra con el código y queda lista → «Comenzar» → partida con el simulador detrás de `?isla=simulador,enlinea`
hasta «Fin de la partida» → «Volver a la sala». Chrome con teclado (Enter sostenido) + WebKit iPhone 15 apaisado con el botón A táctil
sostenido: en la sala «Tu control» y el ping de las dos; la partida llegó al fin en las dos (85 s), el servidor escribió el resultado
por consenso (ranking: 1 partida por cuenta, un solo ganador), 0 desvíos, 0 excepciones.

**Juego real con la red nueva** (23-12 12:58, `scripts/e2e-isla-red.mjs` con `E2E_MOTOR=wasm`, build web de las 10:04, 2 Chrome + 2
WebKit iPhone, 50 ± 10 ms, 90 s, bot que pulsa A cada 40 cuadros): **0 desvíos**, 151–172 huellas avaladas por consenso en cada
pantalla, 75–200 rollbacks en ~5 200 cuadros, 10–16 registros movidos (arranque), 3 pantallas se pusieron al día con instantáneas
(Chrome cargado, `paso()` hasta 1,7–3,3 s con 4 juegos a la vez en el Asus). Retardo adaptativo y cuantización no cambian nada del
consenso entre Chrome y WebKit.
Alcance (corregido el 24-12): esta corrida y las de 18 min de ese banco (`net/prueba.js`) corrieron sin imagen y sin el arranque directo, así
que partían en el título y no se sabe si llegaron al tablero. Valen para la red y el consenso, no para el dibujo ni para el juego en la isla.

**Con el juego real en una máquina que no lo tiene** (24-12 20:11): con `E2E_SITIO=<carpeta del motor en el sitio>` el script pone un intermediario delante del servidor
local, que baja del sitio (`E2E_BASE`, cuenta `E2E_USER`/`E2E_PASS`) cada archivo del juego la primera vez que se pide y los borra al terminar; la página, la red y el
servidor son los del árbol, y anota la huella del motor que bajó. Primera corrida, en un Mac, sala corta de 2 (Chrome + WebKit iPhone, con imagen, motor actual): tablero,
un minijuego y una recarga, **0 desvíos**, 152 MB.

**En el A18** (isla-rend 23-12, RENDIMIENTO § Rollback; jsc, sin dibujo, punto cada 2): sin rehacer 2,4 ms p50 y 6,9 p95 por cuadro;
rehaciendo 2 cuadros 7,7 y 16,4. Con el dibujo (8–12 ms) un minijuego con objetivo 2 no cabe en 16,7 ms, así que el objetivo bajó a 1 (desde el 26-12 es 0: «Fluidez»).
Red virtual, cuadros rehechos por cuadro en minijuegos con objetivo 2 → 1: 30 ms 1,55 → 0,62 · 60 ms 1,63 → 0,65 · 100 ms 1,68 → 0,42
(la tabla de arriba es con objetivo 2). La separación de huellas que se vio en esa medición era del build sin el parche 9; con él
rehacer da la misma huella (isla-vm, `pipeline/isla/recomp/estado/rehacer.mjs`).

### Fluidez (26-12)
En un teléfono en línea iba a 30–59 cuadros por segundo y en local a 60. Medido en `mg441` con dos pantallas (Chrome + WebKit perfil iPhone en el
mismo equipo, 40 ± 10 ms, `?fps=1`): WebKit mostraba 55 por segundo en local y 7 en línea, aunque en línea calculaba 49. Dos causas:
- **Lo que se rehace.** Con objetivo 1 los minijuegos rehacían 0,3–1,0 cuadros por cuadro. Con 0, casi nada.
- **Ponerse al día de una.** Con más de 3 cuadros de atraso se hacían todos en un paso y se mostraba el último; ese paso largo la dejaba atrás
  otra vez y no salía. De a 3 por paso como máximo sigue mostrando; de a 2, a 60 Hz, no
  alcanzaba si el cuadro pasa de ~6 ms (el paso ocupa dos refrescos y en ellos vencen dos cuadros).
- **Un equipo que no alcanza.** Si cada cuadro del juego cuesta más de 10,5 ms, de a 3 tampoco se pone al día y solo se pierde imagen: va de a 1 hasta
  los 20 cuadros de atraso en el tablero y hasta los 14 en los minijuegos. Desde los 12 el servidor frena la partida a su ritmo. Con 14 (hasta el 27-12) el freno la dejaba justo en el límite y
  seguía saltando de a 3. Red virtual, 40 ± 10 ms, 5 ms para mostrar, cuadros mostrados por segundo con 14 → 20 (en paréntesis, los que avanza el
  juego): las dos a 17 ms 36 → 45 (48 → 46) · una a 18 ms y otra a 4: la lenta 25–28 → 37–42, la rápida 48 → 45 (48 → 45). Con 24 o 30 se ve
  apenas mejor y la lenta queda 23 cuadros atrás en vez de 20 (con 14, 14): su propio toque se ve ese tanto después.
  Por eso en los minijuegos sigue en 14 y sin la espera de abajo: ahí van las cifras de antes (36).
  Un tirón (al entrar al tablero, ~25 cuadros seguidos de 25 a 173 ms) la deja más atrás que eso: si venía al día, igual va de a 1 hasta 2,5 s
  (`PACIENCIA_MS`), lo que tarda el servidor en frenar. Si pasado ese rato sigue más atrás, corre como antes. En sala de 2 (Chrome y WebKit), primeros
  12 s del tablero, dos pares: Chrome 25 → 44 y 36 → 45 imágenes por segundo, WebKit 18 → 32 y 31 → 34. El precio: en el tablero el juego avanza a
  47–50 cuadros por segundo en vez de 54–55 (mediana): es el freno.

La página da un paso por refresco. El refresco que se pierde mientras corre un paso lento se recupera en el siguiente (antes se botaba); dos pasos en
el mismo refresco dibujan dos veces y se ve uno: de 60 a 31–34 por segundo en la simulación del bucle.

Red virtual, 2 y 4 pantallas, 40 ± 10 ms, 3 semillas; una pantalla lenta con tirones de 150 ms y 4 ms para mostrar cada paso. Cuadros mostrados por segundo
(mediana) según lo que cuesta cada cuadro del juego: 7 ms 43–54 → 58–59 · 10 ms 14–37 → 55–58 · 12 ms 8–10 → 50–56. Las otras pantallas siguen en 59.
Con 5 ms para mostrar, de a 3 → de a 1: 14 ms 32 → 45 · 16 ms 19 → 47. Ahí el juego entero va a 54 y 48 cuadros por segundo (de a 3: 59 y 55), y esa pantalla
ve la partida ~9 cuadros atrás.
**El precio:** 1–2 cuadros más de retardo de entrada (17–33 ms). Lo cuida el caso «una pantalla con cuadros de 10 ms…» de `server/isla/red.test.js`.

## Pendiente
- Medir en el iPhone la red con dibujo y la memoria de los puntos, y cuánto para la referencia al subir la instantánea de cada minuto: en el
  banco (Chrome con GPU, juego real, 23-12) la peor llamada `il.sube` tardó 74 ms, con 93,4 MB de estado que viajaban como 1,7 MB en gzip al comienzo; en un minijuego son 20–25 MB (25-12).
  En una sala de tablero (26-12, Chrome con dos navegadores en el equipo) el peor paso al entregar el estado fue de 472–596 ms con el motor v5.13 (exporta entero y rehace) y
  de 95–100 ms con el v5.14 (por partes).

## Mediciones
(`server/isla/red.test.js`, simulador falso, tiempo virtual; ver la bitácora para el barrido `ISLA_RED_SEMILLAS=1-40`)
| Caso | Desvíos | Resultado |
|---|---|---|
| 4 personas, 40 ± 10 ms | 0 | mismo `il.fin` en las 4 = `sim.fin()` de cada una |
| 100 ± 20 ms, 2 % retransmisiones, relojes ±600 ms, tirones, corte de 3 s | 0 | quien vuelve carga la instantánea de la referencia |
| 2 personas + 2 CPU, pausa de 5 s, cargas de 2,5 s | 0 | todas esperan la carga y la pausa |
| abandono | 0 | la CPU toma el asiento en el mismo cuadro en todas |
| corte de 65 s | 0 | tras 60 s la CPU toma el asiento |
| desvío forzado en una pantalla | 1 (detectado) | se repara con la instantánea y termina igual |
| el reloj del servidor salta 1,2 s | 0 | las pantallas se recalibran solas |

Barrido `ISLA_RED_SEMILLAS=1-100` (1–4 personas, 40–130 ms, vaivén, retransmisiones, relojes, tirones, cortes, cargas): 0 desvíos.

**Navegadores reales** (`scripts/e2e-isla-red.mjs`, Asus, 22-12 ~17:00; 2 Chrome + 2 WebKit iPhone 15 apaisado, `WSR_LAG_MS=100`
`WSR_JITTER_MS=20`, la pantalla 2 recarga a los 20 s y vuelve con la instantánea, la 3 se va a los 25 s y la CPU toma su asiento;
simulador falso): 6 de 6 corridas con el mismo resultado en las 3 que siguen, el de cada simulación, 0 desvíos y 0 excepciones
(con `E2E_CARGA=1500`: 3 cargas, las 4 esperan). Rollbacks ~1 por cuadro, 13–15 cuadros rehechos en promedio (máx. 87–89 tras un
salto del reloj del WSL), `paso()` 0,1–0,2 ms prom. y ≤ 1 ms p99 (simulador falso: mide la red, no el juego).

**Con el juego real** (23-12 03:19, Asus con carga ~10, `E2E_MOTOR=wasm E2E_ASSETS=… WSR_LAG_MS=20 WSR_JITTER_MS=5 E2E_MAX_S=90`; build
web v3 de isla-recomp con el acumulado 8 de isla-vm; 2 Chrome + 2 WebKit iPhone, sin imagen ni sonido, desde el arranque del juego con
un bot que pulsa A cada 40 cuadros): **0 desvíos**, 147–171 huellas avaladas por consenso en cada pantalla. Las dos Chrome quedaron
> 300 cuadros atrás y se pusieron al día con la instantánea exportada por un WebKit (wasm → gzip → servidor → otro motor): sin desvíos
después. `paso()` 24–68 ms prom., p99 0,2–1 s (4 juegos a la vez en una máquina cargada, sin GPU): el ritmo de verdad se mide en el A18.
