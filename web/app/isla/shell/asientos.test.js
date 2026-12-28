// Isla Aventura · los 4 asientos de la preparación: quién es persona, con qué control y con qué Mii; el resto es la CPU del juego.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ASIENTOS, ordenDeJuego, rolesPorAsiento, armarAsientos, validarAsientos, resumenAsientos, repartoLocal } from './asientos.js';
import { arranqueDe } from './arranque.js';
import { normalizarAsientos, intercambiar, controlEn } from '../../fifa/shell/puestos.js';

const persona = (slot) => (slot === 1 ? { nombre: 'Ana', mii: { id: 'ana' }, tipo: 'propio', username: 'ana' } : slot === 3 ? { nombre: 'Luis', mii: { id: 'luis' }, tipo: 'invitado' } : null);
const sillas = [1, 2, 3, 4];

test('sin ningún control los cuatro asientos son la CPU del juego', () => {
  const a = armarAsientos({ sillas, enPuesto: () => null, persona });
  assert.equal(a.length, ASIENTOS);
  assert.deepEqual(a.map((x) => x.humano), [false, false, false, false]);
  assert.ok(a.every((x) => x.control === null && x.mii === null));
  assert.match(validarAsientos(a), /Conecta un control/);
  assert.equal(resumenAsientos(a), '0 personas y 4 CPU del juego');
});

test('cada control detectado hace persona a su asiento, con el Mii del puesto', () => {
  const det = { 1: 'celular', 3: 'gamepad' };
  const a = armarAsientos({ sillas, enPuesto: (n) => det[n] ?? null, persona });
  assert.deepEqual(a.map((x) => [x.humano, x.control]), [[true, 'celular'], [false, null], [true, 'gamepad'], [false, null]]);
  assert.deepEqual(a[0].mii, { id: 'ana' });
  assert.equal(a[2].nombre, 'Luis');
  assert.equal(a[2].mii.id, 'luis');
  assert.equal(validarAsientos(a), null);
  assert.equal(resumenAsientos(a), '2 personas y 2 CPU del juego');
});

test('una persona sin Mii elegido deja mii nulo (el Mii invitado del juego) y nombre por omisión', () => {
  const a = armarAsientos({ sillas, enPuesto: (n) => (n === 2 ? 'wiimote' : null), persona });
  assert.equal(a[1].humano, true);
  assert.equal(a[1].mii, null);
  assert.equal(a[1].nombre, 'Jugador 2');
});

test('el Nunchuk no se usa: Wii Remote con Nunchuk o Joy-Con L+R cuentan como wiimote', () => {
  const remoto = (n) => ({ 1: { nunchuk: true }, 2: { side: 'LR' }, 3: {} }[n] ?? null);
  const a = armarAsientos({ sillas, enPuesto: (n) => controlEn(n, { remoto }), persona });
  assert.deepEqual(a.slice(0, 3).map((x) => x.control), ['wiimote', 'wiimote', 'wiimote']);
});

test('el teclado es del asiento que lo activó y nunca pisa a un control detectado; la pantalla táctil es de J1', () => {
  let a = armarAsientos({ sillas, enPuesto: () => null, teclado: 2, persona });
  assert.deepEqual(a.map((x) => x.control), [null, 'teclado', null, null]);
  a = armarAsientos({ sillas, enPuesto: (n) => (n === 2 ? 'gamepad' : null), teclado: 2, persona });
  assert.equal(a[1].control, 'gamepad');
  a = armarAsientos({ sillas, enPuesto: () => null, tactil: true, persona });
  assert.deepEqual(a.map((x) => x.control), ['tactil', null, null, null]);
  a = armarAsientos({ sillas, enPuesto: () => null, tactil: true, teclado: 3, persona });
  assert.deepEqual(a.map((x) => x.control), ['tactil', null, 'teclado', null], 'una pantalla táctil con teclado: J1 con el dedo y J3 con el teclado (la tarjeta de cada asiento dice su control)');
  a = armarAsientos({ sillas, enPuesto: () => null, tactil: true, teclado: 1, persona });
  assert.deepEqual(a.map((x) => x.control), ['teclado', null, null, null], 'si J1 activa el teclado, el teclado manda en J1');
});

test('cambiar de puesto lleva la persona, el Mii y el control juntos; el puesto del shell viaja en slot', () => {
  const det = { 1: 'celular', 2: 'gamepad' };
  const { asientos } = intercambiar(normalizarAsientos(null, 4), 1, 2, { n: 4 });
  const a = armarAsientos({ sillas: asientos, enPuesto: (n) => det[n] ?? null, persona });
  assert.deepEqual(a.map((x) => x.slot), [2, 1, 3, 4]);
  assert.deepEqual(a.slice(0, 2).map((x) => x.control), ['gamepad', 'celular']);
  assert.equal(a[1].mii.id, 'ana', 'Ana (puesto 1) ahora es el asiento 2');
});

