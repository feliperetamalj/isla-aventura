// Isla Aventura en línea de punta a punta, determinista y en tiempo virtual (como server/tanques/br-red.test.js): el servidor real
// (server/isla/salas.js, hub falso y SQLite) y 4 pantallas reales (web/app/isla/net/red.js) con el simulador falso (net/simfalso.js), unidas
// por una red simulada (latencia y vaivén por sentido, en orden por conexión; «pérdida» = retransmisión de TCP de 200–400 ms), con relojes
// corridos, tirones, cortes, abandono, pausa, cargas de disco y un desvío forzado. Las instantáneas viajan por el mismo transporte que usa
// la pantalla (subir/bajar), con su latencia. Cada semilla se repite igual.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { openDb } from '../db.js';
import { WsFail } from '../hub.js';
import { createIslaSalas, DT, FIN_ESPERA_MS, RECONEXION_MS, rutasIsla } from './salas.js';
import { crearRedIsla } from '../../web/app/isla/net/red.js';
import { islaEnLinea } from '../../web/app/isla/net/enlinea.js';
import { accionesRed } from '../../web/app/isla/net/trabajadorRed.js';
import { crearSimFalso } from '../../web/app/isla/net/simfalso.js';
import { empaquetar, desempaquetar } from '../../web/app/isla/input/muestra.js';
import { crearRng } from '../../web/app/tanques/sim/rng.js';

