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
  const ws = { state: 'open', send: (m) => enviados.push(m), on: () => () => {} };
  const entrada = Uint8Array.from({ length: 15 }, (_, i) => (i === 0 ? 1 : i === 14 ? 0x80 : 0));   // un botón apretado
  const red = crearRedIsla({ ws, start: { partida: 1, seed: 1, startsAt: 100_000, humanos: 2 }, yo: 0, sim, entrada: () => entrada, now: () => t });
  return { red, enviados, cuadros: () => cuadros, pasar: (ms) => { t += ms; } };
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
