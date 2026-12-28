// Isla Aventura en línea (mensajes il.*): salas de 1–4 personas, CPU del juego en los asientos vacíos, rollback en las pantallas y el servidor
// como SECUENCIADOR (docs/isla/EN-LINEA.md). El servidor NO corre el juego: fija la hora de cada registro de entrada (cuadro final), lo
// reparte en el acto, cierra los cuadros (frente = reloj − HOLGURA: lo anterior ya no cambia) y cada HASH_CADA cuadros avisa (il.cf) para que
// las pantallas manden su huella (il.h). Compara las huellas (consenso): la que no coincide con la mayoría se repara con la instantánea que
// sube la pantalla de referencia (la que más lleva sin fallar) por HTTP (/api/isla/instantanea). Corte: 60 s de gracia con el asiento quieto;
// abandono: la CPU del juego toma el asiento (registro [f, 'cpu']). Pausa (anfitrión o mayoría) y cargas de disco (il.falta): el frente se
// detiene en un cuadro acordado y sigue con una nueva hora de comienzo. El resultado se escribe solo con consenso.
// Cliente → servidor: il.create {visibility, motor, modo, mg?}, il.join {code, motor}, il.leave, il.list, il.ready {ready, mg?}, il.invite {username}, il.ping {rtt}, il.mg {mg} (anfitrión, sala de modo «minijuegos»),
//   il.start (anfitrión), il.in {partida, d: [[f, hex], …]}, il.h {partida, f, h}, il.snap {partida}, il.pausa {partida, pausa},
//   il.falta {partida, f}, il.listo {partida}, il.fin {partida, f, r}.
// Servidor → cliente: il.state {sala}, il.pings, il.salas {salas, mia}, il.left, il.invited, il.start {partida, seed, startsAt, holgura, cada,
//   humanos, asientos}, il.in {partida, s, d}, il.mov {partida, de, a}, il.cf {partida, f, a, l, m}, il.desvio {partida, f}, il.sube {partida},
//   il.snap {partida, f, regs, a, startsAt, pausa}, il.espera / il.vuelve / il.sale {partida, s}, il.pausa {partida, f, motivo, votos}, il.sigue {partida,
//   startsAt, ritmo, suave, desde}, il.fin {partida, motivo, resultado}.
import crypto from 'node:crypto';
import { uniqueCode, normalizeCode, wsFail } from '../hub.js';
import { fail, readBody } from '../http.js';
import { parseMii } from '../auth.js';
import { crearEstadisticasIsla, esMinijuego } from './estadisticas.js';
import { hexValido, NEUTRO, quieto } from '../../web/app/isla/net/rollback.js';
import { LISTOS } from '../../web/app/isla/input/tabla.js';
import { NIVEL_BASE, NIVEL_POR_OMISION } from '../../web/app/isla/shell/arranque.js';

export const VISIBILITIES = ['friends', 'public', 'private'];
export const MAX_JUGADORES = 4;
export const MODOS = ['aventura', 'minijuegos'];   // minijuegos: cada partida es un minijuego suelto, elegido en la sala
const cupos = (mg) => mg != null && mg < 200 ? 2 : MAX_JUGADORES;
function validarMinijuego(modo, mg, personas) {
  if (modo !== 'minijuegos' || !esMinijuego(mg)) wsFail('mensaje_invalido', 'Ese minijuego no existe.');
  if (!LISTOS.has(mg)) wsFail('minijuego_pronto', 'Ese minijuego todavía no está listo.');
  if (personas > cupos(mg)) wsFail('muchos_jugadores', 'El duelo admite dos personas. Elige otro minijuego para jugar con todos.');
}
export const START_DELAY_MS = 4000;
export const DT = 1000 / 60;
export const HOLGURA = 8;            // el frente va HOLGURA cuadros detrás del reloj (~130 ms para que lleguen las entradas)
export const ADELANTO_MAX = 90;
export const HASH_CADA = 30;
export const HUELLA_ESPERA = 2 * HASH_CADA;   // cuadros que se esperan las huellas que faltan antes de comparar con las que hay
export const MAX_LOTE = 8;
export const RECONEXION_MS = 60_000;
export const SNAP_CADA_MS = 1500;
export const SUBE_MS = 8000;         // la referencia tiene esto para subir; si no, se le pide a otra
export const VIVA_MS = 20_000;       // y esto si sigue mandando su atraso: exportar y comprimir en un equipo lento pasa de 8 s, y pedirle a otra es subir dos
export const FIN_ESPERA_MS = 20_000; // al terminar, lo que se espera a quien está bajando el estado: así alcanza a ver el final
export const LLEGA_MS = 45_000;      // y esto si ya está llegando: son 20–25 MB, más de 8 s con la subida de un teléfono
export const SUBIR_CADA = 60 * 60;   // con una sola persona conectada, una instantánea por minuto de juego (vuelta tras recargar sin otra pantalla que la tenga)
export const SUBIR_CADA_VARIAS = 5 * SUBIR_CADA;   // con más, el estado se le pide a otra: esta solo acota los registros guardados
export const PAUSA_ADELANTO = HOLGURA + 12;   // la pausa cae en frente + esto: todas las pantallas la reciben antes de llegar ahí
export const REANUDA_MS = 3000;
export const ATRASO_TODAS = 12, CORRE_CADA_MS = 400;   // si TODAS van al menos esto atrás, la hora de la partida se corre (a lo más cada CORRE_CADA_MS)
// Si va atrás solo alguna, la partida la espera sin bajar de 30 cuadros por segundo: se corre a lo más la mitad de lo que pasó desde la última vez (tope,
// SUAVE_MS / 2), y se descuenta de a poco en SUAVE_MS, aquí y en las pantallas (de golpe, la que va al día se detenía)
export const SUAVE_MS = 1000;
// A la que corre a menos de 30 no se la espera: frenaba a las demás y ella igual pedía el estado (isla-opus, 25-12). Los cuadros de cada pantalla
// por segundo se miden cada MIDE_MS; 29 deja pasar a la que va justo a 30. Un salto de más de SALTO cuadros entre dos avisos es un estado que cargó
const ESPERA_FPS = 29, MIDE_MS = 2000, SALTO = 100;
export const ATRASO_LEJOS = 60;      // con más atraso que esto no es la primera opción para subir el estado
export const MAX_INSTANTANEA = 64 * 1024 * 1024;
export const TICK_MS = 16;
// marca del motor de la pantalla (net/version.js); null = página anterior a la marca. Dos motores distintos se desvían y no leen el estado del otro
const motorDe = (msg) => (typeof msg.motor === 'string' && /^[\w:.-]{1,80}$/.test(msg.motor) ? msg.motor : null);

