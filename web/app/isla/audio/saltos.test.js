// Que nunca suene un clic (Felipe 27-12: «pocas veces, pero demasiado fuerte»): en las dos salidas, ninguna transición —la cola se vacía, el juego o la
// página se detienen, se vacía, el contexto se suspende— cambia de una muestra a la siguiente más que el sonido mismo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearSalidaNodos } from './salidaNodos.js';
import { Mezclador } from './mezclador.js';

const R = 48000, TASA = 32000, CUADRO = 533, DOS_PI = 2 * Math.PI;
const SONIDOS = {
  tono: (k) => 0.5 * Math.sin(DOS_PI * 440 * k / TASA),
  // golpe grave cada 0,37 s que se apaga rápido: ningún trozo anterior calza con el que sigue
  golpe: (k) => { const s = (k % 11840) / TASA; return 0.9 * Math.min(1, s / 0.004) * Math.exp(-s * 9) * Math.sin(DOS_PI * 95 * s); },
};
const paso = (x, a = 1, b = x.length) => { let m = 0, en = 0; for (let i = Math.max(1, a); i < b; i++) { const d = Math.abs(x[i] - x[i - 1]); if (d > m) { m = d; en = i; } } return { m, s: en / R }; };
const natural = (f) => paso(Float32Array.from({ length: 2 * R }, (_, i) => f(i * TASA / R))).m;

// `da`: llega sonido del juego · `pagina`: la página corre · `suena`: el parlante pide (false: contexto suspendido) · `vacia`: salida.vaciar()
const ESCENAS = {
  normal: {},
  'falta sonido 60, 200 y 500 ms': { da: (i) => !(i > 1000 && i < 1060) && !(i > 1500 && i < 1700) && !(i > 2200 && i < 2700) },
  'página detenida 60, 160 y 400 ms': { pagina: (i) => !(i > 1000 && i < 1060) && !(i > 1500 && i < 1660) && !(i > 2200 && i < 2600) },
  'se vacía y sigue': { vacia: (i) => i === 1203 || i === 2207 },
  'contexto suspendido 0,3 y 2,5 s': { suena: (i) => !(i > 700 && i < 1000) && !(i > 1300 && i < 3800) },
};
const si = () => true, no = () => false, MS = 5000;

function conNodos(t, f, { da = si, pagina = si, suena = si, vacia = no }, rafaga) {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const nodos = [], pedidas = new Float64Array(MS + 3);   // muestras que el parlante pidió hasta cada ms, de a `rafaga`
  for (let i = 0, n = 0; i < pedidas.length; i++) { if (suena(i)) n += R / 1000; pedidas[i] = Math.ceil(n / rafaga) * rafaga; }
  let ms = 0, k = 0;
  const llega = () => pedidas[ms + 2] / R;   // lo que se ordena vale desde aquí: el hilo del audio pudo pedir otra ráfaga mientras tanto
  const contexto = { sampleRate: R, get currentTime() { return pedidas[ms] / R; }, destination: {},
    createGain: () => { const ev = []; return { connect() {}, disconnect() {}, ev, gain: { setValueAtTime: (v, s) => ev.push([s, v]), linearRampToValueAtTime: (v, s) => ev.push([s, v]), setTargetAtTime() {} } }; },
    createBuffer: (_c, n) => { const d = [new Float32Array(n), new Float32Array(n)]; return { getChannelData: (c) => d[c] }; },
    createBufferSource: () => { const n = { connect(g) { n.g = g; }, hasta: Infinity, stop(s = 0) { n.hasta = Math.max(s, llega()); }, start(s) { n.desde = Math.max(s, llega()); nodos.push(n); } }; return n; } };
  const salida = crearSalidaNodos({ contexto, reloj: () => ms });
  for (; ms < MS; ms++) {
    if (!pagina(ms)) continue;
    t.mock.timers.tick(1);
    if (vacia(ms)) salida.vaciar();
    if (da(ms) && Math.floor(ms * 0.06) !== Math.floor((ms - 1) * 0.06)) salida.alimentar(Int16Array.from({ length: CUADRO * 2 }, (_, j) => 32767 * f(k + (j >> 1))), CUADRO, TASA), k += CUADRO;
  }
  salida.cerrar(); t.mock.timers.reset();
  const sale = new Float32Array(MS * R / 1000);
  for (const { buffer, g, loop, desde, hasta } of nodos) {
    const x = buffer.getChannelData(0), i0 = Math.round(desde * R), i1 = Math.min(sale.length, Math.round(hasta * R), loop ? Infinity : i0 + x.length), ev = [...g.ev].sort((a, b) => a[0] - b[0]);
    for (let i = i0; i < i1; i++) { let v = 1; const s = i / R, e = ev.findLastIndex((z) => z[0] <= s); if (e >= 0) { const p = ev[e], q = ev[e + 1]; v = q ? p[1] + (q[1] - p[1]) * (s - p[0]) / (q[0] - p[0]) : p[1]; } sale[i] += v * x[(i - i0) % x.length]; }
  }
  return sale.subarray(0, pedidas[MS - 1]);
}

function conWorklet(_t, f, { da = si, pagina = si, suena = si, vacia = no }, rafaga) {
  const m = new Mezclador(R), sale = new Float32Array(MS * R / 1000 + rafaga), nada = new Float32Array(128);
  let n = 0, k = 0, pide = 0;
  for (let ms = 0; ms < MS; ms++) {
    if (pagina(ms)) {
      if (vacia(ms)) { m.size = m.head = 0; m.primed = m.repetido = false; }   // como el procesador
      if (da(ms) && Math.floor(ms * 0.06) !== Math.floor((ms - 1) * 0.06)) m.push(Int16Array.from({ length: CUADRO * 2 }, (_, j) => 32767 * f(k + (j >> 1))), CUADRO, TASA), k += CUADRO;
    }
    if (suena(ms)) pide += R / 1000;
    while (n + rafaga <= pide) for (const fin = n + rafaga; n < fin; n += 128) m.fill(sale.subarray(n, n + 128), nada, 128);
  }
  return sale.subarray(0, n);
}

for (const [salida, corre] of Object.entries({ nodos: conNodos, worklet: conWorklet })) for (const [escena, e] of Object.entries(ESCENAS)) {
  test(`${salida}, ${escena}: ningún salto`, (t) => {
    for (const [nombre, f] of Object.entries(SONIDOS)) for (const rafaga of [128, 512, 1024, 1920]) {
      const sale = corre(t, f, e, rafaga), { m, s } = paso(sale), n = natural(f), fin = paso(sale, sale.length - R / 2).m;
      assert.ok(m < 1.6 * n + 0.004, `${nombre}, ráfaga ${rafaga}: salto ${m.toFixed(3)} en ${s.toFixed(3)} s (lo normal, ${n.toFixed(3)})`);
      assert.ok(fin > 0.5 * n, `${nombre}, ráfaga ${rafaga}: al final no suena`);
    }
  });
}
