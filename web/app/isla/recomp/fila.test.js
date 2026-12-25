// SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearFila } from './fila.js';

function banco() {
  const tareas = [], visto = [];
  const { entrar } = crearFila({ despues: (fn) => tareas.push(fn) });
  return { entrar, tareas, visto, correr() { while (tareas.length) tareas.shift()(); } };
}

test('sin nadie adentro, entra en el acto y devuelve lo suyo', () => {
  const { entrar, tareas } = banco();
  assert.equal(entrar(() => 7), 7);
  assert.equal(tareas.length, 0);
});

test('lo que llega con un cuadro a medias corre después, en orden, y antes que lo que llegue luego', () => {
  const { entrar, visto, correr } = banco();
  entrar(() => { entrar(() => visto.push('b')); entrar(() => visto.push('c')); visto.push('a'); });
  entrar(() => visto.push('d'));   // ya no hay nadie adentro, pero b y c van primero
  assert.deepEqual(visto, ['a']);
  correr();
  assert.deepEqual(visto, ['a', 'b', 'c', 'd']);
});

test('si el aviso de la fila suena con alguien adentro, tampoco entra', () => {
  const { entrar, visto, correr } = banco();
  entrar(() => {
    entrar(() => { entrar(() => visto.push('c')); correr(); visto.push('a'); });
    entrar(() => visto.push('b'));
  });
  correr();
  assert.deepEqual(visto, ['a', 'b', 'c']);
});

test('si uno falla, los demás siguen', () => {
  const { entrar, tareas, visto, correr } = banco();
  assert.throws(() => entrar(() => { entrar(() => { throw new Error('dos'); }); entrar(() => visto.push(3)); throw new Error('uno'); }), /uno/);
  assert.throws(() => tareas.shift()(), /dos/);
  correr();
  assert.deepEqual(visto, [3]);
});
