// Prueba del wasm de Wii Party con una sola pila (docs/isla/ESTADO-WASM.md): cuadros, huella, tiempos y rollback, en Node.
//   node pipeline/isla/recomp/estado/probar-wasm.mjs <wiiparty.js> [cuadros=600] [cada=60]
//     ROLLBACK=N:K  → tras N cuadros, K con un punto por cuadro y la huella; vuelve al primero y repite: las huellas deben coincidir
//     DISCO=~/WiiPartyRE/disc  NAND=/tmp/isla-nand (se crea vacía)
// El wasm se enlaza con -sMODULARIZE=1 -sEXPORT_ES6=1 -sINVOKE_RUN=0 -sNODERAWFS=1 y exporta _wp_iniciar, _wp_cuadro, _wp_guardar,
// _wp_restaurar, _wp_olvidar_antes, _wp_huella (+ ccall). Salida: una línea por huella («cuadro N huella H»), comparable entre motores.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [js, cuadrosTxt = '600', cadaTxt = '60'] = process.argv.slice(2);
if (!js) { console.error('uso: node probar-wasm.mjs <wiiparty.js> [cuadros] [cada]'); process.exit(2); }
const DISCO = process.env.DISCO ?? `${os.homedir()}/WiiPartyRE/disc`;
const NAND = process.env.NAND ?? '/tmp/isla-nand';
fs.mkdirSync(NAND, { recursive: true });
const crear = (await import(path.resolve(js))).default;
const M = await crear({ print: (t) => process.stdout.write(`  [wasm] ${t}\n`), printErr: (t) => process.stderr.write(`  [wasm] ${t}\n`) });
// _wp_huella devuelve un i32 con signo en JS: >>> 0 antes de unir (si no, una mitad baja negativa borra la alta)
const huella = () => ((BigInt(M._wp_huella(1) >>> 0) << 32n) | BigInt(M._wp_huella(0) >>> 0)).toString(16).padStart(16, '0');
const t0 = performance.now();
const r = M.ccall('wp_iniciar', 'number', ['string', 'string'], [DISCO, `${NAND}/nand`]);
if (r) { console.error(`wp_iniciar: ${r}`); process.exit(1); }
console.log(`iniciado en ${(performance.now() - t0).toFixed(0)} ms`);

const cuadro = () => { const a = performance.now(); M._wp_cuadro(); return performance.now() - a; };
if (process.env.ROLLBACK) {
  const [n, k] = process.env.ROLLBACK.split(':').map(Number);
  for (let i = 0; i < n; i++) cuadro();
  const primero = M._wp_guardar();
  const huellas = [];
  let marcar = 0, correr = 0;
  for (let i = 0; i < k; i++) {
    correr += cuadro();
    huellas.push(huella());
    const a = performance.now(); M._wp_guardar(); marcar += performance.now() - a;
  }
  const a = performance.now(); M._wp_restaurar(primero); const volver = performance.now() - a;
  let iguales = 0;
  for (let i = 0; i < k; i++) {
    cuadro();
    const h = huella();
    if (h === huellas[i]) iguales++;
    else if (iguales === i) console.log(`difiere en el cuadro ${n + i + 1}: ${h} vs ${huellas[i]}`);
    M._wp_guardar();
  }
  console.log(`rollback: ${iguales}/${k} iguales; marcar ${(marcar / k).toFixed(3)} ms/cuadro, volver ${volver.toFixed(2)} ms, correr ${(correr / k).toFixed(2)} ms/cuadro`);
} else {
  const N = +cuadrosTxt, cada = +cadaTxt, tiempos = [];
  for (let i = 1; i <= N; i++) {
    tiempos.push(cuadro());
    if (i % cada === 0) console.log(`cuadro ${i} huella ${huella()}`);
  }
  tiempos.sort((a, b) => a - b);
  const p = (q) => tiempos[Math.min(tiempos.length - 1, Math.floor(q * tiempos.length))].toFixed(2);
  console.log(`${N} cuadros: p50 ${p(0.5)} ms, p95 ${p(0.95)} ms, máx ${p(1)} ms; total ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
