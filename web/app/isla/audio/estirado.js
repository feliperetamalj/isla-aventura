// El sonido de Isla Aventura y de Atletismo cuando el juego va más lento que el tiempo real (equipo lento, un cuadro suelto que se demora): se
// estira sin cambiar el tono (engine/estirar.js) en vez de cortarse a cada rato; a tiempo real pasa intacto. El ritmo sale de los cuadros que
// llegan y, como llega tarde cuando la velocidad cambia, lo corrige lo que queda en la cola del parlante: poca, se estira más; mucha, menos o se acorta.
// Entre 57 y 60 FPS el medidor dice «tiempo real», pero falta un poco de sonido y la cola se vaciaba cada pocos segundos (los cracks que oyó Felipe
// el 25-12): si queda POCA, se estira a RELLENO hasta volver a la cola objetivo. Tras un tirón en línea el juego se pone al día y
// manda de golpe el sonido atrasado: si SOBRA, se acorta hasta la cola objetivo; antes el mezclador botaba un trozo en cada tirón (isla-red 26-12).
// Cuando la imagen se va a negro viene una carga (2–4 cuadros seguidos de 25–60 ms): mientras se apaga, la música, que también se está yendo, se estira a APAGA
// hasta tener COLCHON de más en la cola, y al volver la imagen se gasta sin tocar el ritmo (GRACIA cuadros). Si el juego ya iba lento manda el más lento
// de los dos; con más de SOBRA sobre el colchón se acorta como siempre (isla-iphone 27-12).
// Una pausa de más de 250 ms (menú, pestaña oculta) no es lentitud.
//   const est = crearEstirado(salida);   // salida = audio/salida.js
//   est.cuadro(pcms, tasa);              // una vez por cuadro que suena, con sus trozos S16 estéreo
//   est.colchon(true);                   // la imagen empieza a apagarse (evento «fundido»); false cuando vuelve
//   est.reiniciar();                     // tras una pausa del juego
import { crearEstirador, medidorRitmo } from '../../engine/estirar.js';

const PAUSA_MS = 250, POCA = 0.6, RELLENO = 0.9, SOBRA = 0.04, ACORTA = 1.5, COLCHON = 0.09, APAGA = 0.7, GRACIA = 15, MAX_COLCHON = 120;   // SOBRA (s) sobre la cola objetivo: con 0,02 se acorta sonido sano que llega en ráfagas

export function crearEstirado(salida, { ahora = () => performance.now() } = {}) {
  const ritmo = medidorRitmo(ahora), estiradores = new Map(), envios = [];   // envios: [ms, s de sonido] desde el último que confirmó el parlante
  let antes = -Infinity, rellena = false, sobra = false, enviados = 0, colchon = 0, gracia = 0;   // colchon, gracia: cuadros que les quedan
  const reiniciar = () => { ritmo.reiniciar(); for (const x of estiradores.values()) x.reiniciar(); };
  return {
    reiniciar,
    colchon(pide) { if (pide && !colchon) rellena = true; else if (!pide && colchon) gracia = GRACIA; colchon = pide ? MAX_COLCHON : 0; },
    cuadro(pcms, tasa) {
      const t = ahora(), e = salida.estado;
      if (t - antes > PAUSA_MS) ritmo.reiniciar();   // lo que guardaba el estirador sale antes de lo nuevo: botarlo era un salto en la onda
      let r = ritmo.cuadro();
      if (e?.cola >= 0) {
        // lo que queda en la cola del parlante justo antes de este envío, contra la cola objetivo del mezclador (s). Su aviso puede tardar varios
        // cuadros (WebKit): se le suma lo enviado después y se le resta lo que ya sonó
        envios.splice(0, envios.length - 1 - (enviados - (e.recibidos ?? enviados)));
        const objetivo = (e.objetivo ?? 60) / 1000, viaja = envios.slice(1).reduce((n, x) => n + x[1], 0);
        const queda = e.cola / tasa + viaja - (e.sonando && envios.length ? (t - envios[0][0]) / 1000 : 0), q = queda / objetivo;
        const lleno = (queda - objetivo) / COLCHON, guarda = (colchon || gracia) && lleno >= 0 && lleno <= 1 + SOBRA / COLCHON;   // guarda: lo que hay de más es el colchón
        if (q < POCA || (colchon && lleno < POCA)) rellena = true; else if (colchon ? lleno >= 1 : q >= 1) rellena = false;
        if (!guarda && queda > objetivo + SOBRA) sobra = true; else if (guarda || q <= 1) sobra = false;
        const lento = r < 1;
        if (sobra) r = Math.min(ACORTA, Math.max(1.05, q));
        else if (lento) r = Math.min(1, r * Math.min(1.5, Math.max(0.3, q)));
        if (!sobra && rellena && e.sonando) { if (colchon) r = Math.min(r, APAGA); else if (!lento) r = RELLENO; }
      }
      antes = t; if (colchon && !--colchon) gracia = GRACIA; else if (!colchon && gracia) gracia--;
      let est = estiradores.get(tasa);
      if (!est) estiradores.set(tasa, (est = crearEstirador({ tasa })));
      for (const pcm of pcms) { const s = est.paso(pcm, r); if (s.length) { salida.alimentar(s, s.length >> 1, tasa); envios.push([t, (s.length >> 1) / tasa]); enviados++; if (envios.length > 99) envios.shift(); } }
    },
  };
}
