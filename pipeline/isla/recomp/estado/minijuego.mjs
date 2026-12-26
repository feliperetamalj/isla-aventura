// Isla Aventura (GPL-3.0) · un minijuego por entrada directa (wp_arranque_mg, core/arranque.cpp, parche 0025), sin navegador: instrucciones, minijuego,
// resultados y vuelta, con personas simuladas que solo usan los controles táctiles (robot.mjs). Muestra cada cambio de escena y del pedido, lo que quedó
// escrito al entrar y los puestos al terminar.
//   WP_DETERMINISTIC=1 WP_DETERMINISTIC_TURBO=1 WP_REL_DIR=<build>/rel node minijuego.mjs <wiiparty.js> <mg[,mg…]> [personas=4] [solo=0] [semilla=1]
//     NIVEL=0–4 (2) · CUADROS=n: tope por minijuego (60000) · PAUSA=n: a los n cuadros de minijuego oprime + y después sale (prueba de Pausa → Salir)
//     OTRA=1: en los resultados repite una vez con la primera opción antes de salir
//   Sale con 4 si alguno no volvió (pedido 6).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { crearSimWasm } from './simwasm.mjs';
import { crearRobot } from './robot.mjs';
import { crearEntradaIsla } from '../../../../web/app/isla/input/entrada.js';
import { crearTabla } from '../../../../web/app/isla/input/tabla.js';
import { vigilarPartida } from '../../../../web/app/isla/recomp/eventos.js';

const [js, lista, pTxt = '4', soloTxt = '0', semTxt = '1'] = process.argv.slice(2), casa = (p) => p.replace(/^~/, os.homedir());
if (!lista) { console.error('uso: node minijuego.mjs <wiiparty.js> <mg[,mg…]> [personas] [solo] [semilla]'); process.exit(2); }
const PERSONAS = +pTxt, SOLO = +soloTxt, SEMILLA = +semTxt, TOPE = +(process.env.CUADROS ?? 60000);
const datos = JSON.parse(fs.readFileSync(casa(process.env.TABLA ?? '~/wsr-assets-isla/input/minijuegos.json'), 'utf8'));
let mal = 0;
for (const mg of lista.split(',').map(Number)) {
  const nand = fs.mkdtempSync(path.join(os.tmpdir(), 'isla-mg-')), t0 = performance.now();
  const sim = await crearSimWasm({ js, disco: casa(process.env.DISCO ?? '~/WiiPartyRE/disc'), nand: `${nand}/nand` });
  const M = sim.M, u32 = (p) => M._wp_leer(p, 4) >>> 0, u8 = (p) => M._wp_leer(p, 1) & 0xff;
  const ids = M._malloc(16);
  for (let i = 0; i < 16; i++) M.HEAPU8[ids + i] = i >> 2 < PERSONAS ? [i >> 2, 0, 1, 0][i & 3] : 0;   // invitados 0…3
  M._wp_arranque(PERSONAS, +(process.env.NIVEL ?? 2), ids, 1);
  M._wp_arranque_mg(mg, SOLO);
  const entrada = crearEntradaIsla({ asientos: 4, tabla: crearTabla(datos) }), vigilar = vigilarPartida(M._wp_leer);
  const robots = Array.from({ length: PERSONAS }, (_, n) => crearRobot(entrada, n, SEMILLA, 0));
  const fichas = () => [0, 1, 2, 3].map((i) => { const p = 0x80231980 + 0x30 * i; return { canal: u32(p) | 0, grupo: u32(p + 4) | 0, cpu: u8(p + 0xc), mii: u32(p + 0x10).toString(16), puntaje: u32(p + 0x24) | 0, puesto: u32(p + 0x28) | 0 }; });
  const globales = () => `modo ${u32(0x80231d6c).toString(16)} categoría ${u32(0x80231d70)} total ${u8(0x80231d74)} mg ${u32(0x80235d8c)} tipo ${u32(0x80235d90)} juegan ${u8(0x80235d94)} humanos ${u8(0x8024238c)} nivel ${u8(0x802f5d50)} banderas ${u32(0x802f5d4c).toString(16)} opción ${u32(0x802f5d5c)} en línea ${u32(0x802f5d58)} pila ${u32(0x802424d4)}`;
  const guardado = () => { try { return crypto.createHash('sha1').update(fs.readFileSync(`${nand}/nand/title/00010000/53555045/data/wiiparty.bin`)).digest('hex').slice(0, 10); } catch { return 'sin guardado'; } };
  let escena = null, evento = null, pedido = -1, desde = 0, bin = null, resultados = 0, f = 0;
  console.log(`== mg${mg} ${datos[mg]?.nombre ?? ''} (${datos[mg]?.tipo}) personas ${PERSONAS} solo ${SOLO}`);
  for (; f < TOPE && pedido !== 6 && !(pedido > 2); f++) {
    for (const r of robots) r(f, evento?.escena === 'inst' && evento.mg === null ? 'resultados' : escena);
    if (evento?.escena === 'inst' && evento.mg === null) {   // resultados: A de la primera persona; para salir, antes baja a la opción siguiente
      const as = entrada.asiento(1), d = f - desde;
      if (d % 90 === 45 && !(process.env.OTRA && resultados === 1)) { as.tecla('ArrowDown', true); } if (d % 90 === 51) as.tecla('ArrowDown', false);
      if (d % 90 === 80) as.toque('A');
    }
    if (process.env.PAUSA && escena === `mg${mg}`) { const d = f - desde - +process.env.PAUSA; if (d === 0) entrada.asiento(1).toque('PLUS'); if (d > 60 && d % 90 === 45) entrada.asiento(1).tecla('ArrowDown', true); if (d > 60 && d % 90 === 51) entrada.asiento(1).tecla('ArrowDown', false); if (d > 60 && d % 90 === 80) entrada.asiento(1).toque('A'); }
    sim.cuadro([1, 2, 3, 4].map((n) => (n <= PERSONAS ? entrada.paquete(n, f, (f * 1000) / 60) : null)));
    const e = vigilar().filter((x) => x.tipo === 'escena').at(-1);
    if (e) {
      console.log(`${f}: ${escena ?? '-'} → ${e.escena} mg ${e.mg} roles ${JSON.stringify(e.roles)} · duró ${f - desde} · ${globales()}`);
      if (e.escena === 'inst') { console.log(`   ${JSON.stringify(fichas())}`); if (e.mg === null) resultados++; }
      evento = e; escena = e.escena; desde = f; entrada.fijarMinijuego(e.mg ?? null, e.roles ?? 0, e.escena === 'inst');
    }
    const p = M._wp_arranque_estado();
    if (p !== pedido) { console.log(`${f}: pedido ${p} · ${globales()}`); pedido = p; }
    if (f % 60 === 0) { const g = guardado(); if (g !== bin) { console.log(`${f}: guardado ${g}`); bin = g; } }
  }
  console.log(`mg${mg}: ${pedido === 6 ? 'volvió' : `NO VOLVIÓ (pedido ${pedido}, ${escena})`} en ${f} cuadros, ${((performance.now() - t0) / 1000).toFixed(0)} s, huella ${sim.huella().toString(16)}`);
  if (pedido !== 6) mal++;
  fs.rmSync(nand, { recursive: true, force: true });
}
process.exit(mal ? 4 : 0);
