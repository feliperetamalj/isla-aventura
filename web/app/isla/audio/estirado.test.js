import test from 'node:test';
import assert from 'node:assert/strict';
import { crearEstirado } from './estirado.js';

const TASA = 32000, CUADRO = 534, HZ = 60000 / 1001;
const tono = (n, desde = 0) => { const p = new Int16Array(2 * n); for (let i = 0; i < n; i++) p[2 * i] = p[2 * i + 1] = Math.round(12000 * Math.sin(2 * Math.PI * 440 * (desde + i) / TASA)); return p; };
const hz = (x) => { const z = []; for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) z.push(i - x[i] / (x[i] - x[i - 1])); return (z.length - 1) / (z.at(-1) - z[0]) * TASA; };
// salida de mentira (sin cola conocida, como un worklet que todavía no contestó): guarda lo que le llega
const salidaFalsa = () => ({ estado: {}, trozos: [], alimentar(pcm, cuadros, tasa) { assert.equal(tasa, TASA); assert.equal(pcm.length, 2 * cuadros); this.trozos.push(pcm); } });
// k cuadros del juego llegando a `fps` por segundo de reloj → lo que sale (canal izquierdo) y cuántos trozos salieron idénticos
function correr(est, salida, reloj, k, fps, desde = 0) {
  const sale = []; let iguales = 0;
  for (let i = 0; i < k; i++) {
    reloj.t += 1000 / fps;
    const p = tono(CUADRO, desde + i * CUADRO), n = salida.trozos.length;
    est.cuadro([p], TASA);
    if (salida.trozos.length === n + 1 && salida.trozos[n] === p) iguales++;
    for (const s of salida.trozos.slice(n)) for (let j = 0; j < s.length; j += 2) sale.push(s[j]);
  }
  return { sale, iguales };
}
const armar = () => { const reloj = { t: 0 }, salida = salidaFalsa(); return { reloj, salida, est: crearEstirado(salida, { ahora: () => reloj.t }) }; };

test('a tiempo real el sonido pasa intacto', () => {
  const { reloj, salida, est } = armar();
  assert.equal(correr(est, salida, reloj, 120, HZ).iguales, 120);
});

test('a medio ritmo sale el doble de largo y sigue en 440 Hz; un segundo después de volver a tiempo real pasa intacto otra vez', () => {
  const { reloj, salida, est } = armar();
  const lento = correr(est, salida, reloj, 240, HZ / 2), esperado = 240 * CUADRO * 2;
  assert.ok(Math.abs(lento.sale.length - esperado) < esperado * 0.1, `salió ${lento.sale.length} de ~${esperado}`);
  assert.ok(Math.abs(hz(lento.sale) - 440) < 1, `${hz(lento.sale)} Hz`);
  correr(est, salida, reloj, 60, HZ, 240 * CUADRO);   // el medidor mira el último segundo
  assert.equal(correr(est, salida, reloj, 60, HZ, 300 * CUADRO).iguales, 60);
});

test('una pausa no cuenta como lentitud: al seguir, el sonido pasa intacto', () => {
  const { reloj, salida, est } = armar();
  correr(est, salida, reloj, 60, HZ);
  reloj.t += 5000;   // menú de pausa
  assert.equal(correr(est, salida, reloj, 60, HZ, 60 * CUADRO).iguales, 60);
});

test('con la cola del parlante llena estira menos, y con la cola vacía más', () => {
  const largo = (cola) => { const { reloj, salida, est } = armar(); salida.estado = { cola, sonando: false }; return correr(est, salida, reloj, 240, HZ / 2).sale.length; };
  const lleno = largo(0.3 * TASA), justo = largo(0.1 * TASA), vacio = largo(0.02 * TASA);
  assert.ok(lleno < justo && justo < vacio, `${lleno} < ${justo} < ${vacio}`);
});
