// Isla Aventura · estadísticas por cuenta: registrar, resumen, ranking en línea y el resultado por consenso de una sala.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { migrate } from '../db.js';
import { crearEstadisticasIsla, puestosDe } from './estadisticas.js';

function nueva(t, oculto = []) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db);
  const ins = db.prepare("INSERT INTO players (user_id, username, first_seen) VALUES (?, ?, '2026-12-23')");
  ['ana', 'beto', 'caro', 'oculto'].forEach((n, i) => ins.run(i + 1, n));
  return { db, e: crearEstadisticasIsla({ db, clock: () => 1000, rankingHide: oculto }) };
}

test('puestosDe lee el resultado del juego y rechaza lo que no es una clasificación', () => {
  assert.equal(puestosDe({ puestos: [2, 0, 1, 3] }).de(2), 1);
  assert.equal(puestosDe({ puestos: [2, 0, 1, 3] }).de(3), 4);
  assert.equal(puestosDe({ puestos: [0, 0] }), null);
  assert.equal(puestosDe({ puestos: [0, 5] }), null);
  assert.equal(puestosDe({}), null);
  // el resultado del juego: puesto por asiento, con empates compartidos
  const j = puestosDe({ orden: [2, 0, 1, 3], puesto: [2, 2, 1, 4], distancia: [5, 5, 0, 9] });
  assert.deepEqual([0, 1, 2, 3].map(j.de), [2, 2, 1, 4]);
  assert.deepEqual([0, 1, 2, 3].map(puestosDe({ puesto: [2, 1, null, null] }).de), [2, 1, null, null], 'en un duelo, dos miran');
  assert.equal(puestosDe({ puesto: [2, 2, 3, 4] }), null);   // nadie ganó
  assert.equal(puestosDe({ puesto: [1, 2, 5, 4] }), null);
  assert.equal(puestosDe({ puesto: [1, 2, 3] }), null);
  assert.equal(puestosDe(null), null);
});

test('registrar cuenta una vez por partida y cuenta; el resumen separa ganadas y puestos', (t) => {
  const { e } = nueva(t);
  assert.deepEqual(e.resumen(1), { partidas: 0, victorias: 0 }, 'sin partidas: nada inventado');
  assert.equal(e.registrar(1, { id: 'a', puesto: 1, jugadores: 4, modo: 'local' }), true);
  assert.equal(e.registrar(1, { id: 'a', puesto: 1, jugadores: 4, modo: 'local' }), false, 'la misma partida no cuenta dos veces');
  e.registrar(1, { id: 'b', puesto: 3, jugadores: 4, modo: 'local' });
  e.registrar(1, { id: 'il:c', puesto: 2, jugadores: 2, modo: 'enlinea' });
  assert.deepEqual(e.resumen(1), { partidas: 3, victorias: 1, derrotas: 2, enLinea: 1, porPuesto: [1, 1, 1, 0], mejor: 1 });
  for (const mal of [{ id: '', puesto: 1, jugadores: 1, modo: 'local' }, { id: 'x', puesto: 0, jugadores: 1, modo: 'local' }, { id: 'x', puesto: 1, jugadores: 5, modo: 'local' },
    { id: 'x', puesto: 1.5, jugadores: 1, modo: 'local' }, { id: 'x', puesto: 1, jugadores: 1, modo: 'otro' }]) assert.throws(() => e.registrar(1, mal), RangeError);
});

test('el ranking solo usa lo en línea, ordena por victorias y comparte puesto; oculta las cuentas de prueba', (t) => {
  const { e } = nueva(t, ['Oculto']);
  e.registrar(1, { id: 'il:1', puesto: 1, jugadores: 3, modo: 'enlinea' });
  e.registrar(2, { id: 'il:1', puesto: 2, jugadores: 3, modo: 'enlinea' });
  e.registrar(3, { id: 'il:1', puesto: 3, jugadores: 3, modo: 'enlinea' });
  e.registrar(2, { id: 'il:2', puesto: 1, jugadores: 3, modo: 'enlinea' });
  e.registrar(4, { id: 'il:2', puesto: 2, jugadores: 3, modo: 'enlinea' });
  e.registrar(3, { id: 'local', puesto: 1, jugadores: 1, modo: 'local' });
  e.registrar(4, { id: 'il:3', puesto: 1, jugadores: 3, modo: 'enlinea' });
  const top = e.top();
  assert.deepEqual(top.map((f) => [f.username, f.victorias, f.partidas, f.puesto]), [['ana', 1, 1, 1], ['beto', 1, 2, 2], ['caro', 0, 1, 3]]);
});

test('alTerminar escribe una fila por persona con su puesto; la CPU y un resultado inválido no escriben nada', (t) => {
  const { e } = nueva(t);
  const asientos = [{ userId: 1 }, { cpu: true }, { userId: 2 }, { cpu: true }];
  e.alTerminar({ partida: 'p1' }, { puestos: [2, 0, 1, 3] }, asientos);
  assert.deepEqual(e.resumen(2), { partidas: 1, victorias: 1, derrotas: 0, enLinea: 1, porPuesto: [1, 0, 0, 0], mejor: 1 });
  assert.deepEqual(e.resumen(1).porPuesto, [0, 1, 0, 0], 'el asiento 0 terminó 2.º');
  e.alTerminar({ partida: 'p1' }, { puestos: [2, 0, 1, 3] }, asientos);   // repetido
  assert.equal(e.resumen(2).partidas, 1);
  e.alTerminar({ partida: 'p2' }, { mal: true }, asientos);
  assert.equal(e.resumen(2).partidas, 1);
});

