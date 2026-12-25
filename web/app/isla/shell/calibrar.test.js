import test from 'node:test';
import assert from 'node:assert/strict';
import { crearCalibracion, perfil, sinPerfil } from './calibrar.js';
import { classicUsb, saveClassicProfile } from '../../wiimote/classicPad.js';
import { fisico } from '../input/mando.js';

const mando = (apretados = [], extra = {}) => ({
  id: 'Generico USB 1234:5678', index: 0, mapping: '', connected: true, axes: [0, 0, 0, 0],
  buttons: Array.from({ length: 12 }, (_, i) => ({ pressed: apretados.includes(i), value: apretados.includes(i) ? 1 : 0 })), ...extra,
});

test('dos toques: abajo y derecha quedan en A y B de Wii por posición, sin importar su índice', () => {
  const c = crearCalibracion({ guardar: saveClassicProfile });
  assert.equal(c.paso([mando()]), null);
  assert.equal(c.paso([mando([7])]), 'abajo', 'el toque que lo despierta no cuenta');
  assert.equal(c.paso([mando()]), 'abajo');
  assert.equal(c.paso([mando([2])]), 'derecha');
  assert.equal(c.paso([mando([2])]), 'derecha', 'mantenerlo no vale como segundo');
  assert.equal(c.paso([mando()]), 'derecha');
  assert.equal(c.paso([mando([1])]), 'listo');
  assert.equal(sinPerfil(mando()), false, 'ya no se vuelve a preguntar');
  for (const [apretado, indiceWii] of [[2, 0], [1, 1]]) {   // índice de posición de Isla: 0 = abajo (A), 1 = derecha (B)
    const g = classicUsb(mando([apretado]));
    assert.equal(g.mapping, 'standard');
    assert.equal(g.buttons[fisico('classic', indiceWii)].pressed, true);
    assert.equal(g.buttons[fisico('classic', indiceWii ^ 1)].pressed, false);
  }
});

test('el perfil no repite botones y no pregunta por mandos estándar ni Joy-Con; omitir no vuelve a preguntar', () => {
  const p = perfil(mando(), 2, 1);
  assert.deepEqual(p.buttons.slice(0, 5), [1, 2, 0, 3, 4]);
  assert.equal(new Set(p.buttons).size, p.buttons.length);
  const nuevo = { id: 'Otro 9999:0001' };
  assert.equal(sinPerfil(mando([], { ...nuevo, mapping: 'standard' })), false);
  assert.equal(sinPerfil(mando([], { id: 'Joy-Con (L)' })), false);
  const c = crearCalibracion({ guardar: () => assert.fail('no debe guardar') });
  assert.equal(c.paso([mando([0], nuevo)]), 'abajo');
  c.omitir([mando([], nuevo)]);
  assert.equal(c.paso([mando([0], nuevo)]), null);
});
