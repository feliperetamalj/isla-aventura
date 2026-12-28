// Isla Aventura · los 4 asientos de la partida local (sin DOM; la prueba es asientos.test.js). La preparación (preparar.js) los arma
// con lo que hay conectado en cada puesto del shell y se los entrega a la pantalla del juego, que se los pasa a la VM:
//   { asientos: [{ humano, control, mii, nombre, slot } × 4] }
//   humano   true = una persona con su control · false = la CPU del propio juego (su nivel se elige en el menú del juego)
//   control  'celular' | 'wiimote' | 'gamepad' | 'teclado' | 'tactil' | null (CPU). El Nunchuk no se usa: un Wii Remote con Nunchuk
//            (o Joy-Con L+R) cuenta como 'wiimote'.
//   mii      Mii de la persona (cuenta del sitio, cuenta de otro jugador o Mii invitado) en el JSON del sitio; null = el Mii invitado del juego
//   slot     puesto del shell del control (el del Wii Remote que llega por `rm`): tras «Cambiar de puesto» no es el n.º de asiento
export const ASIENTOS = 4;

/**
 * sillas[i] = puesto del shell del asiento i+1 (puestos.js normalizarAsientos) · enPuesto(slot) → control detectado o null
 * teclado = asiento (1…4) que activó «Jugar con teclado y mouse» · tactil = J1 en una pantalla de dedo · en minijuegos sigue al Mii del puesto 1 al intercambiar
 * persona(slot) → { nombre, mii, tipo, username } de la persona sentada en ese puesto
 */
export function armarAsientos({ sillas, enPuesto, teclado = null, tactil = false, persona, minijuego = false, cantidad = ASIENTOS }) {
  return Array.from({ length: ASIENTOS }, (_, i) => {
    const slot = sillas[i];
    const cpu = { humano: false, control: null, mii: null, nombre: null, slot };
    if (i >= cantidad) return cpu;
    const d = enPuesto(slot);
    const control = d ? (d === 'nunchuk' ? 'wiimote' : d) : teclado === i + 1 ? 'teclado' : tactil && (minijuego ? slot === 1 : i === 0) ? 'tactil' : null;
    if (!control) return cpu;
    const p = persona(slot) ?? {};
    return { humano: true, control, mii: p.mii ?? null, nombre: p.nombre ?? `Jugador ${i + 1}`, slot, tipo: p.tipo ?? 'invitado', username: p.username ?? null, ...(p.id ? { id: p.id } : {}) };
  });
}

/** El tablero necesita un control. En Minijuegos cada persona elegida necesita el suyo. */
export function validarAsientos(asientos, cantidad) {
  if (cantidad) {
    const falta = asientos.findIndex((a, i) => i < cantidad && !a.humano);
    return falta < 0 ? null : `Falta conectar el control del jugador ${falta + 1}.`;
  }
  return asientos.some((a) => a.humano) ? null : 'Conecta un control o elige «Jugar con teclado y mouse» en un asiento.';
}

/** Las cuatro frases de la partida: «2 personas y 2 CPU del juego». */
export function resumenAsientos(asientos) {
  const n = asientos.filter((a) => a.humano).length, cpu = asientos.length - n;
  return `${n} ${n === 1 ? 'persona' : 'personas'}${cpu ? ` y ${cpu} CPU del juego` : ''}`;
}

/**
 * Orden de los jugadores DENTRO del juego: el juego cuenta los mandos desde el canal 1 sin huecos (menu.rel cuenta consecutivos hasta el primer
 * ausente), así que las personas ocupan los primeros canales, en el orden de los asientos, y las CPU los últimos.
 * → [índice de asiento en cada canal 0…3]; canal c ← asiento orden[c]. Con 1 persona en J3: [2, 0, 1, 3].
 */
export function ordenDeJuego(asientos) {
  const idx = asientos.map((_, i) => i);
  return [...idx.filter((i) => asientos[i].humano), ...idx.filter((i) => !asientos[i].humano)];
}

/** Los roles del minijuego vienen por canal del juego (recomp/escena.js); los controles van por asiento. Un valor suelto o null vale para todos. */
export const rolesPorAsiento = (roles, orden) => (Array.isArray(roles) ? orden.map((_, asiento) => roles[orden.indexOf(asiento)]) : roles);

/** El juego ocupa los dos primeros canales en un duelo y el primero en solitario en 1 contra 3.
 * Los que miran conservan su control en la preparación. La partida solo recibe los controles de quienes juegan. */
export function repartoLocal(asientos, tipo) {
  const activos = ordenDeJuego(asientos).slice(0, tipo === '1c1' ? 2 : ASIENTOS);
  const partida = asientos.map((a, i) => activos.includes(i) ? a : { humano: false, control: null, mii: null, nombre: null, slot: a.slot });
  return { activos, partida };
}
