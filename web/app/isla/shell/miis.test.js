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

test('el registro es el CharData del sitio con el bit «creado en la consola»; la identidad (8 bytes) no se mezcla con nada', () => {
  const a = mii(3, 'Ana');
  const r = baseMiis([persona(a)]);
  const r0 = registro(r.bytes, 0), base = encodeCharData(miiFromJSON(a));
  assert.equal(r0[0x18] >>> 7, 1, 'bit 31 del id: creado en la consola');
  assert.deepEqual([...r0.subarray(0x19, 0x20)], [...base.subarray(0x19, 0x20)], 'el resto del id y el id de sistema son los del Mii');
  assert.deepEqual([...r0.subarray(0, 0x18)], [...base.subarray(0, 0x18)]);
  assert.deepEqual([...r0.subarray(0x20)], [...base.subarray(0x20)]);
});

test('la identidad es estable: no cambia con el orden de los asientos ni con quién más juega (dos Mii creados en los mismos 4 s)', () => {
  const a = mii(5, 'Ana'), b = mii(6, 'Beto');
  // mismo id de creación (mismo tick de 4 s), distinto id de sistema, como los que crea el editor del sitio
  const igualId = (m, sys) => ({ ...m, createId: `80123456${sys}` });
  const A = igualId(a, '01020304'), B = igualId(b, '0a0b0c0d');
  const ident = (r, i) => Buffer.from(registro(r.bytes, r.slots[i]).subarray(0x18, 0x20)).toString('hex');
  const ab = baseMiis([persona(A), persona(B)]), ba = baseMiis([persona(B), persona(A)]), soloB = baseMiis([cpu, persona(B)]);
  assert.notEqual(ident(ab, 0), ident(ab, 1));
  assert.equal(ident(ab, 0), ident(ba, 1), 'A es la misma persona en cualquier asiento');
  assert.equal(ident(ab, 1), ident(ba, 0), 'B también');
  assert.equal(ident(ab, 1), ident(soloB, 1), 'B es la misma con o sin A en la partida');
});

test('el mismo Mii en dos asientos es una sola persona: un registro compartido', () => {
  const a = mii(3, 'Igual');
  const r = baseMiis([persona(a), persona(a)]);
  assert.deepEqual(r.slots, [0, 0]);
  assert.ok(registro(r.bytes, 1).every((x) => x === 0));
});

test('es determinista y un Mii dañado no tumba la partida', () => {
  const p = [persona(mii(4, 'Ana')), persona({ v: 1, basura: true, faceline: { type: 99 } })];
  const x = baseMiis(p), y = baseMiis(p);
  assert.deepEqual(x.bytes, y.bytes);
  assert.deepEqual(x.slots, [0, null]);
  assert.equal(baseMiis([]).slots.length, 0);
  assert.ok(defaultMii());
});