export const islaActiva = (env = process.env) => env.WSR_ISLA_RED !== '0';

// alTerminar(sala, resultado, jugadores) lo pone quien la crea (logros, estadísticas): solo se llama con consenso
export function createIslaSalas({ hub, db, clock = () => Date.now(), log = () => {}, activo = islaActiva(), tick = true, alTerminar = () => {}, rankingHide = [] }) {
  // perfil y ranking (estadisticas.js): cada resultado por consenso escribe una fila por persona; alTerminar de quien crea la sala va además
  const estadisticas = crearEstadisticasIsla({ db, clock, rankingHide });
  const alFinal = (sala, resultado, asientos) => { estadisticas.alTerminar(sala, resultado, asientos); alTerminar(sala, resultado, asientos); };
  const byCode = new Map(), byUser = new Map();
  const isFriend = db.prepare("SELECT 1 FROM friends WHERE user_id = ? AND friend_id = ? AND status = 'accepted'");
  const findUser = db.prepare('SELECT user_id, username FROM players WHERE username = ?');

  const playerOf = (sala, userId) => sala.players.find((p) => p.userId === userId) ?? null;
  const hostOf = (sala) => sala.players.find((p) => p.userId === sala.hostId) ?? null;
  const stateOf = (sala) => ({
    code: sala.code, visibility: sala.visibility, status: sala.status, partida: sala.partida, host: hostOf(sala)?.username ?? null, maxJugadores: cupos(sala.mg), nivel: sala.nivel, modo: sala.modo, mg: sala.mg,
    players: sala.players.slice().sort((a, b) => a.seat - b.seat).map((p) => ({ username: p.username, name: p.name, mii: p.mii, seat: p.seat, ready: p.ready, ...(!p.conn && sala.modo === 'minijuegos' ? { reconectando: true } : {}) })),
  });
  const sendTo = (p, msg) => { if (p.conn && p.conn.ws?.open !== false) hub.send(p.conn, msg); };
  const todos = (sala, msg, salvo = null) => { for (const p of sala.players) if (p !== salvo) sendTo(p, msg); };
  const pushState = (sala) => todos(sala, { t: 'il.state', sala: stateOf(sala) });
  function profileOf(conn) {
    const profile = hub.profileOf(conn.userId), username = profile?.username ?? conn.username;
    return { userId: conn.userId, username, name: profile?.name ?? username, mii: parseMii(profile?.mii), conn, seat: null, ready: false };
  }
  const freeSeat = (sala) => { for (let s = 0; s < MAX_JUGADORES; s++) if (!sala.players.some((p) => p.seat === s)) return s; return null; };
  function requireSala(conn) {
    const sala = byUser.get(conn.userId);
    if (!sala) wsFail('sin_sala', 'No estás en ninguna sala.');
    return sala;
  }
  const disponible = () => { if (!activo) wsFail('no_disponible', 'Isla Aventura en línea todavía no está disponible.'); };
  // en la partida: personas que siguen en su asiento (conectadas o en gracia) y las conectadas
  const enJuego = (sala) => sala.players.filter((p) => p.seat < sala.humanos && !sala.cpu.has(p.seat));
  const conectados = (sala) => enJuego(sala).filter((p) => p.conn);

  // ---- secuenciador
  function vigente(regs, f) { for (let i = regs.length - 1; i >= 0; i--) if (regs[i][0] <= f) return regs[i]; return null; }
  // por dónde va una pantalla (il.va, il.snap); una página anterior solo manda su atraso
  const cuadroDe = (sala, msg) => (Number.isInteger(msg.c) ? msg.c : Math.floor((clock() - sala.startsAt) / DT) - msg.atraso);
  const frenado = ({ freno }) => freno.ms * Math.max(0, 1 - (clock() - freno.t) / SUAVE_MS);   // ms del freno que faltan por descontar
  const reloj = (sala) => Math.floor((clock() - sala.startsAt + frenado(sala)) / DT) - HOLGURA;
  function avanzar(sala) {
    if (sala.status !== 'playing') return;
    let objetivo = reloj(sala);
    if (sala.pausa) objetivo = Math.min(objetivo, sala.pausa.f);
    while (sala.frente < objetivo) {
      sala.frente++;
      if (sala.frente % HASH_CADA === 0) {
        const f = sala.frente - 1;
        // a = por asiento, el cuadro original del último registro recibido; l / m = lo temprano que llegó el más temprano / el más tarde
        todos(sala, { t: 'il.cf', partida: sala.partida, f, a: sala.ack, l: sala.lead, m: sala.tarde });
        sala.lead = sala.ack.map(() => null); sala.tarde = sala.ack.map(() => null);
        sala.huellas.set(f, new Map());
        if (!sala.sube && sala.frente - (sala.foto?.f ?? 0) >= (conectados(sala).length > 1 ? SUBIR_CADA_VARIAS : SUBIR_CADA)) pedirSubida(sala);
      }
    }
    for (const f of sala.huellas.keys()) if (sala.frente >= f + HUELLA_ESPERA) comparar(sala, f, true);
    // corte sin volver en RECONEXION_MS: abandono (la CPU toma el asiento)
    for (const p of sala.players) if (!p.conn && clock() - p.corteAt > RECONEXION_MS) { leave(p.userId); if (sala.status !== 'playing') return; }
    if (sala.sube && clock() - sala.sube.at > (sala.sube.llega ? LLEGA_MS : clock() - sala.sube.va < 3000 ? VIVA_MS : SUBE_MS)) { sala.sube.fallo.add(sala.sube.s); pedirSubida(sala, sala.sube.fallo); }
  }
  const latido = (sala) => { avanzar(sala); revisarFin(sala); };   // el final: puede vencer la espera de quien bajaba el estado
  // registro del asiento s: si su cuadro ya está cerrado (o ocupado) va al siguiente libre; el dueño se entera (il.mov)
  function aceptar(sala, s, rec, dueño = null) {
    const regs = sala.regs[s], de = rec[0];
    let f = Math.min(Math.max(de, sala.frente), sala.frente + ADELANTO_MAX);
    while (regs.some((r) => r[0] === f)) f++;
    rec = [f, rec[1]];
    let i = regs.length;
    while (i > 0 && regs[i - 1][0] > f) i--;
    regs.splice(i, 0, rec);
    if (f !== de && dueño) sendTo(dueño, { t: 'il.mov', partida: sala.partida, de, a: f });
    return rec;
  }
  const repartir = (sala, s, rec) => todos(sala, { t: 'il.in', partida: sala.partida, s, d: [rec] });
  // los registros ya repartidos valen igual en todas las pantallas: el quieto o el relevo van después del último (si no, uno futuro
  // reactivaría el canal; isla-re-astra 22-12 18:05)
  const trasUltimo = (sala, s) => Math.max(sala.frente, sala.regs[s][sala.regs[s].length - 1][0] + 1);
  // asiento sin pantalla: sin botones ni movimiento (el motor pone el mando en reposo), queda donde apuntaba
  function aquietar(sala, s) {
    const r = sala.regs[s][sala.regs[s].length - 1];
    if (r[1] === 'cpu') return;
    const q = quieto(r[1]);
    if (q !== r[1]) repartir(sala, s, aceptar(sala, s, [trasUltimo(sala, s), q]));
  }
  // abandono: la CPU del juego toma el asiento tras su último registro (el juego lo hace como su «Juego automático», MAPA.md § 7)
  function aCpu(sala, s) {
    if (sala.cpu.has(s)) return;
    sala.cpu.add(s);
    try { estadisticas.abandono(sala, s); } catch (e) { log(`isla: no se pudo registrar: ${e.message}`); }
    repartir(sala, s, aceptar(sala, s, [trasUltimo(sala, s), 'cpu']));
    todos(sala, { t: 'il.sale', partida: sala.partida, s });
    sala.esperan.delete(s);
  }
  const regsDesde = (sala, f) => {
    const out = [];
    sala.regs.forEach((rs, s) => { const v = vigente(rs, f); if (v) out.push([s, v]); for (const r of rs) if (r[0] > f) out.push([s, r]); });
    return out;
  };
  // la instantánea guardada sirve a las pantallas que la esperan
  function servir(sala) {
    if (!sala.esperan.size) return;
    const f = sala.foto?.f ?? -1, regs = regsDesde(sala, f);
    // limpio: las huellas que ya venían en camino (calculadas antes de cargar el estado) son de cuadros anteriores al frente de ahora
    for (const s of sala.esperan) { const p = sala.players.find((x) => x.seat === s); sala.limpio[s] = sala.frente; if (p?.conn) sendTo(p, { t: 'il.snap', partida: sala.partida, f, regs, a: sala.ack, startsAt: sala.startsAt, pausa: sala.pausa?.f ?? null }); }
    // lo que avanzó mientras tanto quien pidió solo por ir atrás: con menos ventaja que eso, el próximo estado también le llegaría viejo
    for (const [s, f0] of sala.solos) sala.avance = Math.max(0, sala.van[s] - f0);
    sala.solos.clear(); sala.esperan.clear();
  }
  // pide la instantánea a la pantalla de referencia: conectada, sin esperar estado, al día si hay alguna, la que más huellas lleva coincidiendo
  const atrasada = (sala, p) => (Math.max(...conectados(sala).map((x) => sala.van[x.seat])) - sala.van[p.seat] > ATRASO_LEJOS ? 1 : 0);
  function pedirSubida(sala, excluir = new Set()) {
    const cand = conectados(sala).filter((p) => !sala.esperan.has(p.seat) && !excluir.has(p.seat)).sort((a, b) => atrasada(sala, a) - atrasada(sala, b) || sala.racha[b.seat] - sala.racha[a.seat] || a.seat - b.seat);
    if (!cand.length) { sala.sube = null; servir(sala); return; }   // nadie la tiene: la última guardada (o el comienzo)
    sala.sube = { s: cand[0].seat, at: clock(), va: -Infinity, fallo: excluir };
    sala.pidio.add(cand[0].seat);
    sendTo(cand[0], { t: 'il.sube', partida: sala.partida });
  }
  function necesita(sala, s) {
    sala.esperan.add(s); sala.pidio.delete(s);
    if (!sala.sube || sala.sube.s === s) pedirSubida(sala, new Set(sala.sube?.s === s ? [s] : []));
  }
  // consenso de la huella del cuadro f: la mayoría (empate: la de la referencia); las distintas piden el estado
  function comparar(sala, f, vencida = false) {
    const hs = sala.huellas.get(f);
    if (!hs) return;
    const deben = conectados(sala).filter((p) => !sala.esperan.has(p.seat));
    if (!vencida && deben.some((p) => !hs.has(p.seat))) return;
    sala.huellas.delete(f);
    if (hs.size < 2) { for (const s of hs.keys()) sala.racha[s]++; return; }
    const votos = new Map();
    for (const [s, h] of hs) votos.set(h, [...(votos.get(h) ?? []), s]);
    const fuerza = (ss) => [ss.length, Math.max(...ss.map((s) => sala.racha[s]))];
    const [ganadora] = [...votos.values()].sort((a, b) => { const [na, ra] = fuerza(a), [nb, rb] = fuerza(b); return nb - na || rb - ra; });
    for (const [s] of hs) {
      if (ganadora.includes(s)) { sala.racha[s]++; continue; }
      sala.racha[s] = 0; sala.desvios++;
      const p = sala.players.find((x) => x.seat === s);
      if (p) sendTo(p, { t: 'il.desvio', partida: sala.partida, f });
      log(`isla: desvío en ${sala.code} partida ${sala.partida} cuadro ${f} asiento ${s}`);
      necesita(sala, s);
    }
  }
  function pausar(sala, motivo) {
    if (sala.pausa) { sala.pausa.motivos.add(motivo); return; }
    sala.pausa = { f: sala.frente + PAUSA_ADELANTO, motivos: new Set([motivo]) };
    todos(sala, { t: 'il.pausa', partida: sala.partida, f: sala.pausa.f, motivo });
  }
  function seguir(sala, motivo) {
    if (!sala.pausa) return;
    sala.pausa.motivos.delete(motivo);
    if (sala.pausa.motivos.size) return;
    // la nueva hora de comienzo pone el cuadro de la pausa en ahora + REANUDA_MS (el frente nunca retrocede)
    avanzar(sala);
    sala.startsAt = Math.max(sala.startsAt, clock() + REANUDA_MS - sala.pausa.f * DT); sala.freno.ms = 0;
    sala.pausa = null; sala.votos.clear();
    todos(sala, { t: 'il.sigue', partida: sala.partida, startsAt: sala.startsAt });
  }
  // sala.pausan = asientos con el menú abierto. La pausa se sostiene con el del anfitrión o con la mayoría; quien se va (o vuelve de un corte,
  // con el menú ya cerrado) la suelta: si no, las demás quedaban detenidas para siempre
  const sostenida = (sala) => sala.pausan.has(hostOf(sala)?.seat) || sala.pausan.size * 2 > conectados(sala).length;
  function soltarPausa(sala, s) {
    sala.pausan.delete(s); sala.votos.delete(s);
    if (sala.status === 'playing' && !sostenida(sala)) seguir(sala, 'pausa');
  }

  // final: vale cuando todas las conectadas mandaron el mismo (a quien le tocó bajar el estado se le espera a lo más FIN_ESPERA_MS); se revisa también cuando alguien se corta o se va
  function revisarFin(sala) {
    if (sala.status !== 'playing' || !sala.fines.size) return;
    for (const s of sala.esperan) sala.bajaban.add(s);
    const vencio = clock() - (sala.finAt ??= clock()) >= FIN_ESPERA_MS;
    const ns = conectados(sala).filter((p) => !(vencio && sala.bajaban.has(p.seat))).map((p) => sala.fines.get(p.seat));
    if (ns.length && ns.every((x) => x !== undefined && x === ns[0])) terminar(sala, 'fin', JSON.parse(ns[0]));
  }
  function terminar(sala, motivo, resultado = null) {
    if (sala.status !== 'playing') return;
    sala.status = 'lobby';
    clearInterval(sala.timer);
    if (resultado) { try { alFinal(sala, resultado, sala.asientos); } catch (e) { log(`isla: no se pudo registrar: ${e.message}`); } }
    sala.fin = { t: 'il.fin', partida: sala.partida, motivo, resultado };
    sala.regs = null; sala.foto = null;
    todos(sala, sala.fin);
    for (const p of sala.players) p.ready = false;
    // Tras el resultado ya no corre el reloj de la partida. Nadie queda esperando el «listo» de una pantalla que se cortó.
    if (sala.mg) for (const p of sala.players) if (!p.conn) leave(p.userId);
    pushState(sala);
  }

  function leave(userId) {
    const sala = byUser.get(userId);
    if (!sala) return;
    byUser.delete(userId);
    const yo = playerOf(sala, userId);
    clearTimeout(yo?.gracia);
    sala.players = sala.players.filter((p) => p.userId !== userId);
    if (sala.status === 'playing' && yo && yo.seat < sala.humanos) {
      avanzar(sala);   // puede sacar a otra con la gracia vencida y terminar la partida
      if (sala.status === 'playing') {
        aCpu(sala, yo.seat);
        if (sala.pausa?.motivos.has(`falta:${yo.seat}`)) seguir(sala, `falta:${yo.seat}`);
        if (!enJuego(sala).length) terminar(sala, 'abandono'); else revisarFin(sala);
      }
    }
    if (!sala.players.length) { clearInterval(sala.timer); byCode.delete(sala.code); hub.broadcastPresence(userId); return; }
    if (!hostOf(sala)) sala.hostId = sala.players[0].userId;
    if (yo && sala.status === 'playing') soltarPausa(sala, yo.seat);
    if (sala.status !== 'playing') for (const p of sala.players) p.ready = false;
    pushState(sala);
    hub.broadcastPresence(userId);
  }

  hub.on('il.create', (conn, msg = {}) => {
    disponible();
    const visibility = msg.visibility ?? 'friends';
    if (!VISIBILITIES.includes(visibility)) wsFail('mensaje_invalido', 'visibility debe ser friends, public o private.');
    const modo = msg.modo ?? 'aventura';
    if (!MODOS.includes(modo)) wsFail('mensaje_invalido', 'Ese modo no existe.');
    const mg = msg.mg ?? null;
    if (mg !== null) validarMinijuego(modo, mg, 1);
    if (!hub.allow(conn, 'il.create', 10, 60_000)) wsFail('demasiados_intentos', 'Espera un poco antes de crear otra sala.');
    leave(conn.userId);
    const sala = { id: crypto.randomUUID(), code: uniqueCode(byCode), visibility, status: 'lobby', partida: 0, players: [], hostId: conn.userId, nivel: NIVEL_POR_OMISION, motor: motorDe(msg), modo, mg };
    const me = profileOf(conn); me.seat = 0;
    sala.players.push(me);
    byCode.set(sala.code, sala); byUser.set(conn.userId, sala);
    pushState(sala);
    hub.broadcastPresence(conn.userId);
  });

  hub.on('il.join', (conn, msg = {}) => {
    disponible();
    const sala = byCode.get(normalizeCode(msg.code));
    if (!sala) wsFail('sala_no_existe', 'No hay ninguna sala con ese código.');
    const ya = playerOf(sala, conn.userId);
    if (ya) {
      if (ya.gracia && motorDe(msg) !== sala.motor) wsFail('otro_motor', 'El juego se actualizó. Vuelve a crear la sala.');
      ya.conn = conn;
      if (ya.gracia) { clearTimeout(ya.gracia); ya.gracia = null; pushState(sala); }
      else hub.send(conn, { t: 'il.state', sala: stateOf(sala) });
      return;
    }
    if (sala.status !== 'lobby') wsFail('sala_jugando', 'Esa sala ya está jugando. Espera a que termine la partida.');
    if (motorDe(msg) !== sala.motor) wsFail('otro_motor', 'En esa sala el juego está en otra versión. Recarga la página; si sigue igual, pide que creen la sala de nuevo.');
    if (sala.players.length >= cupos(sala.mg)) wsFail('sala_llena', `Esa sala ya tiene ${cupos(sala.mg)} jugadores.`);
    if (!hub.allow(conn, 'il.join', 20, 60_000)) wsFail('demasiados_intentos', 'Espera un poco antes de volver a intentarlo.');
    leave(conn.userId);
    const me = profileOf(conn); me.seat = freeSeat(sala);
    sala.players.push(me); byUser.set(conn.userId, sala);
    pushState(sala);
    hub.broadcastPresence(conn.userId);
  });

  hub.on('il.leave', (conn) => { leave(conn.userId); hub.send(conn, { t: 'il.left' }); });
  hub.on('il.list', (conn) => {
    const mia = byUser.get(conn.userId);
    const espera = mia?.modo === 'minijuegos' && mia.status === 'lobby' ? mia.code : null;
    hub.send(conn, { t: 'il.salas', salas: api.list(conn.userId), ...(espera ? { espera } : {}), mia: mia?.status === 'playing' ? { ...mia.start, startsAt: mia.startsAt, code: mia.code, s: playerOf(mia, conn.userId)?.seat } : null });
  });
  hub.on('il.ready', (conn, msg = {}) => {
    const sala = requireSala(conn);
    if (sala.status !== 'lobby') return;
    if (sala.mg && msg.ready !== false && msg.mg !== undefined && msg.mg !== sala.mg) return;
    playerOf(sala, conn.userId).ready = msg.ready !== false;
    pushState(sala);
  });
  // nivel de la CPU del juego: el mismo para todas las pantallas (va en il.start); en línea hasta el que trae el juego sin desbloquear
  hub.on('il.nivel', (conn, msg = {}) => {
    const sala = requireSala(conn);
    if (sala.hostId !== conn.userId) wsFail('solo_anfitrion', 'Solo el anfitrión elige el nivel.');
    if (!Number.isInteger(msg.nivel) || msg.nivel < 0 || msg.nivel > NIVEL_BASE) wsFail('mensaje_invalido', 'Ese nivel no existe.');
    if (sala.status !== 'lobby') return;
    sala.nivel = msg.nivel;
    pushState(sala);
  });
  // minijuego de la próxima partida: queda elegido para la siguiente (revancha) hasta que se cambie
  hub.on('il.mg', (conn, msg = {}) => {
    const sala = requireSala(conn);
    if (sala.hostId !== conn.userId) wsFail('solo_anfitrion', 'Solo el anfitrión elige el minijuego.');
    validarMinijuego(sala.modo, msg.mg, sala.players.length);
    if (sala.status !== 'lobby') return;
    if (sala.mg && sala.mg !== msg.mg) for (const p of sala.players) p.ready = false;
    sala.mg = msg.mg;
    pushState(sala);
  });
  hub.on('il.ping', (conn, msg = {}) => {
    const sala = byUser.get(conn.userId), me = sala && playerOf(sala, conn.userId);
    if (!me || !Number.isInteger(msg.rtt) || msg.rtt < 0 || msg.rtt > 10_000 || !hub.allow(conn, 'il.ping', 4, 1000)) return;
    me.rtt = msg.rtt;
    if (clock() - (sala.pingsAt ?? -Infinity) < 1000) return;
    sala.pingsAt = clock();
    todos(sala, { t: 'il.pings', pings: sala.players.filter((p) => p.rtt != null).map((p) => ({ username: p.username, ms: p.rtt })) });
  });
  hub.on('il.invite', (conn, msg = {}) => {
    const sala = requireSala(conn);
    const target = typeof msg.username === 'string' ? findUser.get(msg.username.trim()) : null;
    if (!target) wsFail('usuario_no_existe', 'No encontramos a ese jugador.');
    if (!isFriend.get(conn.userId, target.user_id)) wsFail('no_es_amigo', 'Solo puedes invitar a tus amigos.');
    if (!hub.allow(conn, `il.invite.${target.user_id}`, 3, 60_000)) wsFail('demasiados_intentos', 'Ya lo invitaste hace poco.');
    const me = playerOf(sala, conn.userId);
    const delivered = hub.notify(target.user_id, { t: 'il.invited', from: { username: me.username, name: me.name, mii: me.mii }, code: sala.code }) > 0;
    hub.send(conn, { t: 'il.invited', username: target.username, delivered });
  });

  hub.on('il.start', (conn) => {
    const sala = requireSala(conn);
    if (sala.hostId !== conn.userId) wsFail('solo_anfitrion', 'Solo el anfitrión puede comenzar.');
    if (sala.status !== 'lobby') wsFail('sala_jugando', 'La partida ya empezó.');
    if (sala.modo === 'minijuegos' && sala.players.some((p) => !p.conn)) wsFail('no_listos', 'Espera a que todos vuelvan a conectarse.');
    playerOf(sala, conn.userId).ready = true;
    if (!sala.players.every((p) => p.ready)) wsFail('no_listos', 'Faltan jugadores por estar listos.');
    const h = sala.players.length;
    if (sala.modo === 'minijuegos' && !sala.mg) wsFail('sin_minijuego', 'Elige un minijuego antes de comenzar.');
    if (sala.mg) validarMinijuego(sala.modo, sala.mg, h);
    sala.status = 'playing';
    sala.partida += 1;
    sala.startsAt = clock() + START_DELAY_MS;
    // asientos 0…h−1 = personas en orden (canal k = asiento k), el resto CPU del juego
    sala.jugadores = sala.players.slice().sort((a, b) => a.seat - b.seat);
    sala.jugadores.forEach((p, i) => { p.seat = i; });
    sala.humanos = h;
    sala.asientos = Array.from({ length: MAX_JUGADORES }, (_, k) => (k < h ? { userId: sala.jugadores[k].userId, username: sala.jugadores[k].username, name: sala.jugadores[k].name, mii: sala.jugadores[k].mii } : { cpu: true }));
    sala.regs = Array.from({ length: h }, () => [[-1, NEUTRO]]);
    sala.ack = Array(h).fill(-1); sala.lead = Array(h).fill(null); sala.tarde = Array(h).fill(null); sala.racha = Array(h).fill(0); sala.limpio = Array(h).fill(0);
    sala.frente = 0; sala.huellas = new Map(); sala.esperan = new Set(); sala.cpu = new Set(); sala.votos = new Set(); sala.pausan = new Set();
    sala.foto = null; sala.sube = null; sala.pidio = new Set(); sala.solos = new Map(); sala.avance = 0; sala.va = Array(h).fill(null); sala.van = Array(h).fill(-1); sala.paso = Array(h).fill(null); sala.correAt = -Infinity; sala.freno = { ms: 0, t: 0 }; sala.pausa = null; sala.fines = new Map(); sala.finAt = null; sala.bajaban = new Set(); sala.desvios = 0; sala.fin = null;
    const seed = crypto.randomInt(1, 2 ** 31);
    sala.start = { t: 'il.start', partida: sala.partida, seed, startsAt: sala.startsAt, holgura: HOLGURA, cada: HASH_CADA, humanos: h, nivel: sala.nivel, motor: sala.motor, ...(sala.mg ? { mg: sala.mg } : {}),
      asientos: sala.asientos.map(({ userId, ...a }) => a) };
    todos(sala, sala.start);
    pushState(sala);
    if (tick) { sala.timer = setInterval(() => latido(sala), TICK_MS); sala.timer.unref?.(); }
  });

  // ---- partida
  const enPartida = (conn, msg) => {
    const sala = byUser.get(conn.userId), me = sala && playerOf(sala, conn.userId);
    return me && sala.status === 'playing' && msg.partida === sala.partida && me.seat < sala.humanos ? [sala, me] : [];
  };
  hub.on('il.in', (conn, msg = {}) => {
    const [sala, me] = enPartida(conn, msg);
    if (!sala || sala.cpu.has(me.seat) || !Array.isArray(msg.d) || !msg.d.length || msg.d.length > MAX_LOTE) return;
    avanzar(sala);
    const d = [];
    for (const r of msg.d) {
      if (!Array.isArray(r) || r.length !== 2 || !Number.isInteger(r[0]) || r[0] < 0 || !hexValido(r[1])) continue;
      sala.ack[me.seat] = r[0];
      sala.lead[me.seat] = Math.max(sala.lead[me.seat] ?? -Infinity, r[0] - sala.frente);
      sala.tarde[me.seat] = Math.min(sala.tarde[me.seat] ?? Infinity, r[0] - sala.frente);
      d.push(aceptar(sala, me.seat, r, me));
    }
    if (d.length) todos(sala, { t: 'il.in', partida: sala.partida, s: me.seat, d }, me);
  });
  hub.on('il.h', (conn, msg = {}) => {
    const [sala, me] = enPartida(conn, msg);
    const hs = sala?.huellas.get(msg.f);
    if (!hs || sala.esperan.has(me.seat) || msg.f < sala.limpio[me.seat] || !Number.isInteger(msg.h) || msg.h < 0 || msg.h > 0xffffffff) return;
    hs.set(me.seat, msg.h);
    comparar(sala, msg.f);
  });
  // atraso de cada pantalla (cuadros). La partida va al ritmo de la más lenta de las que van a 30 o más: se corre la hora de comienzo y el frente (que nunca retrocede) la
  // espera, hasta la mitad de la velocidad. La que va más lento pide el estado (il.snap). suave: lo que falta descontar de a poco
  hub.on('il.va', (conn, msg = {}) => {
    const [sala, me] = enPartida(conn, msg);
    if (!sala || !Number.isInteger(msg.atraso) || msg.atraso < 0) return;
    const c = cuadroDe(sala, msg), salto = c < sala.van[me.seat] || c > sala.van[me.seat] + SALTO, paso = sala.paso[me.seat], lleva = clock() - (paso?.t ?? 0);
    sala.van[me.seat] = c;
    if (!paso || salto || sala.pausa || sala.esperan.has(me.seat)) sala.paso[me.seat] = { c, t: clock(), v: 0 };
    else if (lleva >= MIDE_MS) sala.paso[me.seat] = { c, t: clock(), v: ((c - paso.c) * 1000) / lleva };
    // lo que dice la pantalla sale de su reloj: si corre rápido (el Asus, 8 %), la hora se corría de más, el frente se detenía, sin frente no hay
    // il.cf que la recalibre, y sus registros caían en cuadros que ya nadie podía rehacer (la partida retrocedía). Vale lo menor entre eso y lo que se ve aquí
    const atraso = Math.min(msg.atraso, Math.max(0, Math.floor((clock() - sala.startsAt) / DT) - c));
    sala.va[me.seat] = { ahora: atraso, antes: sala.va[me.seat]?.ahora ?? 0 };
    if (sala.sube?.s === me.seat) sala.sube.va = clock();
    if (sala.pausa || clock() - sala.correAt < CORRE_CADA_MS) return;
    const estan = conectados(sala).filter((p) => !sala.esperan.has(p.seat)), van = estan.map((p) => { const v = sala.va[p.seat]; return v ? Math.min(v.ahora, v.antes) : 0; });
    const todas = Math.min(...van), espera = Math.max(0, ...van.filter((_, k) => sala.paso[estan[k].seat]?.v >= ESPERA_FPS));
    const d = Math.max(todas, Math.min(espera, Math.min(clock() - sala.correAt, SUAVE_MS) / DT / 2));
    if (d < ATRASO_TODAS || d === Infinity) return;
    avanzar(sala);
    if (sala.status !== 'playing') return;
    sala.freno = { ms: frenado(sala) + (d - (todas < ATRASO_TODAS ? 0 : todas)) * DT, t: clock() };
    sala.correAt = clock(); sala.startsAt += d * DT; sala.va = sala.va.map((v) => v && { ahora: Math.max(0, v.ahora - d), antes: Math.max(0, v.antes - d) });
    todos(sala, { t: 'il.sigue', partida: sala.partida, startsAt: sala.startsAt, ritmo: true, suave: sala.freno.ms, desde: sala.freno.t });   // ritmo: no había pausa, nada que avisar
  });
  // estado (desvío propio, reconexión, recarga o atraso): la referencia sube uno nuevo
  hub.on('il.snap', (conn, msg = {}) => {
    const sala = byUser.get(conn.userId), me = sala && playerOf(sala, conn.userId);
    // volvió después de la gracia (o el servidor se reinició): ya no tiene asiento; sin esto la pantalla espera para siempre
    if (!me || msg.partida !== sala.partida) { if (Number.isInteger(msg.partida)) hub.send(conn, { t: 'il.fin', partida: msg.partida, motivo: 'fuera', resultado: null }); return; }
    const volvio = me.conn !== conn;
    me.conn = conn;
    if (sala.status !== 'playing') {
      if (sala.fin?.partida === sala.partida) sendTo(me, sala.fin);
      return hub.send(conn, { t: 'il.state', sala: stateOf(sala) });
    }
    if (me.seat >= sala.humanos || sala.cpu.has(me.seat)) return;
    if (volvio) { soltarPausa(sala, me.seat); todos(sala, { t: 'il.vuelve', partida: sala.partida, s: me.seat }, me); }
    const now = clock();
    if (now - (me.snapAt ?? -Infinity) < SNAP_CADA_MS) return;
    me.snapAt = now;
    avanzar(sala);
    if (sala.status !== 'playing') return;
    // pide solo por ir atrás y nadie va bastante más adelante: lo que subieran (~25 MB) sería más viejo que lo suyo.
    // «Bastante» incluye lo que se avanza mientras sube, medido en la última; y se compara por el cuadro, no por el
    // atraso: el de una pantalla trabada quedaba viejo y parecía ir al día (sala del 25-12: de 33 subidas, 20 que nadie bajó)
    const mio = cuadroDe(sala, msg);
    if (msg.atraso > 0 && !sala.esperan.has(me.seat) && !conectados(sala).some((p) => p !== me && !sala.esperan.has(p.seat) && sala.van[p.seat] > mio + ATRASO_LEJOS + sala.avance)) return sendTo(me, { t: 'il.solo', partida: sala.partida });
    if (msg.atraso > 0 && !sala.esperan.has(me.seat)) sala.solos.set(me.seat, mio); else sala.solos.delete(me.seat);
    necesita(sala, me.seat);
  });
  // pausa entre turnos: la del anfitrión vale sola; la de los demás, por mayoría de los conectados. Sigue cuando ya nadie la sostiene, o si lo
  // pide el anfitrión o la mayoría.
  hub.on('il.pausa', (conn, msg = {}) => {
    const [sala, me] = enPartida(conn, msg);
    const quiere = msg.pausa !== false;
    if (!sala || (quiere && !hub.allow(conn, 'il.pausa', 6, 10_000))) return;   // cerrar el menú vale siempre: perderlo dejaba la pausa puesta
    if (quiere) sala.pausan.add(me.seat); else sala.pausan.delete(me.seat);
    if (quiere === !!sala.pausa?.motivos.has('pausa')) return;
    if (!quiere) sala.votos.add(me.seat);
    const votos = quiere ? sala.pausan : sala.votos;
    if (sala.hostId !== conn.userId && votos.size * 2 <= conectados(sala).length && (quiere || sostenida(sala))) { todos(sala, { t: 'il.pausa', partida: sala.partida, votos: [...votos], quiere }); return; }
    sala.votos.clear();
    avanzar(sala);
    if (quiere) pausar(sala, 'pausa'); else seguir(sala, 'pausa');
  });
  // carga de disco: el juego de esta pantalla pidió un archivo que aún no baja; todos esperan en un cuadro acordado hasta que esté
  hub.on('il.falta', (conn, msg = {}) => {
    const [sala, me] = enPartida(conn, msg);
    if (!sala) return;
    avanzar(sala);
    pausar(sala, `falta:${me.seat}`);
  });
  hub.on('il.listo', (conn, msg = {}) => {
    const [sala, me] = enPartida(conn, msg);
    if (sala) seguir(sala, `falta:${me.seat}`);
  });
  // final: el resultado vale cuando lo mandan igual todas las conectadas
  hub.on('il.fin', (conn, msg = {}) => {
    const [sala, me] = enPartida(conn, msg);
    if (!sala || !Number.isInteger(msg.f) || msg.f >= sala.frente) return;
    let r;
    try { r = JSON.stringify(msg.r); } catch { return; }
    if (!r || r.length > 4096) return;
    sala.fines.set(me.seat, r);
    revisarFin(sala);
  });

  hub.hooks.close.push((conn) => {
    const sala = byUser.get(conn.userId), me = sala && playerOf(sala, conn.userId);
    if (!me || me.conn !== conn) return;
    const otras = hub.screensOf?.(conn.userId).filter((c) => c !== conn) ?? [];
    if (otras.length) { me.conn = otras[0]; return; }
    if (sala.status !== 'playing') {
      if (sala.modo !== 'minijuegos') return leave(conn.userId);
      // La sala aún no tiene el reloj de la partida. Se conserva el código durante un corte, incluso con una sola persona.
      me.conn = null; me.ready = false;
      me.gracia = setTimeout(() => { if (!me.conn && byUser.get(me.userId) === sala) leave(me.userId); }, RECONEXION_MS);
      me.gracia.unref?.();
      pushState(sala);
      return;
    }
    me.conn = null; me.corteAt = clock();   // antes de avanzar(): con la hora de un corte anterior, el asiento se perdía en el acto
    if (me.seat >= sala.humanos || sala.cpu.has(me.seat)) return;
    avanzar(sala);
    aquietar(sala, me.seat);
    sala.esperan.delete(me.seat);
    seguir(sala, `falta:${me.seat}`);   // nadie espera la carga de quien se cortó (al volver carga el estado)
    if (sala.sube?.s === me.seat) pedirSubida(sala, new Set([me.seat]));
    todos(sala, { t: 'il.espera', partida: sala.partida, s: me.seat });
    revisarFin(sala);
  });

  const api = {
    list(userId) {
      const out = [];
      if (!activo) return out;
      for (const sala of byCode.values()) {
        if (playerOf(sala, userId)) continue;
        const host = hostOf(sala);
        if (!host || host.gracia) continue;
        const friend = !!isFriend.get(userId, host.userId);
        if (sala.visibility === 'private' || (sala.visibility === 'friends' && !friend)) continue;
        const maxJugadores = cupos(sala.mg);
        out.push({ code: sala.code, visibility: sala.visibility, friend, status: sala.status, players: sala.players.length, maxJugadores,
          modo: sala.modo, ...(sala.mg ? { mg: sala.mg } : {}), canPlay: sala.status === 'lobby' && sala.players.length < maxJugadores, host: { username: host.username, name: host.name, mii: host.mii } });
      }
      return out.sort((a, b) => Number(b.friend) - Number(a.friend));
    },
    get(code) { const sala = byCode.get(normalizeCode(code)); return sala ? stateOf(sala) : null; },
    // empezó a llegar el estado que se le pidió (o se cortó a medio camino: se le pide a otra)
    llegaInstantanea(userId, partida, sigue = true) {
      const sala = byUser.get(userId), me = sala && playerOf(sala, userId);
      if (!me || sala.partida !== partida || sala.sube?.s !== me.seat) return;
      if (sigue) sala.sube.llega = true;
      else pedirSubida(sala, sala.sube.fallo.add(me.seat));
    },
    // POST /api/isla/instantanea: la referencia sube su estado tras el cuadro f (ya cerrado). bytes: comprimidos por la pantalla, opacos aquí
    subirInstantanea(userId, { partida, f, bytes }) {
      const sala = byUser.get(userId), me = sala && playerOf(sala, userId);
      if (!me || sala.status !== 'playing' || partida !== sala.partida || !Number.isInteger(f) || f < 0 || f >= sala.frente) return false;
      // pidio = a quienes se les pidió desde la última subida: la que tardó más de SUBE_MS también vale (en una máquina ocupada todas tardan)
      if (!sala.pidio.has(me.seat) || bytes.byteLength > MAX_INSTANTANEA) return false;
      if (f < (sala.foto?.f ?? -1)) return false;
      sala.foto = { f, bytes }; sala.sube = null; sala.pidio.clear();
      // los registros anteriores a la foto ya no hacen falta (se queda el vigente)
      for (const regs of sala.regs) { let i = 0; while (i + 1 < regs.length && regs[i + 1][0] <= f) i++; if (i) regs.splice(0, i); }
      servir(sala);
      return true;
    },
    // GET /api/isla/instantanea: la última que subió la referencia ({ f, bytes }; f = −1 y sin bytes: desde el comienzo)
    instantanea(userId, partida) {
      const sala = byUser.get(userId);
      if (!sala || !playerOf(sala, userId) || sala.status !== 'playing' || partida !== sala.partida) return null;
      return sala.foto ?? { f: -1, bytes: null };
    },
    // pruebas: la sala y avanzar su frente a mano (sin temporizador)
    sala: (code) => byCode.get(normalizeCode(code)) ?? null,
    avanzar: (code) => { const s = byCode.get(normalizeCode(code)); if (s?.status === 'playing') latido(s); },
    roomOf: (userId) => byUser.get(userId)?.code ?? null,
    leave,
    estadisticas,
  };
  return api;
}

