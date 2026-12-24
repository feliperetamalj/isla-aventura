// Tabla de controles de los minijuegos de Isla Aventura: qué pide cada uno (cómo se sostiene el Wii Remote, qué botones y qué movimiento). Es DERIVADA del
// disco del juego (pipeline/isla/input/tabla-controles.mjs la genera), así que no vive en git: está en el Pro bajo assets/isla/input/minijuegos.json y el sitio
// la baja con la sesión. Formato: { "<mg>": { tipo: '4'|'1c1'|'1c3', nombre, roles: [{ rol, cont, pose, botones, mov }] } } con
//   pose: 'vertical' (de pie, con botones o movimiento) | 'lado' (horizontal: cruceta a la izquierda y 1 y 2 a la derecha) | 'apuntar' (IR);
//   botones: subconjunto de A, B, '1', '2', 'cruz' (la cruceta); mov: subconjunto de 'agitar', 'inclinar', 'girar'.
export const POSES = Object.freeze(['vertical', 'lado', 'apuntar']);
const BOTONES = new Set(['A', 'B', '1', '2', 'cruz']), MOVS = new Set(['agitar', 'inclinar', 'girar']);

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
  return {
    // el rol pedido (rol 0 si el minijuego no tiene ese); null si el minijuego no está
    minijuego(mg, rol = 0) { const m = datos?.[mg]; return m ? conA(m.roles.find((r) => r.rol === rol) ?? m.roles[0]) ?? null : null; },
    get tamano() { return Object.keys(datos ?? {}).length; },
  };
}

export async function cargarTabla(url = '/assets/isla/input/minijuegos.json', { fetch = globalThis.fetch } = {}) {
  const r = await fetch(url, { credentials: 'same-origin' });
  if (!r.ok) throw new Error(`no pude bajar la tabla de controles (${r.status})`);
  return crearTabla(await r.json());
}
