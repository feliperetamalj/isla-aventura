// Mide la CPU del GX de wiiparty-recomp (decodificación del FIFO + T&L, sin dibujo) con una grabación .dff, en jsc
globalThis.TextDecoder ??= class { decode(b) { return String.fromCharCode(...b); } };   // jsc no trae TextDecoder
// (motor del iPhone; en el Neo) o en node:  jsc -m cpu.mjs -- <x.dff> [repeticiones]   ·   node cpu.mjs <x.dff>
import crearBanco from './banco-cpu.mjs';
import { leerDff } from './dff.js';
const args = typeof scriptArgs !== 'undefined' ? scriptArgs : typeof arguments !== 'undefined' && typeof process === 'undefined' ? arguments : process.argv.slice(2);
const leer = typeof readFile === 'function' ? (p) => new Uint8Array(readFile(p, 'binary')) : async (p) => new Uint8Array((await import('node:fs')).readFileSync(p));
const ahora = typeof preciseTime === 'function' ? () => preciseTime() * 1000 : () => performance.now();
const g = leerDff(await leer(args[0])), veces = +(args[1] ?? 30);
const M = await crearBanco({ preRun: [(m) => { m.ENV.WP_GPU_THREAD = '0'; m.ENV.WP_GPU_TL = (typeof process !== 'undefined' && process.env.WP_GPU_TL) || '1'; }], print: () => {}, printErr: () => {} });
M._wp_banco_iniciar();
if (typeof process !== 'undefined' && process.env.WP_DIBUJAR === '0') M._wp_dibujar(0);   // como un cuadro re-simulado del rollback
const poner = (u8) => { const p = M._malloc(u8.length || 1); M.HEAPU8.set(u8, p); return p; };
const u32le = (a) => { const b = new Uint8Array(a.length * 4), v = new DataView(b.buffer); a.forEach((x, i) => v.setUint32(i * 4, x, true)); return b; };
const ps = [g.bpMem, g.cpMem, g.xfMem, g.xfRegs].map((a) => poner(u32le(a))), pt = poner(g.tmem);
M._wp_banco_estado(ps[0], ps[1], ps[2], ps[3], pt, g.tmem.length);
const c = g.cuadros[0], ms = [], msGx = [];
for (let k = 0; k < veces; k++) {
  const t = ahora();
  let o = 0, gx = 0;
  const fifo = (a, b) => { if (b > a) { const p = poner(c.fifo.subarray(a, b)); const t1 = ahora(); M._wp_banco_fifo(p, b - a); gx += ahora() - t1; M._free(p); } };
  for (const m of c.memoria) { if (m.pos > o) { fifo(o, m.pos); o = m.pos; } const p = poner(m.datos); M._wp_banco_memoria(m.dir, p, m.datos.length); M._free(p); }
  fifo(o, c.fifo.length);
  ms.push(ahora() - t); msGx.push(gx);
}
const x = ms.slice(2).sort((a, b) => a - b), y = msGx.slice(2).sort((a, b) => a - b);
console.log(`GX recomp (CPU, sin dibujo): solo gx.cpp mediana ${y[y.length >> 1].toFixed(2)} ms (mín ${y[0].toFixed(2)}); con la copia de la grabación: mediana ${x[x.length >> 1].toFixed(2)} ms, mín ${x[0].toFixed(2)}, p90 ${x[Math.floor(x.length * 0.9)].toFixed(2)} (${veces} cuadros; incluye copiar el FIFO y la memoria de la grabación)`);
