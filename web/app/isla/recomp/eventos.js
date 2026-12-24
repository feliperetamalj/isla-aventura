// SPDX-License-Identifier: GPL-3.0-or-later
// Isla Aventura (GPL-3.0) · avisos de la partida LOCAL para el perfil (shell/play.js), leídos de la memoria del juego después de cada
// cuadro (solo lecturas: no cambian las huellas). MAPA § 6.2 «Otra partida en la misma pantalla local» (isla-re-astra):
//   {tipo:'nueva'}           el tablero entra a su introducción (tarea T de mr001 en estado 2 y ronda 0); una vez por introducción
//   {tipo:'fin', puesto:[…]} los resultados de clasificarIsla (puesto por asiento, desde 1); una vez por partida
//   {tipo:'escena', escena, mg, roles} cambió la escena (escena.js): mg = n.º del minijuego que se juega o se explica (null en el tablero, los menús
//                            y los resultados) y roles = rol por asiento (0, 2 o null = mira); con esto la entrada cambia sola los controles (también en línea)
import { clasificarIsla } from '../net/simwasm.js';
import { leerEscena } from './escena.js';

const ESCENA = 0x802f5d9c, MODO = 0x80231d6c;
const enMemoria = (p) => (p >= 0x80000000 && p < 0x81800000) || (p >= 0x90000000 && p < 0x94000000);

// la tarea T del tablero de Isla Aventura (escena «mr001», la misma cadena que clasificarIsla) o 0
function tarea(leer) {
  const ptr = (p) => { if (!enMemoria(p)) return 0; const v = leer(p, 4) >>> 0; return enMemoria(v) ? v : 0; };
  const N = ptr(ESCENA);
  if (leer(MODO, 4) >>> 0 || !N || leer(N + 4, 1) !== 5 || [...'mr001'].some((c, i) => leer(N + 5 + i, 1) !== c.charCodeAt(0))) return 0;
  const O = ptr(N), BSS = O && ptr(O + 0x10), S = BSS && ptr(BSS + 0x14);
  return S && ptr(S + 0x1c8);
}

// Cambios de escena: una vez por cambio confirmado (las transiciones sin escena no cuentan). La escena «inst» lleva el minijuego que explica
// (ahí se practica y se maneja su menú), pero también muestra los resultados del que se acaba de jugar: esa pasada va sin minijuego.
// Lo dice el propio juego: al volver de «Practicar» también se viene de mgNNN, pero son instrucciones otra vez. Mientras la escena se arma se usa el orden.
// → true = instrucciones, false = resultados, null = aún no se sabe. [Leído y visto en memoria] inst@0x802f8a44: S = ptr(BSS+8), u8(S+0x1c4) = 1 si se entró
// con la bandera 0x100 (del tablero) o 0x80 (de la práctica) de 0x802f5d4c; se escribe antes de crear la tarea ptr(S+0x1bc).
function enInstrucciones(leer) {
  let p = ESCENA;
  for (const d of [0, 0x10, 8]) { p = leer(p, 4) >>> 0; if (!enMemoria(p)) return null; p += d; }
  const S = leer(p, 4) >>> 0;
  return enMemoria(S) && enMemoria(leer(S + 0x1bc, 4) >>> 0) ? leer(S + 0x1c4, 1) !== 0 : null;
}
export function vigilarEscena(leer) {
  let antes = null, jugado = null;
  return () => {
    const e = leerEscena(leer);
    if (!e) return [];
    const resultados = e.escena === 'inst' && !(enInstrucciones(leer) ?? e.mg !== jugado);
    if (/^mg\d{3}$/.test(e.escena)) jugado = e.mg; else if (e.escena !== 'inst') jugado = null;
    const ev = { tipo: 'escena', escena: e.escena, mg: resultados ? null : e.mg ?? null, roles: resultados ? null : e.roles ?? null };
    const clave = JSON.stringify(ev);
    if (clave === antes) return [];
    antes = clave;
    return [ev];
  };
}

// leer = (dirección, bytes) => entero big endian (M._wp_leer); devuelve una función que se llama tras cada cuadro → [avisos]
export function vigilarPartida(leer) {
  let enIntro = false, contado = false;
  const escena = vigilarEscena(leer);
  return () => {
    const eventos = escena();
    const T = tarea(leer);
    const intro = !!T && (leer(T + 0x1bc, 4) >>> 0) === 2 && (leer(T + 0x1ec, 4) >>> 0) === 0;
    if (intro && !enIntro) { eventos.push({ tipo: 'nueva' }); contado = false; }
    enIntro = intro;
    if (!contado && T) {
      const r = clasificarIsla(leer);
      if (r) { eventos.push({ tipo: 'fin', puesto: r.puesto }); contado = true; }
    }
    return eventos;
  };
}
