// SPDX-License-Identifier: GPL-3.0-or-later
// vigilarPartida sobre una memoria sintética con las estructuras del MAPA (§ 4, § 5.1, § 6.2), como net/simwasm.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { vigilarPartida } from './eventos.js';

function memoria() {
  const m = new Map(), w32 = (p, v) => m.set(p, v >>> 0), w8 = (p, v) => m.set(p, v & 0xff);
  const N = 0x80500000, O = 0x80500100, BSS = 0x80500200, S = 0x80500300, T = 0x80500400, B = 0x80500800, G = 0x80500c00, L = 0x80501000;
  const fichas = [0x80502000, 0x80502400, 0x80502800, 0x80502c00], ganador = 2, distancia = [28, 28, 0, 33];
  w32(0x80231d6c, 0); w32(0x802f5d9c, N); w32(N, O); w8(N + 4, 5);
  [...'mr001'].forEach((c, i) => w8(N + 5 + i, c.charCodeAt(0)));
  w32(O + 12, 0x80500f00); w32(0x800030c8, 0x80500f00); // REL de la escena enlazado
  w32(O + 0x10, BSS); w32(BSS + 0x14, S); w32(S + 0x1c8, T); w32(T + 0x1d4, B);
  w8(B + 0xe8, 1); w32(B + 0x98, G); w32(B + 0x11c, fichas[ganador]); w32(G + 0x1c0, L); w32(G + 0x1c4, 4);
  fichas.forEach((f, i) => { w32(L + 4 * i, f); w32(f + 0x2dc, i); w8(f + 0x326, i === ganador ? 1 : 0); w32(G + 0x1f4 + 4 * i, distancia[i]); });
  const leer = (p, n) => (m.get(p) ?? 0) | 0;
  leer.poner = (estado, ronda) => { w32(T + 0x1bc, estado); w32(T + 0x1ec, ronda); };
  leer.fundido = (activo, sentido) => { w8(0x802f5ef4, activo); w32(0x802f5ee0, sentido); };
  leer.nombre = (s) => { w8(N + 4, s.length); [...s].forEach((c, i) => w8(N + 5 + i, c.charCodeAt(0))); };
  return leer;
}

test('una partida: nueva en la introducción, fin una sola vez en los resultados', () => {
  const leer = memoria(), vigilar = vigilarPartida(leer), avisos = [];
  for (const [estado, ronda] of [[1, 0], [2, 0], [2, 0], [13, 3], [22, 9], [22, 9], [21, 9], [22, 9]]) {
    leer.poner(estado, ronda);
    avisos.push(...vigilar());
  }
  assert.deepEqual(avisos, [
    { tipo: 'escena', escena: 'mr001', mg: null, roles: null },
    { tipo: 'nueva' }, { tipo: 'fin', puesto: [2, 2, 1, 4] },
  ]);
});

test('otra partida en la misma pantalla vuelve a contar', () => {
  const leer = memoria(), vigilar = vigilarPartida(leer), avisos = [];
  for (const [estado, ronda] of [[2, 0], [22, 9], [2, 0], [5, 2], [22, 9]]) {
    leer.poner(estado, ronda);
    avisos.push(...vigilar().map((e) => e.tipo));
  }
  assert.deepEqual(avisos, ['escena', 'nueva', 'fin', 'nueva', 'fin']);
});

test('avisa una vez cuando la imagen empieza a apagarse y otra cuando vuelve', () => {
  const leer = memoria(), vigilar = vigilarPartida(leer), avisos = [];
  for (const [activo, sentido] of [[0, 0], [1, 0], [1, 0], [0, 0], [1, 1], [1, 1], [0, 1], [1, 0]]) {
    leer.fundido(activo, sentido);
    avisos.push(...vigilar().filter((e) => e.tipo === 'fundido').map((e) => e.apaga));
  }
  assert.deepEqual(avisos, [true, false, true]);
});

test('fuera del tablero no avisa', () => {
  const leer = memoria(), vigilar = vigilarPartida(leer);
  leer.nombre('mg446');
  leer.poner(2, 0);
  assert.deepEqual(vigilar(), []);
  leer.poner(22, 9);
  assert.deepEqual(vigilar(), []);
  assert.deepEqual(vigilarPartida(() => 0)(), [], 'memoria vacía');
});

// escena activa con su REL en la lista de módulos (MAPA § 4), minijuego y tipo (§ 5) y canal + grupo de cada jugador (§ 6.1)
function memoriaEscena() {
  const m = new Map(), w32 = (p, v) => m.set(p, v >>> 0), w8 = (p, v) => m.set(p, v & 0xff);
  const N = 0x80600000, O = 0x80600100, REL = 0x80600200, OTRO = 0x80600300;
  w32(0x802f5d9c, N); w32(N, O); w32(O + 12, REL); w32(0x800030c8, OTRO); w32(OTRO + 4, REL);
  const leer = (p, n) => (n === 1 ? (m.get(p) ?? 0) : (m.get(p) ?? 0) | 0);
  leer.suelto = (puestos) => {
    w32(0x80231d6c, 0x12);
    puestos.forEach((p, i) => w32(0x802319a8 + 0x30 * i, p));
  };
  leer.inst = (byte) => { const B = 0x80600400, S = 0x80600500; w32(O + 0x10, B); w32(B + 8, S); w32(S + 0x1bc, 0x80600900); w8(S + 0x1c4, byte); };   // la escena de instrucciones o resultados
  leer.escena = (s, mg = 0, tipo = 0, grupos = [0, 1, 2, 3], canales = [0, 1, 2, 3]) => {
    w8(N + 4, s.length); [...s].forEach((c, i) => w8(N + 5 + i, c.charCodeAt(0)));
    w32(0x80235d8c, mg); w32(0x80235d90, tipo);
    grupos.forEach((g, i) => { w32(0x80231980 + i * 0x30, canales[i]); w32(0x80231984 + i * 0x30, g); });
  };
  return leer;
}

