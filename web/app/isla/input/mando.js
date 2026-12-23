// La tabla ÚNICA del mando (disposición «standard», por POSICIÓN, no por la letra impresa) para Isla Aventura. La usan la entrada
// (shell/mando/isla.js) y lo que se muestra en pantalla. Regla fija: A del Wii Remote = botón de abajo, B = el de la derecha, siempre y
// en todas las escenas; lo demás se puede ajustar por minijuego.
import { B } from '../../shell/mando.js';

export const FIJO = Object.freeze({ A: B.SUR, B: B.ESTE });
// Classic Controller: el navegador da los botones por letra (a a la derecha, b abajo); la regla es por posición, así que se cruzan 0↔1 y 2↔3
export const fisico = (familia, i) => (familia === 'classic' && i < 4 ? i ^ 1 : i);
const BASE = Object.freeze({ B: [B.L2, B.R2], 1: [B.OESTE], 2: [B.NORTE], agitar: [B.R1] });   // B: además, los gatillos
export const POR_MINIJUEGO = Object.freeze({});   // n.º de minijuego → { 1, 2, agitar, B (extras) }: solo si la base no sirve

// min: { mg, botones } del minijuego en curso, o null (tablero, menús, instrucciones) → botón del Wii Remote → índices del mando
export function mapeoMando(min, ajuste = POR_MINIJUEGO[min?.mg]) {
  // si el minijuego usa el 2 y no el 1, el botón de la izquierda (el más cómodo de los dos) también es 2; y al revés
  const solo = (b, otro) => min?.botones.includes(b) && !min.botones.includes(otro);
  const caras = solo('2', '1') ? { 2: [B.OESTE, B.NORTE], 1: [] } : solo('1', '2') ? { 1: [B.OESTE, B.NORTE], 2: [] } : {};
  const a = { ...BASE, ...caras, ...ajuste };
  const libres = (l) => l.filter((i) => i !== FIJO.A && i !== FIJO.B);   // ningún ajuste puede usar ni mover A y B
  return { A: [FIJO.A], B: [FIJO.B, ...libres(a.B)], 1: libres(a[1]), 2: libres(a[2]), agitar: libres(a.agitar) };
}
