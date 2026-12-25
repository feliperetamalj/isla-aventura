// Isla Aventura (GPL-3.0) · una partida ENTERA con 1–4 personas, sin navegador: arranque directo → tablero → minijuegos → resultados → lo que sigue.
// Cada persona es un robot con semilla que solo usa lo que la PANTALLA TÁCTIL ofrece en ese momento (controlesDe: el control más pobre) por la capa de entrada del SITIO (web/app/isla/input/entrada.js: teclas y puntero → la muestra de 15 bytes)
// según la tabla de controles y los avisos de escena que usa play.js (recomp/eventos.js). Las CPU van sin mando, como en el sitio.
// Busca trabas: escena o tablero que no avanza, minijuego que no termina, caída del wasm, partida que no llega a resultados, guardado que no se escribe.
//   WP_DETERMINISTIC=1 WP_DETERMINISTIC_TURBO=1 WP_REL_DIR=<build>/rel node partida-humanos.mjs <wiiparty.js> <personas 1–4> <semilla> [cuadros máx.=500000]
//     NIVEL=2 · DISCO=~/WiiPartyRE/disc · TABLA=~/wsr-assets-isla/input/minijuegos.json · TRAS=12000 (cuadros después del resultado)
//     SALIDA=<carpeta>: ahí queda el estado (zlib) de cada punto y de cada traba: h<personas>-s<semilla>.estado; si existe, SIGUE desde él
//     SEGUNDOS=s: al pasar s segundos, guarda en el próximo punto (solo en el tablero) y sale con 3 → repetir el mismo comando para seguir
//     DIBUJAR=1: arma también el dibujo (sin DIBUJAR la partida es la misma y va mucho más rápido)
//     PUERTA=1: en el primer minijuego deja a los cuatro en la puerta final (el bloque del tablero, MAPA § 6.1): el final completo en minutos.
//       Es una intervención: sirve para probar el final, el guardado y lo que sigue; no cuenta como partida natural.
//     DESPUES=menu|otra: qué responde J1 al diálogo final (menu). Con «otra», termina al llegar al primer minijuego de la partida nueva
//   Salidas: 0 terminó · 1 no terminó en el máximo · 3 cortada por tiempo · 4 traba o caída
// El robot se resiembra en cada punto (semilla + cuadro): seguir desde un punto da la misma partida que correrla de una vez (salvo el corte por tiempo,
// que agrega un punto fuera de la cuenta para soltar el cupo pronto).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { crearSimWasm, estadoTablero } from './simwasm.mjs';
import { crearEntradaIsla } from '../../../../web/app/isla/input/entrada.js';
import { crearTabla } from '../../../../web/app/isla/input/tabla.js';
import { crearRobot } from './robot.mjs';
import { vigilarPartida } from '../../../../web/app/isla/recomp/eventos.js';

const [js, hTxt, semTxt, maxTxt = '500000'] = process.argv.slice(2);
const H = +hTxt, SEMILLA = +semTxt, MAX = +maxTxt;
if (!js || !(H >= 1 && H <= 4) || !Number.isInteger(SEMILLA)) { console.error('uso: node partida-humanos.mjs <wiiparty.js> <personas 1–4> <semilla> [cuadros]'); process.exit(2); }
const casa = (p) => p.replace(/^~/, os.homedir());
const SALIDA = casa(process.env.SALIDA ?? '/tmp/isla-partidas'), SEGUNDOS = +(process.env.SEGUNDOS ?? Infinity), TRAS = +(process.env.TRAS ?? 12000);
const PUNTO_CADA = 18000;
// cuadros sin avanzar que cuentan como traba (a 60/s): los minijuegos más largos con la persona quieta duran ~20 000
const TOPE = { mg: 26000, inst: 7200, mr001: 7200, otra: 3600 };
fs.mkdirSync(SALIDA, { recursive: true });
const nombre = `h${H}-s${SEMILLA}`, archivo = path.join(SALIDA, `${nombre}.estado`);
const nand = fs.mkdtempSync(path.join(os.tmpdir(), 'isla-partida-'));
process.on('exit', () => fs.rmSync(nand, { recursive: true, force: true }));