// Rutas de /api/isla/instantanea para server/app.js (`...rutasIsla(islaSalas)`): la referencia sube (POST, gzip opaco) y quien espera baja (GET)
export const rutasIsla = (isla) => [
  ...isla.estadisticas.rutas,   // GET /api/isla/ranking y POST /api/isla/partida (estadisticas.js)
  { method: 'POST', path: '/api/isla/instantanea', auth: 'user', async handler(c) {
    const partida = Number(c.query.get('partida')), f = Number(c.query.get('f'));
    isla.llegaInstantanea(c.user.user_id, partida);
    const bytes = await readBody(c.req, MAX_INSTANTANEA).catch((e) => { isla.llegaInstantanea(c.user.user_id, partida, false); throw e; });
    if (!isla.subirInstantanea(c.user.user_id, { partida, f, bytes })) fail(409, 'instantanea_rechazada', 'Esa instantánea ya no hace falta.');
    return { ok: true };
  } },
  { method: 'GET', path: '/api/isla/instantanea', auth: 'user', handler(c) {
    const foto = isla.instantanea(c.user.user_id, Number(c.query.get('partida')));
    if (!foto) fail(404, 'instantanea_no_disponible', 'La partida ya no está en curso.');
    const cuerpo = foto.bytes ?? Buffer.alloc(0);
    c.res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': cuerpo.byteLength, 'Cache-Control': 'no-store', 'X-Isla-Cuadro': String(foto.f) });
    c.res.end(Buffer.from(cuerpo.buffer, cuerpo.byteOffset, cuerpo.byteLength));
  } },
];
