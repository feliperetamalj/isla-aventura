// Isla Aventura en línea, lado pantalla (docs/isla/EN-LINEA.md): une el rollback (net/rollback.js) con el WebSocket (il.* de server/isla/salas.js)
// y las instantáneas por HTTP (/api/isla/instantanea). Como tanques/net/br/red.js, pero el servidor no corre el juego: las huellas las comparan
// las pantallas entre sí (consenso en el servidor) y el estado para reparar o volver lo sube la pantalla de referencia.
//   const red = crearRedIsla({ ws, start /* il.start */, yo, sim, entrada: (f) => Uint8Array(15) /* entrada.paquete(asiento, f) */ })
//   red.paso()   // una vez por cuadro de 60 Hz: registra la entrada propia (si cambió), la manda y simula hasta la hora del servidor
//   red.on('aviso' | 'fin' | 'estado', fn); red.pausa(true|false); red.atraso(); red.salir(); red.cerrar(); red.dbg
import { crearRollbackIsla, NEUTRO } from './rollback.js';

export const RETRASO = 2;     // cuadros entre capturar la entrada propia y aplicarla
const DT = 1000 / 60;
const PASOS_MAX = 30, ATRASO_MAX = 300, QUIETO_MS = 200, SNAP_CADA_MS = 1500, VENTANA = 4;
const hex = (b) => { let s = ''; for (let i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16); return s; };

// Transporte de instantáneas por HTTP (comprimidas con gzip en la pantalla; el servidor las guarda opacas)
export const transporteHttp = (base = '') => ({
  async subir({ partida, f }, bytes) {
    const cuerpo = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    await fetch(`${base}/api/isla/instantanea?partida=${partida}&f=${f}`, { method: 'POST', body: cuerpo, headers: { 'Content-Type': 'application/octet-stream' }, credentials: 'same-origin' });
  },
  async bajar({ partida }) {
    const r = await fetch(`${base}/api/isla/instantanea?partida=${partida}`, { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok) return null;
    const f = Number(r.headers.get('X-Isla-Cuadro'));
    if (f < 0) return { f, bytes: null };
    return { f, bytes: new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) };
  },
});

