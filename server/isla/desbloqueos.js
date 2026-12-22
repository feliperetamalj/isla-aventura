// Isla Aventura · los desbloqueos del guardado de Wii Party (docs/isla/MAPA.md, anexo B § 3.3–3.4). Solo números de bandera: nada del
// disco. El archivo es wiiparty.bin (0x14000 bytes; los primeros 0x10640 son la estructura global del juego): versión u16 BE al inicio y
// una suma de palabras u32 BE sobre [0, 0x10638) guardada en +0x1063c (se omite la palabra de +0x10638). Un guardado que no la cumple no
// se acepta ni otorga nada. Cada bandera es un byte que el juego pone de 0 a distinto de 0 al desbloquear; no vuelve atrás.
export const ARCHIVO = 0x14000;
export const VERSION = 0x1640;
const SUMA_HASTA = 0x10638, SUMA_EN = 0x1063c;

// id del logro → desplazamiento del byte en wiiparty.bin
export const BANDERAS = Object.freeze({ experto: 0x104a5, maestro: 0x104a6, equilibrio: 0x10481, cazatramposos: 0x104b8 });

/** Suma u32 BE de las palabras de [0, 0x10638), módulo 2³². */
export function suma(bytes) {
  let s = 0;
  for (let i = 0; i < SUMA_HASTA; i += 4) s = (s + bytes.readUInt32BE(i)) >>> 0;
  return s;
}

/** ¿Es un wiiparty.bin completo, de esta versión y con su suma al día? */
export const valido = (bytes) => Buffer.isBuffer(bytes) && bytes.length === ARCHIVO && bytes.readUInt16BE(0) === VERSION && bytes.readUInt32BE(SUMA_EN) === suma(bytes);

/** Ids de los desbloqueos con su bandera encendida en un guardado válido (vacío si no lo es o no hay guardado). */
export const desbloqueados = (bytes) => (valido(bytes) ? Object.keys(BANDERAS).filter((id) => bytes[BANDERAS[id]] !== 0) : []);

/** Los que se abrieron entre un guardado y otro: banderas en 0 antes (o sin guardado anterior válido) y encendidas ahora. */
export function nuevos(anterior, ahora) {
  const antes = new Set(desbloqueados(anterior));
  return desbloqueados(ahora).filter((id) => !antes.has(id));
}
