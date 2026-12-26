// Isla Aventura · arranque directo (Felipe 12:04, PLAN § 10): el juego entra ya dentro de Isla, sin aviso, título ni menú de Wii Party. El sitio le dice
// con qué jugadores (cuántas personas, con qué Mii) y a qué nivel juega la CPU; lo que el menú del juego preguntaba. Sin DOM: la prueba es arranque.test.js.
// Contrato con crearIsla (recomp/isla.js, isla-recomp) y wp_arranque(humanos, nivel, mii[4]) del wasm (isla-vm):
//   crearIsla({ arranque: { humanos, nivel, mii:[4] } }) → si la build lo soporta, el objeto que devuelve trae `arranque: true` y avisa por alEvento
//   {tipo:'arranque', estado}: 1 esperando, 2 hecho (ya se ve Isla), 3–5 siguió el título normal. Sin soporte (`arranque` falso): el juego arranca como siempre.
import { ordenDeJuego } from './asientos.js';

// Niveles de la CPU «Nivel de habilidad de los rivales» (textos del juego mn26_010…050): el índice es el que recibe el juego
export const NIVELES = Object.freeze(['Novato', 'Intermedio', 'Avanzado', 'Experto', 'Maestro']);
export const NIVEL_POR_OMISION = 1;
export const NIVEL_BASE = 2;   // sin desbloquear nada: hasta Avanzado

// El nivel más alto del selector del juego (menu 8032d6a0) lo da el byte +0x10486 del guardado de la cuenta (wiiparty.bin; isla-astra 12:16): 0 → Avanzado,
// 1 → Experto, 2 → Maestro. Las banderas +0x104a5/6 son las marcas de los logros del sitio, no el selector.
const ARCHIVO = 0x14000, VERSION = 0x1640, SUMA_HASTA = 0x10638, SUMA_EN = 0x1063c, NIVEL_ABIERTO = 0x10486;

/** Nivel más alto que la cuenta puede elegir: 2 (Avanzado) + el byte +0x10486 (0…2; 4 = Maestro). Un guardado ausente, inválido o con ese byte fuera de rango no abre nada. */
export function nivelMaximo(bytes) {
  if (!bytes || bytes.length !== ARCHIVO) return NIVEL_BASE;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (v.getUint16(0) !== VERSION) return NIVEL_BASE;
  let suma = 0;
  for (let i = 0; i < SUMA_HASTA; i += 4) suma = (suma + v.getUint32(i)) >>> 0;
  if (suma !== v.getUint32(SUMA_EN)) return NIVEL_BASE;
  const abierto = bytes[NIVEL_ABIERTO];
  return abierto <= 2 ? NIVEL_BASE + abierto : NIVEL_BASE;   // fuera de 0…2 el guardado es raro (el juego indexa una tabla de tres opciones): no abre nada
}

/**
 * Lo que recibe wp_arranque. asientos = los 4 de preparar.js; slots = baseMiis(asientos).slots (índice del Mii en la base RFL o null = Mii invitado).
 * mii[c] es el jugador del canal c del juego (personas primero, ordenDeJuego): 0x80000000 | ranura de la base RFL, o 0x10000 + n.º de invitado
 * (0…5, distinto por persona); las CPU llevan 0 (el juego sortea sus Mii). `nueva` = alta confirmada: la cuenta se leyó bien y no tiene guardado (rev 0, guardado.js
 * cargar() → null); solo entonces el motor puede dar de alta un perfil nuevo (isla-astra 12:40). → null si no hay ninguna persona.
 * mg = el minijuego suelto del modo Minijuegos (wp_arranque_mg) y solo = el canal que juega solo en los de 1 contra 3.
 */
export function arranqueDe({ asientos, slots, nivel = NIVEL_POR_OMISION, maximo = NIVEL_BASE, nueva = false, mg = null, solo = 0 }) {
  const orden = ordenDeJuego(asientos), humanos = asientos.filter((a) => a.humano).length;
  if (humanos < 1) return null;
  let invitado = 0;
  const mii = orden.map((s, c) => (c >= humanos ? 0 : slots[s] != null ? (0x80000000 | slots[s]) >>> 0 : 0x10000 + invitado++));
  return { humanos, nivel: Math.max(0, Math.min(Number.isInteger(nivel) ? nivel : NIVEL_POR_OMISION, maximo)), mii, nueva: nueva === true, ...(mg ? { mg, solo } : {}) };
}
