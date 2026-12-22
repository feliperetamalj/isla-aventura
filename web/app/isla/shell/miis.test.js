// Isla Aventura · la base de Mii (RFL_DB.dat) que lee el juego: formato de wiiparty-recomp (engine/src/platform/mii.cpp).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baseMiis, crc16, SLOTS, REGISTRO, CABECERA, COLA, CRC_EN, TAMANO } from './miis.js';
import { defaultMii, miiToJSON, randomMii, seededRng, decodeCharData, encodeCharData, miiFromJSON, rflCrc16 } from '../../mii/charData.js';

const mii = (semilla, nombre) => miiToJSON({ ...randomMii({ rng: seededRng(semilla) }), name: nombre });
const persona = (m) => ({ humano: true, mii: m });
const cpu = { humano: false, mii: null };
const registro = (u8, n) => u8.subarray(CABECERA + n * REGISTRO, CABECERA + (n + 1) * REGISTRO);

test('el CRC directo es el RFL aumentado con dos ceros al final', () => {
  const m = new Uint8Array(200).map((_, i) => (i * 37 + 11) & 0xff);
  assert.equal(crc16(m), rflCrc16(Uint8Array.from([...m, 0, 0])));
});

test('la base tiene el formato del recompilado: tamaño, RNOD, cola y CRC', () => {
  const { bytes } = baseMiis([persona(mii(1, 'Ana')), cpu, cpu, cpu]);
  assert.equal(bytes.length, TAMANO);
  assert.deepEqual([...bytes.subarray(0, 4)], [0x52, 0x4e, 0x4f, 0x44]);
  assert.deepEqual([...bytes.subarray(COLA + 20, COLA + 24)], [0x52, 0x4e, 0x48, 0x44]);
  assert.equal((bytes[CRC_EN] << 8) | bytes[CRC_EN + 1], crc16(bytes, CRC_EN));
  assert.equal(SLOTS * REGISTRO + CABECERA, COLA);
});

test('cada persona con Mii ocupa un registro, en orden; la CPU y quien no tiene Mii no ocupan', () => {
  const a = mii(1, 'Ana'), b = mii(2, 'Beto');
  const r = baseMiis([persona(a), cpu, persona(null), persona(b)]);
  assert.deepEqual(r.slots, [0, null, null, 1]);
  assert.equal(decodeCharData(registro(r.bytes, 0)).name, 'Ana');
  assert.equal(decodeCharData(registro(r.bytes, 1)).name, 'Beto');
  assert.ok(registro(r.bytes, 2).every((x) => x === 0), 'sin registro de más');
});

test('el registro es el CharData del sitio, con id «de consola» único y el id de sistema del recompilado', () => {
  const a = mii(3, 'Igual');
  const r = baseMiis([persona(a), persona(a)]);   // el mismo Mii en dos asientos
  const [r0, r1] = [registro(r.bytes, 0), registro(r.bytes, 1)];
  const id = (x) => ((x[0x18] << 24) | (x[0x19] << 16) | (x[0x1a] << 8) | x[0x1b]) >>> 0;
  assert.ok(id(r0) >>> 31 === 1 && id(r1) >>> 31 === 1, 'bit 31: creado en la consola');
  assert.notEqual(id(r0), id(r1));
  assert.deepEqual([...r0.subarray(0x1c, 0x20)], [5, 3, 4, 5]);
  // fuera de los 8 bytes de id, el registro es el CharData tal cual
  const base = encodeCharData(miiFromJSON(a));
  assert.deepEqual([...r0.subarray(0, 0x18)], [...base.subarray(0, 0x18)]);
  assert.deepEqual([...r0.subarray(0x20)], [...base.subarray(0x20)]);
});

test('es determinista y un Mii dañado no tumba la partida', () => {
  const p = [persona(mii(4, 'Ana')), persona({ v: 1, basura: true, faceline: { type: 99 } })];
  const x = baseMiis(p), y = baseMiis(p);
  assert.deepEqual(x.bytes, y.bytes);
  assert.deepEqual(x.slots, [0, null]);
  assert.equal(baseMiis([]).slots.length, 0);
  assert.ok(defaultMii());
});
