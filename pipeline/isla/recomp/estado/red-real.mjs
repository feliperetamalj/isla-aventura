// Rollback en línea con el juego real (docs/isla/ESTADO-WASM.md § 2b): 2 a 4 pantallas con Wii Party en wasm (simwasm.mjs) y el rollback
// de la red (web/app/isla/net/rollback.js), unidas por una red virtual en cuadros (latencia y vaivén por mensaje, en orden por conexión).
// La pantalla k juega el asiento k con una entrada de bot y predice las ajenas; al llegar una ajena corrige. Al final: huellas confirmadas
// iguales a las de la pantalla 0 y costo del rollback por cuadro.
//   node pipeline/isla/recomp/estado/red-real.mjs <wiiparty.js> [cuadros=600] [latencia=6] [vaiven=3]
//     PRELUDIO=<.wpin> CUADROS_PRELUDIO=N (llegar a la misma escena en las dos)  RED=<dir de net/ y input/ del sitio> (por omisión el repo)
//     RETARDO=D (la entrada propia vale D cuadros después)  ABANDONO=f (el asiento 1 sale en f y lo toma la CPU)  DISCO=~/WiiPartyRE/disc   (Node con WP_DETERMINISTIC=1 WP_DETERMINISTIC_TURBO=1)
//     PANTALLAS=2…4  ENTRA=J (en el cuadro J entra una pantalla nueva sin asiento: arranca con el estado exportado de la pantalla 0, NAND
//     incluida, por reiniciar() de rollback.js, como una reconexión; el juego de esa instancia no pasó por el preludio)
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
const RETARDO = +(process.env.RETARDO ?? 0), CADA_HASH = +(process.env.CADA_HASH ?? 30);
const ABANDONO = process.env.ABANDONO ? +process.env.ABANDONO : -1;   // cuadro en que el asiento 1 sale y lo toma la CPU (las dos pantallas lo saben)
const PANTALLAS = +(process.env.PANTALLAS ?? 2), ENTRA = process.env.ENTRA ? +process.env.ENTRA : -1;
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
// bot del asiento s: A cada tanto, puntero y acelerómetro suaves (cambian seguido: obligan a corregir)
const bot = (s, f) => { const w = Math.sin((f + s * 37) / 40); return hex(empaquetar({ buttons: (f + s * 7) % 24 < 3 ? 0x800 : 0, pointer_valid: true, pointer_x: w, pointer_y: -w / 2, motion_valid: true, accel: [w / 3, 0, 1] })); };
let semilla = 7;
const azar = (k) => { semilla = (Math.imul(semilla, 1103515245) + 12345) >>> 0; return (semilla >>> 16) % k; };