// n personas (el resto CPU); red = { ms, jitter, perdida (‰ de mensajes que se retransmiten), desfase, tirones };
// corte = [ms, duración] de la pantalla 1; abandono = ms en que la pantalla n−1 sale; pausa = [ms, duración] (la pide el anfitrión);
// congela = [ms, duración, reloj parado] de la pantalla 1 (iPhone fuera de Safari: no corre nada, lo que llega espera; bloqueado, el reloj
// monótono tampoco avanza); carga = ms que la pantalla 2 tarda en tener cada minijuego; desvio = ms en que se corrompe el estado de la pantalla 1;
// tapados = cuadros que el juego tarda en cargar, tapado (negro y sin sonido); lentas = { pantalla: ms que le cuesta cada cuadro del juego, o f(cuadro) } (con más de 16,7 no alcanza los 60 por segundo); trabas = { pantalla: [1 de
// cada tantos cuadros, ms de más] }; pesa = ms de más que tarda en subir el estado; deriva = cuánto más rápido corre el reloj de las pantallas
// que el del servidor (0,08 = 8 %); quietas = { pantalla: cada cuántos cuadros cambia su entrada };
// dibuja = ms que cuesta mostrar cada paso; escena = 'tablero' o 'minijuego': lo que el simulador le dice a la red todo el rato
export async function partidaVirtual({ mg = null, dibuja = 0, pesa = 0, n = 4, semilla = 1, ms = 40, jitter = 10, perdida = 0, desfase = 0, tirones = 0, corte = null, abandono = 0, pausa = null, carga = 0, desvio = 0, salto = null, congela = null, deriva = 0, quietas = {}, lentas = {}, trabas = {}, escena = null, tapados = 0, puente = [], rondas = 3, maxS = 240, opciones = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsr-isla-red-'));
  const db = openDb(dir);
  const rng = crearRng(semilla), azar = (k) => rng.menorQue(k);
  let t = 1_000_000;
  const cola = [];
  let orden = 0, enVuelo = 0;
  const entregar = (llega, fn) => cola.push([llega, orden++, fn]);
  const handlers = new Map(), hooks = { close: [] };
  const hub = {
    on: (tipo, fn) => handlers.set(tipo, fn),
    send: (conn, msg) => conn.recibir(JSON.parse(JSON.stringify(msg))),
    allow: () => true, profileOf: (id) => ({ username: `u${id}`, name: `U${id}` }), broadcastPresence: () => {}, notify: () => 0, hooks, screensOf: () => [],
  };
  const fines = [];
  const isla = createIslaSalas({ hub, db, clock: () => t, tick: false, alTerminar: (sala, r) => fines.push(r) });
  const retraso = (p) => p.ms + azar(jitter + 1) + (perdida && azar(1000) < perdida ? 200 + azar(201) : 0);
  const pantallas = [], K = Math.min(1, n - 1);   // la pantalla que se corta o se desvía
  for (let k = 0; k < n; k++) {
    const id = 100 + k;
    db.prepare('INSERT INTO players (user_id, username, first_seen) VALUES (?, ?, ?)').run(id, `u${id}`, '2026-12-22');
    const p = { k, id, salto: 0, ms: ms + azar(jitter + 1), desfase: desfase * ((k % 3) - 1), libreSub: 0, libreBaj: 0, on: new Map(), fin: null, finales: [], errores: [], avisos: [], ocupada: 0, atrasos: [], iba: 0, retrocesos: [], vistos: [] };
    const emitir = (tipo, m) => (p.congelada ? p.congelada.push([tipo, m]) : (p.on.get(tipo) ?? []).forEach((fn) => fn(m)));
    p.descongelar = () => { const xs = p.congelada; p.congelada = null; for (const x of xs) emitir(...x); };
    p.nuevaConn = () => { const c = { userId: id, username: `u${id}`, ws: { open: true }, recibir: (m) => { p.libreBaj = Math.max(p.libreBaj, t + retraso(p)); entregar(p.libreBaj, () => { if (p.conn === c && c.ws.open) emitir(m.t, m); }); } }; return c; };
    p.conn = p.nuevaConn();
    p.cortar = () => { p.conn.ws.open = false; p.ws.state = 'closed'; emitir('_close', {}); hooks.close.forEach((fn) => fn(p.conn)); };
    p.volver = () => { p.conn = p.nuevaConn(); p.ws.state = 'open'; emitir('_open', {}); };
    p.ws = {
      state: 'open', now: () => { const x = Math.max(t, p.ocupada); return x + (x - 1_000_000) * deriva + p.desfase + p.salto; },
      on: (tipo, fn) => { if (!p.on.has(tipo)) p.on.set(tipo, []); p.on.get(tipo).push(fn); return () => {}; },
      send: (m) => {
        p.libreSub = Math.max(p.libreSub, t + retraso(p));
        if (p.ws.state !== 'open') return;
        const conn = p.conn;
        entregar(p.libreSub, () => { if (!conn.ws.open) return; try { handlers.get(m.t)?.(conn, JSON.parse(JSON.stringify(m))); } catch (e) { if (!(e instanceof WsFail)) throw e; p.errores.push(e.code); } });
      },
    };
    // instantáneas: el mismo contrato que transporteHttp, con la latencia de la pantalla (y la subida pesa: +1 ms por KB)
    p.transporte = {
      subir: ({ partida, f }, partes) => new Promise((ok) => { (p.subio ??= []).push(f); const bytes = Uint8Array.from(Buffer.concat([].concat(partes))); enVuelo++; entregar(t + retraso(p) + pesa + (bytes.byteLength >> 10), () => { enVuelo--; isla.subirInstantanea(id, { partida, f, bytes }); ok(bytes.byteLength); }); }),
      bajar: ({ partida }) => new Promise((ok) => { enVuelo++; entregar(t + retraso(p), () => { const r = isla.instantanea(id, partida); entregar(t + retraso(p), () => { enVuelo--; ok(r && { f: r.f, bytes: r.bytes?.slice() ?? null }); }); }); }),
    };
    pantallas.push(p);
  }
  const correr = async (hasta, cada = () => {}) => {
    while (t < hasta) {
      t += 1;
      const habia = enVuelo;
      cola.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      while (cola.length && cola[0][0] <= t) cola.shift()[2]();
      if (habia || enVuelo || puente.length || t % 20 === 0) await new Promise(setImmediate);   // (y cada tanto: descomprimir el estado del comienzo no pasa por el transporte) deja correr las promesas del transporte (también la que se resolvió recién)
      cada();
    }
  };
  const [A] = pantallas;
  let sala = null;
  A.ws.on('il.state', (m) => { sala = m.sala; });
  A.ws.send({ t: 'il.create', visibility: 'private', ...(mg ? { modo: 'minijuegos', mg } : {}) });
  await correr(t + 1000);
  for (const p of pantallas.slice(1)) { p.ws.send({ t: 'il.join', code: sala.code }); p.ws.send({ t: 'il.ready', ready: true }); }
  await correr(t + 1000);
  const starts = [];
  pantallas.forEach((p) => p.ws.on('il.start', (m) => { starts[p.k] = m; }));
  pantallas.forEach((p) => p.ws.on('il.fin', (m) => { p.fin = m; }));
  A.ws.send({ t: 'il.start' });
  await correr(t + 1000);
  const setIntervalReal = globalThis.setInterval;
  let tCarga = -1;
  try {
    for (const p of pantallas) {
      const st = starts[p.k], yo = st.asientos.findIndex((a) => a.username === p.conn.username);
      // la pantalla 2 tarda `carga` ms en tener cada archivo que pide el juego
      const tiene = new Map();
      const tengo = (a) => { if (!carga || p.k !== Math.min(2, n - 1)) return true; if (!tiene.has(a)) tiene.set(a, t + carga); tCarga = t; return t >= tiene.get(a); };
      globalThis.setInterval = (fn) => { p.temporizador = fn; return 0; };
      p.sim = crearSimFalso({ semilla: st.seed, humanos: st.humanos, rondas, tengo });
      if (escena) p.sim.tablero = () => escena === 'tablero';
      if (tapados) p.sim.tapado = () => p.sim.cuadroActual < tapados;
      if (lentas[p.k]) { const cuadro = p.sim.cuadro; p.sim.cuadro = (...a) => { p.ocupada = Math.max(t, p.ocupada) + (lentas[p.k].call ? lentas[p.k](p.sim.cuadroActual) : lentas[p.k]) + (trabas[p.k] && azar(trabas[p.k][0]) === 0 ? trabas[p.k][1] : 0); return cuadro(...a); }; }
      if (puente.includes(p.k)) {
        // como en el navegador con el wasm: la red dentro del «trabajador» (accionesRed), la página solo reenvía (islaEnLinea); copia estructurada
        const acc = accionesRed(() => p.sim, { transporte: p.transporte, ahora: () => p.ws.now() });
        const motor = { red: async (tipo, d) => structuredClone(tipo === 'lista' ? {} : acc['red.' + tipo](structuredClone(d))), cerrar() {} };   // «lista» (la espera de archivos) es de trabajador.js
        p.motor = await islaEnLinea({ isla: motor, ws: p.ws, start: st, yo, ahora: () => p.ws.now() });
        p.red = acc.red;
        Object.assign(p, { paso: () => { p.motor.entrada(yo, bot(p, p.red.rb.cuadro + 2)); p.motor.cuadro(); }, pausa: (q) => p.motor.pausa(q), salir: () => p.motor.cerrar() });
      } else {
        p.red = crearRedIsla({ ws: p.ws, start: st, yo, sim: p.sim, entrada: (f) => bot(p, f), transporte: p.transporte, now: () => p.ws.now(), ...opciones });
        Object.assign(p, { paso: () => p.red.paso(), pausa: (q) => p.red.pausa(q), salir: () => p.red.salir() });
      }
      p.red.on('aviso', (a) => p.avisos.push(a.tipo));
      p.red.on('fin', (m) => p.finales.push(m.motivo));
      p.red.on('estado', () => { p.cargo ??= t; });
      p.yo = yo; p.proximo = t;
      // desvío: el simulador de la pantalla 1 se equivoca en un cuadro (como un motor que calcula distinto): sale igual en cada rollback
      if (desvio && p.k === K) { const s = p.sim, cuadro = s.cuadro; s.cuadro = (e, r) => { cuadro(e, r); if (s.cuadroActual === Math.round(desvio / DT)) { const x = s.guardar(); x[9] += 5; s.restaurar(x); } }; }
    }
  } finally { globalThis.setInterval = setIntervalReal; }
  // bot: A cada tanto (lanza el dado en su turno, suma en los minijuegos), puntero y acelerómetro que se mueven
  function bot(p, f) {
    if (quietas[p.k]) f -= f % quietas[p.k];
    const w = Math.sin((f + p.yo * 37) / 40);
    return empaquetar({ buttons: (f + p.yo * 7) % 24 < 3 ? 0x800 : 0, pointer_valid: true, pointer_x: w, pointer_y: -w / 2, motion_valid: true, accel: [w / 3, 0, 1] });
  }
  const fin = t + maxS * 1000, t0 = t;
  const en = (x) => (x ? t0 + x : -1);
  let ultimoTick = t;
  await correr(fin, () => {
    if (t - ultimoTick >= 16) { ultimoTick = t; isla.avanzar(sala.code); }
    if (t % 100 === 0) for (const p of pantallas) if (!p.salio && !p.congelada) p.temporizador?.();
    if (corte && t === en(corte[0])) { pantallas[K].cortar(); pantallas[K].salio = corte[1] > RECONEXION_MS; }
    if (corte && t === en(corte[0]) + corte[1]) pantallas[K].volver();   // pasada la gracia también vuelve: tiene que enterarse de que quedó fuera
    if (congela && t === en(congela[0])) pantallas[K].congelada = [];
    if (congela && t === en(congela[0]) + congela[1]) { if (congela[2]) pantallas[K].salto -= congela[1]; pantallas[K].descongelar(); }
    if (abandono && t === en(abandono)) { const p = pantallas[n - 1]; p.salio = true; p.salir(); }
    // salto del reloj de pared del servidor (WSL lo corrige de golpe): las pantallas, con reloj monótono, quedan adelantadas
    if (salto && t === en(salto[0])) for (const p of pantallas) p.salto += salto[1];
    if (pausa && t === en(pausa[0])) A.pausa(true);
    if (pausa && t === en(pausa[0]) + pausa[1]) A.pausa(false);
    for (const p of pantallas) {
      if ((p.salio && p.ws.state !== 'open') || p.congelada || t < p.proximo) continue;
      if (tirones && azar(1000) < tirones) { p.proximo = t + 150 + azar(450); continue; }
      const c0 = p.red.rb.cuadro;
      p.paso();
      if (p.red.rb.cuadro > c0) { p.vistos.push(t); p.ocupada = Math.max(t, p.ocupada) + dibuja; }
      p.proximo = Math.max(t + DT, p.ocupada);
    }
    if (t % 1000 === 0) for (const p of pantallas) p.atrasos.push(isla.sala(sala.code).frente - p.red.rb.cuadro);
    for (const p of pantallas) { const c = p.red.rb.cuadro; if (c < p.iba) p.retrocesos.push([p.iba, c]); p.iba = c; if (c > tapados) p.destapa ??= t; const h = p.red.rb.stats.cuadrosRehechos; if (t < p.destapa + 2000) { p.rehechos0 ??= h; p.rehechos = h - p.rehechos0; } }
    if (pantallas.every((p) => p.fin || p.salio)) t = fin;
  });
  const srv = isla.sala(sala.code);
  db.close(); fs.rmSync(dir, { recursive: true, force: true });
  return { pantallas: pantallas.filter((p) => !p.salio), todas: pantallas, srv, fines, tCarga };
}

const casos = [
  { nombre: 'minijuego libre, 4 personas, corte y relevo por CPU', mg: 441, escena: 'minijuego', puente: [1], semilla: 17, corte: [6000, 2000], abandono: 12000 },
  { nombre: 'minijuego libre en solitario, un corte sin otra pantalla para subir la foto', mg: 104, n: 1, escena: 'minijuego', semilla: 9, corte: [8000, 1500] },
  { nombre: 'red normal, 4 personas', semilla: 1 },
  { nombre: '100 ± 20 ms, pérdida, relojes ±600 ms, tirones y un corte de 3 s', semilla: 3, ms: 100, jitter: 20, perdida: 20, desfase: 600, tirones: 4, corte: [8000, 3000] },
  { nombre: '2 personas + 2 CPU, pausa de 5 s y cargas lentas', semilla: 5, n: 2, pausa: [6000, 5000], carga: 2500 },
  { nombre: 'abandono → la CPU toma el asiento', semilla: 7, ms: 60, jitter: 20, abandono: 7000 },
  { nombre: 'corte sin vuelta (más de 60 s) → CPU', semilla: 9, corte: [5000, RECONEXION_MS + 5000], rondas: 6 },
  { nombre: 'desvío forzado → instantánea de la referencia', semilla: 11, ms: 50, jitter: 30, desvio: 9000 },
  { nombre: 'el reloj del servidor salta 1,2 s (WSL): las pantallas se recalibran', semilla: 13, ms: 100, jitter: 20, salto: [7000, 1200] },
  { nombre: 'iPhone fuera de Safari 4 s (sin corte)', semilla: 19, ms: 60, jitter: 20, congela: [6000, 4000] },
  { nombre: 'iPhone fuera de Safari 20 s (sin corte)', semilla: 21, ms: 60, jitter: 20, congela: [6000, 20_000], rondas: 6 },
  { nombre: 'iPhone bloqueado 20 s: su reloj se detuvo', semilla: 23, ms: 60, jitter: 20, congela: [6000, 20_000, true], rondas: 6 },
  { nombre: 'iPhone bloqueado 20 s con la red dentro del trabajador', semilla: 25, ms: 60, jitter: 20, puente: [1], congela: [6000, 20_000, true], rondas: 6 },
  { nombre: 'una pantalla que no alcanza 60 cuadros por segundo no se queda atrás sin límite', semilla: 27, ms: 60, jitter: 20, lentas: { 1: 20 }, rondas: 8, maxS: 400, atrasoMax: 9 },
  { nombre: 'una pantalla a 40 cuadros por segundo y otra a 60: la partida la espera y nadie pide el estado', n: 2, semilla: 27, ms: 60, jitter: 20, lentas: { 1: 25 }, pesa: 8000, rondas: 8, maxS: 400, atrasoMax: 1, espera: true },
  { nombre: 'lo mismo con el reloj de las pantallas 8 % rápido', n: 2, semilla: 27, ms: 60, jitter: 20, deriva: 0.08, lentas: { 1: 25 }, pesa: 8000, rondas: 8, maxS: 400, atrasoMax: 1, espera: true, sinRetroceso: true },
  { nombre: 'cuatro pantallas, una a 33 cuadros por segundo: la partida la espera', semilla: 27, ms: 60, jitter: 20, lentas: { 1: 30 }, pesa: 12_000, rondas: 8, maxS: 400, atrasoMax: 3, espera: true },
  { nombre: 'una pantalla a 20 cuadros por segundo y otra a 60: no se la espera, la otra no va más lenta', n: 2, semilla: 5, ms: 60, jitter: 20, lentas: { 1: 50 }, pesa: 8000, rondas: 8, maxS: 400, atrasoMax: 40, nadieFrena: true },
  { nombre: 'cuatro pantallas a 60, 60, 40 y 20 cuadros por segundo: se espera a la de 40 y no a la de 20', semilla: 27, ms: 60, jitter: 20, lentas: { 2: 25, 3: 50 }, pesa: 8000, rondas: 8, maxS: 600, atrasoMax: 40, alDia: [0, 1, 2] },
  { nombre: 'una pantalla a 28 cuadros por segundo y subidas de 12 s: lo que se sube se baja', semilla: 27, ms: 60, jitter: 20, lentas: { 1: 36 }, pesa: 12_000, rondas: 8, maxS: 400, atrasoMax: 40, sirven: true },
  { nombre: 'dos pantallas lentas que se traban 5 s: no se piden estados que llegan viejos', n: 2, semilla: 27, ms: 60, jitter: 20, lentas: { 0: 60, 1: 60 }, trabas: { 0: [200, 5000], 1: [150, 5000] }, pesa: 10_000, rondas: 8, maxS: 900, sirven: true },
  { nombre: 'si ninguna alcanza 60 cuadros por segundo, la partida va al ritmo de ellas', semilla: 29, ms: 60, jitter: 20, lentas: { 0: 20, 1: 22, 2: 20, 3: 20 }, rondas: 8, maxS: 400, atrasoMax: 9, corre: true },
  { nombre: 'una pantalla con cuadros de 10 ms y tirones de 150: sigue mostrando casi 60 por segundo', semilla: 47, lentas: { 0: 4, 1: 10, 2: 4, 3: 4 }, trabas: { 1: [400, 150] }, dibuja: 4, rondas: 4, fluida: 50 },
  { nombre: 'una pantalla con cuadros de 14 ms: no alcanza los 60, pero muestra los que hace', semilla: 47, lentas: { 0: 4, 1: 14, 2: 4, 3: 4 }, trabas: { 1: [400, 150] }, dibuja: 4, rondas: 4, fluida: 40 },
  { nombre: 'dos pantallas con cuadros de 17 ms en el tablero: muestran los que hacen, sin saltar de a 3', n: 2, escena: 'tablero', semilla: 47, lentas: { 0: 17, 1: 17 }, dibuja: 5, rondas: 4, fluida: 42 },
  { nombre: 'lo mismo en un minijuego: no queda más atrás (el toque propio se vería más tarde)', n: 2, escena: 'minijuego', semilla: 47, lentas: { 0: 17, 1: 17 }, dibuja: 5, rondas: 4, atrasoMed: 8 },
  { nombre: 'dos pantallas de 15 ms con tirones de 1,4 s (entrar al tablero): espera a que la partida frene en vez de correr', n: 2, escena: 'tablero', semilla: 47, lentas: { 0: 15, 1: 15 }, trabas: { 0: [300, 1400], 1: [300, 1400] }, dibuja: 5, rondas: 4, fluida: 31 },
  { nombre: 'dos pantallas a 12 cuadros por segundo con el reloj 8 % rápido y casi sin tocar el control: la partida no retrocede', n: 2, semilla: 3, ms: 60, jitter: 20, deriva: 0.08, quietas: { 0: 20, 1: 600 }, lentas: { 0: 70, 1: 85 }, pesa: 8000, rondas: 8, maxS: 600, sinFin: true, sinRetroceso: true },
  { nombre: 'la carga tapada no espera la hora: con 283 cuadros de 25 ms el tablero aparece a tiempo', n: 2, tapados: 283, escena: 'tablero', semilla: 47, lentas: { 0: 5, 1: (f) => (f < 283 ? 25 : 10) }, aTiempo: 300, fluida: 55, rehace: 5 },
  { nombre: 'alguien se va durante la carga: la CPU toma el asiento y nadie pide el estado', tapados: 283, semilla: 7, lentas: { 0: 2, 1: 25 }, abandono: 3500, aTiempo: 300, sinEstados: true },
  { nombre: 'un corte durante la carga: quien vuelve recibe un estado de después de destaparse', tapados: 283, semilla: 9, corte: [3500, 1500], vuelveEn: 1000 },
  { nombre: 'pausa durante la carga, con la red dentro del trabajador', tapados: 283, semilla: 17, puente: [1, 2], pausa: [3600, 3000] },
  { nombre: 'dos pantallas con la red dentro del trabajador (puente del wasm), corte y pausa', semilla: 17, ms: 80, jitter: 20, puente: [1, 2], corte: [6000, 3000], pausa: [12000, 3000] },
];
const barrido = process.env.ISLA_RED_SEMILLAS?.split('-').map(Number);
if (barrido) for (let s = barrido[0]; s <= barrido[1]; s++) casos.push({ nombre: `semilla ${s}`, semilla: s, n: 1 + (s % 4), ms: 40 + (s % 4) * 30, jitter: 10 + (s % 3) * 20, perdida: (s % 3) * 15, desfase: (s % 5) * 200, tirones: (s % 3) * 3, corte: s % 4 === 0 ? [5000, 3000] : null, carga: s % 5 === 0 ? 2000 : 0, tapados: s % 3 === 1 ? 283 : 0 });

// ISLA_RED_MEDIR=1: cuadros rehechos por cuadro simulado (lo que cuesta el rollback con el juego: cada uno es un cuadro del wasm) según la
// latencia y los ajustes de red.js, con el bot de puntero y acelerómetro que cambian en cada cuadro (docs/isla/EN-LINEA.md § Costo)
if (process.env.ISLA_RED_MEDIR) test('medir el costo del rollback', async () => {
  const ajustes = { antes: { adaptar: false, cuantiza: false, cadaSnap: 5, maxAtras: 180 }, adaptar: { cuantiza: false, cadaSnap: 5 }, 'adaptar+cuantizar': { cadaSnap: 5 },
    'adaptar+cuantizar, punto cada 2 (omisión)': {}, 'adaptar+cuantizar, punto cada cuadro': { cadaSnap: 1 } };
  const filas = [];
  for (const ms of [10, 30, 60, 100]) for (const [nombre, opciones] of Object.entries(ajustes)) {
    const { pantallas, srv } = await partidaVirtual({ semilla: 21, ms, jitter: 10, opciones });
    const r = pantallas.map((p) => p.red.rb.stats.cuadrosRehechos / p.red.rb.cuadro);
    const modo = (m) => { const [c, h] = pantallas.reduce((a, p) => { const x = p.red.dbg.costo[m] ?? [0, 0]; return [a[0] + x[0], a[1] + x[1]]; }, [0, 0]); return c ? +(h / c).toFixed(2) : null; };
    filas.push({ ida: `${ms}±10 ms`, ajustes: nombre, rehechosPorCuadro: +(r.reduce((a, b) => a + b, 0) / r.length).toFixed(2), peor: +Math.max(...r).toFixed(2), tablero: modo('tablero'), minijuego: modo('minijuego'),
      retraso: pantallas.map((p) => p.red.dbg.retraso).join('/'), movidos: pantallas.reduce((a, p) => a + p.red.dbg.movidos, 0), desvios: srv.desvios, fin: pantallas.every((p) => p.fin?.motivo === 'fin') });
  }
  console.table(filas);
});

for (const c of casos) {
  test(`isla en línea de punta a punta (virtual): ${c.nombre}`, async () => {
    const { pantallas, todas, srv, fines } = await partidaVirtual(c);
    const msg = () => JSON.stringify(todas.map((p) => ({ k: p.k, cuadro: p.red.rb.cuadro, dbg: { ...p.red.dbg, stats: undefined }, avisos: [...new Set(p.avisos)], errores: p.errores })));
    if (c.sinRetroceso) assert.deepEqual(todas.map((p) => p.retrocesos), todas.map(() => []), `nadie vuelve atrás: ${msg()}`);
    if (c.sinFin) { assert.equal(srv.desvios, 0, `sin desvíos: ${msg()}`); return; }   // con la entrada casi quieta el juego falso no termina
    assert.ok(pantallas.every((p) => p.fin?.motivo === 'fin'), `todas reciben il.fin: ${msg()}`);
    assert.equal(fines.length, 1, 'el servidor escribe el resultado una vez');
    assert.ok(pantallas.every((p) => JSON.stringify(p.fin.resultado) === JSON.stringify(fines[0])));
    // el resultado con consenso es el de cada simulación (todas terminaron igual)
    // (la que carga un estado frena el final a lo más FIN_ESPERA_MS: puede recibir il.fin sin haber llegado)
    assert.ok(pantallas.every((p) => ((c.sirven || c.nadieFrena) && !p.sim.fin()) || JSON.stringify(p.sim.fin()) === JSON.stringify(fines[0])));
    if (c.desvio) assert.ok(srv.desvios >= 1 && todas[Math.min(1, todas.length - 1)].red.dbg.snaps >= 1, `el desvío se detecta y se repara: ${msg()}`);
    else assert.equal(srv.desvios, 0, `sin desvíos: ${msg()}`);
    if (c.corte && c.corte[1] < RECONEXION_MS) assert.ok(todas[Math.min(1, todas.length - 1)].red.dbg.snaps >= 1, 'quien vuelve carga una instantánea');
    if (c.corte && c.corte[1] > RECONEXION_MS) assert.ok(srv.cpu.has(todas[Math.min(1, todas.length - 1)].yo), 'tras la gracia la CPU toma el asiento');
    if (c.corte && c.corte[1] > RECONEXION_MS) assert.deepEqual(todas[Math.min(1, todas.length - 1)].finales, ['fuera'], 'quien vuelve tarde se entera una vez de que quedó fuera');
    if (c.abandono) assert.ok(srv.cpu.has(todas[(c.n ?? 4) - 1].yo), 'la CPU toma el asiento de quien sale');
    if (c.atrasoMax) { const peor = Math.max(...todas.flatMap((p) => p.atrasos)) / 60; assert.ok(peor < c.atrasoMax, `${peor.toFixed(1)} s atrás`); }
    if (c.atrasoMed) for (const p of todas) { const m = [...p.atrasos].sort((x, y) => x - y)[p.atrasos.length >> 1]; assert.ok(m <= c.atrasoMed, `${m} cuadros atrás`); }
    if (c.fluida) { const v = todas[1].vistos.filter((x) => x >= todas[1].destapa), porS = (1000 * v.length) / (v.at(-1) - v[0]); assert.ok(porS >= c.fluida, `muestra ${porS.toFixed(0)} por segundo`); }
    if (c.aTiempo) for (const p of pantallas) { const tarde = p.destapa - (srv.start.startsAt + c.tapados * DT); assert.ok(tarde >= 0 && tarde < c.aTiempo, `se destapa ${Math.round(tarde)} ms tarde`); }
    if (c.rehace) for (const p of todas) assert.ok(p.rehechos <= c.rehace, `rehace ${p.rehechos} cuadros en los 2 s tras destaparse`);
    if (c.vuelveEn) { const hora = srv.start.startsAt + c.tapados * DT, f = Math.min(...todas.flatMap((p) => p.subio ?? [])); assert.ok(f >= c.tapados - 1 && todas[1].cargo < hora + c.vuelveEn, `estado del cuadro ${f}, cargado ${Math.round(todas[1].cargo - hora)} ms después`); }
    if (c.sinEstados) assert.ok(pantallas.every((p) => !p.red.dbg.snaps), `nadie pide el estado: ${msg()}`);
    if (c.sirven) { const suma = (k) => todas.reduce((n, p) => n + p.red.dbg[k], 0); assert.ok(suma('snaps') && suma('subidas') <= 2 * suma('snaps') + 1, `suben ${suma('subidas')}, bajan ${suma('snaps')}`); }
    if (c.espera) assert.ok(todas.every((p) => !p.red.dbg.snaps && !p.red.dbg.movidos && !p.avisos.includes('sigue')), `sin puestas al día ni registros movidos: ${msg()}`);
    if (c.alDia) assert.deepEqual(todas.map((p) => p.red.dbg.snaps === 0), todas.map((_, k) => c.alDia.includes(k)), `solo la que va bajo 30 pide el estado: ${msg()}`);
    if (c.nadieFrena) assert.ok(srv.startsAt - srv.start.startsAt < 2000, `la hora se corrió ${srv.startsAt - srv.start.startsAt} ms: ${msg()}`);
    if (c.corre) assert.ok(srv.startsAt > srv.start.startsAt && todas.every((p) => !p.avisos.includes('sigue')), `corre la hora sin avisos: ${msg()}`);
    if (c.pausa) assert.ok(pantallas.every((p) => p.red.dbg.pausas >= 1));
    if (c.carga) assert.ok(todas[Math.min(2, todas.length - 1)].red.dbg.cargas >= 1 && pantallas.every((p) => p.red.dbg.pausas >= 1), `todas esperan la carga: ${JSON.stringify(todas.map((p) => [p.k, p.red.dbg.cargas, p.red.dbg.pausas, p.avisos.filter((x) => x !== 'voto')]))}`);
  });
}

// sala de n personas sobre el servidor real, con hub falso y reloj a mano (sin pantallas)
function salaDe(n, mg = null) {
  let t = 1_000_000;
  const handlers = new Map(), hooks = { close: [] }, fines = [];
  const enviados = [];
  const hub = { on: (k, fn) => handlers.set(k, fn), send: (c, msg) => enviados.push(msg), allow: () => true, profileOf: (id) => ({ username: `u${id}` }), broadcastPresence: () => {}, notify: () => 0, hooks, screensOf: () => [] };
  const isla = createIslaSalas({ hub, db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({ changes: 1 }) }) }, clock: () => t, tick: false, alTerminar: (sala, r) => fines.push(r) });
  const conns = Array.from({ length: n }, (_, i) => ({ userId: i + 1, ws: { open: true } })), [a, b] = conns;
  const m = (tipo, conn, msg = {}) => handlers.get(tipo)(conn, msg);
  m('il.create', a, { visibility: 'private', ...(mg ? { modo: 'minijuegos', mg } : {}) });
  const code = isla.roomOf(1);
  for (const c of conns.slice(1)) { m('il.join', c, { code }); m('il.ready', c); }
  m('il.start', a);
  const sala = isla.sala(code);
  const hora = (f) => { t = sala.startsAt + (f + 8.5) * DT; }, ir = (f) => { hora(f); isla.avanzar(code); };
  return { a, b, conns, m, sala, ir, hora, isla, fines, enviados, cortar: (conn) => { for (const fn of hooks.close) fn(conn); } };
}
const salaDeDos = () => salaDe(2);

