// Isla Aventura en línea: todas las pantallas de una sala corren el mismo motor o se desvían (docs/isla/EN-LINEA.md § El mismo motor).
// La marca es la carpeta del motor, las reglas de la red y el ETag del archivo instalado (tamaño y fecha), sin lo que agrega la compresión: cambia sola al instalar otro.
// La página pregunta siempre por el instalado (no-cache), así que es el que va a cargar.
import { baseEnLinea } from '../shell/motor.js';

// subir al cambiar qué entrada se aplica en cada cuadro (rollback.js, red.js): con el mismo motor pero otras reglas también se desvían
const REGLAS = 'r2';

// Sin respuesta insiste dos veces; si no hay caso queda sin «:»: no se sabe cuál es.
export async function motorEnLinea(base = baseEnLinea(), espera = 1000) {
  let etag = null;
  for (let i = 0; i < 3; i++) {
    const r = await fetch(`${base}wiiparty.wasm`, { method: 'HEAD', credentials: 'same-origin', signal: AbortSignal.timeout(5000) }).catch(() => null);
    if (r && r.status < 500) { etag = r.ok ? r.headers.get('etag') : null; break; }
    if (i < 2) await new Promise((ok) => setTimeout(ok, espera));
  }
  return [`${base.split('/').at(-2)}.${REGLAS}`, ...(etag?.match(/[0-9a-f]+-[0-9a-f]+/) ?? [])].join(':');
}