const horaServidor = (ws) => ws.clock?.now?.() ?? ws.now?.() ?? Date.now();
// reanudar = la pantalla perdió la partida (recargó): no juega hasta recibir il.snap. now: hora del servidor (reloj monótono anclado una vez)
export function crearRedIsla({ ws, start, yo = 0, sim, entrada, reanudar = false, transporte = transporteHttp(),
  now = ((b) => () => performance.now() + b)(horaServidor(ws) - performance.now()) }) {
  const partidaId = start.partida, n = start.humanos;
  const rb = crearRollbackIsla({ sim, humanos: n, cadaHash: start.cada ?? 30 });
  const inicial = sim.exportar();   // el comienzo (il.snap con f = −1: nadie tiene un estado más nuevo)
  const dbg = { yo, n, desvios: 0, snaps: 0, movidos: 0, enviados: 0, subidas: 0, huellas: 0, ajuste: 0, pausas: 0, cargas: 0, stats: rb.stats, fin: null };
  const handlers = new Map();
  const emit = (t, m) => (handlers.get(t) ?? []).forEach((fn) => { try { fn(m); } catch (e) { console.error(e); } });
  let esperando = reanudar, cargando = null, cerrada = false, soyCpu = false, ultimo = null, ultimoF = -1, perdidos = -1, ultimoPaso = 0, snapAt = -Infinity;
  let alDia = true, pausa = null, faltaDicha = false, ultimoFinal = -1, finF = null, finDicho = false, startsAt = start.startsAt;
  const cola = [], porComparar = [], pendientes = [], enEspera = [];
  const send = (m) => { if (ws.state === 'open') ws.send(m); };
  const pedirSnap = () => { const t = now(); if (t - snapAt < SNAP_CADA_MS) return; snapAt = t; send({ t: 'il.snap', partida: partidaId }); };
  // reloj: igual que tanques/net/br/red.js (cotas seguras con il.cf: f + holgura y l)
  const H = start.holgura ?? 8, altos = [], bajos = [];
  let ajuste = 0, ignorar = 0;
  const presente = () => Math.floor((now() + ajuste - startsAt) / DT);
  function calibrar(m) {
    if (ignorar > 0 || pausa) { ignorar = Math.max(0, ignorar - 1); return; }
    altos.push(presente() - (m.f + H)); if (altos.length > VENTANA) altos.shift();
    const l = m.l?.[yo];
    if (l != null) { bajos.push(l - RETRASO - H + 1); if (bajos.length > VENTANA) bajos.shift(); }
    const alto = Math.min(...altos), bajo = bajos.length ? Math.max(...bajos) : -Infinity;
    // además (no está en Tanques): si hasta la entrada más temprana llegó tarde, va atrasada al menos eso. Sin esto, con la ida larga sus
    // registros se mueven siempre y nunca puede avalar una huella (las huellas las comparan las pantallas, no el servidor)
    const tarde = l != null && l < 0 ? -l : 0;
    const d = alto < 0 ? Math.max(-alto, tarde) : tarde || (bajo > 1 ? 1 - bajo : 0);
    if (!d) return;
    ajuste += d * DT; dbg.ajuste = Math.round(ajuste / DT); (dbg.calib ??= []).push([m.f, alto, bajo, tarde, d]); if (dbg.calib.length > 10) dbg.calib.shift(); altos.length = 0; bajos.length = 0; ignorar = 2;
  }

  function avanzar(quieto = false) {
    if (esperando || cargando || cerrada) return;
    let P = presente();
    if (pausa) P = Math.min(P, pausa.f - 1);
    if (P < 0) return;
    // entrada propia: a lo más un registro por cuadro, en P + RETRASO, solo si cambió
    const fObj = P + RETRASO;
    if (yo < n && !soyCpu && ws.state === 'open' && fObj > ultimoF) {
      const h = quieto ? '00000000' + (ultimo ?? NEUTRO).slice(8) : hex(entrada(fObj));
      if (h !== ultimo) {
        const rec = [fObj, h]; rec.o = fObj;
        ultimo = h; ultimoF = fObj;
        rb.registro(yo, rec); cola.push(rec); pendientes.push(fObj);
      }
    }
    if (cola.length) { send({ t: 'il.in', partida: partidaId, d: cola.splice(0, 8) }); dbg.enviados++; }
    // muy atrás: se pide el estado, salvo si se está poniendo al día con el que acaba de llegar (no hay uno más nuevo)
    if (alDia && P - rb.cuadro > ATRASO_MAX) { pedirSnap(); return; }
    if (P - rb.cuadro <= PASOS_MAX) alDia = true;
    const r = rb.avanzar(Math.min(P + 1, rb.cuadro + PASOS_MAX));
    if (r === 'viejo') { pedirSnap(); return; }
    // carga de disco: el juego espera un archivo; todos esperan (il.falta) hasta que esté (il.listo)
    if (r === 'falta' && !faltaDicha) { faltaDicha = true; dbg.cargas++; send({ t: 'il.falta', partida: partidaId, f: rb.cuadro }); emit('aviso', { tipo: 'carga', archivo: sim.falta() }); }
    if (r !== 'falta' && faltaDicha) { faltaDicha = false; send({ t: 'il.listo', partida: partidaId }); }
    // huellas de los cuadros ya cerrados por el servidor (si todo lo propio hasta ahí ya tenía su cuadro final)
    for (let i = 0; i < porComparar.length;) {
      const f = porComparar[i];
      if (f >= rb.cuadro) { i++; continue; }
      porComparar.splice(i, 1);
      const h = rb.huella(f);
      if (pendientes.some((x) => x <= f) || h === undefined) continue;
      send({ t: 'il.h', partida: partidaId, f, h }); dbg.huellas++; ultimoFinal = f;
    }
    // final: se informa cuando el cuadro en que el juego terminó ya está confirmado
    const res = sim.fin?.();
    if (!res) finF = null; else if (finF === null) finF = rb.cuadro - 1;
    if (res && !finDicho && finF <= ultimoFinal) { finDicho = true; send({ t: 'il.fin', partida: partidaId, f: finF, r: res }); }
  }
  const timer = setInterval(() => { if (!cerrada && now() - ultimoPaso >= QUIETO_MS) avanzar(true); }, 100);

  // mientras baja una instantánea, lo que llega se guarda y se aplica después
  const enOrden = (fn) => (m) => { if (m.partida !== partidaId) return; if (cargando) enEspera.push(() => fn(m)); else fn(m); };
  async function cargar(m) {
    cargando = m;
    let foto = null;
    try { foto = await transporte.bajar({ partida: partidaId }); } catch { foto = null; }
    if (cerrada || cargando !== m) return;
    cargando = null;
    if (!foto || foto.f !== m.f) { enEspera.length = 0; snapAt = -Infinity; pedirSnap(); return; }
    rb.reiniciar(m.f, foto.bytes ?? inicial, m.regs, yo, m.a ? Math.max(m.a[yo] ?? -1, perdidos) : null);
    // la hora de comienzo y la pausa vigentes (un il.sigue pudo perderse en un corte)
    if (m.startsAt != null) { startsAt = m.startsAt; pausa = m.pausa != null ? { f: m.pausa } : null; }
    dbg.snaps++; esperando = false; alDia = false; faltaDicha = false; porComparar.length = 0; altos.length = 0; bajos.length = 0; ignorar = 2; finF = null; finDicho = false;
    ultimoFinal = m.f;
    for (const [s, r] of m.regs) if (s === yo) ultimoF = Math.max(ultimoF, r[0]);   // lo propio que el servidor ya tiene (p. ej. de antes de recargar)
    for (const fn of enEspera.splice(0)) fn();
    emit('estado', m);
  }

  const offs = [
    ws.on('il.in', enOrden((m) => { if (m.s !== yo) for (const rec of m.d) rb.registro(m.s, rec); })),
    // el siguiente registro propio va después del cuadro final de este (si no, cada uno corrido choca con el que sigue, en cascada)
    ws.on('il.mov', enOrden((m) => { if (rb.mover(yo, m.de, m.a)) dbg.movidos++; ultimoF = Math.max(ultimoF, m.a); })),
    ws.on('il.cf', enOrden((m) => {
      calibrar(m);
      const a = m.a?.[yo] ?? Infinity;
      while (pendientes.length && pendientes[0] <= a) pendientes.shift();
      porComparar.push(m.f);
      if (porComparar.length > 64) porComparar.shift();
    })),
    ws.on('il.desvio', (m) => { if (m.partida === partidaId) { dbg.desvios++; dbg.desvio = { f: m.f, cuadro: rb.cuadro }; emit('aviso', { tipo: 'desvio', f: m.f }); } }),
    ws.on('il.sube', (m) => {
      if (m.partida !== partidaId || ultimoFinal < 0 || cargando) return;
      const f = ultimoFinal, b = rb.exportar(f);
      if (b) { dbg.subidas++; transporte.subir({ partida: partidaId, f }, b).catch(() => {}); }
    }),
    ws.on('il.snap', (m) => { if (m.partida === partidaId) cargar(m); }),
    ws.on('il.pausa', enOrden((m) => {
      if (m.f == null) { emit('aviso', { tipo: 'voto', votos: m.votos, quiere: m.quiere }); return; }
      pausa = { f: m.f, motivo: m.motivo }; dbg.pausas++;
      emit('aviso', { tipo: m.motivo === 'pausa' ? 'pausa' : 'espera-carga', f: m.f });
    })),
    ws.on('il.sigue', enOrden((m) => { pausa = null; startsAt = m.startsAt; altos.length = 0; bajos.length = 0; ignorar = 2; emit('aviso', { tipo: 'sigue' }); })),
    ws.on('_close', () => { perdidos = ultimoF; pendientes.length = 0; ultimo = null; faltaDicha = false; if (!cerrada) emit('aviso', { tipo: 'corte' }); }),
    ws.on('_open', () => { if (!cerrada) { snapAt = -Infinity; pedirSnap(); } }),
    ws.on('il.espera', (m) => { if (m.partida === partidaId) emit('aviso', { tipo: 'espera', s: m.s }); }),
    ws.on('il.vuelve', (m) => { if (m.partida === partidaId) emit('aviso', { tipo: 'vuelve', s: m.s }); }),
    ws.on('il.sale', (m) => { if (m.partida === partidaId) { if (m.s === yo) soyCpu = true; emit('aviso', { tipo: 'sale', s: m.s }); } }),
    ws.on('il.fin', (m) => { if (m.partida === partidaId) { dbg.fin = m; emit('fin', m); } }),
  ];
  if (reanudar) pedirSnap();

  return {
    yo, n, dbg, rb, sim,
    on(t, fn) { if (!handlers.has(t)) handlers.set(t, []); handlers.get(t).push(fn); },
    paso() { ultimoPaso = now(); avanzar(); },
    get enPausa() { return pausa; },
    // pausa entre turnos (el anfitrión decide solo; los demás votan). La pantalla decide si el juego está entre turnos
    pausa(quiere = true) { send({ t: 'il.pausa', partida: partidaId, pausa: quiere }); },
    atraso: () => Math.max(0, presente() + 1 - rb.cuadro),
    salir() { if (!cerrada) send({ t: 'il.leave' }); this.cerrar(); },
    cerrar() { cerrada = true; clearInterval(timer); offs.forEach((f) => f?.()); },
  };
}