const sim = await crearSimWasm({ js, disco: casa(process.env.DISCO ?? '~/WiiPartyRE/disc'), nand: `${nand}/nand` });
const M = sim.M, leer = M._wp_leer, u32 = (p) => leer(p, 4) >>> 0;
const entrada = crearEntradaIsla({ asientos: 4, tabla: crearTabla(JSON.parse(fs.readFileSync(casa(process.env.TABLA ?? '~/wsr-assets-isla/input/minijuegos.json'), 'utf8'))) });

let robots, vigilar;
const resembrar = () => { entrada.soltarTodo(); vigilar = vigilarPartida(leer); robots = Array.from({ length: H }, (_, n) => crearRobot(entrada, n, SEMILLA, sim.cuadroActual)); };

// ---- arranque o seguir desde un punto
const log = (t) => console.log(`[${nombre}] ${t}`);
const comprimir = (a) => { fs.writeFileSync(`${a}.tmp`, zlib.deflateSync(sim.exportar(), { level: 1 })); fs.renameSync(`${a}.tmp`, a); };
if (fs.existsSync(archivo)) { sim.importar(zlib.inflateSync(fs.readFileSync(archivo))); log(`sigue desde el cuadro ${sim.cuadroActual}`); }
else {
  const ids = M._malloc(16);
  for (let i = 0; i < 4; i++) for (let b = 0; b < 4; b++) M.HEAPU8[ids + 4 * i + b] = ((0x10000 + i) >>> (8 * b)) & 0xff;   // invitados 0…3
  M._wp_arranque(H, +(process.env.NIVEL ?? 2), ids, 1);
}
resembrar();

// el avance del tablero: estado de la tarea, ronda y las distancias a la meta (MAPA § 6.2)
function avance() {
  const t = estadoTablero(leer);
  if (t === null) return '-';
  let m = u32(0x800030c8);
  for (let i = 0; i < 64 && u32(m) !== 4; i++) m = u32(m + 4);
  const T = u32(u32((u32(u32(m + 0x10) + 0x30) & ~1) + 0x14) + 0x1c8), B = u32(T + 0x1d4), G = B ? u32(B + 0x98) : 0;
  return `estado ${t} ronda ${u32(T + 0x1ec)}${G ? ` faltan ${[0, 1, 2, 3].map((i) => u32(G + 0x1f4 + 4 * i) | 0).join(',')}` : ''}`;
}
// PUERTA=1: casilla y nodo de referencia de cada asiento = 96 (la puerta) en el bloque que el tablero restaura al volver, con su CRC-32
let puerta = process.env.PUERTA !== '1', respondiendo = false;
function ponerEnPuerta() {
  const P = 0x80231d81, largo = u32(P - 8), crc = () => zlib.crc32(Uint8Array.from({ length: largo }, (_, i) => leer(P + i, 1) & 0xff)) >>> 0;
  const poner = (p, v) => { for (let b = 0; b < 4; b++) M._wp_escribir8(p + b, (v >>> (24 - 8 * b)) & 0xff); };
  if (largo !== 0x6b0 || crc() !== u32(P - 4)) salir(4, `PUERTA: el bloque del tablero no calza (largo ${largo})`);
  const antes = [0, 1, 2, 3].map((i) => u32(P + 0x30 + 0x1a0 * i));
  for (let i = 0; i < 4; i++) { poner(P + 0x30 + 0x1a0 * i, 96); poner(P + 0x34 + 0x1a0 * i, 96); }
  poner(P - 4, crc());
  log(`PUERTA: casillas ${antes} → 96`);
}
// después del resultado J1 cierra la gráfica (abajo ×6 y A) y responde el diálogo final (estado 26: arriba = otra partida; si no, vuelve al menú)
// (sin puntero: en el diálogo manda sobre la cruceta, y apuntando fuera de los botones la A no hace nada)
function responderFinal(f) {
  const as = entrada.asiento(1), k = f % 240, dialogo = estadoTablero(leer) === 26, tecla = dialogo && process.env.DESPUES === 'otra' ? 'ArrowUp' : 'ArrowDown';
  if (k < (dialogo ? 20 : 120)) { if (k % 20 === 0) as.tecla(tecla, true); if (k % 20 === 6) as.tecla(tecla, false); }
  if (k === 140) as.toque('A');
}
function guardados(d = nand) {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? guardados(path.join(d, e.name)) : e.name === 'wiiparty.bin' ? [`${fs.statSync(path.join(d, e.name)).size} B`] : []));
}

