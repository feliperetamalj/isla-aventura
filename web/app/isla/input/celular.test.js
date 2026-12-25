import test from 'node:test';
import assert from 'node:assert/strict';
import { invertido, anguloDe, girar180, poseDe, montarIslaCelular } from './celular.js';

test('invertido: solo con la punta del celular a la derecha (270 / −90)', () => {
  assert.deepEqual([0, 90, 180, 270, -90].map(invertido), [false, false, false, true, true]);
  assert.equal(anguloDe({ screen: { orientation: { angle: 270 } } }), 270);
  assert.equal(anguloDe({ orientation: -90 }), -90);
  assert.equal(anguloDe({}), 0);
});

test('girar180 cambia el signo de x, y y de los giros sobre x e y; z y el giro sobre z quedan; dos veces = original', () => {
  const m = { ai: { x: 1, y: -2, z: 3 }, rr: { alpha: 10, beta: 20, gamma: 30 } };
  const g = girar180(m);
  assert.deepEqual(g, { ai: { x: -1, y: 2, z: 3 }, rr: { alpha: 10, beta: -20, gamma: -30 } });
  assert.deepEqual(girar180(g), m);
  assert.deepEqual(girar180({ ai: null, rr: m.rr }).ai, null);
  // WebKit de iOS: alpha/beta/gamma = x/y/z, así que se invierten alpha y beta
  assert.deepEqual(girar180(m, { webkit: true }).rr, { alpha: -10, beta: -20, gamma: 30 });
});

test('girar 180° sobre la normal es una rotación (conserva la gravedad y el determinante): el reposo de lado no cambia de módulo', () => {
  const { ai } = girar180({ ai: { x: 0.3, y: -0.4, z: 9.5 }, rr: { alpha: 0, beta: 0, gamma: 0 } });
  assert.ok(Math.abs(Math.hypot(ai.x, ai.y, ai.z) - Math.hypot(0.3, -0.4, 9.5)) < 1e-12);
});

test('poseDe: solo para Isla y con una pose válida', () => {
  assert.equal(poseDe({ juego: 'isla', hold: 'lado' }), 'lado');
  assert.equal(poseDe({ juego: 'isla', hold: 'apuntar' }), 'apuntar');
  assert.equal(poseDe({ juego: 'isla', hold: 'como una raqueta' }), '');
  assert.equal(poseDe({ juego: 'tenis', hold: 'lado' }), '');
  assert.equal(poseDe(null), '');
});

test('montarIslaCelular vibra al girar y deja de escuchar al destruirse', () => {
  const oyentes = new Set(), vib = [];
  const entorno = { matchMedia: () => ({ addEventListener: (_, f) => oyentes.add(f), removeEventListener: (_, f) => oyentes.delete(f) }) };
  const c = montarIslaCelular({ entorno, vibrar: (ms) => vib.push(ms) });
  for (const f of oyentes) f();
  assert.deepEqual(vib, [12]);
  c.destroy();
  assert.equal(oyentes.size, 0);
  montarIslaCelular({ entorno: {} }).destroy();   // sin matchMedia no falla
});
