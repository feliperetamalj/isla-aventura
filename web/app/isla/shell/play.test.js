// Salir de una partida en línea avisa a la sala (il.leave) una sola vez, en cualquier momento: cargando, jugando o con un error. Con el juego
// de verdad la red corre en el trabajador, que al salir ya está cortado: si el aviso dependiera de él, el asiento quedaría quieto para siempre.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// DOM mínimo: lo que usan h() y play.js
class Nodo {
  constructor(tag = '') { this.tagName = tag.toUpperCase(); this.hijos = []; this.atributos = {}; this.dataset = {}; this.oyentes = {}; this.padre = null; this.hidden = false;
    this.style = { setProperty() {}, removeProperty() {} }; this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false }; }
  setAttribute(k, v) { this.atributos[k] = String(v); } getAttribute(k) { return this.atributos[k] ?? null; } removeAttribute(k) { delete this.atributos[k]; }
  toggleAttribute(k, on = !(k in this.atributos)) { if (on) this.atributos[k] = ''; else delete this.atributos[k]; }
  hasAttribute(k) { return k in this.atributos; }
  append(...n) { for (const x of n.flat()) if (x != null) { if (x instanceof Nodo) x.padre = this; this.hijos.push(x); } } appendChild(n) { this.append(n); return n; } prepend(...n) { this.append(...n); }
  replaceChildren(...n) { this.hijos = []; this.append(...n); } remove() { if (this.padre) this.padre.hijos = this.padre.hijos.filter((x) => x !== this); this.padre = null; }
  replaceWith(n) { const p = this.padre; this.remove(); p?.append(n); }
  addEventListener(t, f) { this.oyentes[t] = f; } removeEventListener() {} focus() {} transferControlToOffscreen() { return {}; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 720 }; }
  armar() { return this; } progreso() {}   // <wsr-carga> (shell/carga.js)
  get isConnected() { return !!this.padre; } get childElementCount() { return this.hijos.length; } get firstChild() { return this.hijos[0]; } get children() { return this.hijos; }
  todos() { return this.hijos.flatMap((x) => (x instanceof Nodo ? [x, ...x.todos()] : [])); }
  querySelectorAll(s) { const a = /^\[([\w-]+)\]$/.exec(s)?.[1]; return a ? this.todos().filter((x) => a in x.atributos) : []; } querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
}
const doc = Object.assign(new Nodo('document'), { createElement: (t) => new Nodo(t), createElementNS: (_, t) => new Nodo(t), createTextNode: (t) => t, createDocumentFragment: () => new Nodo(),
  head: new Nodo('head'), body: new Nodo('body'), documentElement: new Nodo('html'), getElementById: () => null, visibilityState: 'visible', hidden: false });
let cuadro = null;   // lo que el juego pidió para el próximo cuadro
const almacen = { getItem: () => null, setItem() {}, removeItem() {} };
Object.assign(globalThis, { document: doc, Node: Nodo, Element: Nodo, HTMLElement: Nodo, location: { search: '', href: 'http://sitio.prueba/', hash: '' }, localStorage: almacen, sessionStorage: almacen,
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), ResizeObserver: class { observe() {} disconnect() {} }, screen: {}, innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
  customElements: { get: () => true, define() {} }, requestAnimationFrame: (f) => { cuadro = f; return 1; }, cancelAnimationFrame() {}, addEventListener() {}, removeEventListener() {} });

// el trabajador del juego: contesta a todo mientras vive (el segundo solo prueba si hay WebGL2 en un trabajador: gl-remoto.js le manda 0)
globalThis.OffscreenCanvas = class {};
let trabajadores = [];
globalThis.Worker = class { vivo = true; eventos = []; pedidos = []; constructor() { trabajadores.push(this); }
  postMessage(d) { this.pedidos.push(d); setTimeout(() => { if (this.vivo) this.onmessage({ data: d === 0 ? true : { id: d.id, ok: true, arranque: !!d.arranque, salida: [], eventos: /^(red\.|cuadro)/.test(d.tipo) ? this.eventos.splice(0) : [] } }); }); }
  terminate() { this.vivo = false; } };
const conJuego = (llega) => { globalThis.fetch = async () => { if (!llega) await new Promise(() => {}); return { ok: true, status: 200, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) }; }; };
conJuego(true);
const { renderIslaPlay } = await import('./play.js');
const { desempaquetar } = await import('../input/muestra.js'), { BIT } = await import('../input/entrada.js');

