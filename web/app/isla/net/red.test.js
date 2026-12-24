// La pantalla lenta (un paso de la red que tarda): ni la entrada quieta del temporizador ni pasos tan largos que no se dibuje
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearRedIsla } from './red.js';
import { crearSimFalso } from './simfalso.js';

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

function pantallaLenta(msPorCuadro) {
  let t = 100_000, cuadros = 0;
  const enviados = [], base = crearSimFalso({ seed: 1, humanos: 2 });
  const sim = { ...base, cuadro(...a) { t += msPorCuadro; cuadros++; return base.cuadro(...a); } };
  const oyentes = new Map(), ws = { state: 'open', send: (m) => enviados.push(m), on(t, fn) { oyentes.set(t, fn); return () => {}; } };
  const entrada = Uint8Array.from({ length: 15 }, (_, i) => (i === 0 ? 1 : i === 14 ? 0x80 : 0));   // un botón apretado
  const red = crearRedIsla({ ws, start: { partida: 1, seed: 1, startsAt: 100_000, humanos: 2 }, yo: 0, sim, entrada: () => entrada, now: () => t, transporte: { subir: async () => {}, bajar: async () => null } });
  return { red, enviados, llega: (m) => oyentes.get(m.t)({ partida: 1, ...m }), cuadros: () => cuadros, costo: (ms) => { msPorCuadro = ms; }, pasar: (ms) => { t += ms; } };
}

test('un paso lento no hace creer que la pantalla está dormida', async () => {
  const p = pantallaLenta(40);
  p.pasar(500);
  p.red.paso();
  const antes = p.cuadros(), mandados = p.enviados.filter((m) => m.t === 'il.in').length;
  await dormir(150);   // el temporizador de la red corre cada 100 ms
  p.red.cerrar();
  assert.equal(p.cuadros(), antes, 'el temporizador no simuló nada');
  assert.equal(p.enviados.filter((m) => m.t === 'il.in').length, mandados, 'no mandó la entrada quieta');
});

test('en una pantalla lenta cada paso es corto para poder dibujar', () => {
  const p = pantallaLenta(20);
  p.pasar(1000); p.red.paso();   // mide lo que cuesta un cuadro
  const antes = p.cuadros();
  p.pasar(1000); p.red.paso();
  p.red.cerrar();
  assert.ok(p.cuadros() - antes <= 8, `${p.cuadros() - antes} cuadros en un paso`);
});

test('la referencia que se atrasa al subir su estado se pone al día sola: no pide el de otra', () => {
  const p = pantallaLenta(2), pasos = (n) => { for (let i = 0; i < n; i++) { p.pasar(1000 / 60); p.red.paso(); } };
  pasos(120);
  const { d: [[de]] } = p.enviados.find((m) => m.t === 'il.in');
  p.llega({ t: 'il.cf', f: 89, a: [de, -1] });
  pasos(1);
  assert.ok(p.enviados.some((m) => m.t === 'il.h' && m.f === 89), 'avaló la huella de 89');
  p.llega({ t: 'il.sube' });
  assert.equal(p.red.dbg.subidas, 1);
  p.costo(200); pasos(1); p.costo(2);   // rehace ~30 cuadros en un paso de 6 s (una máquina ocupada)
  assert.ok(p.red.atraso() > 300, `solo se atrasó ${p.red.atraso()} cuadros`);
  pasos(200);
  p.red.cerrar();
  assert.equal(p.enviados.filter((m) => m.t === 'il.snap').length, 0, 'pidió un estado que ya tenía');
  assert.ok(p.red.atraso() <= 5, `quedó ${p.red.atraso()} cuadros atrás`);
});

test('la pantalla que va más de 32 s atrás sigue avalando huellas y puede subir su estado', () => {
  const p = pantallaLenta(1), pasos = (n) => { for (let i = 0; i < n; i++) { p.pasar(1000 / 60); p.red.paso(); } };
  pasos(60);
  const { d: [[de]] } = p.enviados.find((m) => m.t === 'il.in');
  p.llega({ t: 'il.cf', f: 29, a: [de, -1] });
  pasos(1);
  p.llega({ t: 'il.sube' });   // desde aquí se pone al día sola
  p.pasar(60_000);
  for (let f = 59; f < 3600; f += 30) p.llega({ t: 'il.cf', f, a: [de, -1] });
  pasos(12);
  assert.ok(p.red.atraso() > 1920, `va ${p.red.atraso()} cuadros atrás`);
  p.llega({ t: 'il.sube' });
  p.red.cerrar();
  assert.ok(p.enviados.some((m) => m.t === 'il.h' && m.f > 100), 'no avaló ninguna');
  assert.equal(p.red.dbg.subidas, 2);
});
