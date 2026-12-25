import test from 'node:test';
import assert from 'node:assert/strict';
import { controlesDe as controlesCompletos, vectorDe, flechasDe, UMBRAL } from './tactil.js';
const controlesDe = (m) => { const { soloAgitar, ...c } = controlesCompletos(m); return c; };
import { validarRol } from './tabla.js';

const rol = (pose, botones = [], mov = []) => validarRol({ rol: 0, cont: 0, pose, botones, mov });

test('sin minijuego (tablero y menús): cruceta, A, B, − (mapa del tablero) y el dedo apunta', () => {
  assert.deepEqual(controlesDe(null), { palanca: 'cruz', botones: ['A', 'B', '−'], agitar: false, apuntar: true });
});

test('cada minijuego muestra solo lo que usa', () => {
  assert.deepEqual(controlesDe(rol('lado', ['cruz'])), { palanca: 'cruz', botones: ['A', 'B', '−'], agitar: false, apuntar: false });
  assert.deepEqual(controlesDe(rol('lado', [], ['inclinar'])), { palanca: 'inclinar', botones: ['A', 'B', '−'], agitar: false, apuntar: false });
  assert.deepEqual(controlesDe(rol('vertical', [], ['agitar'])), { palanca: null, botones: ['A', 'B', '−'], agitar: true, apuntar: false });
  assert.deepEqual(controlesDe(rol('apuntar', ['A'])), { palanca: null, botones: ['A', 'B', '−'], agitar: false, apuntar: true });
  assert.deepEqual(controlesDe(rol('lado', ['cruz', '2'])), { palanca: 'cruz', botones: ['A', 'B', '−', '2'], agitar: false, apuntar: false });
  assert.deepEqual(controlesDe(rol('vertical', ['A'], ['girar'])), { palanca: 'girar', botones: ['A', 'B', '−'], agitar: false, apuntar: false });
  assert.deepEqual(controlesDe(rol('apuntar', ['A'], ['girar'])), { palanca: 'girar', botones: ['A', 'B', '−'], agitar: false, apuntar: true }, 'apunta y gira con A apretado');
  assert.deepEqual(controlesDe(rol('lado', ['1', '2'], ['inclinar'])), { palanca: 'inclinar', botones: ['A', 'B', '−', '1', '2'], agitar: false, apuntar: false });
  assert.deepEqual(controlesDe(rol('vertical', ['A', 'B'], ['agitar', 'inclinar'])), { palanca: 'inclinar', botones: ['A', 'B', '−'], agitar: true, apuntar: false });
});

test('en Wii Party siempre hay A, B y −; en la pantalla de instrucciones además cruceta y puntero para manejar el menú', () => {
  const m = { ...rol('lado', ['1', '2']), menu: true };
  assert.deepEqual(controlesDe(m), { palanca: 'cruz', botones: ['A', 'B', '−', '1', '2'], agitar: false, apuntar: true });
});

test('la cruceta gana a inclinar y esta a girar cuando un minijuego pide varias', () => {
  assert.equal(controlesDe(rol('lado', ['cruz'], ['inclinar', 'girar'])).palanca, 'cruz');
  assert.equal(controlesDe(rol('lado', [], ['inclinar', 'girar'])).palanca, 'inclinar');
});

test('palanca: vectorDe recorta al radio; flechasDe usa el umbral y deja pasar las diagonales', () => {
  assert.deepEqual(vectorDe(0, 0, 50), [0, 0]);
  assert.deepEqual(vectorDe(25, 0, 50), [0.5, 0]);
  const [x, y] = vectorDe(300, 400, 50);
  assert.ok(Math.abs(Math.hypot(x, y) - 1) < 1e-12 && Math.abs(x - 0.6) < 1e-12);
  assert.deepEqual([...flechasDe(0, -1)], ['arriba']);
  assert.deepEqual([...flechasDe(UMBRAL - 0.01, 0)], []);
  assert.deepEqual([...flechasDe(0.7, 0.7)].sort(), ['abajo', 'der']);
  assert.deepEqual([...flechasDe(-1, 0)], ['izq']);
});

test('soloAgitar: el botón grande «¡Agita!» (y tocar en cualquier parte) solo cuando el minijuego no pide nada más', () => {
  assert.equal(controlesCompletos(rol('vertical', [], ['agitar'])).soloAgitar, true);
  assert.equal(controlesCompletos(rol('vertical', ['A'], ['agitar'])).soloAgitar, false, 'agitar + A (de pie): botón Agitar mediano');
  assert.equal(controlesCompletos(rol('lado', [], ['inclinar'])).soloAgitar, false);
  assert.equal(controlesCompletos(null).soloAgitar, false);
});

test('el dedo apunta sobre el lienzo del juego (16:9 centrado), no sobre toda la pantalla', async () => {
  globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  const { montarTactil } = await import('./tactil.js');
  const nodo = () => { const oy = {}; return { oy, style: { setProperty() {} }, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, append() {}, remove() {}, setAttribute() {}, contains: () => false,
    addEventListener(t, f) { oy[t] = f; }, removeEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 932, height: 430 }) }; };
  const host = nodo(), doc = { getElementById: () => ({}), createElement: nodo };
  let punto = null;
  const asiento = { minijuego: null, puntero(x, y) { punto = [x, y]; }, cruz() {}, inclinar() {}, girar() {}, boton() {}, agitar() {}, sacudir() {} };
  montarTactil({ host, entrada: { alCambiar: () => () => {} }, asiento, doc, area: () => ({ left: 84, top: 0, width: 764, height: 430 }) });
  host.oy.pointerdown({ target: {}, pointerId: 1, clientX: 848, clientY: 215 });
  assert.deepEqual(punto, [1, 0], 'el borde derecho del lienzo es el borde derecho del juego');
});
