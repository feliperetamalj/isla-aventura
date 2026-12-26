// Isla Aventura · perfil y ranking (docs/isla/PLAN.md § 6): partidas jugadas, ganadas y el puesto final de cada una, por cuenta. Solo lo que
// el juego da: la posición final (1.º a 4.º) de cada persona. Gana quien termina 1.º. Nada se inventa: sin nivel, sin puntos.
//   · en línea: lo escribe el servidor con el resultado por consenso de las pantallas (alTerminar de server/isla/salas.js);
//   «jugadores» = cuántas personas con cuenta o sin ella jugaron; el puesto es entre los 4 (la CPU del juego ocupa los asientos libres).
//   · en local: la pantalla del juego manda el resultado de la cuenta de J1 (POST /api/isla/partida), como los otros deportes; cuenta en el
//     perfil, pero el ranking solo usa lo en línea (lo único que el servidor puede dar por bueno).
//   · modo Minijuegos: la misma fila con el número del minijuego. No suma en el perfil ni en el ranking de Isla Aventura: tiene el suyo, general
//     (todos los minijuegos juntos) y por minijuego.
//   GET  /api/isla/ranking?limit=20[&minijuegos=todos|<número>] → { top: [{ puesto, username, name, mii, partidas, victorias }], yo: {…}|null }
//   POST /api/isla/partida { id, puesto, jugadores } → { ok, nueva }
import { parseMii } from '../auth.js';
import { fail, iso } from '../http.js';

export const RECORD_EN_LINEA = 'isla_en_linea';   // terminó una partida en línea en su asiento (logro isla.en_linea): isla_partidas no separa el 4.º del abandono
const entero = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
// El número de un minijuego de Isla: la centena dice el tipo (1 = 1 contra 1, 3 = 1 contra 3, 4 = todos contra todos). La lista de los que hay
// sale del disco del juego y la tiene la página, no el servidor
export const esMinijuego = (n) => entero(n, 100, 499) && Math.floor(n / 100) !== 2;

/**
 * Resultado del juego → puesto de cada asiento (1…4), o null si no es una clasificación válida. Dos formas:
 *  · del juego (isla-red/isla-vm): `puesto[asiento]` desde 1, con empates compartidos ([2, 2, 1, 4])
 *    (null = miraba un minijuego de 1 contra 1)
 *  · del simulador: `puestos[i]` = asiento que terminó i-ésimo (sin empates)
 */
export function puestosDe(resultado, humanos = 4) {
  const q = resultado?.puesto;
  if (Array.isArray(q)) {
    if (q.length !== 4 || !q.every((n) => n === null || entero(n, 1, 4)) || !q.includes(1)) return null;
    return { de: (asiento) => q[asiento] ?? null, humanos };
  }
  const p = resultado?.puestos;
  if (!Array.isArray(p) || p.length < 1 || p.length > 4 || !p.every((s) => entero(s, 0, 3)) || new Set(p).size !== p.length) return null;
  const por = new Map(p.map((asiento, i) => [asiento, i + 1]));
  return { de: (asiento) => por.get(asiento) ?? null, humanos };
}