test('la referencia que tarda más de 8 s en subir su estado: se acepta igual si nadie subió uno más nuevo', () => {
  const { conns: [, , c], m, sala, ir, isla, enviados } = salaDe(3), piden = () => enviados.filter((x) => x.t === 'il.sube').length;
  const subir = (userId, f) => isla.subirInstantanea(userId, { partida: sala.partida, f, bytes: new Uint8Array(4) });
  ir(600); m('il.snap', c, { partida: sala.partida });
  assert.equal(sala.sube.s, 0);
  ir(1200);   // 10 s: se le pide a la otra
  assert.equal(sala.sube.s, 1);
  assert.equal(subir(3, 599), false, 'a quien espera el estado no se le acepta');
  assert.equal(subir(1, 599), true, 'la tardía vale');
  assert.equal(enviados.filter((x) => x.t === 'il.snap').at(-1).f, 599);
  assert.equal(subir(2, 629), false, 'ya no hace falta');
  // si entretanto la que subía se desvió (pide el estado), lo que venía en camino no vale
  ir(2400); m('il.snap', c, { partida: sala.partida });
  const s = sala.sube.s, antes = piden();
  m('il.snap', { userId: s + 1, ws: { open: true } }, { partida: sala.partida });
  assert.equal(piden(), antes + 1);
  assert.equal(subir(s + 1, 2000), false);
});

