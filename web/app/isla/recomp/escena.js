// SPDX-License-Identifier: GPL-3.0-or-later
// Isla Aventura (GPL-3.0) · qué escena corre y qué rol tiene cada asiento, leído de la memoria del juego entre cuadros (solo lecturas).
// Es `leerEscena` de pipeline/isla/estudio/escena.mjs (isla-re-astra, MAPA § 4 y § 6.1, probado con capturas de Dolphin y 91 casos
// sintéticos) más el canal de cada jugador, para que el rol llegue al asiento que lo juega.
//   leerEscena(leer) → null (transición sin escena confirmada) | { escena } | { escena: 'inst'|'mgNNN', mg, tipo, roles: [por canal 0–3] | null }
//   roles: 0 = juega (en 1 contra 3, el solitario), 2 = el trío de 1 contra 3, null = mira el duelo.
const enRam = (p, n) => (p >= 0x80000000 && p + n <= 0x81800000) || (p >= 0x90000000 && p + n <= 0x94000000);
const JUGADORES = 0x80231980, PASO = 0x30;   // MAPA § 5: canal del mando +0x00, grupo +0x04

function roles(tipo, grupos) {
  const cuantos = (g) => grupos.filter((x) => x === g).length;
  if ((tipo === 0 || tipo === 5) && [0, 1, 2, 3].every((g) => cuantos(g) === 1)) return grupos.map(() => 0);
  if (tipo === 2 && cuantos(0) === 1 && cuantos(1) === 3) return grupos.map((g) => (g === 0 ? 0 : 2));
  if (tipo === 3 && cuantos(0) === 1 && cuantos(1) === 1 && grupos.filter((g) => g < 0).length === 2) return grupos.map((g) => (g < 0 ? null : 0));
  return null;
}

// La escena «inst» explica el minijuego o muestra los resultados del que se acaba de jugar. Lo dice el propio juego: al volver de «Practicar» también se
// viene de mgNNN, pero son instrucciones otra vez.
// → true = instrucciones, false = resultados, null = aún no se sabe. [Leído y visto en memoria] inst@0x802f8a44: S = ptr(BSS+8), u8(S+0x1c4) = 1 si se entró
// con la bandera 0x100 (del tablero) o 0x80 (de la práctica) de 0x802f5d4c; se escribe antes de crear la tarea ptr(S+0x1bc).
export function enInstrucciones(leer) {
  let p = 0x802f5d9c;
  for (const d of [0, 0x10, 8]) { p = leer(p, 4) >>> 0; if (!enRam(p, 4)) return null; p += d; }
  const S = leer(p, 4) >>> 0;
  return enRam(S, 0x1c8) && enRam(leer(S + 0x1bc, 4) >>> 0, 4) ? leer(S + 0x1c4, 1) !== 0 : null;
}

export function leerEscena(leer) {
  const u32 = (p) => leer(p, 4) >>> 0;
  const nodo = u32(0x802f5d9c);
  if (!enRam(nodo, 16)) return null;
  const objeto = u32(nodo);
  if (!enRam(objeto, 16)) return null;
  const rel = u32(objeto + 12);
  if (!enRam(rel, 8)) return null;
  let p = u32(0x800030c8);
  for (let i = 1; p !== rel; i++) {
    if (i >= 64 || !enRam(p, 8)) return null;
    p = u32(p + 4);
  }
  const marca = leer(nodo + 4, 1), largo = marca & 128;
  const n = largo ? u32(nodo + 8) : marca;
  const inicio = largo ? u32(nodo + 12) : nodo + 5;
  if (!n || n > (largo ? 31 : 11) || !enRam(inicio, n)) return null;
  let escena = '';
  for (let i = 0; i < n; i++) escena += String.fromCharCode(leer(inicio + i, 1));
  if (!/^[a-z0-9_]+$/i.test(escena)) return null;

  const activo = /^mg(\d{3})$/.exec(escena);
  if (!activo && escena !== 'inst') return { escena };
  const mg = u32(0x80235d8c);
  if (mg < 100 || mg > 999 || (activo && +activo[1] !== mg)) return null;
  const tipo = u32(0x80235d90);
  const grupos = [0, 1, 2, 3].map((i) => u32(JUGADORES + 4 + i * PASO) | 0);
  const porJugador = roles(tipo, grupos);
  // el rol es del jugador i; el asiento es su canal (en Isla Aventura, el mismo i)
  let porCanal = null;
  if (porJugador) {
    const canales = [0, 1, 2, 3].map((i) => u32(JUGADORES + i * PASO) | 0);
    if ([0, 1, 2, 3].every((c) => canales.includes(c))) { porCanal = [null, null, null, null]; canales.forEach((c, i) => { porCanal[c] = porJugador[i]; }); }
    else porCanal = porJugador;
  }
  return { escena, mg, tipo, roles: porCanal };
}
