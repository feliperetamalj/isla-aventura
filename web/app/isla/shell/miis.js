// Isla Aventura · los Mii de los asientos en el formato que lee el juego (ruta C, wiiparty-recomp: engine/src/platform/mii.cpp y
// launcher/src/app_miis.cpp): una base de Mii de la consola, RFL_DB.dat, de 0xBE6C0 bytes: «RNOD», 100 registros de 0x4A bytes (el
// RFLCharData de web/app/mii/charData.js), la cola fija de la base en 0x1CEC y un CRC-16 (0x1021, directo) en 0x1F1DE sobre todo lo anterior.
// El juego lista esos Mii (hasta 100) al elegir jugador. Sin dibujo ni DOM: la pantalla del juego la monta en la NAND del recompilado
// en nand/shared2/menu/FaceLib/RFL_DB.dat. Un registro nuevo lleva el id «creado en la consola» (bit 31) y el id de sistema de siempre,
// como Database::add del recompilado, pero deterministas (el rollback en línea necesita la misma base en todas las pantallas).
import { encodeCharData, miiFromJSON } from '../../mii/charData.js';

export const SLOTS = 100, REGISTRO = 0x4a, CABECERA = 4, COLA = 0x1cec, CRC_EN = 0x1f1de, TAMANO = 0xbe6c0;
const COLA_BYTES = [0x80, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x52, 0x4e, 0x48, 0x44, 0xff, 0xff, 0xff, 0xff];
const SISTEMA = [0x05, 0x03, 0x04, 0x05];
const MASCARA = 0x1fffffff;

/** CRC-16 de la base (polinomio 0x1021, de 0, sin aumentar), como crc16() del recompilado. */
export function crc16(bytes, hasta = bytes.length) {
  let crc = 0;
  for (let i = 0; i < hasta; i++) {
    crc ^= bytes[i] << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

const baseVacia = () => {
  const u8 = new Uint8Array(TAMANO);
  u8.set([0x52, 0x4e, 0x4f, 0x44]);
  u8.set(COLA_BYTES, COLA);
  return u8;
};

/**
 * Arma la base con el Mii de cada persona sentada (en el orden de los asientos).
 *   asientos: [{ humano, mii }] (asientos.js) · mii = JSON del sitio o null (sin Mii: el juego usa los suyos)
 * → { bytes: Uint8Array(0xBE6C0), slots: [n.º de registro de cada asiento | null] }
 */
export function baseMiis(asientos) {
  const u8 = baseVacia(), usados = new Set(), slots = [];
  let n = 0;
  for (const a of asientos) {
    let reg = null;
    try { if (a.humano && a.mii) reg = encodeCharData(miiFromJSON(a.mii)); } catch { reg = null; }   // un Mii dañado no tumba la partida
    if (!reg || n >= SLOTS) { slots.push(null); continue; }
    let id = (reg[0x18] << 24 | reg[0x19] << 16 | reg[0x1a] << 8 | reg[0x1b]) & MASCARA;
    while (usados.has(id)) id = (id + 1) & MASCARA;
    usados.add(id);
    id = (0x80000000 | id) >>> 0;
    reg.set([id >>> 24, (id >>> 16) & 0xff, (id >>> 8) & 0xff, id & 0xff], 0x18);
    reg.set(SISTEMA, 0x1c);
    u8.set(reg, CABECERA + n * REGISTRO);
    slots.push(n++);
  }
  const crc = crc16(u8, CRC_EN);
  u8[CRC_EN] = crc >> 8; u8[CRC_EN + 1] = crc & 0xff;
  return { bytes: u8, slots };
}
