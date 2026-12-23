// La muestra de entrada por retrace de wiiparty-recomp (GPL-3.0, engine/include/wp/frame_input.h): lo que el motor fija en cada retrace y canal en modo
// determinista, y lo que viaja por la red en el lockstep. 15 bytes por canal:
//   0–3 botones (WPAD hold, uint32 little endian; el motor deja pasar 0x00FF9F1F) · 4–5 puntero x · 6–7 puntero y (int16 LE, ×16384; ±2 máx.; 0 sin puntero)
//   8–9 / 10–11 / 12–13 acelerómetro x, y, z del Wii Remote en g (int16 LE, ×4096; ±8 g) · 14 banderas: 0x80 presente | 1 puntero | 2 movimiento
// El motor arma con esto el reporte de su Wii Remote emulado (botones, IR desde el puntero, acelerómetro). Mismo redondeo que `to_fixed`.
export const BOTONES_PERMITIDOS = 0x00ff9f1f;
export const TAMANO = 15;
const ESCALA_PUNTERO = 16384, ESCALA_ACEL = 4096;
const fijo = (v, escala) => Math.max(-32768, Math.min(32767, Math.floor(v * escala + 0.5)));

// Las muestras de 200 Hz de un cuadro ([x, y, z] en g, de la más vieja a la más nueva, ≤ 4) como las pide isla.entrada: van junto al paquete
export const colaAcel = (muestras) => Int16Array.from(muestras.flat(), (v) => fijo(v, ESCALA_ACEL));

// { buttons, pointer_valid, pointer_x, pointer_y, motion_valid, accel: [x, y, z] } → Uint8Array(15)
export function empaquetar(m) {
  const b = new Uint8Array(TAMANO), d = new DataView(b.buffer);
  d.setUint32(0, (m.buttons & BOTONES_PERMITIDOS) >>> 0, true);
  d.setInt16(4, fijo(m.pointer_valid ? m.pointer_x : 0, ESCALA_PUNTERO), true);
  d.setInt16(6, fijo(m.pointer_valid ? m.pointer_y : 0, ESCALA_PUNTERO), true);
  for (let i = 0; i < 3; i++) d.setInt16(8 + 2 * i, fijo(m.accel[i], ESCALA_ACEL), true);
  b[14] = 0x80 | (m.pointer_valid ? 1 : 0) | (m.motion_valid ? 2 : 0);
  return b;
}
export function desempaquetar(b) {
  const d = new DataView(b.buffer, b.byteOffset, TAMANO), f = b[14];
  return {
    buttons: d.getUint32(0, true) & BOTONES_PERMITIDOS, pointer_valid: !!(f & 1), pointer_x: f & 1 ? d.getInt16(4, true) / ESCALA_PUNTERO : 0, pointer_y: f & 1 ? d.getInt16(6, true) / ESCALA_PUNTERO : 0,
    motion_valid: !!(f & 2), accel: [0, 1, 2].map((i) => d.getInt16(8 + 2 * i, true) / ESCALA_ACEL), presente: !!(f & 0x80),
  };
}
