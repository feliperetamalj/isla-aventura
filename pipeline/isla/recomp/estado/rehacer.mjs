// ¿Restaurar y rehacer en cada cuadro deja el mismo estado que no hacerlo? El patrón de costo de la red de rend/correr.mjs (red=D:C)
// sobre simwasm.mjs (entrada por wp_entrada desde un .wpin): en cada cuadro c vuelve al último punto ≤ c − D, rehace hasta c sin
// dibujar y simula c; un punto cada C cuadros. Huella cada `cada` cuadros: con D = 0 y D > 0 deben ser iguales.
//   node rehacer.mjs <wiiparty.js> <sesion.wpin> [cuadros=3000] [D=2] [C=2] [cada=300]   (WP_DETERMINISTIC=1 WP_DETERMINISTIC_TURBO=1)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearSimWasm, leerWpin } from './simwasm.mjs';

const [js, wpin, nTxt = '3000', dTxt = '2', cTxt = '2', cadaTxt = '300'] = process.argv.slice(2);
const N = +nTxt, D = +dTxt, C = +cTxt, cada = +cadaTxt;
const nand = fs.mkdtempSync(path.join(os.tmpdir(), 'isla-rehacer-'));
const sim = await crearSimWasm({ js, disco: process.env.DISCO ?? `${os.homedir()}/WiiPartyRE/disc`, nand: `${nand}/nand`, ventana: 1 << 30 });
const filas = leerWpin(fs.readFileSync(wpin), N);
const puntos = new Map();
const paso = (x, rehecho) => { if (x % C === 0) puntos.set(x, sim.guardar()); sim.cuadro(filas[x], rehecho); };
let rehechos = 0;
const t0 = performance.now();
for (let c = 0; c < N; c++) {
  if (D > 0 && c >= D) {
    let base = -1;
    for (const k of puntos.keys()) if (k <= c - D && k > base) base = k;
    sim.restaurar(puntos.get(base));
    for (const k of [...puntos.keys()]) if (k > base) puntos.delete(k);
    for (let x = base; x < c; x++) paso(x, true);
    rehechos += c - base;
  }
  paso(c, false);
  const viejos = [...puntos.keys()].filter((k) => k < c - 120);
  if (viejos.length) { viejos.forEach((k) => puntos.delete(k)); sim.olvidarAntes(puntos.get(Math.min(...puntos.keys()))); }
  if ((c + 1) % cada === 0) console.log(`cuadro ${c + 1} huella ${sim.huella().toString(16)}`);
}
console.log(`D=${D} C=${C}: ${N} cuadros, ${(rehechos / N).toFixed(2)} rehechos/cuadro, ${((performance.now() - t0) / N).toFixed(2)} ms/cuadro`);
fs.rmSync(nand, { recursive: true, force: true });