export function crearEstadisticasIsla({ db, clock = Date.now, rankingHide = [] }) {
  const ocultos = JSON.stringify(rankingHide.map((n) => n.toLowerCase()));
  const poner = db.prepare('INSERT OR IGNORE INTO isla_partidas (id, user_id, puesto, jugadores, modo, at, minijuego) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const terminada = db.prepare('INSERT OR IGNORE INTO records (user_id, kind, value, at) VALUES (?, ?, 1, ?)');
  const total = db.prepare(`SELECT COUNT(*) AS partidas, COALESCE(SUM(puesto = 1), 0) AS victorias, COALESCE(SUM(modo = 'enlinea'), 0) AS enLinea,
    COALESCE(SUM(puesto = 1), 0) AS v1, COALESCE(SUM(puesto = 2), 0) AS v2, COALESCE(SUM(puesto = 3), 0) AS v3, COALESCE(SUM(puesto = 4), 0) AS v4,
    MIN(puesto) AS mejor FROM isla_partidas WHERE user_id = ? AND minijuego IS NULL`);
  // cuales: qué partidas cuentan (Isla Aventura, todos los minijuegos o uno)
  const tabla = (cuales) => db.prepare(`SELECT p.user_id, p.username, p.name, p.mii, COUNT(*) AS partidas, SUM(g.puesto = 1) AS victorias,
      RANK() OVER (ORDER BY SUM(g.puesto = 1) DESC, COUNT(*) ASC) AS puesto
    FROM isla_partidas g JOIN players p ON p.user_id = g.user_id
    WHERE g.modo = 'enlinea' AND ${cuales} AND lower(p.username) NOT IN (SELECT value FROM json_each(?))
    GROUP BY g.user_id ORDER BY victorias DESC, partidas ASC, p.user_id LIMIT ?`);
  const deAventura = tabla('g.minijuego IS NULL'), deTodos = tabla('g.minijuego IS NOT NULL'), deUno = tabla('g.minijuego = ?');
  const usuario = db.prepare('SELECT user_id FROM players WHERE user_id = ?');

  /** Guarda el resultado de una persona; false si ya estaba (el mismo id y cuenta no se cuenta dos veces). */
  function registrar(userId, { id, puesto, jugadores, modo, minijuego = null }) {
    if (typeof id !== 'string' || !id || id.length > 80 || !entero(puesto, 1, 4) || !entero(jugadores, 1, 4) || !['local', 'enlinea'].includes(modo) || (minijuego !== null && !esMinijuego(minijuego))) throw new RangeError('Resultado inválido.');
    return poner.run(id, userId, puesto, jugadores, modo, iso(clock()), minijuego).changes === 1;
  }
  /** { partidas, victorias, enLinea, porPuesto: [1.º, 2.º, 3.º, 4.º], mejor } para el perfil (null si nunca jugó) */
  function resumen(userId) {
    const t = total.get(userId);
    return t.partidas ? { partidas: t.partidas, victorias: t.victorias, derrotas: t.partidas - t.victorias, enLinea: t.enLinea, porPuesto: [t.v1, t.v2, t.v3, t.v4], mejor: t.mejor } : { partidas: 0, victorias: 0 };
  }
  const filas = (n, de = null) => (de === null ? deAventura.all(ocultos, n) : de === 'todos' ? deTodos.all(ocultos, n) : deUno.all(de, ocultos, n)).map(({ user_id, username, name, mii, partidas, victorias, puesto }) => ({ userId: user_id, puesto, username, name: name ?? username, mii: parseMii(mii), partidas, victorias }));
  /** Lo que ve cada cuenta en el ranking en línea */
  const top = (limite = 20, de = null) => filas(Number.isInteger(limite) ? Math.min(50, Math.max(1, limite)) : 20, de);
  /**
   * salas.js: el resultado por consenso de una partida en línea → una fila por persona (la CPU del juego no tiene cuenta).
   * Quien se fue y dejó su asiento a la CPU (sala.cpu) cuenta la partida como jugada y perdida (último puesto): irse no puede salir gratis.
   * La clave lleva la sala: dos salas arrancan en la partida 1.
   */
  const personasDe = (asientos) => asientos.filter((a) => a?.userId != null).length;
  const enLinea = (sala, a, puesto, asientos) => registrar(a.userId, { id: `il:${sala.id ?? ''}:${sala.partida}`, puesto, jugadores: personasDe(asientos), modo: 'enlinea', minijuego: sala.mg ?? null });
  function alTerminar(sala, resultado, asientos) {
    const p = puestosDe(resultado);
    if (!p) return;
    const cpu = sala.cpu instanceof Set ? sala.cpu : new Set();
    asientos.forEach((a, k) => {
      const puesto = cpu.has(k) ? 4 : p.de(k);
      if (a?.userId == null || !puesto) return;
      enLinea(sala, a, puesto, asientos);
      if (!cpu.has(k) && !sala.mg) terminada.run(a.userId, RECORD_EN_LINEA, iso(clock()));
    });
  }
  /** salas.js, al tomar la CPU el asiento k: la derrota queda escrita en el acto (si después se van todos, no hay resultado por consenso). */
  function abandono(sala, k) {
    const a = sala.asientos?.[k];
    if (a?.userId != null) enLinea(sala, a, 4, sala.asientos);
  }

  return {
    registrar, resumen, top, alTerminar, abandono,
    rutas: [
      { method: 'GET', path: '/api/isla/ranking', auth: 'user',
        handler(c) {
          const q = c.query.get('minijuegos'), de = q === null || q === 'todos' ? q : Number(q);
          if (typeof de === 'number' && !esMinijuego(de)) fail(400, 'minijuego_invalido', 'Ese minijuego no existe.');
          const limit = Number(c.query.get('limit') ?? 20), lista = top(limit, de);
          const yo = filas(-1, de).find((f) => f.userId === c.user.user_id) ?? null;   // sin límite: el puesto propio se ve aunque pase del 50
          return { top: lista.map(({ userId, ...f }) => ({ ...f, me: userId === c.user.user_id })), yo: yo && (({ userId, ...f }) => f)(yo) };
        } },
      { method: 'POST', path: '/api/isla/partida', auth: 'user',
        async handler(c) {
          const b = await c.body();
          try { return { ok: true, nueva: registrar(c.user.user_id, { id: String(b?.id ?? ''), puesto: b?.puesto, jugadores: b?.jugadores, modo: 'local' }) }; } catch (e) { if (e instanceof RangeError) fail(400, 'resultado_invalido', e.message); throw e; }
        } },
    ],
  };
}