const t0 = performance.now(), seg = () => (performance.now() - t0) / 1000, minijuegos = new Map();
let escena = null, desde = sim.cuadroActual, marca = '', fin = null, cuadrosFin = 0, ultimoPunto = sim.cuadroActual, puntoPuerta = false;   // una sola vez: guardar vuelve a avisar la escena
const salir = (codigo, texto) => {
  log(`${texto} · cuadro ${sim.cuadroActual} · huella ${sim.huella().toString(16)} · ${seg().toFixed(0)} s · memoria ${(M.HEAPU8.length / 1048576).toFixed(0)} MB, proceso ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB · guardado ${guardados().join(', ') || 'no'}`);
  log(`minijuegos: ${[...minijuegos].map(([k, v]) => `${k} ${v.join('/')}`).join(' · ') || 'ninguno'}`);
  process.exit(codigo);
};
while (sim.cuadroActual < MAX) {
  const f = sim.cuadroActual, t = (f * 1000) / 60;
  if (respondiendo && escena === 'mr001') responderFinal(f);
  else for (let n = 0; n < H; n++) robots[n](f, escena);
  try { sim.cuadro([0, 1, 2, 3].map((n) => (n < H ? entrada.paquete(n + 1, f, t) : null)), !process.env.DIBUJAR); }
  catch (e) { salir(4, `CAÍDA en ${escena} (${avance()}): ${String(e?.stack ?? e).slice(0, 1200)}`); }
  for (const ev of vigilar()) {
    if (ev.tipo === 'escena') {
      if (/^mg/.test(escena ?? '') && ev.escena !== escena) { const v = minijuegos.get(escena) ?? []; v.push(f - desde); minijuegos.set(escena, v); }
      if (ev.escena !== escena) log(`${f}: ${escena ?? '-'} (${f - desde}) → ${ev.escena}${ev.mg ? ` mg${ev.mg} roles ${JSON.stringify(ev.roles)}` : ''} · ${avance()}`);
      escena = ev.escena; desde = f; marca = '';
      if (puerta && !puntoPuerta && process.env.PUERTA === '1' && escena === 'mr001' && minijuegos.size && fin === null) { puntoPuerta = true; ultimoPunto = -Infinity; }   // de vuelta con todos en la puerta: guarda ese momento
      if (!puerta && /^mg/.test(escena)) { puerta = true; ponerEnPuerta(); }
      entrada.fijarMinijuego(ev.mg ?? null, ev.roles ?? 0, ev.escena === 'inst');   // como play.js
    } else if (ev.tipo === 'fin') { fin = f; respondiendo = true; entrada.soltarTodo(); entrada.asiento(1).puntero(null); log(`${f}: FIN puestos ${JSON.stringify(ev.puesto)} · guardado ${guardados().join(', ') || 'no'}`); }
    else { if (ev.tipo === 'nueva') respondiendo = false; log(`${f}: ${ev.tipo}`); }
  }
  // después del resultado, la escena «menu» es la salida del diálogo final: el sitio vuelve ahí a su menú (play.js)
  if (fin !== null && (++cuadrosFin >= TRAS || escena === 'menu' || /^mg/.test(escena))) salir(0, `TERMINÓ en ${fin}, después: ${escena} ${avance()}`);
  if (f % 60 === 0) {
    const a = escena === 'mr001' ? avance() : escena;
    if (a !== marca) { marca = a; desde = escena === 'mr001' ? f : desde; }
    const tope = /^mg/.test(escena ?? '') ? TOPE.mg : TOPE[escena] ?? TOPE.otra;
    if (f - desde > tope) { const a4 = path.join(SALIDA, `traba-${nombre}-${f}.estado`); comprimir(a4); salir(4, `TRABA en ${escena}: ${f - desde} cuadros sin avanzar (${avance()}), estado en ${a4}`); }
  }
  if (escena === 'mr001' && fin === null && (sim.cuadroActual - ultimoPunto >= PUNTO_CADA || seg() > SEGUNDOS)) {
    ultimoPunto = sim.cuadroActual;
    comprimir(archivo);
    resembrar();
    log(`punto en ${ultimoPunto} · huella ${sim.huella().toString(16)} · ${avance()} · ${seg().toFixed(0)} s · proceso ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB`);
    if (seg() > SEGUNDOS) salir(3, 'cortada por tiempo');
  }
}
salir(1, `sin resultado en ${MAX} cuadros (${escena}, ${avance()})`);
