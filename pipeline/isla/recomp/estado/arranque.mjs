// Arranque directo en Isla Aventura con el juego real (core/arranque.cpp, parche 10; secuencia de isla-astra en RELEVO-RE): sin preludio,
// pide el arranque antes del primer cuadro y avanza sin botones hasta el tablero. Muestra cada cambio de escena y del pedido, la huella
// cada 60 cuadros y, al llegar a mr001, las comprobaciones de salida de RELEVO-RE (modo, categoría, cantidades, nivel, fichas).
//   node arranque.mjs <wiiparty.js> [humanos=1] [nivel=2] [cuadros=6000]   (Node con WP_DETERMINISTIC=1 WP_DETERMINISTIC_TURBO=1)
//   MII=a,b,c,d: id por humano (0x10000+j invitado j; 0x8000xxxx ranura de la base RFL); por omisión invitados 0…3.
//   MANDO=1: el asiento 0 con el mando presente y quieto desde el cuadro 0 (por omisión, sin mandos).
//   VOLCAR=c1,c2…:<carpeta>: tras esos cuadros escribe <carpeta>/<c>/mem1.bin y mem2-90000000.bin (formato de las capturas de isla-astra).
//   SEGUIR=N: al llegar al tablero, los 4 asientos a la CPU (relevo del MAPA § 7.1) y N cuadros más, con el estado del tablero.
//   MIIS=1: Mii de cuenta al azar por humano con la base del sitio (web/app/isla/shell/miis.js → RFL_DB.dat), pedidos por su ranura.
//   SEMILLA=<carpeta>: NAND sembrada (árbol title/…/wiiparty.bin), como WP_NAND_SEMILLA. Sin semilla, cuenta nueva: nueva = 1 (NUEVA=0/1).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearSimWasm, estadoTablero } from './simwasm.mjs';

