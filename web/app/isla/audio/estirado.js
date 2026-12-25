// Isla Aventura · el sonido cuando el juego va más lento que el tiempo real (equipo lento, el motor nuevo bajo 60 FPS): se estira sin cambiar
// el tono (engine/estirar.js) en vez de cortarse a cada rato; a tiempo real pasa intacto. Lo mismo que Atletismo (atletismo/audio/sonido.js):
// el ritmo sale de los cuadros que llegan y, como llega tarde cuando la velocidad cambia, lo corrige lo que queda en la cola del parlante.
// Una pausa de más de 250 ms (menú de pausa, pestaña oculta) no cuenta como lentitud.
//   const est = crearEstirado(salida);   // salida = audio/salida.js
//   est.cuadro(pcms, tasa);              // una vez por cuadro que suena, con sus trozos S16 estéreo
import { crearEstirador, medidorRitmo } from '../../engine/estirar.js';

const PAUSA_MS = 250, COLA_S = 0.1;   // COLA_S: lo que debería quedar en la cola del parlante justo antes de cada envío

export function crearEstirado(salida, { ahora = () => performance.now() } = {}) {
  const ritmo = medidorRitmo(ahora), estiradores = new Map();
  let antes = -Infinity;
  return {
    cuadro(pcms, tasa) {
      const t = ahora(), e = salida.estado;
      if (t - antes > PAUSA_MS) { ritmo.reiniciar(); for (const x of estiradores.values()) x.reiniciar(); }
      let r = ritmo.cuadro();
      if (r < 1 && e?.cola >= 0) r *= Math.min(1.5, Math.max(0.3, (e.cola - (e.sonando ? (t - antes) * tasa / 1000 : 0)) / (COLA_S * tasa)));
      antes = t;
      let est = estiradores.get(tasa);
      if (!est) estiradores.set(tasa, (est = crearEstirador({ tasa })));
      for (const pcm of pcms) { const s = est.paso(pcm, r); if (s.length) salida.alimentar(s, s.length >> 1, tasa); }
    },
  };
}
