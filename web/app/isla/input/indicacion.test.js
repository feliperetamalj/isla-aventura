import test from 'node:test';
import assert from 'node:assert/strict';
import { partesDe } from './indicacion.js';
import { validarRol } from './tabla.js';

const rol = (pose, botones = [], mov = []) => validarRol({ rol: 0, cont: 0, pose, botones, mov });
const ps = (i) => ({ 0: '✕', 1: '○', 2: '□', 3: '△', 5: 'R1' })[i];

test('teclado: solo lo que usa el minijuego, con la tecla del sitio', () => {
  assert.deepEqual(partesDe(null, 'teclado'), [], 'tablero: nada');
  assert.deepEqual(partesDe(rol('vertical', [], ['agitar']), 'teclado'), ['¡Agita! Espacio o Enter']);
  assert.deepEqual(partesDe(rol('vertical', ['A'], ['agitar']), 'teclado'), ['¡Agita! Espacio', 'A: Enter']);
  assert.deepEqual(partesDe(rol('lado', ['2', 'cruz']), 'teclado'), ['Flechas: cruceta', '2: X']);
  assert.deepEqual(partesDe(rol('apuntar', ['A']), 'teclado'), ['Apunta con el mouse', 'A: Enter o clic']);
  assert.deepEqual(partesDe(rol('lado', ['1', '2'], ['inclinar']), 'teclado'), ['1: Z', '2: X', 'Inclina: A D W S']);
});

test('mando: los nombres de los botones de esa familia; el stick derecho agita si no inclina ni gira', () => {
  assert.deepEqual(partesDe(rol('vertical', [], ['agitar']), 'gamepad', ps), ['¡Agita! ✕, R1 o stick derecho']);
  assert.deepEqual(partesDe(rol('vertical', ['A'], ['agitar']), 'gamepad', ps), ['¡Agita! R1 o stick derecho', 'A: ✕']);
  assert.deepEqual(partesDe(rol('vertical', ['A'], ['girar']), 'gamepad', ps), ['A: ✕', 'Gira: stick derecho']);
  assert.deepEqual(partesDe(rol('lado', ['2', 'cruz']), 'gamepad', ps), ['Cruceta o stick izquierdo', '2: □']);
  assert.deepEqual(partesDe(rol('lado', ['1', '2']), 'gamepad', ps), ['1: □', '2: △']);
  assert.deepEqual(partesDe(rol('vertical', ['A', 'B']), 'gamepad', ps), ['A: ✕', 'B: ○'], 'A y B: abajo y derecha, siempre');
  assert.deepEqual(partesDe(rol('vertical', ['A']), 'tactil'), [], 'la pantalla táctil ya muestra sus botones');
});
