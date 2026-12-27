// Isla Aventura en línea, lado pantalla (docs/isla/EN-LINEA.md): une el rollback (net/rollback.js) con el WebSocket (il.* de server/isla/salas.js)
// y las instantáneas por HTTP (/api/isla/instantanea). Como tanques/net/br/red.js, pero el servidor no corre el juego: las huellas las comparan
// las pantallas entre sí (consenso en el servidor) y el estado para reparar o volver lo sube la pantalla de referencia.
//   const red = crearRedIsla({ ws, start /* il.start */, yo, sim, entrada: (f) => Uint8Array(15) /* entrada.paquete(asiento, f) */ })
//   red.paso()   // una vez por cuadro de 60 Hz: registra la entrada propia (si cambió), la manda y simula hasta la hora del servidor
//   red.on('aviso' | 'fin' | 'estado', fn); red.pausa(true|false); red.atraso(); red.salir(); red.cerrar(); red.dbg
import { crearRollbackIsla, NEUTRO, quieto as quietoDe, cuantizar } from './rollback.js';
import { comprimir, comprimirYSubir, descomprimir } from './gzip.js';

export const RETRASO = 2;     // cuadros entre capturar la entrada propia y aplicarla (mínimo; sube con la latencia, ver `ajustarRetraso`)
export const RETRASO_MAX = { minijuego: 12, tablero: 20 };   // 200 ms en los minijuegos; en el tablero (por turnos) se puede esperar más
const LEJOS = 30;             // cuadros de atraso hasta los que se pone al día de a 3 por paso como máximo, sin dejar de dibujar
const CARO_MS = 10.5;         // con cuadros más caros no hay cómo ponerse al día: hasta AGUANTA va de a 1 (desde 12 el servidor frena la partida)
const AGUANTA = { minijuego: 14, tablero: 20 };   // más atrás, el toque propio se ve más tarde: solo en el tablero (por turnos)
const PACIENCIA_MS = 2500;    // y en el tablero, tras un tirón que la deja más atrás, este rato también de a 1: lo que tarda el servidor en frenar
const CALIENTA = 12, SOBRAN = 120;   // al destaparse el juego, si faltan más de SOBRAN cuadros para su hora: los que corre para calentar
const MARGEN = 2;             // cuadros de margen con que el registro propio más tardío debe llegar antes del frente del servidor
const DT = 1000 / 60;
const SUAVE_MS = 1000;        // en cuánto se descuenta un freno (il.sigue suave); el mismo de server/isla/salas.js
const PASOS_MAX = 30, PASO_MS = 100, ATRASO_MAX = 300, QUIETO_MS = 200, SNAP_CADA_MS = 1500, VENTANA = 4;
const REVISA_MS = 20_000, VA_MS = 500;   // cada cuánto mira si se está poniendo al día y cada cuánto le dice su atraso al servidor
const POR_COMPARAR = 4096;    // huellas por avalar: con 64, la pantalla que iba más de 32 s atrás no avalaba ninguna ni podía subir su estado
const hex = (b) => { let s = ''; for (let i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16); return s; };

