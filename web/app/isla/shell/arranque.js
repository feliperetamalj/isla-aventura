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

// Los desbloqueos están en el guardado de la cuenta (wiiparty.bin; docs/isla/MAPA.md anexo B § 3.3–3.4): Experto +0x104a5, Maestro +0x104a6.
const ARCHIVO = 0x14000, VERSION = 0x1640, SUMA_HASTA = 0x10638, SUMA_EN = 0x1063c, EXPERTO = 0x104a5, MAESTRO = 0x104a6;

/** Nivel más alto que la cuenta puede elegir: 2 (Avanzado), 3 con Experto abierto, 4 con Maestro. Un guardado ausente o inválido no abre nada. */
export function nivelMaximo(bytes) {
  if (!bytes || bytes.length !== ARCHIVO) return NIVEL_BASE;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (v.getUint16(0) !== VERSION) return NIVEL_BASE;
  let suma = 0;
  for (let i = 0; i < SUMA_HASTA; i += 4) suma = (suma + v.getUint32(i)) >>> 0;
  if (suma !== v.getUint32(SUMA_EN)) return NIVEL_BASE;
  return bytes[EXPERTO] ? (bytes[MAESTRO] ? 4 : 3) : NIVEL_BASE;
}

/**
 * Lo que recibe wp_arranque. asientos = los 4 de preparar.js; slots = baseMiis(asientos).slots (índice del Mii en la base RFL o null = Mii invitado).
 * mii[c] es el jugador del canal c del juego (personas primero, ordenDeJuego): 0x80000000 | ranura de la base RFL, o 0x10000 + n.º de invitado
 * (0…5, distinto por persona); las CPU llevan 0 (el juego sortea sus Mii). → null si no hay ninguna persona.
 */
export function arranqueDe({ asientos, slots, nivel = NIVEL_POR_OMISION, maximo = NIVEL_BASE }) {
  const orden = ordenDeJuego(asientos), humanos = asientos.filter((a) => a.humano).length;
  if (humanos < 1) return null;
  let invitado = 0;
  const mii = orden.map((s, c) => (c >= humanos ? 0 : slots[s] != null ? (0x80000000 | slots[s]) >>> 0 : 0x10000 + invitado++));
  return { humanos, nivel: Math.max(0, Math.min(Number.isInteger(nivel) ? nivel : NIVEL_POR_OMISION, maximo)), mii };
}