test('alTerminar con el resultado del juego respeta el empate (puesto por asiento, no el orden)', (t) => {
  const { e } = nueva(t);
  e.alTerminar({ partida: 'p9' }, { orden: [2, 0, 1, 3], puesto: [2, 2, 1, 4], distancia: [5, 5, 0, 9] }, [{ userId: 1 }, { userId: 2 }, { userId: 3 }, { cpu: true }]);
  assert.deepEqual([1, 2, 3].map((u) => e.resumen(u).porPuesto.findIndex((n) => n) + 1), [2, 2, 1]);
  assert.equal(e.resumen(3).victorias, 1);
});

test('alTerminar: salas distintas con la misma partida no se pisan; quien dejó su asiento a la CPU pierde la partida', (t) => {
  const { e } = nueva(t);
  const cuatro = [{ userId: 1 }, { userId: 2 }, { userId: 3 }, { userId: 4 }], r = { puesto: [1, 2, 3, 4] };
  e.alTerminar({ id: 'sala-a', partida: 1 }, r, cuatro);
  e.alTerminar({ id: 'sala-b', partida: 1 }, r, cuatro);
  assert.equal(e.resumen(1).partidas, 2);
  e.alTerminar({ id: 'sala-a', partida: 1 }, r, cuatro);   // repetido
  assert.equal(e.resumen(1).partidas, 2);
  e.alTerminar({ id: 'sala-c', partida: 1, cpu: new Set([2]) }, { puesto: [2, 3, 1, 4] }, cuatro);
  assert.equal(e.resumen(3).partidas, 3, 'J3 se fue: la partida cuenta, pero perdida');
  assert.equal(e.resumen(3).victorias, 0);
  assert.equal(e.resumen(3).porPuesto[3], 1, 'derrota por abandono: último puesto');
  assert.equal(e.resumen(1).partidas, 3);
  // la derrota se escribe al irse; el resultado por consenso de después no la cambia, y si se van todos ya quedó escrita
  const sala = { id: 'sala-d', partida: 1, asientos: cuatro, cpu: new Set([0]) };
  e.abandono(sala, 0);
  assert.equal(e.resumen(1).partidas, 4);
  e.alTerminar(sala, { puesto: [1, 2, 3, 4] }, cuatro);
  assert.equal(e.resumen(1).victorias, 2, 'sigue siendo derrota aunque el asiento de la CPU gane');
  assert.equal(e.resumen(1).porPuesto[3], 1);
});

test('rutas: POST guarda el resultado local de la cuenta y GET /api/isla/ranking responde', async (t) => {
  const { e } = nueva(t);
  const [get, post] = e.rutas;
  const c = (body, query = new URLSearchParams()) => ({ user: { user_id: 1 }, query, body: async () => body });
  assert.deepEqual(await post.handler(c({ id: 'x', puesto: 2, jugadores: 3 })), { ok: true, nueva: true });
  await assert.rejects(post.handler(c({ id: 'y', puesto: 9, jugadores: 3 })), { code: 'resultado_invalido' });
  e.registrar(1, { id: 'il:z', puesto: 1, jugadores: 2, modo: 'enlinea' });
  const r = get.handler(c(null));
  assert.equal(r.top[0].username, 'ana');
  assert.equal(r.top[0].me, true);
  assert.equal(r.yo.victorias, 1);
});

test('ranking: la cuenta que va más abajo del 50.º ve su puesto', (t) => {
  const { db, e } = nueva(t);
  const ins = db.prepare("INSERT INTO players (user_id, username, first_seen) VALUES (?, ?, '2026-12-23')");
  for (let u = 10; u < 70; u++) { ins.run(u, `c${u}`); e.registrar(u, { id: `il:${u}`, puesto: 1, jugadores: 2, modo: 'enlinea' }); }
  e.registrar(1, { id: 'il:x', puesto: 4, jugadores: 2, modo: 'enlinea' });
  const r = e.rutas[0].handler({ user: { user_id: 1 }, query: new URLSearchParams({ limit: '500' }) });
  assert.equal(r.top.length, 50);
  assert.equal(r.top.some((f) => f.me), false);
  assert.deepEqual([r.yo.puesto, r.yo.partidas, r.yo.victorias, 'userId' in r.yo], [61, 1, 0, false]);
});

test('modo Minijuegos: ranking propio, general y por minijuego; no toca el perfil, el logro ni el ranking de Isla Aventura', (t) => {
  const { db, e } = nueva(t);
  const dos = [{ userId: 1 }, { userId: 2 }, { cpu: true }, { cpu: true }];
  e.alTerminar({ id: 's', partida: 1, mg: 441 }, { puesto: [1, 2, 3, 4] }, dos);
  e.alTerminar({ id: 's', partida: 2, mg: 441 }, { puesto: [2, 1, 3, 4] }, dos);
  e.alTerminar({ id: 's', partida: 3, mg: 104 }, { puesto: [2, 1, 3, 3] }, dos);
  const de = (q) => e.rutas[0].handler({ user: { user_id: 1 }, query: new URLSearchParams(q) });
  const corto = (r) => r.top.map((f) => [f.username, f.victorias, f.partidas]);
  assert.deepEqual(corto(de({ minijuegos: 'todos' })), [['beto', 2, 3], ['ana', 1, 3]]);
  assert.deepEqual(corto(de({ minijuegos: '441' })), [['ana', 1, 2], ['beto', 1, 2]]);
  assert.equal(de({ minijuegos: '104' }).yo.puesto, 2);
  assert.deepEqual(corto(de({ minijuegos: '102' })), []);
  assert.throws(() => de({ minijuegos: '201' }), { code: 'minijuego_invalido' });
  assert.deepEqual(corto(de({})), []);
  assert.equal(e.resumen(1).partidas, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM records').get().n, 0);
});
