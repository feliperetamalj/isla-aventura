// il.start → perfiles de las pantallas. Prueba local del pedido de arranque, sin sockets ni juego.
import assert from 'node:assert/strict';
import { createIslaSalas } from '../../../server/isla/salas.js';
import { baseMiis } from '../../../web/app/isla/shell/miis.js';
import { arranqueDe, NIVEL_BASE } from '../../../web/app/isla/shell/arranque.js';
import { asientosDePrueba } from './miis_prueba.mjs';

globalThis.localStorage ??= { getItem: () => null }; // al importar la interfaz de sala en Node
const { asientosDe } = await import('../../../web/app/isla/net/sala.js');

for (const perfil of ['m---', 'im--', 'mim-', 'mmmm', 'imim']) {
  const asientos = asientosDePrueba(perfil);
  const gente = asientos.filter(a => a.humano).map(({ mii }, i) => ({
    userId: i + 1, username: 'u' + i, mii: JSON.stringify(mii), ws: { open: true },
  }));
  const acciones = {};
  const hub = {
    on(t, fn) { acciones[t] = fn; }, profileOf: id => gente[id - 1],
    send(p, m) { if (m.t === 'il.start') p.start = JSON.parse(JSON.stringify(m)); },
    allow: () => true, hooks: { close: [] }, broadcastPresence() {},
  };
  const db = { prepare: () => ({ get: () => null, run: () => ({ changes: 1 }) }) };
  const salas = createIslaSalas({ hub, db, tick: false });
  acciones['il.create'](gente[0], { visibility: 'public' });
  const code = salas.roomOf(gente[0].userId);
  for (const p of gente.slice(1)) {
    acciones['il.join'](p, { code });
    acciones['il.ready'](p);
  }
  acciones['il.start'](gente[0]);
  const original = baseMiis(asientos);
  const pedido = (s, slots, nivel) => arranqueDe({ asientos: s, slots, nivel, maximo: NIVEL_BASE, nueva: true });
  const referencia = pedido(asientos, original.slots, gente[0].start.nivel);
  for (const [yo, { start }] of gente.entries()) {
    assert.equal(start.humanos, gente.length);
    const pantalla = asientosDe(start, yo, ['teclado', 'tactil', 'wiimote', 'celular'][yo]);
    assert.deepEqual(pantalla.map(a => !!a.control), pantalla.map((_, k) => k === yo));
    const { bytes, slots } = baseMiis(pantalla);
    assert.deepEqual(bytes, original.bytes);
    assert.deepEqual(pedido(pantalla, slots, start.nivel), referencia);
  }
  console.log(perfil, gente.length, 'pantallas con el mismo pedido y la misma base Mii');
}
