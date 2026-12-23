// Isla Aventura · qué motor se elige: el juego de verdad si está en el sitio, el simulador solo a propósito, o «En construcción» (sinJuego).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearMotor, soloConDatos, factorDeDibujo, conexionTardia, NAND_GUARDADO, NAND_MII } from './motor.js';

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

test('resolución de dibujo: iPhone Pro Max apaisado ≈ 1280 de ancho; escritorio hasta 1920; ?res= lo fuerza', () => {
  assert.equal(Math.round(956 * factorDeDibujo({ dpr: 3, ancho: 956, tactil: true })), 1280, 'celular: tope de 1280');
  assert.equal(Math.round(1280 * factorDeDibujo({ dpr: 1, ancho: 1280 })), 1280, 'escritorio 1×');
  assert.equal(Math.round(1280 * factorDeDibujo({ dpr: 2, ancho: 1280 })), 1920, 'escritorio retina: tope de 1920');
  assert.equal(factorDeDibujo({ dpr: 3, ancho: 956, tactil: true, res: 1 }), 1, '?res=1: un píxel de dibujo por píxel CSS');
  assert.equal(factorDeDibujo({ dpr: 3, ancho: 956, tactil: true, res: 2 }), 2, '?res=2 sobre el tope táctil');
  assert.equal(factorDeDibujo({ dpr: 1, ancho: 1500, res: 5 }), 1920 / 1500, 'nunca más de 1920 de ancho');
});

test('conexión tardía: los canales 2–4 llegan al juego solo desde el cuadro 700; el 1 desde el principio', async () => {
  const visto = [];
  const isla = { entrada: (a, m) => { visto.push([a, m]); }, cuadro: async () => true };
  conexionTardia(isla, 3);
  const mu = new Uint8Array(15);
  for (let c = 0; c < 5; c++) { visto.length = 0; for (let a = 0; a < 4; a++) isla.entrada(a, mu); await isla.cuadro(); assert.deepEqual(visto.map(([, m]) => !!m), c < 3 ? [true, false, false, false] : [true, true, true, true], `cuadro ${c}`); }
  const esperando = { entrada() {}, cuadro: async () => false };
  conexionTardia(esperando, 1); await esperando.cuadro(); // un cuadro que espera un archivo no avanza el reloj
});
