// Lo que la red del trabajador manda como evento llega a la pantalla con la forma que play.js atiende
import test from 'node:test';
import assert from 'node:assert/strict';
import { islaEnLinea } from './enlinea.js';

test('avisos de red, escena y arranque', async () => {
  const eventos = [{ tipo: 'sale', s: 1 }, { tipo: 'escena', escena: 'mr001' }, { tipo: 'arranque', estado: 2 }], vistos = [];
  const isla = { red: async (tipo) => ({ eventos: tipo === 'paso' ? eventos : [] }) };
  const en = await islaEnLinea({ isla, ws: { on: () => () => {}, send() {} }, start: { partida: 1 }, yo: 0, alEvento: (e) => vistos.push(e) });
  await en.cuadro();
  assert.deepEqual(vistos, [{ tipo: 'red', aviso: { tipo: 'sale', s: 1 } }, eventos[1], eventos[2]]);
});

test('el acelerómetro extra viaja detrás de la muestra (las 4 más nuevas, little endian)', async () => {
  const pasos = [];
  const isla = await islaEnLinea({
    isla: { red: async (tipo, datos) => { if (tipo === 'paso') pasos.push(datos.muestra); return {}; }, cerrar() {} },
    ws: { state: 'open', on: () => () => {}, send() {} }, start: { partida: 1 }, yo: 0,
  });
  const muestra = new Uint8Array(15).fill(7);
  isla.entrada(0, muestra);
  await isla.cuadro();
  isla.entrada(0, muestra, Int16Array.from({ length: 15 }, (_, i) => i - 3));   // 5 muestras: la más vieja se cae
  await isla.cuadro();
  assert.equal(pasos[0], muestra);
  assert.equal(pasos[1].length, 15 + 24);
  assert.deepEqual([...pasos[1].subarray(0, 15)], [...muestra]);
  const v = new DataView(pasos[1].buffer);
  assert.deepEqual(Array.from({ length: 12 }, (_, i) => v.getInt16(15 + 2 * i, true)), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
});