const nueva = async (k, conPreludio) => {
  const nand = fs.mkdtempSync(path.join(os.tmpdir(), 'isla-red-real-'));
  const sim = await crearSimWasm({ js, disco: DISCO, nand: `${nand}/nand`, preludio: conPreludio ? preludio : null, cuadrosPreludio: conPreludio ? +(process.env.CUADROS_PRELUDIO ?? 0) : 0 });
  return { k, nand, sim, rb: crearRollbackIsla({ sim, humanos: PANTALLAS, cadaHash: CADA_HASH, cadaSnap: Math.min(5, CADA_HASH) }), libre: new Map(), ms: 0, desde: 0 };
};
const pantallas = [];
for (let k = 0; k < PANTALLAS; k++) pantallas.push(await nueva(k, true));
const servidor = [];   // [asiento, rec] de todo lo mandado, para la pantalla que entra
const cola = [];   // [llega, orden, pantalla destino, asiento, rec]
let orden = 0;
const t0 = performance.now();
for (let f = 0; f < N; f++) {
  if (f === ENTRA) {
    // estado confirmado de la pantalla 0: el último cuadro c con instantánea en c + 1, bien atrás de lo que puede cambiar
    const c = Math.floor((f - LAT - VAIVEN - 10) / 5) * 5 - 1, estado = pantallas[0].rb.exportar(c);
    const p = await nueva(PANTALLAS, !!process.env.ENTRA_CALIENTE);   // ENTRA_CALIENTE=1: la instancia nueva pasó por el preludio
    const regs = [];
    for (let s = 0; s < 4; s++) {
      const r = servidor.filter(([a]) => a === s).map(([, rec]) => rec).sort((a, b) => a[0] - b[0]);
      const i = r.findLastIndex((rec) => rec[0] <= c);
      for (const rec of r.slice(Math.max(i, 0))) regs.push([s, rec]);
    }
    p.rb.reiniciar(c, estado, regs);   // al final del cuadro avanza con las demás (rehace c + 1 … f)
    p.desde = c + 1;
    pantallas.push(p);
    console.log(`entra la pantalla ${p.k} en el cuadro ${f} con el estado tras el ${c} (${(estado.length / 1e6).toFixed(1)} MB)`);
  }
  if (f === ABANDONO) {   // como il.cpu del servidor: un cuadro futuro acordado; SIN_CPU: solo queda quieto
    const rec = [f + RETARDO + 1, process.env.SIN_CPU ? '00'.repeat(14) + '80' : 'cpu'];
    servidor.push([1, rec]);
    for (const p of pantallas) p.rb.registro(1, rec);
  }
  for (const p of pantallas) {
    if (p.k >= PANTALLAS || (p.k === 1 && ABANDONO >= 0 && f >= ABANDONO)) continue;   // sin asiento, o ya salió: no manda entradas
    const rec = [f + RETARDO, bot(p.k, f)];   // retardo de entrada: lo que se toca en f vale desde f + RETARDO
    p.rb.registro(p.k, rec);
    servidor.push([p.k, rec]);
    for (const otra of pantallas) {
      if (otra === p) continue;
      const llega = Math.max(otra.libre.get(p.k) ?? 0, f + LAT + azar(VAIVEN + 1));   // en orden por conexión
      otra.libre.set(p.k, llega);
      cola.push([llega, orden++, otra, p.k, rec]);
    }
  }
  cola.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  while (cola.length && cola[0][0] <= f) { const [, , dest, s, rec] = cola.shift(); dest.rb.registro(s, [rec[0], rec[1]]); }
  for (const p of pantallas) { const a = performance.now(); const r = p.rb.avanzar(f + 1); p.ms += performance.now() - a; if (r === 'viejo') throw new Error(`pantalla ${p.k}: rollback más allá de la ventana en ${f}`); }
}
// lo que falta por llegar: todas confirman todo
for (const [, , dest, s, rec] of cola) dest.rb.registro(s, [rec[0], rec[1]]);
for (const p of pantallas) p.rb.avanzar(N);
let iguales = 0, total = 0, primera = null;
for (let c = CADA_HASH - 1; c < N - 1; c += CADA_HASH) {
  const a = pantallas[0].rb.huella(c);
  for (const p of pantallas.slice(1)) {
    const b = p.rb.huella(c);
    if (a === undefined || b === undefined || c < p.desde) continue;
    total++; if (a === b) iguales++; else if (primera === null || c < primera) { primera = c; console.log(`pantalla ${p.k} distinta en ${c}`); }
  }
}
// DIAG=c[,c2…]: compara el estado exportado tras el cuadro c en la pantalla 0 y la última (la que entró, si hay): encabezado de simwasm,
// estado del runtime, MEM1, MEM2 y los registros de E/S (0xCC00…, 0xCD00…, 0xCD80…, 64 KB cada uno), cada zona con su propio origen (el runtime puede cambiar de largo). De mayor a menor: exportar rebobina
if (process.env.DIAG) {
  for (const c of process.env.DIAG.split(',').map(Number).sort((x, y) => y - x)) {
    const [a, b] = [pantallas[0], pantallas.at(-1)].map((p) => p.rb.exportar(c));
    if (!a || !b) { console.log(`DIAG: sin estado para ${c}`); continue; }
    const partes = (x) => { const n = new DataView(x.buffer, x.byteOffset).getUint32(12, true), m1 = 16 + n; return { encabezado: [x.subarray(0, 16), 0], runtime: [x.subarray(16, m1), 0], MEM1: [x.subarray(m1, m1 + 0x1800000), 0x80000000], MEM2: [x.subarray(m1 + 0x1800000, m1 + 0x5800000), 0x90000000], registros: [x.subarray(m1 + 0x5800000), 0] }; };
    const pa = partes(a), pb = partes(b);
    const lineas = [];
    for (const zona of Object.keys(pa)) {
      const [x, base] = pa[zona], [y] = pb[zona], difs = [];
      for (let o = 0; o < Math.min(x.length, y.length); o++) if (x[o] !== y[o]) { if (!difs.length || o - difs.at(-1)[1] > 16) difs.push([o, o]); else difs.at(-1)[1] = o; }
      if (x.length !== y.length) lineas.push(`  ${zona}: largos ${x.length}/${y.length}`);
      for (const [i, j] of difs.slice(0, 12)) lineas.push(`  ${zona} ${base ? `0x${(base + i).toString(16)}` : `+0x${i.toString(16)}`} … ${j - i + 1} B`);
      if (difs.length > 12) lineas.push(`  ${zona}: ${difs.length} tramos`);
    }
    console.log(`DIAG cuadro ${c}: ${lineas.length ? 'distinto' : 'igual'}`);
    if (process.env.VOLCAR) {   // VOLCAR=0x80308820:64 → bytes de MEM1/MEM2 en las dos
      const [dir, largo] = process.env.VOLCAR.split(':').map(Number), zona = dir >= 0x90000000 ? 'MEM2' : 'MEM1', o = dir - pa[zona][1];
      for (const [nombre, q] of [['0', pa], ['última', pb]]) console.log(`  ${nombre}: ${hex(q[zona][0].subarray(o, o + largo))}`);
    }
    for (const l of lineas) console.log(l);
    if (process.env.MAPA) for (const p of [pantallas[0], pantallas.at(-1)]) { console.log(`mapa del runtime de la pantalla ${p.k}:`); p.sim.M._wp_estado_mapa(); }
  }
}
for (const p of pantallas) {
  const s = p.rb.stats;
  console.log(`pantalla ${p.k}: ${(p.ms / N).toFixed(2)} ms/cuadro con rollback; ${s.rollbacks} rollbacks, ${s.cuadrosRehechos} cuadros rehechos (${(s.cuadrosRehechos / N).toFixed(2)} por cuadro), máx ${s.maxProfundidad}`);
  fs.rmSync(p.nand, { recursive: true, force: true });
}
console.log(`huellas confirmadas: ${iguales}/${total} iguales a las de la pantalla 0 (${pantallas.length} pantallas)${primera !== null ? `, primera distinta en ${primera}` : ''}; ${N} cuadros, latencia ${LAT}+0…${VAIVEN}, retardo ${RETARDO}; total ${((performance.now() - t0) / 1000).toFixed(1)} s`);
process.exit(primera === null && total > 0 ? 0 : 1);
