// Banco del e2e de la red de Isla Aventura (scripts/e2e-isla-red.mjs): la pantalla real (net/red.js + ws.js + instantáneas por HTTP)
// con el simulador falso (net/simfalso.js) y un bot. El script la maneja con window.islaPrueba; ?carga=ms atrasa cada archivo del juego.
import { WSClient } from '../../ws.js';
import { crearRedIsla } from './red.js';
import { crearSimFalso } from './simfalso.js';
import { empaquetar } from '../input/muestra.js';

const q = new URLSearchParams(location.search), carga = +(q.get('carga') ?? 0);
const ws = new WSClient().connect();
const p = { ws, sala: null, start: null, fin: null, avisos: [], errores: [], pasoMs: [], red: null, hello: false };
ws.on('hello', () => { p.hello = true; });
ws.on('il.state', (m) => { p.sala = m.sala; });
ws.on('error', (m) => p.errores.push(m.code ?? m.message));
ws.on('il.fin', (m) => { p.fin = m; });
ws.on('il.start', (start) => {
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
  p.yo = yo; p.sim = sim;
  setInterval(() => {
    const t = performance.now();
    p.red.paso();
    p.pasoMs.push(performance.now() - t);
    document.getElementById('estado').textContent = `asiento ${yo} · cuadro ${p.red.rb.cuadro} · atraso ${p.red.atraso()} · ${JSON.stringify({ ...p.red.dbg, stats: p.red.rb.stats })}${p.fin ? '\nFIN ' + JSON.stringify(p.fin.resultado) : ''}`;
  }, 1000 / 60);
});
// resumen para el script (sin funciones ni objetos grandes)
p.resumen = () => {
  const ms = p.pasoMs.slice().sort((a, b) => a - b);
  return { yo: p.yo, cuadro: p.red?.rb.cuadro, fin: p.fin, finLocal: p.sim?.fin(), dbg: p.red && { ...p.red.dbg, stats: { ...p.red.rb.stats } }, avisos: [...new Set(p.avisos)], errores: p.errores, 
    paso: ms.length ? { prom: ms.reduce((a, b) => a + b, 0) / ms.length, p99: ms[Math.floor(ms.length * 0.99)], max: ms[ms.length - 1] } : null };
};
window.islaPrueba = p;
