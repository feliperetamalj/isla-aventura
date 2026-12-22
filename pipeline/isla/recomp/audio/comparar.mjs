// GPL-3.0. Compara muestra a muestra mezclador.js con la referencia nativa del Mixer (mezclador_ref.cpp) sobre una señal sintética:
//   node pipeline/isla/recomp/audio/comparar.mjs [fuente=32000] [dispositivo=48000]   (necesita g++; escribe en /tmp)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Mezclador } from '../../../../web/app/isla/audio/mezclador.js';

const [fuente = 32000, disp = 48000, deriva = 1] = process.argv.slice(2).map(Number);   // deriva: factor de cuadros empujados (≠ 1 fuerza recortes o faltantes)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mezcla-'));
const aqui = path.dirname(new URL(import.meta.url).pathname);
execFileSync('g++', ['-O2', '-std=c++17', '-o', path.join(dir, 'ref'), path.join(aqui, 'mezclador_ref.cpp')]);
// P cuadros de la fuente por cada F muestras del dispositivo (mismo tiempo); 600 tramos, con un hueco (sin datos) y un atasco (exceso)
const P = Math.round(deriva * fuente / 60), F = Math.round(disp / 60), N = 600;
const pcm = new Int16Array(P * N * 2);
let seed = 12345; const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
for (let i = 0; i < P * N; i++) {
  const t = i / fuente, tono = 8000 * Math.sin(2 * Math.PI * 440 * t) + 5000 * Math.sin(2 * Math.PI * 3100 * t) + 1500 * (rnd() - 0.5);
  pcm[2 * i] = tono; pcm[2 * i + 1] = 0.7 * tono + 3000 * Math.sin(2 * Math.PI * 97 * t);
}
const buf = Buffer.from(pcm.buffer);
const ref = execFileSync(path.join(dir, 'ref'), [fuente, disp, P, F].map(String), { input: buf, maxBuffer: 1 << 28 });
const R = new Float32Array(ref.buffer, ref.byteOffset, ref.length / 4);
const m = new Mezclador(disp), L = new Float32Array(F), Rr = new Float32Array(F);
let maxd = 0, n = 0, rms = 0;
for (let k = 0; k < N; k++) {
  m.push(pcm.subarray(k * P * 2, (k + 1) * P * 2), P, fuente);
  m.fill(L, Rr, F);
  for (let i = 0; i < F; i++) {
    const a = R[2 * (k * F + i)], b = R[2 * (k * F + i) + 1];
    maxd = Math.max(maxd, Math.abs(a - L[i]), Math.abs(b - Rr[i])); rms += a * a + b * b; n += 2;
  }
}
console.log(`deriva ${deriva}: fuente ${fuente} Hz → ${disp} Hz, ${N * F} muestras: diferencia máxima ${maxd.toExponential(2)} (RMS de la señal ${Math.sqrt(rms / n).toFixed(3)})`);
fs.rmSync(dir, { recursive: true });
if (maxd > 1e-5) { console.error('DIFERENTE'); process.exit(1); }
