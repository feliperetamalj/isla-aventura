// El Mixer de salida (mezclador.js): remuestreo 32→48 kHz, latencia, fundidos y desbordes
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Mezclador } from './mezclador.js';

const seno = (n, rate, hz, amp = 12000, desde = 0) => { const a = new Int16Array(n * 2); for (let i = 0; i < n; i++) a[2 * i] = a[2 * i + 1] = amp * Math.sin((2 * Math.PI * hz * (desde + i)) / rate); return a; };
function correr(m, { fuente, disp, segundos, hz }) {
  const P = fuente / 100, F = disp / 100, L = new Float32Array(F), R = new Float32Array(F), out = [];
  for (let k = 0; k < segundos * 100; k++) { m.push(seno(P, fuente, hz, 12000, k * P), P, fuente); m.fill(L, R, F); out.push(...L); }
  return Float32Array.from(out);
}
const cruces = (x, a, b) => { let c = 0; for (let i = a + 1; i < b; i++) if (x[i - 1] < 0 && x[i] >= 0) c++; return c; };

test('un seno de 440 Hz a 32 kHz sale a 48 kHz con la misma frecuencia y amplitud', () => {
  const m = new Mezclador(48000), x = correr(m, { fuente: 32000, disp: 48000, segundos: 2, hz: 440 });
  const a = 48000, b = 96000;   // el segundo segundo, ya con la cola estable
  assert.ok(Math.abs(cruces(x, a, b) - 440) <= 2, `cruces ${cruces(x, a, b)}`);
  let pico = 0; for (let i = a; i < b; i++) pico = Math.max(pico, Math.abs(x[i]));
  assert.ok(Math.abs(pico - 12000 / 32768) < 0.01, `pico ${pico}`);
  assert.equal(m.stats.faltan, 0);
});
test('continua (DC) → continua: las 513 fases del núcleo suman 1', () => {
  const m = new Mezclador(48000), P = 320, F = 480, L = new Float32Array(F), R = new Float32Array(F);
  const dc = new Int16Array(P * 2).fill(16384);
  let ultimo = 0;
  for (let k = 0; k < 100; k++) { m.push(dc, P, 32000); m.fill(L, R, F); ultimo = L[F - 1]; }
  assert.ok(Math.abs(ultimo - 0.5) < 1e-4, String(ultimo));
});
test('sin datos: la salida cae a 0 en ~4 ms y vuelve a subir cuando llegan', () => {
  const m = new Mezclador(48000), L = new Float32Array(480), R = new Float32Array(480);
  for (let k = 0; k < 30; k++) { m.push(seno(320, 32000, 440, 12000, k * 320), 320, 32000); m.fill(L, R, 480); }
  m.size = 0;                                  // el emulador se atrasó
  m.fill(L, R, 480); m.fill(L, R, 480);
  assert.ok(Math.abs(L[479]) === 0 && m.stats.faltan >= 1);
  for (let k = 0; k < 30; k++) { m.push(seno(320, 32000, 440, 12000, k * 320), 320, 32000); m.fill(L, R, 480); }
  assert.ok(Math.max(...L) > 0.3);
});
test('exceso de cola (> 200 ms): recorta a 60 ms y cuenta el recorte', () => {
  const m = new Mezclador(48000), L = new Float32Array(480), R = new Float32Array(480);
  m.push(seno(32000, 32000, 440), 32000, 32000);   // 1 s de golpe
  m.fill(L, R, 480);
  assert.equal(m.stats.recortes, 1);
  assert.ok(m.size <= 0.06 * 32000 + 1);
});
test('desborde del anillo: descarta lo más viejo sin romperse', () => {
  const m = new Mezclador(48000);
  m.push(seno(70000, 32000, 440), 70000, 32000);
  assert.equal(m.size, 1 << 16);
});

test('cola adaptativa: cada corte sube la cola objetivo 20 ms hasta 160 ms; sin cortes queda en 60 ms', () => {
  const m = new Mezclador(48000);
  assert.equal(m.objetivo, 0.06);
  const L = new Float32Array(480), R = new Float32Array(480), tono = new Int16Array(2 * 3200).fill(1000);
  for (let i = 0; i < 12; i++) {   // ráfaga de 100 ms y luego hambre: un corte por vuelta
    m.push(tono, 3200, 32000);
    for (let j = 0; j < 20; j++) m.fill(L, R, 480);
  }
  assert.ok(m.stats.faltan >= 5, `cortes ${m.stats.faltan}`);
  assert.equal(m.objetivo, 0.16);
  assert.equal(m.stats.objetivo, 160);
});
test('el procesador avisa tras cada trozo cuánto queda en la cola y si está sonando (lo usa el estirado de Atletismo)', async () => {
  let P = null; globalThis.sampleRate = 48000; globalThis.AudioWorkletProcessor = class { constructor() { this.port = { l: [], postMessage(m) { this.l.push(m); } }; } }; globalThis.registerProcessor = (_n, c) => { P = c; };
  try { await import('./mezclador.js?procesador'); } finally { delete globalThis.registerProcessor; }
  const p = new P(), manda = (n) => p.port.onmessage({ data: { tipo: 'pcm', pcm: new Int16Array(2 * n), cuadros: n, tasa: 32000 } });
  manda(1000); assert.deepEqual(p.port.l, [{ tipo: 'cola', cola: 1000, sonando: false }]);
  manda(1000); p.process([], [[new Float32Array(128), new Float32Array(128)]]); manda(534);
  assert.equal(p.port.l.at(-1).sonando, true); assert.ok(p.port.l.at(-1).cola > 2400 && p.port.l.at(-1).cola < 2534);
  delete globalThis.sampleRate; delete globalThis.AudioWorkletProcessor;
});