test('el estado que ya está llegando tiene 45 s; si se corta a medio camino, se le pide a otra', async () => {
  const { conns: [, , c], m, sala, ir, isla } = salaDe(3);
  ir(600); m('il.snap', c, { partida: sala.partida });
  isla.llegaInstantanea(2, sala.partida);   // no es a quien se le pidió
  assert.ok(!sala.sube.llega);
  isla.llegaInstantanea(1, sala.partida);
  ir(600 + 40 * 60);
  assert.equal(sala.sube.s, 0, 'a los 40 s se le sigue esperando');
  ir(600 + 46 * 60);
  assert.equal(sala.sube.s, 1);
  const subida = Object.assign(new PassThrough(), { headers: {} });
  const r = rutasIsla(isla).find((x) => x.method === 'POST' && x.path.endsWith('instantanea')).handler({ query: new URLSearchParams({ partida: sala.partida, f: 599 }), req: subida, user: { user_id: 2 } });
  assert.ok(sala.sube.llega);
  subida.destroy(new Error('corte')); await assert.rejects(r, /corte/);
  assert.equal(sala.sube, null, 'no queda otra: sirve la guardada');
  assert.equal(sala.esperan.size, 0);
});

test('la subida periódica: cada 5 minutos con varias personas conectadas; cada minuto si queda una sola', () => {
  const { b, m, sala, ir, isla, enviados, cortar } = salaDe(2), piden = () => enviados.filter((x) => x.t === 'il.sube').length;
  ir(3700); assert.equal(piden(), 0);
  cortar(b); ir(3760);
  assert.equal(piden(), 1, 'queda una sola: se le pide en el acto');
  assert.equal(isla.subirInstantanea(1, { partida: sala.partida, f: 3749, bytes: new Uint8Array(4) }), true);
  ir(3749 + 3590); assert.equal(piden(), 1);
  ir(3749 + 3640); assert.equal(piden(), 2);
});