test('un duelo local cuenta al confirmar los resultados, una vez por juego y nunca al practicar', () => {
  const leer = memoriaEscena(), vigilar = vigilarPartida(leer);
  const paso = (s) => { leer.escena(s, 100, 3, [0, 1, -1, -1]); return vigilar().filter((e) => e.tipo === 'fin'); };
  leer.suelto([0, 1, 0, 0]);
  paso('mg100');
  assert.deepEqual(paso('inst'), [], 'sin tarea todavía');
  leer.inst(1);
  assert.deepEqual(paso('inst'), [], 'vuelta de practicar');
  paso('mg100');
  leer.inst(0);
  assert.deepEqual(paso('inst'), [{ tipo: 'fin', mg: 100, puesto: [1, 2, null, null] }]);
  assert.deepEqual(paso('inst'), []);
  paso('mg100');
  leer.suelto([1, 0, 0, 0]);
  assert.deepEqual(paso('inst'), [{ tipo: 'fin', mg: 100, puesto: [2, 1, null, null] }]);
});

test('al llegar tarde la tarea de resultados se cuenta el empate del trío, solo en Juego libre', () => {
  for (const suelto of [false, true]) {
    const leer = memoriaEscena(), vigilar = vigilarPartida(leer);
    if (suelto) leer.suelto([1, 0, 0, 0]);
    leer.escena('mg301', 301, 2, [0, 1, 1, 1]); vigilar();
    leer.escena('inst', 301, 2, [0, 1, 1, 1]); vigilar();
    leer.inst(0);
    assert.deepEqual(vigilar(), suelto ? [{ tipo: 'fin', mg: 301, puesto: [2, 1, 1, 1] }] : []);
    assert.deepEqual(vigilar(), []);
  }
});

test('escena: un aviso por cambio; el minijuego con el rol de cada asiento; instrucciones con su minijuego; resultados y tablero sin él', async () => {
  const { vigilarEscena } = await import('./eventos.js');
  const leer = memoriaEscena(), vigilar = vigilarEscena(leer), avisos = [];
  const paso = (...a) => { leer.escena(...a); avisos.push(...vigilar()); };
  paso('mr001'); paso('mr001');
  paso('inst', 301, 2, [1, 1, 0, 1]);
  paso('mg301', 301, 2, [1, 1, 0, 1]); paso('mg301', 301, 2, [1, 1, 0, 1]);
  paso('mg100', 100, 3, [-1, 0, 1, -1], [2, 1, 0, 3]);   // duelo; el jugador 0 usa el canal 2
  paso('mg405', 999, 0);                                  // el minijuego no coincide: transición, nada
  paso('inst', 100, 3, [-1, 0, 1, -1], [2, 1, 0, 3]);   // resultados del recién jugado (misma escena que las instrucciones)
  paso('mr001');
  paso('inst', 100, 3, [-1, 0, 1, -1], [2, 1, 0, 3]);   // otra vuelta: instrucciones del mismo minijuego
  assert.deepEqual(avisos, [
    { tipo: 'escena', escena: 'mr001', mg: null, roles: null },
    { tipo: 'escena', escena: 'inst', mg: 301, roles: [2, 2, 0, 2] },
    { tipo: 'escena', escena: 'mg301', mg: 301, roles: [2, 2, 0, 2] },
    { tipo: 'escena', escena: 'mg100', mg: 100, roles: [0, 0, null, null] },
    { tipo: 'escena', escena: 'inst', mg: null, roles: null },
    { tipo: 'escena', escena: 'mr001', mg: null, roles: null },
    { tipo: 'escena', escena: 'inst', mg: 100, roles: [0, 0, null, null] },
  ]);
});

test('escena: al volver de «Practicar» son instrucciones otra vez (con su minijuego); al volver de jugar, resultados', async () => {
  const { vigilarEscena } = await import('./eventos.js');
  const leer = memoriaEscena(), vigilar = vigilarEscena(leer);
  const inst = (byte) => { leer.inst(byte); leer.escena('inst', 418, 5); return vigilar(); };
  const mg = () => { leer.escena('mg418', 418, 5); return vigilar(); };
  const conMg = [{ tipo: 'escena', escena: 'inst', mg: 418, roles: [0, 0, 0, 0] }];
  assert.deepEqual(inst(1), conMg);
  mg();
  assert.deepEqual(inst(1), conMg, 'volvió de la práctica');
  mg();
  assert.deepEqual(inst(0), [{ tipo: 'escena', escena: 'inst', mg: null, roles: null }], 'resultados');
});
