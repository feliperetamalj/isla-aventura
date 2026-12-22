// IR sintetizado (Isla Aventura): de un puntero normalizado a los dos puntos de la barra de sensores que lee el juego (WPAD bytes 0x08–0x27),
// con la misma cámara y la misma barra que el Wii Remote emulado de Dolphin (golf/sim/wsr/wpad.js IrDolphin: 42° × 31,5°, LED a ±10 cm, barra a
// 2 m y 10 cm arriba). El puntero es el de web/remote (pose.p, fusion.js pointerFromIr): x → derecha, y → abajo, ±1 = borde de la pantalla, que
// es ±12,5° de guiñada y ±7,5° de cabeceo del Wii Remote (el «Total Yaw 25° / Total Pitch 15°» del cursor de Dolphin). (0, 0) = apuntando al
// centro: el Wii Remote en la posición neutra (cuaternión identidad), con la barra encima de la pantalla.
// Fuera de la cámara (el mando mira lejos de la pantalla) no hay puntos: el juego pierde el puntero, como con el Wii Remote real.
import { IrDolphin, IR_NINGUNO } from '../../golf/sim/wsr/wpad.js';

const RAD = Math.PI / 180;
export const BORDE = Object.freeze({ guinadaGrados: 12.5, cabeceoGrados: 7.5 });
const mulQ = ([ax, ay, az, aw], [bx, by, bz, bw]) => [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];

// Rotación del cursor (mundo → mando, como IMUCursorState.rotation de Dolphin) que apunta a (x, y); inversa de pointerFromIr de fusion.js
export function rotacionDePuntero(x, y) {
  const guinada = Math.atan(x * Math.tan(BORDE.guinadaGrados * RAD)), cabeceo = Math.atan(-y * Math.tan(BORDE.cabeceoGrados * RAD));
  const z = [0, 0, Math.sin(guinada / 2), Math.cos(guinada / 2)], xq = [Math.sin(cabeceo / 2), 0, 0, Math.cos(cabeceo / 2)];
  return mulQ(z, xq);
}

const camara = new IrDolphin();
// Hex de 32 bytes (4 objetos de 8: x, y, tamaño…) para el registro WPAD; IR_NINGUNO si el puntero no se ve
export function irDePuntero(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return IR_NINGUNO;
  camara.q = rotacionDePuntero(x, y).map(Math.fround);
  return camara.ir();
}

// Pone los bytes IR en un registro WPAD ya armado (los de golf/input/celular.js llevan IR_NINGUNO con { ir: false })
export function conIr(registro, hex) {
  for (let i = 0; i < 32; i++) registro[8 + i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return registro;
}