test('quien pide solo por ir atrás: si nadie va más adelante no se sube nada (il.solo); si alguien va al día, sí', () => {
  const { conns: [a, b, c], m, sala, ir, enviados } = salaDe(3), piden = () => enviados.filter((x) => x.t === 'il.sube').length;
  ir(600);
  const antes = piden();
  for (const x of [a, b, c]) m('il.va', x, { partida: sala.partida, atraso: 400 });
  m('il.snap', c, { partida: sala.partida, atraso: 420 });
  assert.equal(piden(), antes);
  assert.equal(enviados.at(-1).t, 'il.solo');
  assert.equal(sala.esperan.size, 0);
  ir(800);
  m('il.va', a, { partida: sala.partida, atraso: 5 });
  m('il.snap', c, { partida: sala.partida, atraso: 420 });
  assert.equal(piden(), antes + 1);
  assert.equal(sala.sube.s, 0, 'a la que va al día');
  // sin atraso (desvío, vuelta de un corte o página anterior) siempre se sube
  ir(1000);
  m('il.va', a, { partida: sala.partida, atraso: 400 });
  m('il.snap', b, { partida: sala.partida });
  assert.ok(sala.esperan.has(1));
});

test('la referencia que sigue jugando tiene 20 s para empezar a subir; la que calla, 8', () => {
  const { conns: [a, , c], m, sala, ir } = salaDe(3);
  ir(600); m('il.snap', c, { partida: sala.partida });
  const va = (f) => { ir(f); m('il.va', a, { partida: sala.partida, atraso: 5 }); };
  for (let x = 2; x <= 14; x += 2) va(600 + x * 60);
  assert.equal(sala.sube.s, 0, 'sigue jugando: se la espera');
  ir(600 + 18 * 60);
  assert.equal(sala.sube.s, 1, 'calló 4 s: se le pide a otra');
});

