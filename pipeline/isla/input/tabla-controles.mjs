// Genera la tabla de controles de los 57 minijuegos (JSON) a partir del disco SUPE01. El resultado es DERIVADO DEL JUEGO: no va a git (las carpetas isla se
// copian al repo público GPL); vive fuera (~/wsr-assets-isla/input/minijuegos.json) y en el Pro bajo assets/isla/input/, y el sitio la carga con la sesión
// (web/app/isla/input/tabla.js). Fuentes:
//   inst.rel (filas {mg, rol, contNNN} en 0x769b0), las texturas de x/layout/inst/contNNN/timg (qué movimiento dibuja cada pantalla de
//   instrucciones), los textos MGnnn_cont (qué botones pide) y los nombres de data/mess_sp.json.
//   Uso: node tabla-controles.mjs [~/WiiPartyRE] > ~/wsr-assets-isla/input/minijuegos.json
import { readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';

const RAIZ = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? `${homedir()}/WiiPartyRE`;
const rel = readFileSync(`${RAIZ}/x/rel/inst.rel`);
const nombres = JSON.parse(readFileSync(`${RAIZ}/data/mess_sp.json`, 'utf8'));
// los 57 del modo (CATALOGO.md § 2): 41 de 4, 11 de 1 contra 1 y 5 de 1 contra 3
const ISLA = { 4: [400, 401, 402, 403, 404, 405, 406, 407, 408, 410, 411, 412, 413, 414, 415, 416, 418, 419, 420, 421, 422, 423, 424, 426, 427, 428, 430, 431, 432, 433, 434, 436, 437, 438, 439, 440, 441, 442, 443, 445, 446],
  '1c1': [100, 101, 102, 104, 106, 107, 108, 109, 110, 111, 112], '1c3': [300, 301, 302, 303, 304] };

const filas = [];
for (let o = 0x769b0; ; o += 24) {
  const mg = rel.readUInt32BE(o);
  if (mg === 0xffffffff) break;
  filas.push({ mg, rol: rel.readUInt32BE(o + 4), cont: rel.readUInt32BE(o + 8) });
}
const texturas = (cont) => new Set(readdirSync(`${RAIZ}/x/layout/inst/cont${String(cont).padStart(3, '0')}/timg`).map((f) => f.replace(/\.tpl$/, '')));
// Los botones salen del texto de instrucciones (MGnnn_cont, uno por rol, sin la variante _lie del modo Tramposo): \[ba] = A, \[bb] = B, \[bx] = cruceta,
// \[b1], \[b2]. Las texturas de la pantalla lo confirman salvo el B de las pantallas de apuntar (cont012/016/018: es el del Tramposo, no se usa en Isla).
const TOKEN = { ba: 'A', bb: 'B', bx: 'cruz', b1: '1', b2: '2' }, ORDEN = ['A', 'B', '1', '2', 'cruz'];
const BOTONES_TEX = [['a_button', 'A'], ['b_button', 'B'], ['1_button', '1'], ['2_button', '2'], ['cursor_button', 'cruz']];
function describir(cont, texto, mg) {
  const t = texturas(cont), tiene = (re) => [...t].some((x) => re.test(x));
  const botones = ORDEN.filter((b) => [...texto.matchAll(/\\\[(\w+)\\\]/g)].some((m) => TOKEN[m[1]] === b));
  const tex = BOTONES_TEX.filter(([k]) => t.has(k)).map(([, n]) => n);
  if (tex.join() !== botones.join() && !(tiene(/^point_/) && botones.join() === tex.filter((b) => b !== 'B').join())) console.error(`mg${mg} cont${cont}: texto ${botones} ≠ texturas ${tex}`);
  const pose = tiene(/^point_/) ? 'apuntar' : tiene(/^both_(?!lower)/) ? 'lado' : 'vertical';
  const mov = [];
  // De lado, cont105 y cont106 muestran el mando al centro y una flecha de sacudida.
  // mg107 mide la magnitud de la aceleración y mg439 la diferencia entre muestras.
  if (tiene(/^side_(up|down)$/) || (t.has('both_center') && /^Agita\b/i.test(texto))) mov.push('agitar');
  else if (tiene(/^(both_(l|r|front|back|center)|incline_|both_lower)/)) mov.push('inclinar');
  if (tiene(/^(turn_(l|r|up)|one_hand_twist|point_l_twist)/)) mov.push('girar');
  return { cont, pose, botones, mov };
}

const salida = {};
for (const [tipo, lista] of Object.entries(ISLA)) {
  for (const mg of lista) {
    const textos = Object.keys(nombres).filter((k) => new RegExp(`^MG${mg}_cont(\\d\\d)?$`).test(k)).sort().map((k) => nombres[k]);   // uno por rol, en el orden de inst.rel
    const roles = filas.filter((f) => f.mg === mg).map((f, i) => ({ rol: f.rol, ...describir(f.cont, textos[i] ?? textos[0], mg) }));
    if (!roles.length) throw new Error(`mg${mg}: sin fila en inst.rel`);
    salida[mg] = { tipo, nombre: nombres[`MG${mg}`], roles };
  }
}
// pose: 'vertical' (de pie, con botones o movimiento) · 'lado' (horizontal: cruceta a la izquierda y 1/2 a la derecha) · 'apuntar' (IR);
// botones: los que pide el juego ('cruz' = cruceta); mov: 'agitar' | 'inclinar' | 'girar'; tipo: '4' | '1c1' | '1c3' (roles = filas 0 y 2 de inst.rel)
console.log(JSON.stringify(salida, null, 1));
