// Isla Aventura en línea en la pantalla del juego (docs/isla/EN-LINEA.md): envuelve el motor de shell/motor.js con la misma interfaz
// (entrada, cuadro, huella, cerrar) para que play.js no cambie. entrada() solo guarda la muestra del asiento propio; cuadro() avanza la red
// (simula hasta la hora del servidor con rollback). Dos casos:
//   · motor simulado (isla.sim + isla.dibujar, shell/simulada.js): la red corre aquí sobre isla.sim y se dibuja una vez por cuadro;
//   · wasm (isla.red(tipo, datos), recomp/isla.js): la red corre DENTRO del trabajador (net/trabajadorRed.js) y aquí solo se reenvían los
//     il.* del WebSocket, la muestra propia y lo que la red quiere mandar al servidor.
//   const isla = await islaEnLinea({ isla: motor, ws: app.ws, start, yo, reanudar, alEvento })
import { crearRedIsla } from './red.js';
import { NEUTRO, ACEL_MAX } from './rollback.js';
import { TAMANO } from '../input/muestra.js';

const QUIETO = Uint8Array.from(NEUTRO.match(/../g), (x) => parseInt(x, 16));
// acel (opcional): Int16Array de muestras (x, y, z) del cuadro, de la más vieja a la más nueva; en la red van detrás de los 15 bytes
function conAcel(muestra, acel) {
  const n = Math.min(ACEL_MAX, Math.floor((acel?.length ?? 0) / 3));
  if (!n) return muestra;
  const b = new Uint8Array(TAMANO + 6 * n), v = new DataView(b.buffer);
  b.set(muestra.subarray(0, TAMANO));
  for (let i = 0; i < 3 * n; i++) v.setInt16(TAMANO + 2 * i, acel[acel.length - 3 * n + i], true);
  return b;
}
// lo que la red escucha del WebSocket (red.js)
const TIPOS = ['il.in', 'il.mov', 'il.cf', 'il.desvio', 'il.sube', 'il.snap', 'il.solo', 'il.pausa', 'il.sigue', 'il.espera', 'il.vuelve', 'il.sale', 'il.fin', '_open', '_close'];

// cerrar() no avisa a la sala: el il.leave lo manda la pantalla (shell/play.js, irse), que también sale sin haber llegado aquí. Salir de la
// pantalla es irse de la partida: la CPU del juego toma el asiento (una recarga no pasa por ahí: hay 60 s para volver)
export async function islaEnLinea({ isla, ws, start, yo, reanudar = false, alEvento = () => {}, transporte, ahora = () => performance.timeOrigin + performance.now() }) {
  let propio = QUIETO;
  const base = {
    ...isla,
    entrada(asiento, muestra, acel) { if (asiento === yo && muestra) propio = conAcel(muestra, acel); },
  };
  if (isla.red) {
    // la página manda lo de la red al trabajador en orden; cada respuesta trae lo que hay que mandar al servidor y los avisos
    const atender = (r) => {
      for (const m of r.salida ?? []) ws.send(m);
      for (const e of r.eventos ?? []) alEvento(e.tipo === 'fin' ? { tipo: 'fin', enLinea: e.m } : e.tipo === 'escena' || e.tipo === 'arranque' ? e : { tipo: 'red', aviso: e });
      return r;
    };
    const llamar = (tipo, datos) => isla.red(tipo, datos).then(atender);
    await llamar('lista');
    await llamar('iniciar', { start, yo, reanudar, base: (ws.now?.() ?? Date.now()) - ahora(), estado: ws.state });
    const offs = TIPOS.map((t) => ws.on(t, (m) => { if (t[0] === '_' || m.partida === start.partida) llamar('ws', { t, m, estado: ws.state }); }));
    return {
      ...base,
      async cuadro() { await llamar('paso', { muestra: propio }); return true; },
      pausa: (quiere = true) => llamar('pausa', { quiere }),
      cerrar() { offs.forEach((off) => off()); isla.cerrar(); },
    };
  }
  if (!isla.sim) throw new Error('Este motor todavía no juega en línea');
  const red = crearRedIsla({ ws, start, yo, sim: isla.sim, entrada: () => propio, reanudar, ...(transporte ? { transporte } : {}) });
  red.on('aviso', (a) => alEvento({ tipo: 'red', aviso: a }));
  red.on('fin', (m) => alEvento({ tipo: 'fin', enLinea: m }));
  return {
    ...base,
    red,
    cuadro() { red.paso(); isla.dibujar?.(); return true; },
    huella: () => isla.sim.huella(),
    pausa: (quiere = true) => red.pausa(quiere),
    cerrar() { red.cerrar(); isla.cerrar(); },
  };
}