test('quien pide solo por ir atrás: una pantalla trabada no pasa por ir al día, y cuenta lo que se avanza mientras sube', () => {
  const { conns: [a, b], m, sala, ir, isla, enviados } = salaDe(2), piden = () => enviados.filter((x) => x.t === 'il.sube').length;
  const va = (x, c) => m('il.va', x, { partida: sala.partida, atraso: sala.frente - c, c }), pide = (c) => m('il.snap', b, { partida: sala.partida, atraso: sala.frente - c, c });
  ir(600); va(a, 590); va(b, 200);
  ir(1200); pide(560);
  assert.equal(piden(), 0, 'la otra quedó en el 590');
  va(a, 1190); ir(1300); pide(600);
  assert.equal(piden(), 1);
  ir(1700); va(b, 900);   // avanzó 300 mientras subía
  assert.equal(isla.subirInstantanea(1, { partida: sala.partida, f: 1190, bytes: new Uint8Array(4) }), true);
  ir(1900); va(a, 1890); pide(1600);
  assert.equal(piden(), 1, '290 de ventaja no alcanzan');
  ir(2100); va(a, 2090); pide(1700);
  assert.equal(piden(), 2, '390, sí');
});

test('nivel de la CPU: lo elige el anfitrión en la sala y llega a todas en il.start', () => {
  const s = salaDeDos();
  assert.equal(s.sala.start.nivel, 1, 'por omisión');
  s.m('il.leave', s.b); s.m('il.leave', s.a);
  s.m('il.create', s.a, { visibility: 'private' });
  s.enviados.length = 0;
  s.m('il.nivel', s.a, { nivel: 2 });
  assert.equal(s.enviados.find((x) => x.t === 'il.state').sala.nivel, 2);
  for (const nivel of [3, -1, 1.5, '2']) assert.throws(() => s.m('il.nivel', s.a, { nivel }), undefined, `nivel ${nivel}`);
  s.m('il.join', s.b, { code: s.enviados.find((x) => x.t === 'il.state').sala.code });
  assert.throws(() => s.m('il.nivel', s.b, { nivel: 0 }), undefined, 'solo el anfitrión');
  s.m('il.ready', s.b); s.enviados.length = 0; s.m('il.start', s.a);
  assert.equal(s.enviados.find((x) => x.t === 'il.start').nivel, 2);
});

test('sala de minijuegos: el anfitrión elige, llega a todas en il.start y uno de 1 contra 1 no admite tres personas', () => {
  const s = salaDe(3), [, , c3] = s.conns;
  assert.throws(() => s.m('il.mg', s.a, { mg: 441 }), undefined, 'en una sala de Isla Aventura no se elige');
  for (const c of s.conns) s.m('il.leave', c);
  s.m('il.create', s.a, { modo: 'minijuegos' });
  const { code } = s.enviados.findLast((x) => x.t === 'il.state').sala;
  for (const c of [s.b, c3]) { s.m('il.join', c, { code }); s.m('il.ready', c, { ready: true }); }
  assert.throws(() => s.m('il.start', s.a), undefined, 'sin elegir no empieza');
  for (const mg of [441.5, '441', 99, 201, 500]) assert.throws(() => s.m('il.mg', s.a, { mg }), undefined, `mg ${mg}`);
  assert.throws(() => s.m('il.mg', s.a, { mg: 499 }), { code: 'minijuego_pronto' });
  assert.throws(() => s.m('il.mg', s.b, { mg: 441 }), undefined, 'solo el anfitrión');
  assert.throws(() => s.m('il.mg', s.a, { mg: 104 }), { code: 'muchos_jugadores' });
  s.m('il.mg', s.a, { mg: 441 });
  s.m('il.start', s.a);
  assert.equal(s.enviados.findLast((x) => x.t === 'il.start').mg, 441);
  assert.throws(() => s.m('il.create', s.a, { modo: 'otro' }));
});

