import test from 'node:test';
import assert from 'node:assert/strict';
import { validarRol } from '../input/tabla.js';

globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const { filasDe, fichaMando, iconos, poseDe, pistaDe } = await import('./guia.js');
const rol = (pose, botones = [], mov = []) => validarRol({ rol: 0, cont: 0, pose, botones, mov });
const texto = (filas) => filas.map((f) => [f.que, f.como.map((x) => x.t)]);

test('mando: A abajo y B a la derecha en los íconos de cada familia', () => {
  const m = rol('vertical', ['A', 'B']);
  assert.deepEqual(texto(filasDe(m, 'gamepad', 'playstation')), [['A', ['✕']], ['B', ['○', 'L2', 'R2']]]);
  assert.deepEqual(texto(filasDe(m, 'gamepad', 'xbox')), [['A', ['A']], ['B', ['B', 'LT', 'RT']]]);
  assert.deepEqual(texto(filasDe(m, 'gamepad', 'nintendo')), [['A', ['B']], ['B', ['A', 'ZL', 'ZR']]]);
  assert.deepEqual(fichaMando('generico', 1), { t: 'derecha', cara: 'generico', pos: 1 });
  assert.equal(iconos('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 'generico'), 'nintendo');
  assert.equal(iconos('Wireless Controller (Vendor: 054c)', 'playstation'), 'playstation');
  assert.equal(iconos('USB Gamepad', 'classic'), 'generico');
});

test('cada control dice solo lo que pide el minijuego', () => {
  const agitar = rol('vertical', [], ['agitar']);
  assert.deepEqual(texto(filasDe(agitar, 'teclado')), [['¡Agita!', ['Espacio', 'Enter']]]);
  assert.deepEqual(texto(filasDe(agitar, 'gamepad', 'xbox')), [['¡Agita!', ['A', 'RB', 'Cualquier stick']]]);
  assert.deepEqual(texto(filasDe(agitar, 'tactil')), [['¡Agita!', ['Botón ¡Agita!']]]);
  assert.deepEqual(texto(filasDe(agitar, 'celular')), [['¡Agita!', ['Agita el celular']]]);
  const lado = rol('lado', ['cruz', '2']);
  assert.deepEqual(texto(filasDe(lado, 'teclado')), [['Cruceta', ['Flechas']], ['2', ['X']]]);
  assert.deepEqual(texto(filasDe(lado, 'gamepad', 'playstation')), [['Cruceta', ['Cruceta', 'Stick izquierdo']], ['2', ['□', '△']]]);
  assert.deepEqual(texto(filasDe(rol('apuntar', ['A'], ['girar']), 'gamepad', 'xbox')), [['Apuntar', ['Stick derecho']], ['A', ['A']], ['Girar', ['Stick izquierdo']]]);
  assert.deepEqual(texto(filasDe(rol('apuntar', ['A']), 'wiimote')), [['Apuntar', ['Apunta con el Wii Remote']], ['A', ['A']]]);
  assert.deepEqual(texto(filasDe(rol('lado', [], ['inclinar']), 'teclado')), [['Inclinar', ['A', 'D', 'W', 'S']]]);
  assert.equal(poseDe(lado, 'wiimote'), 'De lado');
  assert.equal(poseDe(lado, 'gamepad'), null);
});

test('la pista de la tabla sale con pantalla, mando y teclado, no con el celular ni el Wii Remote', () => {
  const m = { ...rol('vertical', [], ['inclinar']), pista: 'Así' };
  for (const c of ['tactil', 'gamepad', 'teclado']) assert.equal(pistaDe(m, c), 'Así');
  for (const c of ['celular', 'wiimote']) assert.equal(pistaDe(m, c), null);
  assert.equal(pistaDe(rol('vertical'), 'tactil'), null);
});
