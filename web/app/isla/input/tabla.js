// Tabla de controles de los minijuegos de Isla Aventura: qué pide cada uno (cómo se sostiene el Wii Remote, qué botones y qué movimiento). Es DERIVADA del
// disco del juego (pipeline/isla/input/tabla-controles.mjs la genera), así que no vive en git: está en el Pro bajo assets/isla/input/minijuegos.json y el sitio
// la baja con la sesión. Formato: { "<mg>": { tipo: '4'|'1c1'|'1c3', nombre, roles: [{ rol, cont, pose, botones, mov }] } } con
//   pose: 'vertical' (de pie, con botones o movimiento) | 'lado' (horizontal: cruceta a la izquierda y 1 y 2 a la derecha) | 'apuntar' (IR);
//   botones: subconjunto de A, B, '1', '2', 'cruz' (la cruceta); mov: subconjunto de 'agitar', 'inclinar', 'girar'.
export const POSES = Object.freeze(['vertical', 'lado', 'apuntar']);
const BOTONES = new Set(['A', 'B', '1', '2', 'cruz']), MOVS = new Set(['agitar', 'inclinar', 'girar']);

// Minijuegos que leen la inclinación (o el giro, mg403) más allá del tope general de gesto.js (45° de lado, 60° de giro): hasta qué ángulo sigue creciendo
// la respuesta en el código de cada uno. Sin esto, la palanca a fondo daba solo del 67 al 76 % de lo que da un Wii Remote.
const TOPE_GRADOS = { 102: 65, 104: 60, 302: 90, 403: 90, 404: 90, 407: 90 };

// Modo Minijuegos: los que entran directo y vuelven de punta a punta, hoy los 57 de la tabla. El servidor no tiene la tabla del juego: acepta solo estos.
// Sacar uno de aquí lo deja en «Pronto».
export const LISTOS = new Set([100, 101, 102, 104, 106, 107, 108, 109, 110, 111, 112, 300, 301, 302, 303, 304, 400, 401, 402, 403, 404, 405, 406, 407, 408, 410, 411, 412, 413, 414, 415, 416, 418, 419, 420, 421, 422, 423, 424, 426, 427, 428, 430, 431, 432, 433, 434,
  436, 437, 438, 439, 440, 441, 442, 443, 445, 446]);

export function validarRol(r) {
  if (!r || !POSES.includes(r.pose) || !Array.isArray(r.botones) || !r.botones.every((b) => BOTONES.has(b)) || !Array.isArray(r.mov) || !r.mov.every((m) => MOVS.has(m))) {
    throw new Error(`rol de minijuego inválido: ${JSON.stringify(r)}`);
  }
  return r;
}

export function crearTabla(datos) {
  for (const m of Object.values(datos ?? {})) for (const r of m.roles ?? []) validarRol(r);
  // Quien apunta siempre necesita A: antes de empezar, el juego espera que cada persona apunte a su Mii y oprima A. La tabla del disco solo trae lo que
  // se usa jugando (mg300, el equipo de tres: ninguno), y sin A en la pantalla táctil el minijuego no empezaba nunca.
  const conA = (r) => (r?.pose === 'apuntar' && !r.botones.includes('A') ? { ...r, botones: ['A', ...r.botones] } : r);
  // «Desafío de golf» (mg416): inclinar hacia atrás levanta el palo y el golpe es un tirón, que el teclado graduado no produce; se da con «¡Agita!».
  const conGolpe = (mg, r) => (r && +mg === 416 ? { ...r, mov: r.mov.includes('agitar') ? r.mov : [...r.mov, 'agitar'], pista: 'Inclina hacia atrás para levantar el palo y ¡Agita! para golpear' } : r);
  const conTope = (mg, r) => (r && TOPE_GRADOS[mg] ? { ...r, tope: TOPE_GRADOS[mg] * Math.PI / 180 } : r);
  return {
    // el rol pedido (rol 0 si el minijuego no tiene ese); null si el minijuego no está
    minijuego(mg, rol = 0) { const m = datos?.[mg]; return m ? conTope(mg, conGolpe(mg, conA(m.roles.find((r) => r.rol === rol) ?? m.roles[0]))) ?? null : null; },
    // los que se pueden elegir sueltos (modo Minijuegos): número, nombre y tipo
    get lista() { return Object.entries(datos ?? {}).filter(([, m]) => m.nombre && m.tipo).map(([n, m]) => ({ n: +n, nombre: m.nombre, tipo: String(m.tipo) })); },
    get tamano() { return Object.keys(datos ?? {}).length; },
  };
}

export async function cargarTabla(url = '/assets/isla/input/minijuegos.json', { fetch = globalThis.fetch } = {}) {
  const r = await fetch(url, { credentials: 'same-origin' });
  if (!r.ok) throw new Error(`no pude bajar la tabla de controles (${r.status})`);
  return crearTabla(await r.json());
}