test('sala de minijuegos: al crear se valida la selección, unirse no la cambia y un duelo no ofrece un tercer lugar', () => {
  const { m, a, b, conns, isla, enviados } = salaDe(3);
  for (const c of conns) m('il.leave', c);
  m('il.create', a, { visibility: 'public', modo: 'minijuegos', mg: 104 });
  const code = isla.roomOf(1);
  for (const dato of [{ modo: 'aventura', mg: 441 }, { modo: 'minijuegos', mg: '104' }, { modo: 'minijuegos', mg: 499 }]) {
    assert.throws(() => m('il.create', a, dato));
    assert.equal(isla.roomOf(1), code);
  }
  const ver = () => isla.list(3).find((s) => s.code === code);
  assert.equal(ver().mg, 104);
  assert.equal(ver().maxJugadores, 2);
  assert.equal(ver().canPlay, true);
  m('il.join', b, { code, mg: 441 });
  assert.equal(isla.get(code).mg, 104);
  assert.equal(ver().canPlay, false);
  assert.throws(() => m('il.join', conns[2], { code }), { code: 'sala_llena' });
  m('il.ready', b, { mg: 104 });
  m('il.mg', a, { mg: 300 });
  assert.equal(ver().canPlay, true);
  assert.equal(ver().maxJugadores, 4);
  m('il.ready', b, { mg: 104 });
  assert.throws(() => m('il.start', a), { code: 'no_listos' }, 'no vale el listo atrasado del duelo');
  m('il.ready', b, { mg: 300 });
  m('il.start', a);
  assert.equal(enviados.findLast((x) => x.t === 'il.start').mg, 300);
});

for (const [mg, n] of [[104, 1], [104, 2], [300, 3], [441, 4]]) {
  test(`minijuego ${mg} con ${n} ${n === 1 ? 'persona' : 'personas'}: CPU de relleno y reconexión al mismo juego`, () => {
    const { m, a, sala, isla, enviados, cortar } = salaDe(n, mg);
    const { code, start } = sala;
    assert.equal(start.humanos, n);
    assert.deepEqual(start.asientos.map((s) => !!s.cpu), [0, 1, 2, 3].map((i) => i >= n));
    cortar(a);
    const otra = { userId: a.userId, ws: { open: true } };
    m('il.list', otra);
    const { mia } = enviados.at(-1);
    assert.equal(mia.mg, mg);
    assert.equal(mia.code, code);
    assert.equal(mia.seed, start.seed);
    assert.deepEqual(mia.asientos, start.asientos);
    m('il.snap', otra, { partida: mia.partida });
    assert.equal(enviados.at(-1).t, n === 1 ? 'il.snap' : 'il.sube');
    assert.equal(isla.sala(code).cpu.size, 0);
  });
}

test('minijuegos: si el anfitrión se corta justo al final, la siguiente partida no espera su listo', () => {
  const { a, b, m, sala, ir, cortar, isla } = salaDe(2, 104);
  ir(100);
  m('il.fin', b, { partida: sala.partida, f: 59, r: { puesto: [1, 2, null, null] } });
  cortar(a);
  assert.equal(sala.status, 'lobby');
  assert.equal(isla.roomOf(a.userId), null);
  assert.equal(sala.hostId, b.userId);
  m('il.start', b);
  assert.equal(sala.humanos, 1);
  assert.equal(sala.start.mg, 104);
});

test('minijuegos: se conserva la sala durante el corte y se libera el puesto a los 60 segundos', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { a, b, m, isla, enviados, cortar } = salaDe(2);
  m('il.leave', b); m('il.leave', a);
  m('il.create', a, { modo: 'minijuegos', mg: 104 });
  const code = isla.roomOf(a.userId);
  cortar(a);
  t.mock.timers.tick(RECONEXION_MS - 1);
  const nueva = { userId: a.userId, ws: { open: true } };
  m('il.list', nueva);
  assert.equal(enviados.at(-1).espera, code);
  m('il.join', nueva, { code });
  assert.equal(isla.get(code).mg, 104);
  m('il.join', b, { code });
  m('il.ready', b, { mg: 104 });
  cortar(b);
  assert.equal(isla.get(code).players[1].reconectando, true);
  assert.throws(() => m('il.start', nueva), { code: 'no_listos' });
  t.mock.timers.tick(RECONEXION_MS);
  assert.equal(isla.get(code).players.length, 1);
  m('il.start', nueva);
  assert.equal(isla.sala(code).start.humanos, 1);
});

test('el mismo motor: entra solo quien trae la marca de la sala, y va en il.start para quien vuelve', () => {
  const { a, b, m, isla, enviados } = salaDeDos();
  m('il.leave', b); m('il.leave', a);
  m('il.create', a, { visibility: 'private', motor: 'recomp54:1451d12-19b' });
  const code = isla.roomOf(1);
  for (const motor of ['recomp:1451d12-19b', undefined, 7, 'x'.repeat(81)]) assert.throws(() => m('il.join', b, { code, motor }), (e) => e.code === 'otro_motor', `motor ${motor}`);
  assert.equal(isla.sala(code).players.length, 1);
  m('il.join', b, { code, motor: 'recomp54:1451d12-19b' }); m('il.ready', b); enviados.length = 0; m('il.start', a);
  assert.equal(enviados.find((x) => x.t === 'il.start').motor, 'recomp54:1451d12-19b');
  m('il.list', b);
  assert.equal(enviados.findLast((x) => x.t === 'il.salas').mia.motor, 'recomp54:1451d12-19b');
});

// isla-re-astra 23-12 04:54: si quienes faltan por votar el final se van o se cortan DESPUÉS del voto de las demás, la sala cierra igual
for (const corte of [false, true]) {
  test(`el final cierra si la que faltaba por votar ${corte ? 'se corta' : 'se va'} después del voto`, () => {
    const { a, b, m, sala, ir, fines, cortar } = salaDeDos();
    ir(100);
    m('il.fin', a, { partida: sala.partida, f: 59, r: { puestos: [0, 1, 2, 3] } });
    assert.equal(sala.status, 'playing', 'falta el voto de la otra');
    if (corte) cortar(b); else m('il.leave', b);
    assert.equal(sala.status, 'lobby');
    assert.deepEqual(fines, [{ puestos: [0, 1, 2, 3] }]);
  });
}

