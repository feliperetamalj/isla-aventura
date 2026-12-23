// SPDX-License-Identifier: GPL-3.0-or-later
// Prueba de web/app/isla/recomp/cache-acotada.js con un doble de LazyUint8Array: node probar-cache-acotada.mjs
import { crearCacheAcotada } from '../../../../web/app/isla/recomp/cache-acotada.js';
// doble de LazyUint8Array: trozos de 1 MB, cuenta las descargas
let descargas = 0;
class Falso { chunks = []; constructor(tam) { this.tam = tam; } setDataGetter(g) { this.getter = g; } cacheLength() { this.setDataGetter((n) => { if (this.chunks[n] === undefined) { descargas++; this.chunks[n] = new Uint8Array(Math.min(1 << 20, this.tam - n * (1 << 20))).fill(n & 255); } return this.chunks[n]; }); } get(i) { return this.getter((i / (1 << 20)) | 0)[i % (1 << 20)]; } }
const acotar = crearCacheAcotada(8 << 20);
const archivos = Array.from({ length: 6 }, () => acotar(new Falso(5 << 20)));
for (const a of archivos) a.cacheLength();
let ok = true;
for (let vuelta = 0; vuelta < 2; vuelta++) for (const a of archivos) for (let i = 0; i < a.tam; i += 4096) if (a.get(i) !== ((i >> 20) & 255)) ok = false;
const vivos = archivos.reduce((s, a) => s + a.chunks.filter(Boolean).reduce((t, c) => t + c.length, 0), 0);
console.log(`datos correctos: ${ok}; bytes en caché ${(vivos / 1048576).toFixed(1)} MB (presupuesto 8); descargas ${descargas} (30 trozos × 2 vueltas)`);
const t = performance.now(); let s = 0; for (let i = 0; i < 5 << 20; i++) s += archivos[0].get(i); console.log(`5 MB byte a byte: ${(performance.now() - t).toFixed(0)} ms`);
const crudo = new Falso(5 << 20); crudo.cacheLength(); crudo.get(0);
for (let r = 0; r < 3; r++) {
  let t0 = performance.now(), x = 0; for (let i = 0; i < 5 << 20; i++) x += crudo.get(i); const a = performance.now() - t0;
  t0 = performance.now(); for (let i = 0; i < 5 << 20; i++) x += archivos[1].get(i); const b = performance.now() - t0;
  console.log(`5 MB byte a byte: sin envoltorio ${a.toFixed(0)} ms, con ${b.toFixed(0)} ms`);
}
