// Isla Aventura (GPL-3.0) · los minijuegos de la isla, uno tras otro, con personas simuladas que solo usan los controles táctiles (robot.mjs), sin navegador.
// Llega al primer sorteo del tablero, guarda ese momento y desde ahí juega cada minijuego cambiando el número sorteado (y el tipo y los grupos si es
// duelo o 1 contra 3). Es una intervención: prueba que cada uno carga, empieza, termina y pasa a resultados; no es una partida natural.
//   WP_DETERMINISTIC=1 WP_DETERMINISTIC_TURBO=1 WP_REL_DIR=<build>/rel SALIDA=<carpeta> node recorrer-mg.mjs <wiiparty.js> <semilla> [mg,mg…|todos]
//     SEGUNDOS=s: no empieza otro minijuego pasado ese tiempo (sale con 3; repetir para seguir: SALIDA/recorrido.jsonl dice cuáles faltan)
//     PERSONAS=1–4 (4): los demás son CPU, que sí saben jugar (separa «el juego no termina» de «el robot no sabe ganarlo»). Usar otra SALIDA.
//     SEGUIR=1: repite los que quedaron en TRABA, desde el estado guardado (traba-mgNNN.estado)
//     MEDIR=n: juega solo n cuadros de cada uno y anota el ritmo de la segunda mitad (no prueba que termine)
//   Salidas: 0 todos hechos y terminaron · 3 cortado por tiempo · 4 alguno se trabó o cayó
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { crearSimWasm } from './simwasm.mjs';
import { crearRobot } from './robot.mjs';
import { crearEntradaIsla } from '../../../../web/app/isla/input/entrada.js';
import { crearTabla } from '../../../../web/app/isla/input/tabla.js';
import { vigilarPartida } from '../../../../web/app/isla/recomp/eventos.js';

const [js, semTxt = '1', lista = 'todos'] = process.argv.slice(2), SEMILLA = +semTxt, casa = (p) => p.replace(/^~/, os.homedir());
if (!js) { console.error('uso: node recorrer-mg.mjs <wiiparty.js> <semilla> [mg,mg…|todos]'); process.exit(2); }
const SALIDA = casa(process.env.SALIDA ?? '/tmp/isla-recorrido'), SEGUNDOS = +(process.env.SEGUNDOS ?? Infinity), PERSONAS = +(process.env.PERSONAS ?? 4), MG = 0x80235d8c, TIPO = 0x80235d90, JUGADOR = 0x80231980;
// cuántos grupos tienen gente (u8; lo escribe el tablero en mr001+5c9cc): mg100 y mg110 lo recorren y, si sobra uno, el juego aborta
const EQUIPOS = 0x80235d94;
// cuadros en una misma escena (a 60/s) que cuentan como traba. mg410, mg415 y mg440 tienen un reloj de 5 min (18 000 pasos del juego) y, si nadie cumple el
// objetivo, terminan recién ahí: 18 000 cuadros al ritmo del original, más si el motor no da un paso por retrazado (mira «ritmo»)
const TOPE = 46000, MEDIR = +(process.env.MEDIR ?? 0);
// Pasos del juego, leídos de lo que deja Gfx_EndFrame: OBJETIVO es el retrazado que esperó (no cuenta pasos: si el juego se salta uno, avanza 2) y BUFER es el
// búfer de pantalla, que cambia una vez por paso. Entre dos lecturas: objetivo igual = 0 pasos; búfer cambiado = 1; objetivo movido con el mismo búfer = 2 (la
// lectura cae en la pausa del motor y a veces ve el paso recién en la siguiente). ritmo = pasos por segundo; el original da 60 / divisor
const OBJETIVO = 0x802f5e44, BUFER = 0x802f5e38, FPS = 0x802f5ed0;
fs.mkdirSync(SALIDA, { recursive: true });
const datos = JSON.parse(fs.readFileSync(casa(process.env.TABLA ?? '~/wsr-assets-isla/input/minijuegos.json'), 'utf8'));
const libro = path.join(SALIDA, 'recorrido.jsonl'), sorteo = path.join(SALIDA, `sorteo-s${SEMILLA}${PERSONAS === 4 ? '' : `-p${PERSONAS}`}.estado`);
const hechos = new Set(fs.existsSync(libro) ? fs.readFileSync(libro, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.semilla === SEMILLA && !(process.env.SEGUIR && /^TRABA/.test(x.fin))).map((x) => String(x.mg)) : []);
const pedidos = (lista === 'todos' ? Object.keys(datos) : lista.split(',')).filter((m) => !hechos.has(m));
const nand = fs.mkdtempSync(path.join(os.tmpdir(), 'isla-recorrer-'));
process.on('exit', () => fs.rmSync(nand, { recursive: true, force: true }));
const sim = await crearSimWasm({ js, disco: casa(process.env.DISCO ?? '~/WiiPartyRE/disc'), nand: `${nand}/nand` });
const M = sim.M, u32 = (p) => M._wp_leer(p, 4) >>> 0, poner = (p, v) => { for (let b = 0; b < 4; b++) M._wp_escribir8(p + b, (v >>> (24 - 8 * b)) & 0xff); };
const entrada = crearEntradaIsla({ asientos: 4, tabla: crearTabla(datos) }), t0 = performance.now(), seg = () => (performance.now() - t0) / 1000;