// sala de 1 contra 3 (25-12): el teléfono lento bajaba el estado justo al terminar y volvía a la sala sin ver el resultado
test('el final espera a quien está bajando el estado, y a lo más FIN_ESPERA_MS si no le llega', () => {
  for (const llega of [true, false]) {
    const { a, b, m, sala, ir, isla, fines } = salaDeDos(), fin = { partida: sala.partida, f: 59, r: { puesto: [1, 2, 3, 4] } };
    ir(100); m('il.snap', b, { partida: sala.partida });
    m('il.fin', a, fin);
    assert.equal(sala.status, 'playing', 'la otra todavía no ve el final');
    if (llega) {
      isla.subirInstantanea(1, { partida: sala.partida, f: 89, bytes: new Uint8Array(4) });
      ir(130); assert.equal(sala.status, 'playing', 'ya tiene el estado: falta que llegue al final');
      m('il.fin', b, fin);
    } else {
      ir(100 + (FIN_ESPERA_MS - 1000) / DT); assert.equal(sala.status, 'playing');
      ir(101 + FIN_ESPERA_MS / DT);
    }
    assert.equal(sala.status, 'lobby'); assert.equal(fines.length, 1);
  }
});

// isla-re-astra 22-12 18:05: cortarse o irse en medio de un gesto (A + 3,5 g ya repartido para cuadros futuros) no deja el canal activo
for (const corte of [false, true]) {
  test(`${corte ? 'corte' : 'abandono'} con un gesto ya repartido para cuadros futuros: el canal no se reactiva`, () => {
    const { b, m, sala, ir, cortar } = salaDeDos();
    ir(3);
    const gesto = Buffer.from(empaquetar({ buttons: 0x800, pointer_valid: true, pointer_x: 0.25, pointer_y: -0.1, motion_valid: true, accel: [0, 0, 3.5] })).toString('hex');
    m('il.in', b, { partida: sala.partida, d: [[sala.frente + 2, gesto], [sala.frente + 3, gesto]] });
    if (corte) cortar(b); else m('il.leave', b);
    const regs = sala.regs[1], ultimo = regs[regs.length - 1];
    assert.ok(regs.every((r) => r === ultimo || r[0] < ultimo[0]), `nada después del ${corte ? 'quieto' : 'relevo'}: ${JSON.stringify(regs)}`);
    if (!corte) { assert.equal(ultimo[1], 'cpu'); return; }
    const q = desempaquetar(Uint8Array.from(Buffer.from(ultimo[1], 'hex')));
    assert.equal(q.buttons, 0);
    assert.equal(q.motion_valid, false, 'reposo: sin movimiento válido');
    assert.deepEqual(q.accel, [0, 0, 0]);
    assert.ok(q.pointer_valid && q.pointer_x === 0.25, 'el puntero se queda donde estaba');
  });
}

// el menú del anfitrión pausa a todos: si se va o no vuelve de un corte, las demás siguen
for (const corte of [false, true]) {
  test(`el anfitrión pausa y ${corte ? 'no vuelve de un corte' : 'sale'}: la partida sigue para las demás`, () => {
    const { a, m, sala, ir, enviados, cortar } = salaDeDos();
    ir(100);
    m('il.pausa', a, { partida: sala.partida, pausa: true });
    ir(300);
    assert.ok(sala.pausa && sala.frente < 200, 'en pausa');
    if (corte) { cortar(a); ir(300 + (RECONEXION_MS + 1000) / DT); } else m('il.leave', a);
    assert.equal(sala.pausa, null);
    assert.ok(enviados.some((x) => x.t === 'il.sigue'));
    const antes = sala.frente;
    ir(antes + 300);
    assert.ok(sala.frente > antes + 200, `el frente avanza: ${antes} → ${sala.frente}`);
  });
}

test('pausa por votos: cerrar el menú retira el voto, y al soltarla uno de la mayoría la partida sigue', () => {
  const { conns: [a, b, c, d], m, sala, ir } = salaDe(4);
  const menu = (conn, pausa) => m('il.pausa', conn, { partida: sala.partida, pausa });
  ir(100);
  for (const x of [b, c]) { menu(x, true); menu(x, false); }
  menu(d, true);
  assert.equal(sala.pausa, null, 'un solo menú abierto de cuatro no pausa');
  menu(b, true); menu(c, true);
  assert.ok(sala.pausa, 'tres de cuatro pausan');
  menu(c, false);
  assert.equal(sala.pausa, null, 'dos de cuatro ya no la sostienen');
  menu(a, true); menu(b, false);
  assert.ok(sala.pausa, 'la del anfitrión no la suelta otro solo');
  menu(a, false);
  assert.equal(sala.pausa, null);
});

test('el anfitrión recarga en pausa: al volver (sin menú) la partida sigue', () => {
  const { a, m, sala, ir, cortar } = salaDeDos();
  ir(100);
  m('il.pausa', a, { partida: sala.partida, pausa: true });
  ir(300); cortar(a); ir(600);
  assert.ok(sala.pausa, 'durante el corte las demás esperan');
  m('il.snap', { userId: 1, ws: { open: true } }, { partida: sala.partida });
  assert.equal(sala.pausa, null);
});

// sala de 4 en el Air, 24-12 20:31: el segundo corte de una pantalla se medía desde el primero; sin nadie más conectado, la excepción botaba el servidor
test('segundo corte de la misma pantalla, pasada la gracia del primero: vuelve a tener su minuto', () => {
  const { a, b, m, sala, ir, cortar } = salaDeDos();
  ir(100); cortar(b); ir(200);
  const b2 = { userId: 2, ws: { open: true } };
  m('il.snap', b2, { partida: sala.partida });
  const tarde = 200 + (RECONEXION_MS + 5000) / DT;
  ir(tarde);
  cortar(b2);
  assert.ok(!sala.cpu.has(1), 'conserva su asiento');
  ir(tarde + (RECONEXION_MS - 1000) / DT);
  assert.ok(!sala.cpu.has(1), 'durante todo el minuto');
  ir(tarde + (RECONEXION_MS + 1000) / DT);
  assert.ok(sala.cpu.has(1), 'y después la CPU lo toma');
  m('il.leave', a);
  assert.equal(sala.status, 'lobby');
});
test('la última conectada se corta por segunda vez: la sala la espera, sin excepción', () => {
  const { a, b, m, sala, ir, cortar } = salaDeDos();
  ir(100); cortar(a); ir(200);
  const a2 = { userId: 1, ws: { open: true } };
  m('il.snap', a2, { partida: sala.partida });
  m('il.leave', b);
  const tarde = 200 + (RECONEXION_MS + 5000) / DT;
  ir(tarde); cortar(a2);
  assert.equal(sala.status, 'playing');
  ir(tarde + (RECONEXION_MS + 1000) / DT);
  assert.equal(sala.status, 'lobby');
});
test('la última conectada se va justo cuando vence la gracia de la otra: la sala termina, sin excepción', () => {
  const { a, b, m, sala, ir, hora, cortar } = salaDeDos();
  ir(100); cortar(b);
  hora(100 + (RECONEXION_MS + 1000) / DT);
  m('il.leave', a);
  assert.equal(sala.status, 'lobby');
});
