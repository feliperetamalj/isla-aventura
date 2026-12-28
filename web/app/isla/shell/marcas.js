// Solo se guardan números. La cara y el nombre se leen de los Mii sentados en esta pantalla.
const clave = (cuenta, mg, jugador) => {
  const id = jugador.username ? 'u:' + jugador.username : jugador.id ? 'm:' + jugador.id : null;
  return cuenta && id ? 'wsr.isla.marca.' + JSON.stringify([cuenta, mg, id]) : null;
};

export function marcaDe(cuenta, mg, jugador) {
  const k = clave(cuenta, mg, jugador);
  if (!k) return null;
  try {
    const m = JSON.parse(localStorage.getItem(k));
    return m && Number.isInteger(m.partidas) && m.partidas > 0 && Number.isInteger(m.victorias) && m.victorias >= 0 &&
      m.victorias <= m.partidas && [1, 2, 3, 4].includes(m.mejor) ? m : null;
  } catch { return null; }
}

// Los puestos vienen en orden de canal del juego. En un duelo los dos espectadores no tienen puesto.
export function guardarMarcas(cuenta, mg, jugadores, puestos) {
  if (!Array.isArray(puestos) || puestos.length !== 4 || !puestos.includes(1) || !puestos.every((n) => [null, 1, 2, 3, 4].includes(n))) return;
  jugadores.forEach((j, i) => {
    const puesto = puestos[i];
    if (!j.humano || !puesto) return;
    const k = clave(cuenta, mg, j);
    if (!k) return;
    const { mejor, partidas, victorias } = marcaDe(cuenta, mg, j) ?? { mejor: 4, partidas: 0, victorias: 0 };
    try {
      localStorage.setItem(k, JSON.stringify({ mejor: Math.min(mejor, puesto), partidas: partidas + 1, victorias: victorias + Number(puesto === 1) }));
    } catch { /* El navegador puede impedir el guardado local. */ }
  });
}
