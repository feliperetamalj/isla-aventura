import test from 'node:test';
import assert from 'node:assert/strict';
import { crearTabla, validarRol, cargarTabla } from './tabla.js';
import { controlesDe } from './tactil.js';

const datos = { 1: { tipo: '1c3', roles: [{ rol: 0, cont: 1, pose: 'vertical', botones: ['A'], mov: [] }, { rol: 2, cont: 2, pose: 'lado', botones: ['2'], mov: ['inclinar'] }] } };

test('crearTabla: busca por minijuego y rol (el 0 si el rol no está) y no inventa minijuegos', () => {
  const t = crearTabla(datos);
  assert.equal(t.tamano, 1);
  assert.equal(t.minijuego(1, 2).pose, 'lado');
  assert.equal(t.minijuego(1, 7).pose, 'vertical');
  assert.equal(t.minijuego(2), null);
  assert.equal(crearTabla(null).minijuego(1), null);
});

test('quien apunta siempre tiene A (mg300: el juego espera que apunte a su Mii y oprima A), también en la pantalla táctil', () => {
  const t = crearTabla({ 300: { roles: [{ rol: 0, pose: 'vertical', botones: ['B'], mov: [] }, { rol: 2, pose: 'apuntar', botones: [], mov: [] }] }, 5: { roles: [{ rol: 0, pose: 'apuntar', botones: ['A', 'B'], mov: [] }] } });
  assert.deepEqual(t.minijuego(300, 2).botones, ['A']);
  assert.deepEqual(controlesDe(t.minijuego(300, 2)).botones, ['A', 'B', '−']);
  assert.deepEqual(t.minijuego(300, 0).botones, ['B']);   // los demás papeles quedan como en el disco
  assert.deepEqual(t.minijuego(5).botones, ['A', 'B']);
});

test('mg416 (golf) trae «agitar»: el golpe se da con «¡Agita!», también en la pantalla táctil; los demás de inclinar quedan como en el disco', () => {
  const rol = { rol: 0, pose: 'vertical', botones: [], mov: ['inclinar'] }, t = crearTabla({ 416: { roles: [rol] }, 5: { roles: [rol] } });
  assert.deepEqual(t.minijuego(416).mov, ['inclinar', 'agitar']);
  assert.equal(controlesDe(t.minijuego('416', 0)).agitar, true);
  assert.match(t.minijuego(416).pista, /hacia atrás/);
  assert.deepEqual(t.minijuego(5).mov, ['inclinar']);
  assert.deepEqual(rol.mov, ['inclinar']);   // no toca los datos
});

test('validarRol rechaza poses, botones y movimientos que el juego no tiene', () => {
  for (const mal of [null, { pose: 'de cabeza', botones: [], mov: [] }, { pose: 'lado', botones: ['C'], mov: [] }, { pose: 'lado', botones: [], mov: ['saltar'] }, { pose: 'lado', botones: 'A', mov: [] }]) assert.throws(() => validarRol(mal), /inválido/);
  assert.throws(() => crearTabla({ 1: { roles: [{ pose: 'lado', botones: ['Z'], mov: [] }] } }));
});

test('cargarTabla baja el JSON con la sesión y falla con un mensaje si no está', async () => {
  const pedidos = [];
  const t = await cargarTabla('/x.json', { fetch: async (u, o) => { pedidos.push([u, o.credentials]); return { ok: true, json: async () => datos }; } });
  assert.deepEqual(pedidos, [['/x.json', 'same-origin']]);
  assert.equal(t.minijuego(1).cont, 1);
  await assert.rejects(cargarTabla('/y.json', { fetch: async () => ({ ok: false, status: 401 }) }), /401/);
});
