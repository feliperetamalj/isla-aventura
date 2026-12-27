import test from 'node:test';
import assert from 'node:assert/strict';
import { crearEstirado } from './estirado.js';
import { Mezclador } from './mezclador.js';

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

test('con el mezclador de verdad no se vacía ni bota cola (los cracks del 25-12): casi a 60, con cuadros sueltos de 33 ms y cambiando de ritmo; a 60 parejos pasa intacto', () => {
  const P = 1000 / HZ;
  for (const [nombre, dur] of [['60', () => P], ['59,5', () => 1000 / 59.5], ['59', () => 1000 / 59], ['57', () => 1000 / 57], ['uno de 33 ms cada 60', (n) => n % 60 ? P : 33], ['60 ↔ 25', (n, t) => Math.floor(t / 2000) % 2 ? 40 : P]]) {
    let t = 0, sigue = 0, entero = true, p; const m = new Mezclador(48000), L = new Float32Array(128), R = new Float32Array(128), estado = {};
    const est = crearEstirado({ estado, alimentar(s, n, tasa) { m.push(s, n, tasa); Object.assign(estado, { cola: m.size, sonando: m.primed, objetivo: m.stats.objetivo }); entero &&= s === p; } }, { ahora: () => t });
    for (let n = 0; t < 40000; n++) { t += dur(n, t); for (; sigue < t; sigue += 128 / 48) m.fill(L, R, 128); p = tono(CUADRO, n * CUADRO); est.cuadro([p], TASA); if (t < 3000) m.stats.faltan = m.stats.recortes = 0; }
    assert.ok(m.stats.faltan <= (nombre === '60 ↔ 25' ? 2 : 0) && !m.stats.recortes, `${nombre}: ${m.stats.faltan} vacíos, ${m.stats.recortes} recortes`);
    if (nombre === '60') assert.ok(entero);
  }
});

test('en línea: tras un tirón de 150 ms el juego se pone al día al doble de velocidad y no se bota sonido (antes, un recorte por tirón)', () => {
  const P = 1000 / HZ; let t = 0, sigue = 0; const m = new Mezclador(48000), L = new Float32Array(128), R = new Float32Array(128), estado = {};
  const est = crearEstirado({ estado, alimentar(s, n, tasa) { m.push(s, n, tasa); Object.assign(estado, { cola: m.size, sonando: m.primed, objetivo: m.stats.objetivo }); } }, { ahora: () => t });
  for (let n = 0, tiron = 2000; t < 60000; n++) {
    if (t > tiron) { t += 150; tiron += 2000; } else t += Math.max(P / 2, n * P - t);
    for (; sigue < t; sigue += 128 / 48) m.fill(L, R, 128);
    est.cuadro([tono(CUADRO, n * CUADRO)], TASA);
  }
  assert.ok(m.stats.recortes <= 2, `${m.stats.recortes} recortes en 29 tirones`);
});

test('si el aviso del parlante tarda 3 cuadros (WebKit), al volver de 25 a 60 tampoco se pasa de largo ni bota cola', () => {
  let t = 0, sigue = 0; const m = new Mezclador(48000), L = new Float32Array(128), R = new Float32Array(128), estado = { recibidos: 0 }, avisos = [];
  const est = crearEstirado({ estado, alimentar(s, n, tasa) { m.push(s, n, tasa); avisos.push({ en: t + 50, cola: m.size, sonando: m.primed }); } }, { ahora: () => t });
  for (let n = 0; t < 40000; n++) {
    t += Math.floor(t / 2000) % 2 ? 40 : 1000 / HZ; for (; sigue < t; sigue += 128 / 48) m.fill(L, R, 128);
    while (avisos[0]?.en <= t) { const a = avisos.shift(); Object.assign(estado, { cola: a.cola, sonando: a.sonando, objetivo: m.stats.objetivo }); estado.recibidos++; }
    est.cuadro([tono(CUADRO, n * CUADRO)], TASA);
  }
  assert.ok(m.stats.recortes <= 2, `${m.stats.recortes} recortes`);
});

// un fundido a negro del juego (18 cuadros de música que se apaga y 4 de negro), `carga` y 300 cuadros más → lo que le pasó al mezclador
function fundido({ pide, carga = [45, 45, 45], P = 1000 / HZ, vuelve = true }) {
  let t = 0, sigue = 0, mayor = 0, mudo = 0; const m = new Mezclador(48000), L = new Float32Array(128), R = new Float32Array(128), estado = {}, N = 200;
  const est = crearEstirado({ estado, alimentar(s, n, tasa) { m.push(s, n, tasa); Object.assign(estado, { cola: m.size, sonando: m.primed, objetivo: m.stats.objetivo }); } }, { ahora: () => t });
  for (let n = 0; n < N + 22 + carga.length + 300; n++) {
    if (n === N) { m.stats.faltan = 0; if (pide) est.colchon(true); }
    if (n === N + 22 + carga.length && pide && vuelve) est.colchon(false);
    t += carga[n - N - 22] ?? P; for (; sigue < t; sigue += 128 / 48) { m.fill(L, R, 128); if (n >= N && (m.repetido || !m.primed)) mudo += 128 / 48; }
    est.cuadro([tono(CUADRO, n * CUADRO)], TASA); mayor = Math.max(mayor, m.size / TASA);
  }
  return { mudo, faltan: m.stats.faltan, recortes: m.stats.recortes, mayor, cola: m.size / TASA };
}

test('la carga tras un fundido a negro (tres cuadros seguidos de 45 ms) no vacía la cola si se pidió el colchón al empezar a apagarse', () => {
  assert.ok(fundido({ pide: false }).faltan > 0, 'sin colchón se corta');
  const r = fundido({ pide: true });
  assert.equal(r.faltan, 0); assert.equal(r.recortes, 0);
});

test('con el juego lento el colchón nunca deja más rato sin sonido nuevo', () => {
  for (const P of [18, 22, 28, 33]) { const [sin, con] = [false, true].map((pide) => fundido({ pide, P, carga: [90, 90, 90] }).mudo); assert.ok(con <= sin, `${P} ms por cuadro: ${sin} → ${con}`); }
});

test('el colchón tiene tope y vence solo: la cola no crece sin fin si la imagen nunca vuelve', () => {
  const r = fundido({ pide: true, carga: [], vuelve: false });
  assert.ok(r.mayor < 0.06 + 0.09 + 0.04 + 0.02, `llegó a ${r.mayor} s`); assert.equal(r.recortes, 0);
  assert.ok(r.cola < 0.06 + 0.04 + 0.02, `quedó en ${r.cola} s`);
});

test('con el colchón pedido, una cola muy pasada se acorta igual', () => {
  const estado = { cola: 0.4 * TASA, sonando: true, objetivo: 60 }; let t = 0, salio = 0;
  const est = crearEstirado({ estado, alimentar(s, n) { salio += n; } }, { ahora: () => t });
  est.colchon(true); for (let n = 0; n < 60; n++) { t += 1000 / HZ; est.cuadro([tono(CUADRO, n * CUADRO)], TASA); }
  assert.ok(salio < 60 * CUADRO * 0.8, `salieron ${salio} de ${60 * CUADRO}`);
});
