import test from 'node:test';
import assert from 'node:assert/strict';
import { crearTabla } from '../input/tabla.js';
import { porTipo } from './selector-minijuego.js';

test('los minijuegos salen agrupados por tipo y por nombre, sin los que no tienen nombre', () => {
  const m = (tipo, nombre) => ({ tipo, nombre, roles: [] });
  const { lista } = crearTabla({ 401: m('4', 'Zeta'), 402: m('4', 'Ábaco'), 100: m('1c1', 'Uno'), 7: { roles: [] } });
  assert.deepEqual(porTipo(lista).map((g) => [g.titulo, g.minijuegos.map((x) => x.n)]), [['Todos contra todos', [402, 401]], ['1 contra 1', [100]]]);
});
