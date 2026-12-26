// Isla Aventura · parámetros del arranque directo (arranque.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NIVELES, nivelMaximo, arranqueDe } from './arranque.js';

const h = (...humano) => humano.map((x) => ({ humano: x }));

test('los cinco niveles de la CPU, de Novato a Maestro', () => assert.deepEqual([...NIVELES], ['Novato', 'Intermedio', 'Avanzado', 'Experto', 'Maestro']));

test('nivelMaximo: Avanzado de base; Experto y Maestro según el byte +0x10486 de un guardado válido', () => {
  const g = new Uint8Array(0x14000), v = new DataView(g.buffer);
  v.setUint16(0, 0x1640);
  const sellar = () => { let s = 0; for (let i = 0; i < 0x10638; i += 4) s = (s + v.getUint32(i)) >>> 0; v.setUint32(0x1063c, s); };
  sellar();
  assert.equal(nivelMaximo(g), 2);
  g[0x104a5] = 1; sellar();
  assert.equal(nivelMaximo(g), 2, 'la marca del logro no abre el selector');
  g[0x10486] = 1; sellar();
  assert.equal(nivelMaximo(g), 3);
  g[0x10486] = 2; sellar();
  assert.equal(nivelMaximo(g), 4);
  g[0x10486] = 3; sellar();
  assert.equal(nivelMaximo(g), 2, 'un selector fuera de 0…2 no abre nada (isla-astra 12:37)');
  g[0x10486] = 255; sellar();
  assert.equal(nivelMaximo(g), 2);
  g[0x10486] = 2; sellar();
  g[0x100] = 9;   // suma rota: no abre nada aunque haya byte
  assert.equal(nivelMaximo(g), 2);
  assert.equal(nivelMaximo(null), 2);
  assert.equal(nivelMaximo(new Uint8Array(10)), 2);
});

test('arranqueDe: una persona con su Mii en la ranura 5 y tres CPU', () => {
  const a = arranqueDe({ asientos: h(true, false, false, false), slots: [5, null, null, null], nivel: 2, maximo: 2 });
  assert.deepEqual(a, { humanos: 1, nivel: 2, mii: [0x80000005, 0, 0, 0], nueva: false });
  assert.equal(arranqueDe({ asientos: h(true, false, false, false), slots: [null, null, null, null], nueva: true }).nueva, true, 'alta confirmada: cuenta leída sin guardado');
  assert.equal(arranqueDe({ asientos: h(true, false, false, false), slots: [null, null, null, null], nueva: 'sí' }).nueva, false, 'solo un true explícito');
});

test('arranqueDe: los canales siguen el orden de juego (personas primero) y los invitados son distintos', () => {
  const a = arranqueDe({ asientos: h(false, true, true, true), slots: [null, null, 7, null], nivel: 1 });
  assert.equal(a.humanos, 3);
  assert.equal('mg' in a, false, 'la partida de siempre no pide minijuego');
  const suelto = arranqueDe({ asientos: h(true, true, false, false), slots: [null, null, null, null], mg: 304, solo: 1 });
  assert.deepEqual([suelto.mg, suelto.solo], [304, 1]);
  assert.deepEqual(a.mii, [0x10000, 0x80000007, 0x10001, 0], 'J2 invitado 0, J3 la ranura 7, J4 invitado 1, la CPU (J1) en 0');
});

test('arranqueDe: el nivel no pasa del que la cuenta tiene desbloqueado y sin personas no hay arranque', () => {
  assert.equal(arranqueDe({ asientos: h(true, true, true, true), slots: [0, 1, 2, 3], nivel: 4, maximo: 2 }).nivel, 2);
  assert.equal(arranqueDe({ asientos: h(true, false, false, false), slots: [0, null, null, null], nivel: 4, maximo: 4 }).nivel, 4);
  assert.equal(arranqueDe({ asientos: h(true, false, false, false), slots: [0, null, null, null], nivel: -3 }).nivel, 0);
  assert.equal(arranqueDe({ asientos: h(false, false, false, false), slots: [null, null, null, null] }), null);
});
