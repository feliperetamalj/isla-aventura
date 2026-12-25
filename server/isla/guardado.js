// Isla Aventura · el guardado de Wii Party de cada cuenta (docs/isla/PLAN.md). El servidor guarda, por cuenta, el archivo de guardado
// que produce el juego (la NAND del recompilado) como bytes opacos: no los interpreta ni trae nada del disco. La pantalla del juego lo
// pide al empezar, se lo entrega al runtime, y lo devuelve al terminar o en cada punto de guardado del juego.
//   GET  /api/isla/guardado                      → { rev, sha256, datos: <base64> | null }   (rev 0 y datos null: cuenta sin guardado)
//   POST /api/isla/guardado { base, datos }      → { rev, sha256 }                           base = la rev que se leyó (0 si no había)
//     409 guardado_desfasado si otra pantalla guardó antes (rev ≠ base): se vuelve a leer y se decide, nunca se pisa en silencio.
//     422 guardado_invalido si `validar` (por omisión el archivo de Wii Party con su versión y su suma, desbloqueos.js) lo rechaza: queda el anterior.
// Cada guardado nuevo avisa a `alGuardar(userId, anterior|null, nuevo)` (los logros del modo comparan el guardado de antes con el de ahora).
import crypto from 'node:crypto';
import { fail, iso } from '../http.js';
import { valido } from './desbloqueos.js';

export const GUARDADO_MAX = 2 * 1024 * 1024;   // bytes del archivo (el de Wii Party es mucho menor)

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

export function crearGuardado({ db, clock = Date.now, alGuardar = () => {}, validar = valido }) {
  const leerFila = db.prepare('SELECT rev, data, sha256 FROM isla_guardado WHERE user_id = ?');
  const nuevo = db.prepare('INSERT INTO isla_guardado (user_id, rev, data, sha256, updated_at) VALUES (?, 1, ?, ?, ?) ON CONFLICT(user_id) DO NOTHING');
  const cambiar = db.prepare('UPDATE isla_guardado SET rev = rev + 1, data = ?, sha256 = ?, updated_at = ? WHERE user_id = ? AND rev = ?');

  /** { rev, data: Buffer, sha256 } o null si la cuenta no tiene guardado. */
  const leer = (userId) => { const f = leerFila.get(userId); return f ? { rev: f.rev, data: Buffer.from(f.data), sha256: f.sha256 } : null; };

  /** Guarda `data` si `base` es la rev actual (0 = no había guardado). → { rev, sha256 } */
  function escribir(userId, data, base) {
    if (!Buffer.isBuffer(data) || !data.length) fail(400, 'guardado_invalido', 'El guardado está vacío.');
    if (data.length > GUARDADO_MAX) fail(413, 'guardado_grande', 'El guardado es demasiado grande.');
    if (validar && !validar(data)) fail(422, 'guardado_invalido', 'El guardado no es válido: se conserva el anterior.');   // última revisión válida
    if (!Number.isSafeInteger(base) || base < 0) fail(400, 'guardado_invalido', 'Falta la revisión que se leyó.');
    const anterior = leer(userId), digest = sha(data), ahora = iso(clock());
    const ok = base === 0 ? !anterior && nuevo.run(userId, data, digest, ahora).changes === 1 : cambiar.run(data, digest, ahora, userId, base).changes === 1;
    if (!ok) fail(409, 'guardado_desfasado', 'Otra pantalla guardó antes. Vuelve a leer el guardado.');
    const rev = base + 1;
    alGuardar(userId, anterior?.data ?? null, data);
    return { rev, sha256: digest };
  }

  return {
    leer, escribir,
    rutas: [
      { method: 'GET', path: '/api/isla/guardado', auth: 'user',
        handler(c) { const g = leer(c.user.user_id); return g ? { rev: g.rev, sha256: g.sha256, datos: g.data.toString('base64') } : { rev: 0, sha256: null, datos: null }; } },
      { method: 'POST', path: '/api/isla/guardado', auth: 'user', bodyLimit: Math.ceil(GUARDADO_MAX * 4 / 3) + 1024,
        async handler(c) {
          const b = await c.body();
          if (typeof b?.datos !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(b.datos)) fail(400, 'guardado_invalido', 'El guardado debe ir en base64.');
          return escribir(c.user.user_id, Buffer.from(b.datos, 'base64'), b.base);
        } },
    ],
  };
}
