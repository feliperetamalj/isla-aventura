import test from 'node:test';
import assert from 'node:assert/strict';
import { crearSalidaNodos } from './salidaNodos.js';
import { sinWorklet } from './salida.js';

const R = 48000, TASA = 32000, CUADRO = 533, HZ = 440;
// contexto de mentira: junta en `sale` lo que quedó programado, muestra por muestra
function armar(t) {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const sale = new Float32Array(R * 6), veces = new Uint8Array(R * 6), nodos = [];
  const contexto = { sampleRate: R, currentTime: 0, destination: {},
    createGain: () => { const ev = []; return { connect() {}, disconnect() {}, ev, gain: { setValueAtTime: (v, t) => ev.push([t, v]), linearRampToValueAtTime: (v, t) => ev.push([t, v]), setTargetAtTime() {} } }; },
    createBuffer: (_c, n) => { const d = [new Float32Array(n), new Float32Array(n)]; return { getChannelData: (c) => d[c] }; },
    createBufferSource: () => { const n = { connect(g) { n.g = g; }, hasta: Infinity, stop(s = contexto.currentTime) { n.hasta = s; }, start(s) {
      assert.ok(Math.abs(s * R - Math.round(s * R)) < 1e-6); assert.ok(s >= contexto.currentTime, 'nunca se programa en el pasado'); n.desde = s; nodos.push(n);
    } }; return n; } };
  // suma lo programado en `sale`, con el volumen (rectas) de la tapa; se llama al final
  const mezclar = () => { for (const { buffer, g, loop, desde, hasta } of nodos) {
    const x = buffer.getChannelData(0), i0 = Math.round(desde * R), i1 = Math.min(sale.length, Math.round(hasta * R), loop ? Infinity : i0 + x.length), ev = [...g.ev].sort((a, b) => a[0] - b[0]);
    for (let i = i0; i < i1; i++) { let v = 1; const t = i / R, k = ev.findLastIndex((e) => e[0] <= t); if (k >= 0) { const p = ev[k], q = ev[k + 1]; v = q ? p[1] + (q[1] - p[1]) * (t - p[0]) / (q[0] - p[0]) : p[1]; } sale[i] += v * x[(i - i0) % x.length]; if (!loop) veces[i]++; }
  } };
  const salida = crearSalidaNodos({ contexto, reloj: () => contexto.currentTime * 1000 });
  t.after(() => salida.cerrar());
  let k = 0;
  // corre `s` segundos en pasos de 1 ms; da(ms) dice si en ese momento llega un cuadro del juego; `traba` detiene la página (ni tics ni cuadros)
  const correr = (s, da, traba = () => false) => {
    for (let i = 0; i < s * 1000; i++) {
      contexto.currentTime = Math.round((contexto.currentTime * R + 48)) / R;
      if (traba(i)) continue;
      t.mock.timers.tick(1);
      if (da(i)) { const p = new Int16Array(CUADRO * 2); for (let j = 0; j < CUADRO; j++, k++) p[2 * j] = p[2 * j + 1] = 16000 * Math.sin(2 * Math.PI * HZ * k / TASA); salida.alimentar(p, CUADRO, TASA); }
    }
  };
  return { salida, correr, mezclar, sale, veces };
}
const cada = (ms) => (i) => Math.floor(i / ms) !== Math.floor((i - 1) / ms);
const mudas = (sale, a, b) => { let n = 0; for (let i = a * R; i < b * R; i += 48) if (sale.subarray(i, i + 48).every((v) => Math.abs(v) < 1e-3)) n++; return n; };
const salto = (sale, a, b) => { let m = 0; for (let i = a * R + 1; i < b * R; i++) m = Math.max(m, Math.abs(sale[i] - sale[i - 1])); return m; };
const NORMAL = 16000 / 32768 * 2 * Math.PI * HZ / R * 1.1;   // lo más que cambia el tono de una muestra a la siguiente

test('a tiempo real: continuo, sin encimarse, sin huecos', (t) => {
  const { salida, correr, mezclar, sale, veces } = armar(t);
  correr(5, cada(1000 / 60)); mezclar();
  assert.equal(salida.estado.huecos, 0);
  assert.equal(mudas(sale, 1, 5), 0);
  assert.ok(salto(sale, 1, 5) < NORMAL);
  assert.ok(veces.every((v) => v <= 1));
});

test('el juego se atrasa 100 ms o la página se detiene 60 ms: no se nota', (t) => {
  const { salida, correr, mezclar, sale } = armar(t);
  const hz60 = cada(1000 / 60);
  correr(3, (i) => hz60(i) && !(i > 1000 && i < 1060), (i) => i > 2000 && i < 2050); mezclar();
  assert.equal(salida.estado.huecos, 0);
  assert.equal(mudas(sale, 0.5, 3), 0);
  assert.ok(salto(sale, 0.5, 3) < NORMAL);
});

test('el juego se detiene: tapa, se apaga y no sigue programando; al volver suena de nuevo', (t) => {
  const { salida, correr, mezclar, sale } = armar(t);
  correr(1, cada(1000 / 60));
  correr(1, () => false);
  correr(2, cada(1000 / 60)); mezclar();
  assert.equal(mudas(sale, 1.6, 1.9), 300);
  assert.equal(mudas(sale, 2.5, 3.9), 0);
  assert.ok(salida.estado.huecos > 0);
});

test('la página se detiene 160 ms: la tapa sigue sonando y empalma sin salto', (t) => {
  const { salida, correr, mezclar, sale } = armar(t);
  correr(3, cada(1000 / 60), (i) => i % 1000 > 500 && i % 1000 < 660); mezclar();
  assert.ok(salida.estado.huecos > 0);
  assert.equal(mudas(sale, 0.4, 2.9), 0);
  assert.ok(salto(sale, 0.4, 2.9) < 2 * NORMAL);
});

test('Safari y el iPhone van sin worklet; Chrome con worklet; ?audio= manda', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1';
  const chrome = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
  assert.equal(sinWorklet(iphone, ''), true);
  assert.equal(sinWorklet(iphone.replace('Version/19.0', 'CriOS/141.0'), ''), true);
  assert.equal(sinWorklet(chrome, ''), false);
  assert.equal(sinWorklet(chrome, '?audio=trozos'), true);
  assert.equal(sinWorklet(iphone, '?audio=worklet'), false);
  assert.equal(sinWorklet('Node.js/24', undefined), false);
});