const [js, hTxt = '1', nivelTxt = '2', maxTxt = '6000'] = process.argv.slice(2);
const h = +hTxt, nivel = +nivelTxt;
let mii = (process.env.MII ?? '65536,65537,65538,65539').split(',').map(Number);
const nand = fs.mkdtempSync(path.join(os.tmpdir(), 'isla-arranque-'));
if (process.env.SEMILLA) fs.cpSync(process.env.SEMILLA, `${nand}/nand`, { recursive: true });
if (process.env.MIIS) {
  const { baseMiis } = await import('../../../../web/app/isla/shell/miis.js');
  const { makeCreateId, miiToJSON, randomMii, seededRng } = await import('../../../../web/app/mii/charData.js');
  const fijo = (i) => ({ ...randomMii({ rng: seededRng(13 + i) }), createId: makeCreateId(seededRng(99 + i), new Date(Date.UTC(2020, 0, 1 + i))) });   // el id lleva la hora
  const base = baseMiis([0, 1, 2, 3].map((i) => ({ humano: i < h, mii: i < h ? miiToJSON(fijo(i)) : null })));
  fs.mkdirSync(`${nand}/nand/shared2/menu/FaceLib`, { recursive: true });
  fs.writeFileSync(`${nand}/nand/shared2/menu/FaceLib/RFL_DB.dat`, base.bytes);
  mii = [0, 1, 2, 3].map((i) => (i < h ? (0x80000000 | base.slots[i]) >>> 0 : 0));
  console.log(`Mii de cuenta: ranuras ${base.slots.slice(0, h).join(',')}`);
}
const sim = await crearSimWasm({ js, disco: process.env.DISCO ?? `${os.homedir()}/WiiPartyRE/disc`, nand: `${nand}/nand` });
const M = sim.M, leer = M._wp_leer, u32 = (p) => leer(p, 4) >>> 0, u8 = (p) => leer(p, 1) & 0xff;
const ids = M._malloc(16);
mii.forEach((v, i) => { M.HEAPU8[ids + 4 * i] = v & 0xff; M.HEAPU8[ids + 4 * i + 1] = (v >>> 8) & 0xff; M.HEAPU8[ids + 4 * i + 2] = (v >>> 16) & 0xff; M.HEAPU8[ids + 4 * i + 3] = v >>> 24; });
M._wp_arranque(h, nivel, ids, +(process.env.NUEVA ?? (process.env.SEMILLA ? 0 : 1)));   // nueva: el sitio confirma el alta
const valido = (p) => p >= 0x80000000 && p < 0x81800000;
function escena() {   // MAPA § 4: nombre de la escena cargada (std::string de 12 B en el nodo + 4)
  const n = u32(0x802f5d9c);
  if (!valido(n)) return '(cambio)';
  const largo = u8(n + 4) & 0x80 ? u32(n + 8) : u8(n + 4), ptr = u8(n + 4) & 0x80 ? u32(n + 12) : n + 5;
  if (largo > 31 || !valido(ptr)) return '?';
  let t = ''; for (let i = 0; i < largo; i++) t += String.fromCharCode(u8(ptr + i)); return t;
}
function menu() {   // pantalla y fase del menú (RELEVO-RE, isla-astra): bss → tarea → gestor → pantalla, objeto+0x37c
  let m = u32(0x800030c8);
  for (let i = 0; i < 64 && valido(m) && u32(m) !== 3; i++) m = u32(m + 4);
  if (!valido(m) || u32(m) !== 3) return '';
  const bss = u32(u32(m + 0x10) + 48) & ~1, tarea = valido(bss) ? u32(bss + 8) : 0, gestor = valido(tarea) ? u32(tarea + 0x1bc) : 0;
  if (!valido(gestor)) return '';
  const objeto = u32(gestor + 0x1f4);
  return ` pantalla ${u32(gestor + 0x1f0) | 0} fase ${valido(objeto) ? u32(objeto + 0x37c) : '-'}`;
}
const MANDO = process.env.MANDO ? Uint8Array.from({ length: 15 }, (_, i) => (i === 14 ? 0x80 : 0)) : null;
const [volcarEn, volcarDir] = (process.env.VOLCAR ?? '').split(':');
const volcar = new Set(volcarEn ? volcarEn.split(',').map(Number) : []);
function volcado(f) {
  const d = path.join(volcarDir, String(f));
  fs.mkdirSync(d, { recursive: true });
  for (const [base, tam, nombre] of [[0x80000000, 0x1800000, 'mem1.bin'], [0x90000000, 0x4000000, 'mem2-90000000.bin']]) {
    const b = Buffer.alloc(tam);
    for (let i = 0; i < tam; i += 4) b.writeUInt32BE(u32(base + i), i);
    fs.writeFileSync(path.join(d, nombre), b);
  }
  console.log(`volcado ${f} en ${d}`);
}
const t0 = performance.now();
let antes = '', llegada = null;
for (let f = 0; f < +maxTxt; f++) {
  sim.cuadro([MANDO, null, null, null]);
  const ahora = `${escena()} pila ${u32(0x802424d4)} pedido ${M._wp_arranque_estado()}${menu()} tablero ${estadoTablero(leer) ?? '-'}`;
  if (ahora !== antes) { console.log(`${f}: ${ahora}`); antes = ahora; }
  if (volcar.has(f)) volcado(f);
  if (f % 60 === 59) console.log(`huella ${f} ${sim.huella().toString(16)}`);
  if (llegada === null && estadoTablero(leer) !== null) { llegada = f; break; }
}
const ms = performance.now() - t0;
if (llegada === null) { console.log(`sin tablero en ${maxTxt} cuadros (${(ms / 1000).toFixed(1)} s)`); process.exit(1); }
console.log(`tablero en el cuadro ${llegada} (${(ms / 1000).toFixed(1)} s, ${(ms / (llegada + 1)).toFixed(2)} ms/cuadro)`);
const fichas = [0, 1, 2, 3].map((i) => { const p = 0x80231980 + 0x30 * i; return { canal: u32(p) | 0, grupo: u32(p + 4) | 0, nivel: u32(p + 8) | 0, cpu: u8(p + 0xc), mii: u32(p + 0x10).toString(16) }; });
console.log(JSON.stringify({ modo: u32(0x80231d6c), categoria: u32(0x80231d70), total: u8(0x80231d74), total2: u8(0x80235d94), humanos: u8(0x8024238c),
  nivel: [u8(0x80231d78), u8(0x802f5d50)], bandera: (u32(0x802f5d4c) & 0xe01).toString(16), fichas }));
if (process.env.SEGUIR) {
  for (let s = 0; s < 4; s++) sim.cpu(s);
  let e0 = null;
  for (let f = 0; f < +process.env.SEGUIR; f++) {
    sim.cuadro([null, null, null, null]);
    const e = `${escena()} tablero ${estadoTablero(leer) ?? '-'} minijuego ${u32(0x80235d8c)}`;
    if (e !== e0) { console.log(`+${f}: ${e}`); e0 = e; }
  }
}
fs.rmSync(nand, { recursive: true, force: true });
