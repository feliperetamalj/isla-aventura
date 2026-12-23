// Rollback en línea con el juego real (docs/isla/ESTADO-WASM.md § 2b): dos pantallas con Wii Party en wasm (simwasm.mjs) y el rollback de
// la red (web/app/isla/net/rollback.js), unidas por una red virtual en cuadros (latencia y vaivén por mensaje, en orden). Cada pantalla
// simula su asiento con una entrada de bot y predice la ajena; al llegar la ajena corrige. Al final: huellas confirmadas iguales en las
// dos pantallas y costo del rollback por cuadro.
//   node pipeline/isla/recomp/estado/red-real.mjs <wiiparty.js> [cuadros=600] [latencia=6] [vaiven=3]
//     PRELUDIO=<.wpin> CUADROS_PRELUDIO=N (llegar a la misma escena en las dos)  RED=<dir de net/ y input/ del sitio> (por omisión el repo)
//     DISCO=~/WiiPartyRE/disc   (Node con WP_DETERMINISTIC=1 WP_DETERMINISTIC_TURBO=1)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearSimWasm } from './simwasm.mjs';

const [js, cuadrosTxt = '600', latTxt = '6', vaivenTxt = '3'] = process.argv.slice(2);
const RED = process.env.RED ?? new URL('../../../../web/app/isla', import.meta.url).pathname;
const { crearRollbackIsla } = await import(path.join(RED, 'net/rollback.js'));
const { empaquetar } = await import(path.join(RED, 'input/muestra.js'));
const DISCO = process.env.DISCO ?? `${os.homedir()}/WiiPartyRE/disc`;
const preludio = process.env.PRELUDIO ? fs.readFileSync(process.env.PRELUDIO) : null;
const N = +cuadrosTxt, LAT = +latTxt, VAIVEN = +vaivenTxt;
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
// bot del asiento s: A cada tanto, puntero y acelerómetro suaves (cambian seguido: obligan a corregir)
const bot = (s, f) => { const w = Math.sin((f + s * 37) / 40); return hex(empaquetar({ buttons: (f + s * 7) % 24 < 3 ? 0x800 : 0, pointer_valid: true, pointer_x: w, pointer_y: -w / 2, motion_valid: true, accel: [w / 3, 0, 1] })); };
let semilla = 7;
const azar = (k) => { semilla = (Math.imul(semilla, 1103515245) + 12345) >>> 0; return (semilla >>> 16) % k; };

const pantallas = [];
for (let k = 0; k < 2; k++) {
  const nand = fs.mkdtempSync(path.join(os.tmpdir(), 'isla-red-real-'));
  const sim = await crearSimWasm({ js, disco: DISCO, nand: `${nand}/nand`, preludio, cuadrosPreludio: +(process.env.CUADROS_PRELUDIO ?? 0) });
  pantallas.push({ k, nand, sim, rb: crearRollbackIsla({ sim, humanos: 2 }), libre: 0, ms: 0 });
}
const cola = [];   // [llega, orden, pantalla destino, asiento, rec]
let orden = 0;
const t0 = performance.now();
for (let f = 0; f < N; f++) {
  for (const p of pantallas) {
    const rec = [f, bot(p.k, f)];
    p.rb.registro(p.k, rec);
    const otra = pantallas[1 - p.k];
    otra.libre = Math.max(otra.libre, f + LAT + azar(VAIVEN + 1));   // en orden por conexión
    cola.push([otra.libre, orden++, otra, p.k, rec]);
  }
  cola.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  while (cola.length && cola[0][0] <= f) { const [, , dest, s, rec] = cola.shift(); dest.rb.registro(s, [rec[0], rec[1]]); }
  for (const p of pantallas) { const a = performance.now(); const r = p.rb.avanzar(f + 1); p.ms += performance.now() - a; if (r === 'viejo') throw new Error(`pantalla ${p.k}: rollback más allá de la ventana en ${f}`); }
}
// lo que falta por llegar: las dos pantallas confirman todo
for (const [, , dest, s, rec] of cola) dest.rb.registro(s, [rec[0], rec[1]]);
for (const p of pantallas) p.rb.avanzar(N);
let iguales = 0, total = 0, primera = null;
for (let c = 29; c < N - 1; c += 30) {
  const a = pantallas[0].rb.huella(c), b = pantallas[1].rb.huella(c);
  if (a === undefined || b === undefined) continue;
  total++; if (a === b) iguales++; else primera ??= c;
}
for (const p of pantallas) {
  const s = p.rb.stats;
  console.log(`pantalla ${p.k}: ${(p.ms / N).toFixed(2)} ms/cuadro con rollback; ${s.rollbacks} rollbacks, ${s.cuadrosRehechos} cuadros rehechos (${(s.cuadrosRehechos / N).toFixed(2)} por cuadro), máx ${s.maxProfundidad}`);
  fs.rmSync(p.nand, { recursive: true, force: true });
}
console.log(`huellas confirmadas: ${iguales}/${total} iguales entre las dos pantallas${primera !== null ? `, primera distinta en ${primera}` : ''}; ${N} cuadros, latencia ${LAT}+0…${VAIVEN}; total ${((performance.now() - t0) / 1000).toFixed(1)} s`);
process.exit(primera === null && total > 0 ? 0 : 1);
