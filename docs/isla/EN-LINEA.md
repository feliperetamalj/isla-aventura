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
| `exportar()` / `importar(bytes)` | estado COMPLETO en bytes (reparar un desvío, volver tras un corte o una recarga). Raro: al comienzo, al pedirlo el servidor y una vez por minuto en la referencia |
| `cpu(asiento)` | desde este cuadro la CPU del juego juega ese asiento (MAPA.md § 7: `IsCpu = 1` en `0x8023198c + 0x30·i`; si es su turno, el adaptador lo aplica en cuanto el turno termine, de forma determinista) |
| `falta()` | nombre del archivo que el juego pide y que esta pantalla aún no tiene (o `null`) |
| `fin()` | resultado de la partida (JSON corto) cuando el juego terminó, o `null`. Con el wasm (`net/simwasm.js`, `clasificarIsla`): en el estado 22 de los resultados de `mr001` (MAPA § 5.1 y «Ejemplo de lectura», isla-re-astra) `{ orden, puesto, distancia }`; queda pegado al estado (va en `guardar`/`restaurar`) |

## Cómo funciona
- **Entradas**: cada pantalla registra la suya para el cuadro presente + `RETRASO` (2), **solo si cambió**, como `[f, hex]` (los 15
  bytes en hexadecimal). El servidor la pone en su cuadro final (si ese ya está cerrado, el siguiente libre; `il.mov` al dueño) y la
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
  comprimido con gzip en la pantalla; el servidor lo guarda opaco, máx. 64 MB). Quienes esperan reciben `il.snap {f, regs, a}` y lo
  bajan (`GET /api/isla/instantanea?partida`, cabecera `X-Isla-Cuadro`). Si la referencia no sube en 8 s, se le pide a otra; si no hay
  ninguna, sirve la última guardada (o el comienzo, f = −1: la pantalla rehace desde su estado inicial). La referencia sube además
  una por minuto de juego (vuelta de la única persona tras recargar).
- **Cargas de disco**: si el juego pide un archivo que la pantalla no tiene, no simula ese cuadro y manda `il.falta`; el servidor
  detiene el frente en frente + 20 (`il.pausa {f, motivo: 'falta:s'}`) y, cuando llega `il.listo`, sigue con una nueva hora de
  comienzo (`il.sigue {startsAt}`: el cuadro de la pausa cae 3 s después).
- **Pausa** (entre turnos): `il.pausa {pausa: true|false}`; la del anfitrión vale sola, la de los demás por mayoría. Mismo mecanismo
  que la carga. La pantalla decide si el juego está entre turnos antes de ofrecerla.
- **Corte**: el asiento queda quieto (su último paquete sin botones) y tiene **60 s** para volver (`il.snap`); si no, abandono.
- **Abandono** (`il.leave`, o corte sin vuelta): registro `[f, 'cpu']` en el frente → todas las pantallas llaman `sim.cpu(s)` en ese
  mismo cuadro. La sala sigue mientras quede una persona; si no queda ninguna, `il.fin {motivo: 'abandono'}`.
- **Final**: el rollback guarda con cada huella el resultado de ese cuadro (`sim.fin()`, se recalcula al rehacer) y la pantalla manda
  `il.fin {f, r}` con el de la primera huella avalada que lo tenga (nunca el de un cuadro predicho: un rollback podía cambiar el ganador,
  isla-re-astra 23-12, `pipeline/isla/estudio/probar_fin.mjs`); el servidor lo da por
  bueno (y llama `alTerminar`, para logros y estadísticas) cuando todas las conectadas mandaron el mismo resultado.
- **Reloj de pared del servidor**: el frente usa `Date.now()`; si salta (el WSL del Asus lo corrige de golpe ~1,2 s), las pantallas
  (reloj monótono) quedan adelantadas y la calibración las trae de vuelta en un `il.cf`. El límite de 120 mensajes por segundo del
  hub (`server/hub.js`) medía su ventana con el reloj de pared: tras un salto atrás no se reiniciaba en ~2 s y **descartaba
  entradas** (desvío). Ahora usa `performance.now()`.

## Protocolo (`il.*`)
Cliente → servidor: `il.create {visibility}`, `il.join {code}`, `il.leave`, `il.list`, `il.ready {ready}`, `il.invite {username}`,
`il.ping {rtt}`, `il.start` (anfitrión), `il.in {partida, d: [[f, hex], …] (≤ 8)}`, `il.h {partida, f, h}`, `il.snap {partida}`,
`il.pausa {partida, pausa}`, `il.falta {partida, f}`, `il.listo {partida}`, `il.fin {partida, f, r}`.

Servidor → cliente: `il.state {sala}`, `il.pings`, `il.salas {salas, mia}`, `il.left`, `il.invited`, `il.start {partida, seed, startsAt,
holgura, cada, humanos, asientos: [{username, name, mii} | {cpu: true}]}` (personas en los asientos 0…humanos−1; canal k = asiento k),
`il.in {partida, s, d}`, `il.mov {partida, de, a}`, `il.cf {partida, f, a, l}`, `il.desvio {partida, f}`, `il.sube {partida}`,
`il.snap {partida, f, regs, a, startsAt, pausa}`, `il.espera | il.vuelve | il.sale {partida, s}`, `il.pausa {partida, f, motivo} | {votos, quiere}`,
`il.sigue {partida, startsAt}`, `il.fin {partida, motivo: 'fin'|'abandono', resultado}`. `WSR_ISLA_RED=0` lo apaga.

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
- Falta enganchar: `recomp/trabajador.js` → `Object.assign(acciones, accionesRed(() => simWasm(M, { audio })))`; `recomp/isla.js` →
  `red: (tipo, datos) => llamar('red.' + tipo, datos)` alimentando la salida de audio con `pcm`; `shell/play.js` → `islaEnLinea` si
  `params.enLinea`; `shell/menu.js` → «En línea» con `?isla=enlinea`; `shell/simulada.js` → devolver `{ sim, dibujar }`.

## Pendiente
- Tablero: lockstep con retraso fijo en vez de rollback si el rollback del wasm cuesta mucho (decidir con los números de isla-vm:
  costo de `state::mark/rewind` y ms por cuadro rehecho). Hoy: rollback en todo, `RETRASO` 2.
- Enchufar el adaptador del wasm (isla-vm/isla-recomp) y repetir el e2e con el juego de verdad; medir `exportar` y el rollback en el A18.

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
