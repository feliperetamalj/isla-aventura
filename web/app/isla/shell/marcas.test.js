import test from 'node:test';
import assert from 'node:assert/strict';
import { guardarMarcas, marcaDe } from './marcas.js';

test('el récord sigue al Mii aunque cambie de canal y se separa por pantalla y juego', () => {
  const datos = new Map();
  globalThis.localStorage = { setItem: (k, v) => datos.set(k, v), getItem: (k) => datos.get(k) };
  const a = { humano: true, username: 'a' }, b = { humano: true, id: 'a' }, c = { humano: true, id: 'c' };
  guardarMarcas('a', 100, [b, a, c, {}], [1, 2, null, null]);
  guardarMarcas('a', 100, [a, b, c, {}], [1, 2, null, null]);
  guardarMarcas('a', 100, [a, b, c, {}], [2, 2, null, null]);
  assert.deepEqual(marcaDe('a', 100, b), { mejor: 1, partidas: 2, victorias: 1 });
  assert.equal(marcaDe('a', 100, c), null);
  assert.equal(marcaDe('b', 100, a), null);
  assert.equal(marcaDe('a', 101, a), null);
  guardarMarcas('a', 400, [a, b, c, { humano: false, username: 'cpu' }], [1, 1, 3, 4]);
  assert.equal(marcaDe('a', 400, c).mejor, 3);
  assert.equal(marcaDe('a', 400, b).victorias, 1);
  assert.equal(datos.size, 5);
});
