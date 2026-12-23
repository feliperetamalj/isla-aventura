// Isla Aventura · qué motor se elige: el juego de verdad si está en el sitio, el simulador solo a propósito, o «En construcción» (sinJuego).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearMotor, soloConDatos, NAND_GUARDADO, NAND_MII } from './motor.js';

const asientos = [{ humano: true }, { humano: false }, { humano: false }, { humano: false }];
const opciones = { canvas: null, guardado: null, mii: new Uint8Array(4), alGuardar() {}, alEvento() {}, asientos };
const conWasm = (hay) => { globalThis.fetch = async () => ({ ok: hay }); };

test('sin el juego en el sitio: sinJuego (la pantalla muestra «En construcción»), no el simulador', async () => {
  conWasm(false);
  await assert.rejects(crearMotor(opciones), (e) => e.sinJuego === true);
});

test('el simulador solo si se pide: por opción (botón «Probar el simulador») o por ?isla=simulador', async () => {
  conWasm(false);
  const a = await crearMotor({ ...opciones, simulador: true });
  assert.equal(a.simulado, true);
  assert.equal(typeof a.isla.cuadro, 'function');
  globalThis.location = { search: '?isla=simulador' };
  try { conWasm(true); assert.equal((await crearMotor(opciones)).simulado, true, 'aunque el juego esté, el parámetro manda'); } finally { delete globalThis.location; }
});

test('con el juego en el sitio pero sin poder arrancarlo, el error explica el motivo (no cae al simulador)', async () => {
  conWasm(true);   // el wasm «existe»; en Node crearIsla no tiene Worker: falla y debe decirlo
  await assert.rejects(crearMotor(opciones), (e) => /no pudo arrancar/.test(e.message) && !e.sinJuego);
});

test('rutas de la NAND del guardado y de la base de Mii', () => {
  assert.equal(NAND_GUARDADO, 'title/00010000/53555045/data/wiiparty.bin');
  assert.equal(NAND_MII, 'shared2/menu/FaceLib/RFL_DB.dat');
});

test('los guardados vacíos del juego no se mandan al servidor', () => {
  const vistos = [];
  const f = soloConDatos((b) => vistos.push(b.length));
  f(new Uint8Array(0)); f(undefined); f(new Uint8Array(3));
  assert.deepEqual(vistos, [3]);
  assert.equal(soloConDatos(null), null, 'en línea no hay guardado de cuenta');
});