let robots, vigilar, escena, ev, objetivo = 0, bufer = 0, ritmos = {};
// ritmos[escena] = [pasos, cuadros, los que pide el juego]
const ritmo = (n) => { const x = ritmos[n]; return x ? [+(60 * x[0] / x[1]).toFixed(1), x[2]] : null; };
const sembrar = () => { entrada.soltarTodo(); vigilar = vigilarPartida(M._wp_leer); escena = null; robots = [0, 1, 2, 3].slice(0, PERSONAS).map((n) => crearRobot(entrada, n, SEMILLA, sim.cuadroActual)); };
function cuadro() {   // un cuadro con todas las personas; devuelve el aviso de escena si la hubo
  const f = sim.cuadroActual;
  for (const r of robots) r(f, escena);
  sim.cuadro([1, 2, 3, 4].map((n) => (n <= PERSONAS ? entrada.paquete(n, f, (f * 1000) / 60) : null)), true);
  const o = u32(OBJETIVO), x = ritmos[escena] ??= [0, 0, 0]; const b = u32(BUFER); if (o !== objetivo) x[0] += b !== bufer ? 1 : 2; objetivo = o; bufer = b; x[1]++; x[2] = u32(FPS);
  ev = null;
  for (const e of vigilar()) if (e.tipo === 'escena') { ev = e; escena = e.escena; entrada.fijarMinijuego(e.mg ?? null, e.roles ?? 0, e.escena === 'inst'); }
  return ev;
}

let base;
if (fs.existsSync(sorteo)) base = zlib.inflateSync(fs.readFileSync(sorteo));
else {
  const ids = M._malloc(16);
  for (let i = 0; i < 4; i++) for (let b = 0; b < 4; b++) M.HEAPU8[ids + 4 * i + b] = ((0x10000 + i) >>> (8 * b)) & 0xff;
  M._wp_arranque(PERSONAS, +(process.env.NIVEL ?? 2), ids, 1);
  sembrar();
  let antes = null;
  while (sim.cuadroActual < 60000) { cuadro(); const mg = u32(MG); if (escena === 'mr001') { if (antes !== null && mg !== antes && datos[mg]) break; antes = mg; } }
  if (!datos[u32(MG)]) { console.log('no llegué al sorteo'); process.exit(4); }
  base = Buffer.from(sim.exportar());
  fs.writeFileSync(sorteo, zlib.deflateSync(base, { level: 1 }));
  console.log(`ritmo hasta el sorteo: ${Object.keys(ritmos).map((n) => `${n} ${ritmo(n)}`).join(' · ')}`);
  console.log(`sorteo en ${sim.cuadroActual}: mg${u32(MG)} tipo ${u32(TIPO)} · ${seg().toFixed(0)} s`);
}

let mal = 0;
for (const mg of pedidos) {
  if (seg() > SEGUNDOS) { console.log(`cortado por tiempo: faltan ${pedidos.slice(pedidos.indexOf(mg)).join(',')}`); process.exit(3); }
  const traba = path.join(SALIDA, `traba-mg${mg}.estado`), sigue = !!process.env.SEGUIR && fs.existsSync(traba);
  sim.importar(sigue ? zlib.inflateSync(fs.readFileSync(traba)) : base); sembrar();
  const clase = datos[mg].tipo;
  if (!sigue) poner(MG, +mg);
  if (!sigue && clase !== '4') { poner(TIPO, clase === '1c3' ? 2 : 3); (clase === '1c3' ? [1, 1, 0, 1] : [0, 1, -1, -1]).forEach((g, i) => poner(JUGADOR + 0x30 * i + 4, g)); M._wp_escribir8(EQUIPOS, 2); }
  const s0 = seg(), r = { mg: +mg, nombre: datos[mg].nombre, semilla: SEMILLA, personas: PERSONAS, sigue, fin: null, roles: null, inst: 0, juego: 0 };
  let desde = sim.cuadroActual;
  ritmos = {};
  try {
    while (!r.fin) {
      const antes = escena, e = cuadro(), f = sim.cuadroActual;
      if (e) {
        const dura = f - desde; desde = f;
        if (antes === `mg${mg}`) { r.juego = dura; r.fin = e.escena === 'inst' || e.escena === 'mr001' ? 'terminó' : `salió a ${e.escena}`; }
        else if (/^mg/.test(e.escena)) { r.inst = dura; r.roles = e.roles; if (e.escena !== `mg${mg}`) r.fin = `cargó ${e.escena}`; }
      }
      if (MEDIR && escena === `mg${mg}`) { if (f - desde === MEDIR >> 1) delete ritmos[escena]; if (f - desde >= MEDIR) r.fin = 'medido'; }
      if (f - desde > TOPE) { r.fin = `TRABA en ${escena}`; fs.writeFileSync(traba, zlib.deflateSync(sim.exportar(), { level: 1 })); }
    }
  } catch (x) { r.fin = `CAÍDA en ${escena}: ${String(x?.stack ?? x).slice(0, 600)}`; }
  r.ritmo = ritmo(`mg${mg}`); r.ritmoInst = ritmo('inst');
  r.s = Math.round(seg() - s0); r.huella = sim.huella().toString(16);
  if (r.fin !== 'terminó' && r.fin !== 'medido') mal++;
  fs.appendFileSync(libro, `${JSON.stringify(r)}\n`);
  console.log(`mg${mg} ${r.nombre}: ${r.fin} · instrucciones ${r.inst}, juego ${r.juego} cuadros · ritmo ${r.ritmo} · roles ${JSON.stringify(r.roles)} · ${r.s} s · proceso ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB`);
  if (/^CAÍDA/.test(r.fin)) process.exit(4);   // tras una caída el wasm no es de fiar: el siguiente intento parte de cero
}
process.exit(mal ? 4 : 0);
