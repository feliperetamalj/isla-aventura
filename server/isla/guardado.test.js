// Isla Aventura · guardado por cuenta: lectura, escritura con revisión, conflicto y rutas.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { migrate } from '../db.js';
import { crearGuardado, GUARDADO_MAX } from './guardado.js';

function nuevaDb(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db);
  const ins = db.prepare("INSERT INTO players (user_id, username, first_seen) VALUES (?, ?, '2026-12-22')");
  ins.run(1, 'ana'); ins.run(2, 'beto');
  return db;
}
const codigo = (f) => { try { f(); } catch (e) { return e.code ?? e.status; } return null; };

test('una cuenta sin guardado lee null; el primero entra con base 0 y cada guardado sube la revisión', (t) => {
  const g = crearGuardado({ db: nuevaDb(t), clock: () => 1000, validar: null });
  assert.equal(g.leer(1), null);
  assert.equal(g.escribir(1, Buffer.from('uno'), 0).rev, 1);
  assert.equal(g.escribir(1, Buffer.from('dos'), 1).rev, 2);
  const l = g.leer(1);
  assert.equal(l.rev, 2);
  assert.equal(l.data.toString(), 'dos');
  assert.match(l.sha256, /^[0-9a-f]{64}$/);
  assert.equal(g.leer(2), null, 'es por cuenta');
});

test('guardar con una revisión vieja no pisa: 409 y el guardado queda como estaba', (t) => {
  const g = crearGuardado({ db: nuevaDb(t), validar: null });
  g.escribir(1, Buffer.from('a'), 0);
  assert.equal(codigo(() => g.escribir(1, Buffer.from('b'), 0)), 'guardado_desfasado');
  g.escribir(1, Buffer.from('c'), 1);
  assert.equal(codigo(() => g.escribir(1, Buffer.from('d'), 1)), 'guardado_desfasado');
  assert.equal(g.leer(1).data.toString(), 'c');
});

test('rechaza vacío, demasiado grande y revisión inválida', (t) => {
  const g = crearGuardado({ db: nuevaDb(t), validar: null });
  assert.equal(codigo(() => g.escribir(1, Buffer.alloc(0), 0)), 'guardado_invalido');
  assert.equal(codigo(() => g.escribir(1, Buffer.alloc(GUARDADO_MAX + 1), 0)), 'guardado_grande');
  assert.equal(codigo(() => g.escribir(1, Buffer.from('x'), -1)), 'guardado_invalido');
  assert.equal(codigo(() => g.escribir(1, Buffer.from('x'), 1.5)), 'guardado_invalido');
  assert.equal(g.leer(1), null);
});

test('alGuardar recibe el guardado de antes (o null) y el nuevo; si falla el guardado no avisa', (t) => {
  const avisos = [];
  const g = crearGuardado({ db: nuevaDb(t), validar: null, alGuardar: (u, antes, ahora) => avisos.push([u, antes?.toString() ?? null, ahora.toString()]) });
  g.escribir(1, Buffer.from('a'), 0);
  g.escribir(1, Buffer.from('b'), 1);
  codigo(() => g.escribir(1, Buffer.from('c'), 1));
  assert.deepEqual(avisos, [[1, null, 'a'], [1, 'a', 'b']]);
});

test('rutas: GET entrega base64 y POST guarda con la revisión leída', async (t) => {
  const g = crearGuardado({ db: nuevaDb(t), validar: null });
  const [get, post] = g.rutas;
  assert.deepEqual([get.method, post.method, get.auth, post.auth], ['GET', 'POST', 'user', 'user']);
  const c = (body) => ({ user: { user_id: 1 }, body: async () => body });
  assert.deepEqual(get.handler(c()), { rev: 0, sha256: null, datos: null });
  const r = await post.handler(c({ base: 0, datos: Buffer.from('hola').toString('base64') }));
  assert.equal(r.rev, 1);
  assert.equal(Buffer.from(get.handler(c()).datos, 'base64').toString(), 'hola');
  await assert.rejects(post.handler(c({ base: 1, datos: '***' })), { code: 'guardado_invalido' });
});
