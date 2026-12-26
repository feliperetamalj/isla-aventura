// Banco del e2e de la red de Isla Aventura (scripts/e2e-isla-red.mjs): la pantalla real (net/red.js + ws.js + instantáneas por HTTP)
// con el simulador falso (net/simfalso.js) y un bot. El script la maneja con window.islaPrueba; ?carga=ms atrasa cada archivo del juego.
import { WSClient } from '../../ws.js';
import { crearRedIsla } from './red.js';
import { crearSimFalso } from './simfalso.js';
import { empaquetar } from '../input/muestra.js';

const q = new URLSearchParams(location.search), carga = +(q.get('carga') ?? 0);
const ws = new WSClient().connect();
const p = { ws, sala: null, start: null, fin: null, avisos: [], errores: [], fallas: [], pasoMs: [], red: null, hello: false };
ws.on('hello', () => { p.hello = true; });
ws.on('il.state', (m) => { p.sala = m.sala; });
ws.on('error', (m) => p.errores.push(m.code ?? m.message));
ws.on('il.fin', (m) => { p.fin = m; });
ws.on('il.start', (start) => (q.get('motor') === 'wasm' ? conWasm(start) : conSimulador(start)));
// con el juego real: crearIsla (trabajador, sin sonido) y la red dentro del trabajador (net/enlinea.js → net/trabajadorRed.js)
// ?dibujar=1: con imagen; ?remoto=1: el dibujo en el segundo trabajador (recomp/dibujante.js); ?fps=1: con los contadores de isla.diag()
async function conWasm(start) {
  p.start = start;
  const yo = p.yo = start.asientos.findIndex((a) => a.username === q.get('u'));
  const { crearIsla } = await import('../recomp/isla.js');
  const { islaEnLinea } = await import('./enlinea.js');
  let canvas = null;
  if (q.get('dibujar') === '1') document.body.append(canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 }));
  const motor = await crearIsla({ base: '/assets/isla/recomp/', disco: '/assets/isla/disco/', canvas, sonido: null,
    // como shell/play.js: directo al tablero, todas piden lo mismo (aquí con Mii invitados); quien se reincorpora ya lo trae en el estado
    arranque: start.reanudar ? null : { humanos: start.humanos, nivel: start.nivel ?? 1, mii: [0, 1, 2, 3].map((c) => (c < start.humanos ? 0x10000 + c : 0)), nueva: true,
      ...(start.mg ? { mg: start.mg, solo: start.seed % start.humanos } : {}) },
    env: q.get('remoto') === '1' ? { WP_GX_REMOTO: '1' } : {}, alEvento: (e) => { if (e.tipo === 'error') p.fallas.push(e.error); } });
  p.motor = motor;
  const isla = await islaEnLinea({ isla: motor, ws, start, yo, reanudar: !!start.reanudar, alEvento: (e) => { if (e.tipo === 'escena') p.escena = e.escena; if (e.tipo === 'arranque' && e.estado >= 3) p.fallas.push(`no entró directo al tablero (estado ${e.estado})`); if (e.tipo === 'fin') p.fin = e.enLinea; else p.avisos.push(e.aviso?.tipo ?? e.tipo); } });
  p.isla = isla; p.pausa = (q) => isla.pausa(q);
  let f = 0, ocupado = false;
  // bot: A cada 40 cuadros (avanza menús y lanza el dado); el puntero cambia de sitio cada 90, entre los del icono «Apunta a tu Mii» y, en las
  // instrucciones, «Comenzar» (los de pipeline/isla/recomp/estado/robot.mjs): la entrada cambia poco, como una persona
  const SITIOS = [[0, -0.11], [-0.52, -0.35], [0.52, -0.35], [-0.52, 0.35], [0.52, 0.35]], COMENZAR = [0.44, 0.72];
  const bot = (k) => {
    const [x, y] = p.escena === 'inst' ? COMENZAR : SITIOS[(Math.floor(k / 90) + yo) % SITIOS.length];
    return empaquetar({ buttons: (k + yo * 9) % 40 < 3 ? 0x800 : 0, pointer_valid: true, pointer_x: x, pointer_y: y, motion_valid: true, accel: [0, 0, 1] });
  };
  // huecos: ratos de más de 3 s sin ningún tic (la página suspendida); si la prueba no la oye y no hay hueco, falló el enlace con el navegador
  let tic = performance.now(); p.huecos = [];
  setInterval(async () => {
    const ya = performance.now(); if (ya - tic > 3000) p.huecos.push(Math.round((ya - tic) / 1000)); tic = ya;
    if (ocupado) return;
    ocupado = true;
    const t = performance.now();
    // una excepción del motor sale como error de la página (falla de la prueba), pero la partida sigue y se ve qué pasa después
    try { isla.entrada(yo, bot(f++)); await isla.cuadro(); p.pasoMs.push(performance.now() - t); } finally { ocupado = false; }
  }, 1000 / 60);
  p.dbgWasm = async () => (await motor.red('dbg')).dbg;
}
function conSimulador(start) {
  p.start = start;
  const yo = start.asientos.findIndex((a) => a.username === q.get('u'));
  const tiene = new Map();
  const tengo = (a) => { if (!carga) return true; if (!tiene.has(a)) tiene.set(a, performance.now() + carga); return performance.now() >= tiene.get(a); };
  const sim = crearSimFalso({ semilla: start.seed, humanos: start.humanos, rondas: +(q.get('rondas') ?? 3), tengo });
  const bot = (f) => { const w = Math.sin((f + yo * 37) / 40); return empaquetar({ buttons: (f + yo * 7) % 24 < 3 ? 0x800 : 0, pointer_valid: true, pointer_x: w, pointer_y: -w / 2, motion_valid: true, accel: [w / 3, 0, 1] }); };
  if (q.get('dbg')) { p.envs = []; p.movs = []; p.ins = []; const se = ws.send.bind(ws); ws.send = (m) => { if (m.t === 'il.in') for (const r of m.d) p.envs.push([r[0], r[1].slice(8, 12)]); se(m); }; ws.on('il.mov', (m) => p.movs.push([m.de, m.a])); ws.on('il.in', (m) => { if (m.s === 0) for (const r of m.d) p.ins.push([r[0], r[1].slice(8, 12)]); });
    p.log = {}; const cu = sim.cuadro; sim.cuadro = (e, r) => { p.log[sim.cuadroActual] = e.map((x) => (x ? [...x].map((v) => v.toString(16).padStart(2, '0')).join('').slice(0, 12) : '-')).join(','); cu(e, r); }; }
  p.red = crearRedIsla({ ws, start, yo, sim, entrada: bot, reanudar: !!start.reanudar });
  p.red.on('aviso', (a) => p.avisos.push(a.tipo));
  p.yo = yo; p.sim = sim; p.pausa = (q) => p.red.pausa(q);
  setInterval(() => {
    const t = performance.now();
    p.red.paso();
    p.pasoMs.push(performance.now() - t);
    document.getElementById('estado').textContent = `asiento ${yo} · cuadro ${p.red.rb.cuadro} · atraso ${p.red.atraso()} · ${JSON.stringify({ ...p.red.dbg, stats: p.red.rb.stats })}${p.fin ? '\nFIN ' + JSON.stringify(p.fin.resultado) : ''}`;
  }, 1000 / 60);
}
// resumen para el script (sin funciones ni objetos grandes)
p.resumen = async () => {
  const dbgW = p.dbgWasm ? await p.dbgWasm() : null;
  const ms = p.pasoMs.slice().sort((a, b) => a - b);
  return { yo: p.yo, cuadro: dbgW ? dbgW.cuadro : p.red?.rb.cuadro, fin: p.fin, finLocal: p.sim?.fin() ?? null, dbg: dbgW ?? (p.red && { ...p.red.dbg, stats: { ...p.red.rb.stats } }), avisos: [...new Set(p.avisos)], errores: p.errores, fallas: p.fallas, huecos: p.huecos ?? [], escena: p.escena ?? null,
    dibujo: p.motor?.dibujo ?? null, diag: p.motor?.diag() ?? null,   // diag: lo acumulado desde el resumen anterior
    paso: ms.length ? { prom: ms.reduce((a, b) => a + b, 0) / ms.length, p99: ms[Math.floor(ms.length * 0.99)], max: ms[ms.length - 1] } : null };
};
window.islaPrueba = p;