function abrir({ enLinea = true, control = 'teclado', mg, jugadores, reanudar = false } = {}) {
  trabajadores = [];
  const enviados = [], oyentes = {}, idas = [];
  const app = { user: { username: 'a' }, api: { islaGuardado: async () => ({ rev: 0, datos: null }) }, go: (...a) => idas.push(a), backTo: (nombre) => idas.push([nombre, 'anterior']), toast() {}, pairing: null,
    ws: { state: 'open', on: (t, f) => { (oyentes[t] ??= []).push(f); return () => {}; }, send: (m) => enviados.push(m.t) } };
  const asientos = jugadores ?? [0, 1, 2, 3].map((s) => ({ humano: s < 2, control: s === 0 ? control : null, mii: null, nombre: s < 2 ? 'J' + s : null, slot: 1 }));
  const vista = renderIslaPlay(app, { asientos, mg, ...(enLinea ? { enLinea: { reanudar, start: { partida: 1, seed: 1, nivel: 0, asientos: [] }, yo: 0, code: 'ABCD' } } : {}) });
  return { vista, idas, recibir: (t, m) => oyentes[t].forEach((f) => f(m)), salidas: () => enviados.filter((t) => t === 'il.leave').length };
}
const hasta = async (f) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(f(), 'no llegó'); };
const errorDe = (p) => p.vista.el.todos().find((x) => x.tagName === 'PRE')?.hijos.join('');
const jugando = async (p) => { await hasta(() => errorDe(p) || p.vista.el.querySelector('[data-isla-pausa]').hidden === false); assert.equal(errorDe(p), undefined); };

test('salir jugando avisa a la sala, aunque el trabajador ya esté cortado', async () => {
  conJuego(true);
  const p = abrir();
  await jugando(p);
  p.vista.destroy();
  assert.equal(trabajadores[0].vivo, false);
  assert.equal(p.salidas(), 1);
});

test('salir mientras carga también avisa, y una sola vez', async () => {
  conJuego(false);
  const p = abrir();
  await new Promise((r) => setTimeout(r, 20));
  p.vista.destroy();
  assert.equal(p.salidas(), 1);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(p.salidas(), 1);
});

test('un error del juego suelta el asiento al momento; volver después no avisa otra vez', async () => {
  conJuego(true);
  const p = abrir();
  await jugando(p);
  trabajadores[0].onerror({ message: 'se cayó' });
  await hasta(() => p.vista.el.querySelector('[data-isla-error]'));
  assert.equal(p.salidas(), 1);
  assert.equal(p.vista.el.querySelector('[data-isla-simulador]'), null, 'en línea no se ofrece el simulador');
  p.vista.destroy();
  assert.equal(p.salidas(), 1);
});

test('con la partida terminada, B y + no cierran el aviso del final', async () => {
  conJuego(true);
  const p = abrir();
  await jugando(p);
  trabajadores[0].eventos.push({ tipo: 'fin', m: { partida: 1, motivo: 'fuera' } });
  p.recibir('il.vuelve', { partida: 1, s: 1 });   // la respuesta a cualquier mensaje trae los eventos de la red
  await hasta(() => p.vista.el.querySelector('[data-isla-salir]'));
  for (const b of ['B', 'PLUS']) assert.equal(p.vista.onRemote({ b }), true);
  assert.ok(p.vista.el.querySelector('[data-isla-salir]'));
  p.vista.destroy();
  assert.equal(p.salidas(), 1);
});

for (const [motivo, ida, avisos] of [['fin', ['islaSala', { join: 'ABCD', modo: 'minijuegos' }], 0], ['fuera', ['islaOnline', { modo: 'minijuegos' }], 1]]) test(`al terminar un minijuego en línea (${motivo}) se vuelve a ${ida[0]}`, async () => {
  conJuego(true);
  const p = abrir({ mg: 441 });
  await jugando(p);
  trabajadores[0].eventos.push({ tipo: 'fin', m: { partida: 1, motivo } });
  p.recibir('il.vuelve', { partida: 1, s: 1 });
  await hasta(() => p.vista.el.querySelector('[data-isla-salir]'));
  p.vista.el.querySelector('[data-isla-salir]').oyentes.click();
  p.vista.destroy();
  assert.deepEqual(p.idas, [ida]);
  assert.equal(p.salidas(), avisos);
});

for (const [mg, llegada, destino] of [[441, 'inst', 'islaMinijuegos'], [undefined, 'mr001', 'isla']]) test(`en local, al volver el juego a su menú se va a ${destino}`, async () => {
  conJuego(true);
  const p = abrir({ enLinea: false, mg });
  await hasta(() => errorDe(p) || trabajadores.some((t) => t.pedidos.some((d) => d.arranque)));
  const t = trabajadores.find((x) => x.pedidos.some((d) => d.arranque));
  assert.equal(t.pedidos.find((d) => d.arranque).arranque.mg, mg);
  await jugando(p);
  let reloj = performance.now();
  const escena = async (e) => {
    t.eventos.push({ tipo: 'escena', escena: e, mg: null, roles: null });
    for (let i = 0; i < 200 && t.eventos.length; i++) { cuadro?.(reloj += 17); await new Promise((r) => setTimeout(r, 2)); }
    await new Promise((r) => setTimeout(r, 5));
  };
  await escena('menu');
  assert.deepEqual(p.idas, [], 'antes de llegar es el paso por el menú');
  await escena(llegada); await escena('menu');
  assert.deepEqual(p.idas, [mg ? [destino, 'anterior'] : [destino]]);
  p.vista.destroy();
});

