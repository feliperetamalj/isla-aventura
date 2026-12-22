// Isla Aventura · el motor simulado de la pantalla del juego: misma interfaz que crearIsla, determinista y con rollback.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearIslaSimulada } from './simulada.js';
import { TAMANO } from '../input/muestra.js';

const A = 0x0800;
const muestra = (botones = 0) => { const m = new Uint8Array(TAMANO); m[0] = botones & 0xff; m[1] = botones >> 8; m[14] = 0x80; return m; };
const correr = (isla, n, entradaDe) => { for (let i = 0; i < n; i++) { for (let s = 0; s < 4; s++) isla.entrada(s, entradaDe(s, i)); assert.equal(isla.cuadro(), true); } };

test('misma entrada, misma huella (determinista) y la interfaz de crearIsla', () => {
  const crear = () => crearIslaSimulada({ canvas: null, humanos: [true, false, false, false] });
  const a = crear(), b = crear();
  for (const k of ['entrada', 'cuadro', 'huella', 'guardar', 'restaurar', 'olvidarAntes', 'estado', 'cargarEstado', 'cerrar']) assert.equal(typeof a[k], 'function', k);
  const e = (s, i) => (s === 0 && i % 7 === 0 ? muestra(A) : null);
  correr(a, 400, e); correr(b, 400, e);
  assert.equal(a.huella(), b.huella());
  assert.match(a.huella(), /^[0-9a-f]{16}$/);
});

test('guardar/restaurar devuelve al mismo punto: el rollback re-simula igual', () => {
  const isla = crearIslaSimulada({ canvas: null, humanos: [true, true, false, false] });
  const e = (s, i) => muestra(i % 5 === 0 ? A : 0);
  correr(isla, 100, e);
  const punto = isla.guardar(), antes = isla.huella();
  correr(isla, 200, e);
  const despues = isla.huella();
  assert.notEqual(antes, despues);
  isla.restaurar(punto);
  assert.equal(isla.huella(), antes);
  correr(isla, 200, (s, i) => e(s, i + 100));
  assert.equal(isla.huella(), despues, 'el mismo tramo da la misma huella');
});

test('estado completo exportable (resync en línea) y cerrar detiene el motor', () => {
  const a = crearIslaSimulada({ canvas: null }), b = crearIslaSimulada({ canvas: null, semilla: 9 });
  correr(a, 50, () => null);
  b.cargarEstado(a.estado());
  assert.equal(b.huella(), a.huella());
  a.cerrar();
  assert.equal(a.cuadro(), false);
});

test('avisa las escenas (tablero → minijuego) por alEvento', () => {
  const evs = [];
  const isla = crearIslaSimulada({ canvas: null, humanos: [true, true, true, true], alEvento: (e) => evs.push(e) });
  correr(isla, 1500, (s, i) => muestra(i % 3 === 0 ? A : 0));
  assert.equal(evs[0].tipo, 'escena');
  assert.ok(evs.some((e) => e.tipo === 'escena' && /^mg4\d\d\.rel$/.test(e.rel)), 'entra a un minijuego');
});
