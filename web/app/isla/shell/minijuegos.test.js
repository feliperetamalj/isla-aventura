import test from 'node:test';
import assert from 'node:assert/strict';
// el módulo trae el UI del sitio (sonido y ajustes leen localStorage al cargarse)
const memoria = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
globalThis.localStorage ??= memoria();
globalThis.sessionStorage ??= memoria();
const { listaPorTipo, TIPOS } = await import('./minijuegos.js');

test('listaPorTipo: agrupa por tipo, ordena por número y deja fuera lo que no es de Isla', () => {
  const datos = {
    410: { tipo: '4', nombre: 'B', roles: [{ rol: 0, pose: 'lado', botones: [], mov: [] }] },
    102: { tipo: '4', nombre: 'A', roles: [{ rol: 0, pose: 'vertical', botones: ['A'], mov: [] }] },
    300: { tipo: '1c3', nombre: 'C', roles: [] },
    501: { tipo: '1c1', nombre: 'D', roles: [{ rol: 0, pose: 'apuntar', botones: ['A'], mov: [] }] },
    201: { tipo: '2c2', nombre: 'Pareja' },
    999: { tipo: '4' },
  };
  const l = listaPorTipo(datos);
  assert.deepEqual(Object.keys(l), TIPOS.map((t) => t.tipo));
  assert.deepEqual(l['4'].map((m) => [m.mg, m.nombre, m.pose]), [[102, 'A', 'vertical'], [410, 'B', 'lado']]);
  assert.deepEqual(l['1c3'], [{ mg: 300, nombre: 'C', pose: null }]);
  assert.deepEqual(l['1c1'].map((m) => m.mg), [501]);
  assert.deepEqual(listaPorTipo(null), { 4: [], '1c3': [], '1c1': [] });
});

test('la ficha distingue al equipo de tres y usa el ajuste de puntero del juego', async () => {
  const { controlesDe } = await import('./minijuegos.js');
  const { crearTabla } = await import('../input/tabla.js');
  const tabla = crearTabla({ 300: { roles: [
    { rol: 0, pose: 'vertical', botones: ['B'], mov: [] },
    { rol: 2, pose: 'apuntar', botones: [], mov: [] },
  ] } });
  const [solo, equipo] = controlesDe(tabla, 300, '1c3', 'teclado');
  assert.deepEqual(solo.filas.map((f) => f.que), ['B']);
  assert.deepEqual(equipo.filas.map((f) => f.que), ['Apuntar', 'A']);
  assert.equal(equipo.filas[0].como[0].t, 'Mouse');
  assert.equal(controlesDe(tabla, 300, '4', 'wiimote').length, 1);
});

test('la ficha identifica a los dos participantes del duelo y a quien juega contra el trío', async () => {
  const { detalleLocal } = await import('./minijuegos.js');
  const a = [{ humano: true, nombre: 'Paz' }, {}, { humano: true, nombre: 'Leo' }, { humano: true, nombre: 'Sol' }];
  assert.equal(detalleLocal(a, '1c1'), 'Paz contra Leo');
  assert.equal(detalleLocal(a, '1c3'), 'Paz juega en solitario');
  assert.equal(detalleLocal(a, '4'), '3 personas y 1 CPU');
  assert.equal(detalleLocal([a[0], {}, {}, {}], '1c1'), 'Paz contra CPU');
});
