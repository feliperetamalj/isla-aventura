// Isla en línea DENTRO del trabajador del juego (recomp/trabajador.js): la red (net/red.js) y el rollback llaman al juego síncrono; la
// página (net/enlinea.js) solo reenvía los il.* del WebSocket y la muestra propia de cada cuadro. Cada respuesta lleva lo que la red quiere
// mandar al servidor (salida), sus avisos (eventos) y el sonido de los cuadros nuevos (pcm).
//   en el trabajador:  Object.assign(acciones, accionesRed(() => simWasm(M, { audio })))
//   mensajes: red.iniciar {start, yo, reanudar, base, estado} · red.ws {t, m, estado} · red.paso {muestra} · red.pausa {quiere} · red.salir
import { crearRedIsla } from './red.js';
import { NEUTRO } from './rollback.js';

const QUIETO = Uint8Array.from(NEUTRO.match(/../g), (x) => parseInt(x, 16));

export function accionesRed(crearSim, { transporte, ahora = () => performance.timeOrigin + performance.now() } = {}) {
  let red = null, sim = null, propio = QUIETO, estado = 'closed', base = 0, arranque = 0;
  const salida = [], eventos = [], handlers = new Map();
  // el WebSocket de la página, visto desde aquí; la hora del servidor = reloj del trabajador + la diferencia que midió la página
  const ws = {
    get state() { return estado; },
    send: (m) => salida.push(m),
    on(t, fn) { if (!handlers.has(t)) handlers.set(t, new Set()); handlers.get(t).add(fn); return () => handlers.get(t).delete(fn); },
    now: () => ahora() + base,
  };
  const respuesta = () => {
    const pcm = sim?.sonido?.() ?? [];
    const a = sim?.arranque?.() ?? 0;
    if (a !== arranque) eventos.push({ tipo: 'arranque', estado: arranque = a });
    return { salida: salida.splice(0), eventos: eventos.splice(0), pcm, tasa: sim?.tasa?.(), cuadro: red?.rb.cuadro ?? 0, transferir: pcm.map((p) => p.buffer) };
  };
  return {
    get red() { return red; },   // pruebas
    'red.iniciar'({ start, yo, reanudar = false, base: b = 0, estado: e = 'open' }) {
      base = b; estado = e;
      sim = crearSim(start);
      red = crearRedIsla({ ws, start, yo, sim, entrada: () => propio, reanudar, now: ws.now, ...(transporte ? { transporte } : {}) });
      red.on('aviso', (a) => eventos.push({ tipo: 'aviso', ...a }));
      red.on('fin', (m) => eventos.push({ tipo: 'fin', m }));
      return respuesta();
    },
    'red.ws'({ t, m, estado: e }) { if (e) estado = e; handlers.get(t)?.forEach((fn) => fn(m)); return respuesta(); },
    'red.paso'({ muestra }) { if (muestra) propio = muestra; red?.paso(); return respuesta(); },
    'red.pausa'({ quiere }) { red?.pausa(quiere); return respuesta(); },
    'red.salir'() { red?.salir(); red = null; return respuesta(); },
    'red.dbg'() { return { ...respuesta(), dbg: red && { ...red.dbg, fin: null, cuadro: red.rb.cuadro, stats: { ...red.rb.stats } } }; },   // e2e: lo que la red lleva medido
  };
}
