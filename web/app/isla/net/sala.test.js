import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };   // lo mira un módulo del shell al cargarse
const { asientosDe, controlPropio } = await import('./sala.js');

// app con lo que el shell sabe del puesto 1: el celular, el Wii Remote y el mando PS/Xbox lo dejan 'connected' por igual
const app = ({ slot = { state: 'idle' }, mando = false, remoto = null } = {}) => ({
  pairing: { slots: { 1: slot }, connected: () => slot.state === 'connected' || slot.state === 'left' },
  mandos: { esMando: () => mando }, wiimote: { remoteOf: () => remoto },
});

test('en línea cada persona juega con el control que tiene conectado', () => {
  const local = { state: 'connected', link: 'wiimote' };
  assert.equal(controlPropio(app({ slot: local, mando: true }), false), 'gamepad');
  assert.equal(controlPropio(app({ slot: local, remoto: {} }), false), 'wiimote');
  assert.equal(controlPropio(app({ slot: local, remoto: { nunchuk: true } }), false), 'wiimote', 'el Nunchuk no se usa');
  assert.equal(controlPropio(app({ slot: { state: 'connected', link: 'rtc' } }), false), 'celular');
  assert.equal(controlPropio(app({ slot: { state: 'left', link: null } }), false), 'celular', 'se cortó un momento: vuelve solo');
  assert.equal(controlPropio(app(), true), 'tactil');
  assert.equal(controlPropio(app(), false), 'teclado');
});

test('solo el asiento propio lleva control, siempre del puesto 1 del shell', () => {
  const as = asientosDe({ asientos: [{ username: 'a' }, { username: 'b' }, { username: 'c' }, { cpu: true }] }, 2, 'gamepad');
  assert.deepEqual(as.map((a) => [a.humano, a.control]), [[true, null], [true, null], [true, 'gamepad'], [false, null]]);
  assert.equal(as[2].slot, 1);
});