// Transporte de instantáneas por HTTP (comprimidas con gzip en la pantalla; el servidor las guarda opacas)
export const transporteHttp = (base = '') => ({
  // bytes: Uint8Array, o una lista de ellos
  subir: ({ partida, f }, bytes) => comprimirYSubir([].concat(bytes), `${base}/api/isla/instantanea?partida=${partida}&f=${f}`),
  async bajar({ partida }) {
    const r = await fetch(`${base}/api/isla/instantanea?partida=${partida}`, { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok) return null;
    const f = Number(r.headers.get('X-Isla-Cuadro'));
    if (f < 0) return { f, bytes: null };
    return { f, bytes: await descomprimir(r.body) };
  },
});

const horaServidor = (ws) => ws.clock?.now?.() ?? ws.now?.() ?? Date.now();
// reanudar = la pantalla perdió la partida (recargó): no juega hasta recibir il.snap. now: hora del servidor (reloj monótono anclado una vez)
// opciones (las pruebas miden con y sin): adaptar = retardo por la latencia y adelanto mínimo; cuantizar = puntero y acelerómetro a lo
// que el juego distingue; cadaSnap = cada cuántos cuadros un punto de rollback. entrar: quien toca el juego fuera de paso() y de los mensajes
// (el temporizador, lo bajado) pasa por la fila del trabajador (recomp/fila.js)
export function crearRedIsla({ ws, start, yo = 0, sim, entrada, reanudar = false, transporte = transporteHttp(),
  now = ((b) => () => performance.now() + b)(horaServidor(ws) - performance.now()), adaptar = true, cuantiza = true, cadaSnap = 2, maxAtras = 120, entrar = (fn) => fn() }) {
  const partidaId = start.partida, n = start.humanos;
  const rb = crearRollbackIsla({ sim, humanos: n, cadaHash: start.cada ?? 30, cadaSnap, maxAtras });
  // el comienzo (il.snap con f = −1: nadie tiene un estado más nuevo), comprimido: suelto son 90 MB toda la partida
  const p0 = sim.partes && sim.guardar(), inicial = comprimir(p0 ? [...sim.partes(() => p0)] : [sim.exportar()]);
  inicial.catch(() => {});   // lo ve quien lo pide
  let R = RETRASO;
  const tardanzas = [];   // cuadros que llegó tarde (o antes, negativo) cada registro ajeno, desde el último ajuste
  const dbg = { yo, n, retraso: R, costo: {}, saltos: 0, desvios: 0, snaps: 0, movidos: 0, enviados: 0, subidas: 0, huellas: 0, ajuste: 0, pausas: 0, cargas: 0, stats: rb.stats, fin: null };
  const handlers = new Map();
  const emit = (t, m) => (handlers.get(t) ?? []).forEach((fn) => { try { fn(m); } catch (e) { console.error(e); } });
  let esperando = reanudar, cargando = null, cerrada = false, soyCpu = false, ultimo = null, ultimoF = -1, perdidos = -1, ultimoPaso = 0, snapAt = -Infinity, vaAt = -Infinity;
  let revisa = null, soloAtraso = false;   // {t, atraso} mientras no está al día; soloAtraso = pidió el estado nada más que por ir atrás
  let tope = PASOS_MAX;   // cuadros por paso: los que caben en PASO_MS en esta pantalla (se dibuja uno por paso)
  let alDia = true, pausa = null, faltaDicha = false, ultimoFinal = -1, finDicho = false, startsAt = start.startsAt;
  const cola = [], porComparar = [], pendientes = [], enEspera = [];
  const send = (m) => { if (ws.state === 'open') ws.send(m); };
  const pedirSnap = (atraso = 0) => { const t = now(); if (dbg.fin || t - snapAt < SNAP_CADA_MS) return; snapAt = t; soloAtraso = !!atraso; send({ t: 'il.snap', partida: partidaId, ...(atraso ? { atraso, c: rb.cuadro } : {}) }); };
  // reloj: igual que tanques/net/br/red.js (cotas seguras con il.cf: f + holgura y l)
  const H = start.holgura ?? 8, altos = [], bajos = [], minimos = [];
  let ajuste = 0, ignorar = 0;
  // freno: el servidor corrió la hora para esperar a una más lenta (il.sigue suave, ms); los dos lo descuentan de a poco, desde la misma hora (la del servidor)
  let freno = { ms: 0, t: 0 };
  const frenado = () => freno.ms * Math.max(0, 1 - Math.max(0, now() + ajuste - freno.t) / SUAVE_MS);
  const presente = () => Math.floor((now() + ajuste - startsAt + frenado()) / DT);
  function calibrar(m) {
    if (ignorar > 0 || pausa) { ignorar = Math.max(0, ignorar - 1); return; }
    // adaptar: lo único que importa es que lo propio llegue antes del frente; cada cuadro de adelanto de más es un cuadro rehecho por cada
    // registro ajeno, así que la pantalla va lo más atrás que puede (el registro más tardío llega MARGEN cuadros antes del frente)
    altos.push(presente() - (m.f + (adaptar ? 1 - R : H))); if (altos.length > VENTANA) altos.shift();
    const l = m.l?.[yo], mi = m.m?.[yo];
    if (l != null) { bajos.push(l - R - H + 1); if (bajos.length > VENTANA) bajos.shift(); }
    if (mi != null) minimos.push(mi); else minimos.length = 0;
    if (minimos.length > VENTANA) minimos.shift();
    const alto = Math.min(...altos), bajo = bajos.length ? Math.max(...bajos) : -Infinity, minimo = Math.min(...minimos);
    // además (no está en Tanques): si hasta la entrada más temprana llegó tarde, va atrasada al menos eso. Sin esto, con la ida larga sus
    // registros se mueven siempre y nunca puede avalar una huella (las huellas las comparan las pantallas, no el servidor)
    const tarde = Math.max(l != null && l < 0 ? -l : 0, adaptar && mi != null && mi < 0 ? -mi : 0);
    const sobra = adaptar && minimos.length === VENTANA && minimo > MARGEN + 1 ? MARGEN - minimo : 0;
    const d = alto < 0 ? Math.max(-alto, tarde) : tarde || sobra || (bajo > 1 ? 1 - bajo : 0);
    if (!d) return;
    // con freno la holgura dura más y parece que sobra adelanto: si lo recorta, al volver a la velocidad normal sus registros llegan tarde
    if (d < 0 && frenado()) { altos.length = 0; bajos.length = 0; minimos.length = 0; return; }
    ajuste += d * DT; dbg.ajuste = Math.round(ajuste / DT); (dbg.calib ??= []).push([m.f, alto, bajo, tarde, d]); if (dbg.calib.length > 10) dbg.calib.shift(); altos.length = 0; bajos.length = 0; minimos.length = 0; ignorar = 2;
  }
  // retardo de entrada: sube si los registros ajenos llegan tarde (p75) y baja si llegan antes; al subir R, el registro más tardío llega
  // antes y la calibración atrasa la pantalla. Lo que se rehace le quita cuadros a la pantalla (EN-LINEA § Costo): casi nada
  let modo = null, msCuadro = 0;   // lo que cuesta un cuadro del juego en esta pantalla (media de ~30 pasos)
  let media = rb.quietos ? 1 : 30;   // los de la carga no cuentan (son baratos: tardaba 1,5 s en saberse cara) y el primero que sigue vale entero
  function ajustarRetraso() {
    modo = sim.tablero?.() ? 'tablero' : 'minijuego';
    if (tardanzas.length >= 20) {
      const o = tardanzas.sort((a, b) => a - b), p75 = o[Math.floor(o.length * 0.75)];
      if (p75 > 0) R += p75; else if (p75 < -1) R -= 1;
      tardanzas.length = 0;
    }
    R = Math.max(RETRASO, Math.min(RETRASO_MAX[modo], R));
    // la pantalla se corre con el retardo: el registro propio sigue cayendo en el mismo cuadro del servidor (no se mueve) y los ajenos
    // llegan antes en la misma medida
    if (R !== dbg.retraso) { ajuste -= (R - dbg.retraso) * DT; dbg.retraso = R; }
  }

  let frio = rb.quietos > 0;
  let lejosAt = Infinity;   // desde cuándo va más atrás de lo que aguanta
  function avanzar(quieto = false) {
    if (esperando || cargando || cerrada) return;
    let P = presente();
    if (pausa) P = Math.min(P, pausa.f - 1);
    const tapado = rb.cuadro < rb.quietos;   // la carga del juego: no espera la hora de la partida (rollback.js)
    if (P < 0 && !tapado) return;
    // entrada propia: a lo más un registro por cuadro, en P + R, solo si cambió. También durante la carga, aunque ahí no cuente: así el retardo ya
    // está ajustado al destaparse (si no, lo ajeno llega tarde a los primeros cuadros, los más caros, y hay que rehacerlos)
    const fObj = P + R;
    if (yo < n && !soyCpu && ws.state === 'open' && fObj > ultimoF && P >= 0) {
      const h = quieto ? quietoDe(ultimo ?? NEUTRO) : hex(cuantiza ? cuantizar(entrada(fObj).slice()) : entrada(fObj));
      if (h !== ultimo) {
        const rec = [fObj, h]; rec.o = fObj;
        ultimo = h; ultimoF = fObj;
        rb.registro(yo, rec); cola.push(rec); pendientes.push(fObj);
      }
    }
    if (cola.length) { send({ t: 'il.in', partida: partidaId, d: cola.splice(0, 8) }); dbg.enviados++; }
    if (frio && !tapado) { frio = false; if (rb.quietos - P > SOBRAN) rb.calentar(CALIENTA); }
    // muy atrás: se pide el estado, salvo si se está poniendo al día con el que acaba de llegar o de subir (no hay uno más nuevo)
    const atraso = P - rb.cuadro;
    if (alDia && !tapado && atraso > ATRASO_MAX) { pedirSnap(atraso); return; }
    // no alcanza los 60 por segundo: si en REVISA_MS no bajó el atraso a la mitad, pide uno nuevo (antes quedaba atrás sin límite)
    if (alDia) revisa = null; else if (!revisa) revisa = { t: now(), atraso };
    else if (now() - revisa.t > REVISA_MS) { const mejora = atraso <= Math.max(ATRASO_MAX, revisa.atraso / 2); revisa = { t: now(), atraso }; if (!mejora) pedirSnap(atraso); }
    if (ws.state === 'open' && now() - vaAt >= VA_MS) { vaAt = now(); send({ t: 'il.va', partida: partidaId, atraso: pausa ? 0 : Math.max(0, atraso), c: Math.max(0, Math.min(rb.cuadro, P)) }); }
    const antes = [rb.cuadro, rb.stats.cuadrosRehechos];
    // ritmo: Safari redondea el reloj a 1 ms y el cuadro presente avanza 0 o 2 a destiempo (isla-opus56 23-12). Con un cuadro de holgura
    // la pantalla muestra exactamente uno nuevo por paso mientras vaya de 1 a 3 cuadros atrás; más atrás, de a 3 como máximo: hacerlos todos en un paso
    // y mostrar el último alarga el paso, que la deja atrás otra vez (mg441 en WebKit: 49 cuadros por segundo hechos y 7 mostrados)
    const debe = P + 1 - rb.cuadro, caro = msCuadro > CARO_MS, limite = caro ? AGUANTA[modo ?? 'tablero'] : 3;
    lejosAt = debe > limite ? Math.min(lejosAt, now()) : Infinity;
    const deAUno = debe <= limite || (caro && alDia && modo !== 'minijuego' && now() - lejosAt < PACIENCIA_MS);
    const hasta = Math.min(rb.cuadro + (tapado ? tope : debe <= 0 ? 0 : deAUno ? 1 : debe > LEJOS ? debe - 2 : Math.min(3, debe - 2)), rb.cuadro + tope);
    if (hasta - rb.cuadro > 1 && !tapado) dbg.saltos++;
    const t0 = now();
    const r = rb.avanzar(hasta);
    if ((pausa ? P : presente()) - rb.cuadro <= PASOS_MAX) alDia = true;   // con la hora de después: rehacer lo exportado puede tardar segundos
    const hechos = rb.cuadro - antes[0] + rb.stats.cuadrosRehechos - antes[1], ms = now() - t0;
    if (hechos > 0 && !tapado) { msCuadro += (ms / hechos - msCuadro) / media; media = 30; }
    if (hechos > 0) tope = ms > 0 ? Math.max(2, Math.min(PASOS_MAX, Math.floor((PASO_MS * hechos) / ms))) : PASOS_MAX;
    // costo por modo: [cuadros nuevos, cuadros rehechos] (docs/isla/EN-LINEA.md § Costo)
    const c = (dbg.costo[modo ?? 'tablero'] ??= [0, 0]); c[0] += rb.cuadro - antes[0]; c[1] += rb.stats.cuadrosRehechos - antes[1];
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
      send({ t: 'il.h', partida: partidaId, f, h }); dbg.huellas++; if (f + 1 >= rb.quietos) ultimoFinal = f;
      // final: el resultado guardado con esta huella avalada (el de un cuadro predicho podía cambiar con un rollback; isla-re-astra 23-12)
      const res = rb.fin(f);
      if (res && !finDicho) { finDicho = true; send({ t: 'il.fin', partida: partidaId, f, r: res }); }
    }
    if (debeSubir) subirUltimo();
  }
  // il.sube: el último cuadro avalado; durante la carga todavía no hay (y el de un cuadro tapado no sirve): queda debiendo
  let debeSubir = false;
  function subirUltimo() {
    if (cargando || armando) return;
    if (ultimoFinal < 0) { debeSubir = true; return; }
    debeSubir = false;
    const f = ultimoFinal, it = rb.partes(f);
    if (it) { alDia = false; dbg.subidas++; armando = { f, it, partes: [], copias: sim.conCopias?.([]) }; return; }   // las copias de la pantalla, ahora: después cambian
    const b = rb.exportar(f);   // motor anterior a v5.14
    // exportar y rehacer hasta el presente puede atrasarla más de ATRASO_MAX: ya tiene el estado, se pone al día sola. Si pide otro, para a
    // la que lo sube, que se atrasa y pide a su vez (juego real, 24-12: dos pantallas pasándoselo)
    if (!b) return;
    alDia = false; dbg.subidas++;
    subir(f, Promise.resolve(sim.conCopias ? sim.conCopias(b) : b));
  }
  // el estado que pidió il.sube: una parte por paso, para no detener el juego
  let armando = null;
  function armar() {
    if (!armando) return;
    const { f, partes, it, copias } = armando, { value, done } = it.next();
    if (!done) { partes.push(value); return; }
    armando = null;
    if (value) subir(f, Promise.resolve(copias).then((c = []) => [...partes, ...c.slice(1)]));
  }
  function subir(f, cuerpo) {
    const t0 = now();
    cuerpo.then((x) => transporte.subir({ partida: partidaId, f }, x)).then((n) => { dbg.subida = { KB: n >> 10, ms: Math.round(now() - t0) }; }).catch(() => {});
  }
  const timer = setInterval(() => entrar(() => { if (!cerrada && now() - ultimoPaso >= QUIETO_MS) { avanzar(true); armar(); } }), 100);

  // mientras baja una instantánea, lo que llega se guarda y se aplica después
  const enOrden = (fn) => (m) => { if (m.partida !== partidaId) return; if (cargando) enEspera.push(() => fn(m)); else fn(m); };
  async function cargar(m) {
    // pidió por ir atrás y lo que hay es más viejo que lo suyo (las demás también van atrás): sigue con lo que tiene
    if (soloAtraso && !esperando && m.f < rb.cuadro) { soloAtraso = false; alDia = false; return; }
    cargando = m;
    let foto = null;
    try {
      foto = await transporte.bajar({ partida: partidaId });
      if (foto && !foto.bytes) foto.bytes = await descomprimir(new Response(await inicial).body);
    } catch { foto = null; }
    entrar(() => aplicar(m, foto));
  }
  function aplicar(m, foto) {
    if (cerrada || cargando !== m) return;
    cargando = null;
    if (!foto || foto.f !== m.f) { enEspera.length = 0; snapAt = -Infinity; pedirSnap(); return; }
    rb.reiniciar(m.f, foto.bytes, m.regs, yo, m.a ? Math.max(m.a[yo] ?? -1, perdidos) : null);
    // la hora de comienzo y la pausa vigentes (un il.sigue pudo perderse en un corte)
    if (m.startsAt != null) { startsAt = m.startsAt; pausa = m.pausa != null ? { f: m.pausa } : null; }
    dbg.snaps++; esperando = false; soloAtraso = false; alDia = false; revisa = null; faltaDicha = false; porComparar.length = 0; altos.length = 0; bajos.length = 0; ignorar = 2; finDicho = false;
    ultimoFinal = m.f; debeSubir = false;
    for (const [s, r] of m.regs) if (s === yo) ultimoF = Math.max(ultimoF, r[0]);   // lo propio que el servidor ya tiene (p. ej. de antes de recargar)
    for (const fn of enEspera.splice(0)) fn();
    emit('estado', m);
  }

  const offs = [
    // la tardanza va contra la hora de la partida: contra el cuadro propio, la pantalla atrasada los veía llegar temprano, bajaba R y al ponerse al día rehacía
    // (y la que ya cargó va adelantada a la hora)
    ws.on('il.in', enOrden((m) => { if (m.s !== yo) for (const rec of m.d) { const P = presente(); tardanzas.push((pausa ? rb.cuadro : Math.max(Math.min(rb.cuadro, P + 1), P - 2)) - rec[0]); if (tardanzas.length > 600) tardanzas.shift(); rb.registro(m.s, rec); } })),
    // el siguiente registro propio va después del cuadro final de este (si no, cada uno corrido choca con el que sigue, en cascada)
    ws.on('il.mov', enOrden((m) => { if (rb.mover(yo, m.de, m.a)) dbg.movidos++; ultimoF = Math.max(ultimoF, m.a); })),
    ws.on('il.cf', enOrden((m) => {
      calibrar(m);
      if (adaptar) ajustarRetraso();
      const a = m.a?.[yo] ?? Infinity;
      while (pendientes.length && pendientes[0] <= a) pendientes.shift();
      porComparar.push(m.f);
      if (porComparar.length > POR_COMPARAR) porComparar.shift();
    })),
    ws.on('il.desvio', (m) => { if (m.partida === partidaId) { dbg.desvios++; soloAtraso = false; dbg.desvio = { f: m.f, cuadro: rb.cuadro }; emit('aviso', { tipo: 'desvio', f: m.f }); } }),
    ws.on('il.sube', (m) => { if (m.partida === partidaId) subirUltimo(); }),
    ws.on('il.snap', (m) => { if (m.partida === partidaId) cargar(m); }),
    ws.on('il.solo', (m) => { if (m.partida === partidaId && soloAtraso && !cargando) { soloAtraso = false; alDia = false; } }),   // nadie va más adelante: sigue con lo que tiene
    ws.on('il.pausa', enOrden((m) => {
      if (m.f == null) { emit('aviso', { tipo: 'voto', votos: m.votos, quiere: m.quiere }); return; }
      pausa = { f: m.f, motivo: m.motivo }; dbg.pausas++;
      emit('aviso', { tipo: m.motivo === 'pausa' ? 'pausa' : 'espera-carga', f: m.f });
    })),
    ws.on('il.sigue', enOrden((m) => {
      // un freno de a poco no toca la calibración (el frente lo descuenta igual); un salto de golpe sí. Borrarla cada vez la dejaba sin terminar nunca
      const golpe = !m.ritmo || m.startsAt - startsAt - ((m.suave ?? 0) - frenado()) > 3 * DT;
      freno = { ms: m.suave ?? 0, t: m.desde ?? 0 }; pausa = null; startsAt = m.startsAt;
      if (golpe) { altos.length = 0; bajos.length = 0; ignorar = 2; }
      if (!m.ritmo) emit('aviso', { tipo: 'sigue' });
    })),
    ws.on('_close', () => { perdidos = ultimoF; pendientes.length = 0; ultimo = null; faltaDicha = false; if (!cerrada) emit('aviso', { tipo: 'corte' }); }),
    ws.on('_open', () => { if (!cerrada) { snapAt = -Infinity; pedirSnap(); } }),
    ws.on('il.espera', (m) => { if (m.partida === partidaId) emit('aviso', { tipo: 'espera', s: m.s }); }),
    ws.on('il.vuelve', (m) => { if (m.partida === partidaId) emit('aviso', { tipo: 'vuelve', s: m.s }); }),
    ws.on('il.sale', (m) => { if (m.partida === partidaId) { if (m.s === yo) soyCpu = true; emit('aviso', { tipo: 'sale', s: m.s }); } }),
    ws.on('il.fin', (m) => { if (m.partida === partidaId && !dbg.fin) { dbg.fin = m; emit('fin', m); } }),
  ];
  if (reanudar) pedirSnap();

  return {
    yo, n, dbg, rb, sim,
    on(t, fn) { if (!handlers.has(t)) handlers.set(t, []); handlers.get(t).push(fn); },
    paso() { avanzar(); armar(); ultimoPaso = now(); },   // al terminar: un paso lento no es una pantalla dormida (el temporizador mandaba la entrada quieta)
    get enPausa() { return pausa; },
    get tapada() { return rb.cuadro <= rb.quietos; },   // cargando, o ya cargado y esperando la hora: nada que mostrar todavía
    // pausa entre turnos (el anfitrión decide solo; los demás votan). La pantalla decide si el juego está entre turnos
    pausa(quiere = true) { send({ t: 'il.pausa', partida: partidaId, pausa: quiere }); },
    atraso: () => Math.max(0, presente() + 1 - rb.cuadro),
    salir() { if (!cerrada) send({ t: 'il.leave' }); this.cerrar(); },
    cerrar() { cerrada = true; clearInterval(timer); offs.forEach((f) => f?.()); },
  };
}
