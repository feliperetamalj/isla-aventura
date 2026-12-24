// Isla Aventura · los desbloqueos del guardado de Wii Party (docs/isla/MAPA.md, anexo B § 3.3–3.4). Solo números de bandera: nada del
// disco. El archivo es wiiparty.bin (0x14000 bytes; los primeros 0x10640 son la estructura global del juego): versión u16 BE al inicio y
// una suma de palabras u32 BE sobre [0, 0x10638) guardada en +0x1063c (se omite la palabra de +0x10638). Un guardado que no la cumple no
// se acepta ni otorga nada. Cada bandera es un byte que el juego pone de 0 a distinto de 0 al desbloquear; no vuelve atrás.
export const ARCHIVO = 0x14000;
export const VERSION = 0x1640;
const SUMA_HASTA = 0x10638, SUMA_EN = 0x1063c;

// id del logro → desplazamiento del byte en wiiparty.bin
export const BANDERAS = Object.freeze({ experto: 0x104a5, maestro: 0x104a6, equilibrio: 0x10481, cazatramposos: 0x104b8 });

// Cuándo cuenta cada byte como desbloqueado: lo que el juego compara. Cazatramposos: el menú pide readInt8(+0x104b8) >= 2 (con signo: 1 y
// 128…255 no la abren; menu 0x80325d74 y 0x80336ab8, MAPA § 3.4). Los demás pasan de 0 a un valor distinto de 0.
const ABIERTO = { cazatramposos: (v) => ((v << 24) >> 24) >= 2 };
const abierto = (id, v) => (ABIERTO[id] ?? ((x) => x !== 0))(v);

/** Suma u32 BE de las palabras de [0, 0x10638), módulo 2³². */
export function suma(bytes) {
  let s = 0;
  for (let i = 0; i < SUMA_HASTA; i += 4) s = (s + bytes.readUInt32BE(i)) >>> 0;
  return s;
}

/** ¿Es un wiiparty.bin completo, de esta versión y con su suma al día? */
export const valido = (bytes) => Buffer.isBuffer(bytes) && bytes.length === ARCHIVO && bytes.readUInt16BE(0) === VERSION && bytes.readUInt32BE(SUMA_EN) === suma(bytes);

/** Ids de los desbloqueos con su bandera encendida en un guardado válido (vacío si no lo es o no hay guardado). */
export const desbloqueados = (bytes) => (valido(bytes) ? Object.keys(BANDERAS).filter((id) => abierto(id, bytes[BANDERAS[id]])) : []);

// Una marca por minijuego jugado (gane quien gane), en las 88 filas de la tabla del juego (MAPA § 3.4, Alcance de las marcas)
export const MARCAS = Object.freeze([0xeb58, 0xebb0]);
/** Cuántos minijuegos distintos tiene registrados un guardado válido (0 si no lo es). */
export const minijuegos = (bytes) => (valido(bytes) ? bytes.subarray(...MARCAS).reduce((n, v) => n + (v !== 0), 0) : 0);

/** Los que se abrieron entre un guardado y otro: banderas en 0 antes (o sin guardado anterior válido) y encendidas ahora. */
export function nuevos(anterior, ahora) {
  const antes = new Set(desbloqueados(anterior));
  return desbloqueados(ahora).filter((id) => !antes.has(id));
}
