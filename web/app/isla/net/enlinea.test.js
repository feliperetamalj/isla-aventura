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
