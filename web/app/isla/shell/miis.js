// Isla Aventura · los Mii de los asientos en el formato que lee el juego (ruta C, wiiparty-recomp: engine/src/platform/mii.cpp y
// launcher/src/app_miis.cpp): una base de Mii de la consola, RFL_DB.dat, de 0xBE6C0 bytes: «RNOD», 100 registros de 0x4A bytes (el
// RFLCharData de web/app/mii/charData.js), la cola fija de la base en 0x1CEC y un CRC-16 (0x1021, directo) en 0x1F1DE sobre todo lo anterior.
// El juego lista esos Mii (hasta 100) al elegir jugador. Sin dibujo ni DOM: la pantalla del juego la monta en la NAND del recompilado
// en nand/shared2/menu/FaceLib/RFL_DB.dat. Cada registro conserva los 8 bytes de identidad del Mii (con el bit 31 «creado en la consola»),
// sin mezclar nada del asiento: determinista (el rollback en línea necesita la misma base en todas las pantallas) y estable por persona.
import { encodeCharData, miiFromJSON } from '../../mii/charData.js';

export const SLOTS = 100, REGISTRO = 0x4a, CABECERA = 4, COLA = 0x1cec, CRC_EN = 0x1f1de, TAMANO = 0xbe6c0;
const COLA_BYTES = [0x80, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x52, 0x4e, 0x48, 0x44, 0xff, 0xff, 0xff, 0xff];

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
  const u8 = baseVacia(), vistos = new Map(), slots = [];   // vistos: los 8 bytes de identidad → n.º de registro
  let n = 0;
  for (const a of asientos) {
    let reg = null;
    try { if (a.humano && a.mii) reg = encodeCharData(miiFromJSON(a.mii)); } catch { reg = null; }   // un Mii dañado no tumba la partida
    if (!reg) { slots.push(null); continue; }
    // Identidad = los 8 bytes del Mii (id de creación + id de sistema), con el bit «creado en consola» en el id: la clave con que el juego guarda el
    // historial de cada persona. No depende del asiento ni de quién más juega (si no, al cambiar de puesto se intercambiarían los historiales).
    reg[0x18] |= 0x80;
    const clave = reg.subarray(0x18, 0x20).join(',');   // sin Buffer: esto corre en el navegador
    if (!vistos.has(clave)) {
      if (n >= SLOTS) { slots.push(null); continue; }
      u8.set(reg, CABECERA + n * REGISTRO);
      vistos.set(clave, n++);
    }
    slots.push(vistos.get(clave));   // el mismo Mii en dos asientos es la misma persona: un solo registro
  }
  const crc = crc16(u8, CRC_EN);
  u8[CRC_EN] = crc >> 8; u8[CRC_EN + 1] = crc & 0xff;
  return { bytes: u8, slots };
}
