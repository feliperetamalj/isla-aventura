// Una partida de Isla Aventura entera con los cuatro asientos en la CPU, para probar fin() del adaptador (simwasm.mjs, MAPA § 6.2) con el
// juego real en Node: preludio hasta el tablero, relevo de los cuatro asientos (cpu(s)) y cuadros sin entrada hasta que fin() da resultado.
//   node pipeline/isla/recomp/estado/partida-cpu.mjs <wiiparty.js> [cuadros máx.=200000] [cada=1800]
//     PRELUDIO=<.wpin> CUADROS_PRELUDIO=N  DISCO=~/WiiPartyRE/disc   (Node con WP_DETERMINISTIC=1 WP_DETERMINISTIC_TURBO=1)
//     ESTADO=<archivo> SEGUNDOS=s: si el archivo existe, sigue desde él; al pasar s segundos sin resultado lo guarda (zlib) y sale con 3
// Cada `cada` cuadros: cuadro, estado de la tarea del tablero (T+0x1bc, null fuera de mr001) y minijuego (u32 0x80235d8c). Al primer
// resultado: el cuadro y el resultado; sigue 300 cuadros para ver que se mantiene (la sala cierra con el primer resultado confirmado).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { crearSimWasm, estadoTablero } from './simwasm.mjs';

const [js, maxTxt = '200000', cadaTxt = '1800'] = process.argv.slice(2);
if (!js) { console.error('uso: node partida-cpu.mjs <wiiparty.js> [cuadros] [cada]'); process.exit(2); }
const nand = fs.mkdtempSync(path.join(os.tmpdir(), 'isla-partida-cpu-'));
const sim = await crearSimWasm({
  js, disco: process.env.DISCO ?? `${os.homedir()}/WiiPartyRE/disc`, nand: `${nand}/nand`,
  preludio: process.env.PRELUDIO ? fs.readFileSync(process.env.PRELUDIO) : null, cuadrosPreludio: +(process.env.CUADROS_PRELUDIO ?? 0),
});
const leer = sim.M._wp_leer;
const estado = process.env.ESTADO, segundos = +(process.env.SEGUNDOS ?? Infinity);
if (estado && fs.existsSync(estado)) { sim.importar(zlib.inflateSync(fs.readFileSync(estado))); console.log(`sigue desde ${estado}, cuadro ${sim.cuadroActual}`); }
else for (let s = 0; s < 4; s++) sim.cpu(s);
const t0 = performance.now();
let primero = null, ultimo = null, estados = new Set();
for (let f = 0; f < +maxTxt; f++) {
  sim.cuadro([null, null, null, null]);
  const e = estadoTablero(leer);
  if (e !== null) estados.add(e);
  if (f % +cadaTxt === 0) console.log(`cuadro ${sim.cuadroActual}: tablero ${e ?? '-'}, minijuego ${leer(0x80235d8c, 4) >>> 0}, ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  const r = sim.fin();
  if (r && primero === null) { primero = f; console.log(`fin en el cuadro ${sim.cuadroActual}: ${JSON.stringify(r)}`); }
  if (r) ultimo = JSON.stringify(r);
  if (!r && primero !== null) { console.log(`el resultado desaparece en el cuadro ${f}`); break; }
  if (primero !== null && f >= primero + 300) break;
  if (primero === null && estado && (performance.now() - t0) / 1000 > segundos) {
    fs.writeFileSync(estado, zlib.deflateSync(sim.exportar(), { level: 1 }));
    console.log(`sin resultado todavía: estado guardado en el cuadro ${sim.cuadroActual} (${f + 1} cuadros en esta corrida)`);
    fs.rmSync(nand, { recursive: true, force: true });
    process.exit(3);
  }
}
console.log(`estados del tablero vistos: ${[...estados].sort((a, b) => a - b).join(' ')}`);
console.log(primero === null ? 'sin resultado' : `resultado estable hasta ${ultimo ? 'el final de la corrida' : '?'}: ${ultimo}`);
fs.rmSync(nand, { recursive: true, force: true });
process.exit(primero === null ? 1 : 0);