test('orden de juego: las personas ocupan los primeros canales, las CPU van después, ambos en orden de asiento', () => {
  const h = (...humano) => humano.map((x) => ({ humano: x }));
  assert.deepEqual(ordenDeJuego(h(true, false, false, false)), [0, 1, 2, 3]);
  assert.deepEqual(ordenDeJuego(h(false, false, true, false)), [2, 0, 1, 3], 'una persona en J3 es el canal 1 del juego');
  assert.deepEqual(ordenDeJuego(h(true, false, true, true)), [0, 2, 3, 1], 'sin hueco entre las personas');
  assert.deepEqual(ordenDeJuego(h(true, true, true, true)), [0, 1, 2, 3]);
});

test('roles del minijuego: del canal del juego al asiento de cada persona, también con huecos', () => {
  const orden = ordenDeJuego([true, false, true, false].map((humano) => ({ humano })));   // J1 y J3 = canales 0 y 1
  assert.deepEqual(rolesPorAsiento([0, 0, null, null], orden), [0, null, 0, null], 'duelo J1 contra J3: juegan ellos, las CPU miran');
  assert.deepEqual(rolesPorAsiento([2, 0, 2, 2], orden), [2, 2, 0, 2], '1 contra 3: el solitario es J3');
  assert.deepEqual(rolesPorAsiento([0, 2, 2, 2], [0, 1, 2, 3]), [0, 2, 2, 2]);
  assert.deepEqual([rolesPorAsiento(null, orden), rolesPorAsiento(0, orden)], [null, 0]);
});

test('minijuegos: cada combinación de controles conserva canal y Mii, con dos participantes en los duelos', () => {
  for (const tipo of ['4', '1c3', '1c1']) for (let mascara = 1; mascara < 16; mascara++) {
    const a = armarAsientos({ sillas, persona, enPuesto: (n) => mascara & (1 << (n - 1)) ? 'gamepad' : null });
    const { activos, partida } = repartoLocal(a, tipo);
    const conectados = a.filter((x) => x.humano);
    const limite = tipo === '1c1' ? 2 : 4;
    const juegan = conectados.slice(0, limite);
    assert.equal(activos.length, limite);
    assert.equal(activos[0], a.indexOf(juegan[0]));
    assert.deepEqual(partida.filter((x) => x.humano), juegan);
    assert.deepEqual(ordenDeJuego(partida).slice(0, limite), activos);
    assert.ok(partida.every((x) => x.humano || (!x.control && !x.mii)));
    const inicio = arranqueDe({ asientos: partida, slots: [1, 2, 3, 4], mg: { 4: 400, '1c1': 100, '1c3': 300 }[tipo] });
    assert.equal(inicio.humanos, juegan.length);
    assert.deepEqual(inicio.mii.slice(0, inicio.humanos), juegan.map((x) => 0x80000000 + x.slot));
    assert.equal(inicio.solo, 0);
    assert.equal(resumenAsientos(activos.map((i) => a[i])).includes('CPU'), juegan.length < limite);
  }
});

test('minijuegos: de una a cuatro personas, sin incorporar mandos ni Mii de los puestos restantes', () => {
  const mandos = [null, 'celular', 'wiimote', 'gamepad'];
  for (let cantidad = 1; cantidad <= ASIENTOS; cantidad++) {
    const a = armarAsientos({ sillas, cantidad, persona, minijuego: true, teclado: 1, enPuesto: (n) => mandos[n - 1] });
    assert.equal(validarAsientos(a, cantidad), null);
    assert.deepEqual(a.slice(0, cantidad).map((x) => x.control), ['teclado', ...mandos.slice(1, cantidad)]);
    assert.ok(a.slice(cantidad).every((x) => !x.humano && !x.control && !x.mii));
    assert.equal(a[0].nombre, 'Ana');
    assert.equal(a[2].nombre, cantidad >= 3 ? 'Luis' : null);
    assert.equal(arranqueDe({ asientos: a, slots: [], mg: 441 }).humanos, cantidad);
  }
});

test('solo se avanza con un control para cada persona elegida, aunque haya otro conectado fuera del grupo', () => {
  const a = armarAsientos({ sillas, cantidad: 2, persona, minijuego: true, tactil: true, enPuesto: (n) => n === 3 ? 'celular' : null });
  assert.deepEqual(a.map((x) => x.control), ['tactil', null, null, null]);
  assert.match(validarAsientos(a, 2), /jugador 2/);
  assert.equal(validarAsientos(a), null, 'el tablero puede empezar con una sola persona');
});

test('1 contra 3: al intercambiar, la pantalla sigue a su Mii y el otro control pasa a jugar en solitario', () => {
  const a = armarAsientos({ sillas: [3, 2, 1, 4], enPuesto: (n) => n === 3 ? 'celular' : null, persona, tactil: true, minijuego: true });
  const { activos, partida } = repartoLocal(a, '1c3');
  assert.deepEqual(activos, [0, 2, 1, 3]);
  assert.deepEqual(activos.slice(0, 2).map((i) => [partida[i].nombre, partida[i].control]), [['Luis', 'celular'], ['Ana', 'tactil']]);
});