test('en local, los cuadros tapados corren seguidos y desde el tablero van a su hora', async () => {
  conJuego(true);
  const p = abrir({ enLinea: false });
  await jugando(p);
  const t = trabajadores.find((x) => x.pedidos.some((d) => d.arranque)), van = () => t.pedidos.filter((d) => d.tipo === 'cuadro').length;
  cuadro(performance.now());   // un solo refresco de la pantalla
  await hasta(() => van() > 50);
  t.eventos.push({ tipo: 'escena', escena: 'mr001', mg: null, roles: null });
  await hasta(() => !t.eventos.length); await new Promise((r) => setTimeout(r, 20));
  const n = van(); await new Promise((r) => setTimeout(r, 50));
  assert.equal(van(), n);
  p.vista.destroy();
});

test('en línea, si el juego ya salió de los resultados, el fin lleva a la sala sin otro aviso', async () => {
  conJuego(true);
  const p = abrir({ mg: 441 });
  await jugando(p);
  trabajadores[0].eventos.push({ tipo: 'escena', escena: 'inst', mg: null, roles: null }, { tipo: 'escena', escena: 'menu', mg: null, roles: null }, { tipo: 'fin', m: { partida: 1, motivo: 'fin' } });
  p.recibir('il.vuelve', { partida: 1, s: 1 });
  await hasta(() => p.idas.length);
  assert.deepEqual(p.idas, [['islaSala', { join: 'ABCD', modo: 'minijuegos' }]]);
  p.vista.destroy();
  assert.equal(p.salidas(), 0, 'sigue en la sala');
});

test('la partida local no manda nada a la sala', async () => {
  conJuego(false);
  const p = abrir({ enLinea: false });
  p.vista.destroy();
  assert.equal(p.salidas(), 0);
});

// 'teclado' = la partida empezó sin control (al recargar, el mando todavía no había vuelto) y el celular o el Wii Remote llega después
for (const control of ['celular', 'wiimote', 'teclado']) test(`en línea, los botones y el puntero del control propio llegan a la red (empezó con ${control})`, async () => {
  conJuego(true);
  const p = abrir({ control });
  await jugando(p);
  p.recibir('rm', { slot: 1, k: 'pose', p: [0.5, -0.25] });
  p.recibir('rm', { slot: 1, k: 'btn', b: 'A', down: true });
  const pasos = () => trabajadores.flatMap((t) => t.pedidos).filter((d) => d.tipo === 'red.paso' && d.muestra);
  for (let i = 1, t = performance.now(); i < 60 && !pasos().length; i++) { cuadro?.(t + i * 17); await new Promise((r) => setTimeout(r, 2)); }
  assert.ok(pasos().length, 'la red pide pasos');
  const m = desempaquetar(pasos()[0].muestra);
  assert.deepEqual([m.buttons, m.pointer_valid, m.pointer_x, m.pointer_y], [BIT.A, true, 0.5, -0.25]);
  p.vista.destroy();
});

test('un duelo local guarda solo la marca de quienes jugaron, en su canal y por Mii', async () => {
  conJuego(true);
  const anterior = almacen.setItem, marcas = [];
  almacen.setItem = (k, v) => { if (k.startsWith('wsr.isla.marca.')) marcas.push([k, JSON.parse(v)]); };
  const p = abrir({ enLinea: false, mg: 100, jugadores: [
    { humano: false, slot: 3 }, { humano: true, slot: 2, id: 'invitado', control: 'teclado' },
    { humano: true, slot: 1, username: 'a' }, { humano: false, slot: 4 },
  ] });
  try {
    await jugando(p);
    const t = trabajadores.find((x) => x.pedidos.some((d) => d.arranque));
    t.eventos.push({ tipo: 'fin', mg: 100, puesto: [1, 2, null, null] });
    cuadro(performance.now() + 17);
    await hasta(() => marcas.length === 2);
    assert.match(marcas[0][0], /m:invitado/);
    assert.match(marcas[1][0], /u:a/);
    assert.deepEqual(marcas.map(([, v]) => v.mejor), [1, 2]);
  } finally { p.vista.destroy(); almacen.setItem = anterior; }
});

test('al volver a una sala sin instantánea se puede reconstruir el minijuego desde el inicio', async () => {
  conJuego(true);
  const p = abrir({ mg: 441, reanudar: true });
  try {
    await jugando(p);
    assert.ok(trabajadores.some((t) => t.pedidos.some((d) => d.arranque?.mg === 441)));
  } finally { p.vista.destroy(); }
});
