// Isla Aventura · qué motor se elige: el juego de verdad si está en el sitio, el simulador solo a propósito, o «En construcción» (sinJuego).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearMotor, soloConDatos, factorDeDibujo, imanDeRitmo, crearReloj, hayEntradaDirecta, PASO_MS, BASE, BASE_54, NUEVO_POR_OMISION, NAND_GUARDADO, NAND_MII } from './motor.js';

const asientos = [{ humano: true }, { humano: false }, { humano: false }, { humano: false }];
const opciones = { canvas: null, guardado: null, mii: new Uint8Array(4), alGuardar() {}, alEvento() {}, asientos };
const conWasm = (hay) => { globalThis.fetch = async () => ({ ok: hay }); };

test('sin el juego en el sitio: sinJuego (la pantalla muestra «En construcción»), no el simulador', async () => {
  conWasm(false);
  await assert.rejects(crearMotor(opciones), (e) => e.sinJuego === true);
});

test('el simulador solo si se pide: por opción (botón «Probar el simulador») o por ?isla=simulador', async () => {
  conWasm(false);
  const a = await crearMotor({ ...opciones, simulador: true });
  assert.equal(a.simulado, true);
  assert.equal(typeof a.isla.cuadro, 'function');
  globalThis.location = { search: '?isla=simulador' };
  try { conWasm(true); assert.equal((await crearMotor(opciones)).simulado, true, 'aunque el juego esté, el parámetro manda'); } finally { delete globalThis.location; }
});

test('con el juego en el sitio pero sin poder arrancarlo, el error explica el motivo (no cae al simulador)', async () => {
  conWasm(true);   // el wasm «existe»; en Node crearIsla no tiene Worker: falla y debe decirlo
  await assert.rejects(crearMotor(opciones), (e) => /no pudo arrancar/.test(e.message) && !e.sinJuego);
});

test('navegador sin SIMD: si el paquete lo exige, se avisa sin bajar el motor; si no lo exige (o no lo dice), el juego sigue', async () => {
  const validate = WebAssembly.validate, pedidos = [];
  const sitio = (necesita) => { pedidos.length = 0; globalThis.fetch = async (u) => { pedidos.push(u); return u.endsWith('necesita.json') ? { ok: !!necesita, json: async () => necesita } : { ok: true }; }; };
  const viejo = (e) => e.navegadorViejo === true && /necesita iOS 16\.4 o un navegador más nuevo/.test(e.message);
  try {
    sitio(['simd']);
    await assert.rejects(crearMotor(opciones), (e) => !e.navegadorViejo);
    assert.ok(!pedidos.some((u) => u.endsWith('necesita.json')), 'con SIMD no se pide nada extra (y la sonda es un wasm válido)');
    WebAssembly.validate = () => false;
    sitio(['simd']);
    await assert.rejects(crearMotor(opciones), viejo);
    assert.deepEqual(pedidos, ['wiiparty.wasm?version', 'necesita.json'].map((f) => (NUEVO_POR_OMISION ? BASE_54 : BASE) + f), 'solo el HEAD del motor y la marca');
    for (const n of [null, []]) { sitio(n); await assert.rejects(crearMotor(opciones), (e) => !e.navegadorViejo && /no pudo arrancar/.test(e.message)); }
  } finally { WebAssembly.validate = validate; }
});

test('cancelar en la carga cierra el audio aunque su resume siga pendiente, sin dejar una excepción suelta (WebKit)', async () => {
  conWasm(true);
  let cerrado = false;
  const sueltas = [], anotar = (e) => sueltas.push(e.message), antes = globalThis.AudioContext;
  process.on('unhandledRejection', anotar);
  globalThis.AudioContext = class {
    resume() { return new Promise((_, no) => { this.rechazar = no; }); }
    async close() { cerrado = true; this.rechazar(new Error('InvalidStateError')); }
  };
  try {
    await assert.rejects(crearMotor({ ...opciones, senal: AbortSignal.abort() }));
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(cerrado, true);
    assert.deepEqual(sueltas, []);
  } finally { process.off('unhandledRejection', anotar); globalThis.AudioContext = antes; }
});

test('en local, ?motor=54 (o la omisión, si está encendida) da el motor nuevo con los dos trabajadores; con ?motor=53 o si no está instalado, el de respaldo; en línea, el que pide la dirección, sin respaldo', async () => {
  const antes = { fetch: globalThis.fetch, location: globalThis.location, Worker: globalThis.Worker };
  let pedidos, iniciar;
  globalThis.Worker = class {
    postMessage(m) { if (m.tipo === 'iniciar') { iniciar = m; queueMicrotask(() => this.onmessage({ data: { id: m.id, ok: true } })); } }
    terminate() {}
  };
  const pide = async (search, extra = {}, instalado = true) => {
    pedidos = [];
    globalThis.fetch = async (u) => { pedidos.push(u); return { ok: instalado || !u.includes('recomp54'), json: async () => ({}) }; };
    globalThis.location = { search, href: `https://sitio.prueba/${search}` };
    await crearMotor({ ...opciones, ...extra });
    return { base: new URL(iniciar.base).pathname, disco: new URL(iniciar.disco).pathname, remoto: iniciar.env.WP_GX_REMOTO };
  };
  try {
    const publicado = { base: '/assets/isla/recomp/', disco: '/assets/isla/disco/', remoto: undefined }, nuevo = { ...publicado, base: '/assets/isla/recomp54/', remoto: '1' };
    assert.deepEqual(await pide(''), NUEVO_POR_OMISION ? nuevo : publicado);
    assert.deepEqual(await pide('?motor=54&fps=1'), nuevo);
    assert.deepEqual(await pide('?motor=53'), publicado);
    for (const q of ['', '?motor=53', '?motor=54']) assert.deepEqual(await pide(q, { enLinea: true }), await pide(q));
    await assert.rejects(pide('', { enLinea: true }, false), { sinJuego: true });   // sin respaldo: las pantallas se desviarían
    assert.deepEqual(await pide('?motor=54', {}, false), publicado);
  } finally { Object.assign(globalThis, antes); if (!antes.location) delete globalThis.location; if (!antes.Worker) delete globalThis.Worker; }
});

test('rutas de la NAND del guardado y de la base de Mii', () => {
  assert.equal(NAND_GUARDADO, 'title/00010000/53555045/data/wiiparty.bin');
  assert.equal(NAND_MII, 'shared2/menu/FaceLib/RFL_DB.dat');
});

test('los guardados vacíos del juego no se mandan al servidor', () => {
  const vistos = [];
  const f = soloConDatos((b) => vistos.push(b.length));
  f(new Uint8Array(0)); f(undefined); f(new Uint8Array(3));
  assert.deepEqual(vistos, [3]);
  assert.equal(soloConDatos(null), null, 'en línea no hay guardado de cuenta');
});

test('resolución de dibujo: iPhone Pro Max apaisado ≈ 1280 de ancho; escritorio hasta 1920; ?res= lo fuerza', () => {
  assert.equal(Math.round(956 * factorDeDibujo({ dpr: 3, ancho: 956, tactil: true })), 1280, 'celular: tope de 1280');
  assert.equal(Math.round(1280 * factorDeDibujo({ dpr: 1, ancho: 1280 })), 1280, 'escritorio 1×');
  assert.equal(Math.round(1280 * factorDeDibujo({ dpr: 2, ancho: 1280 })), 1920, 'escritorio retina: tope de 1920');
  assert.equal(factorDeDibujo({ dpr: 3, ancho: 956, tactil: true, res: 1 }), 1, '?res=1: un píxel de dibujo por píxel CSS');
  assert.equal(factorDeDibujo({ dpr: 3, ancho: 956, tactil: true, res: 2 }), 2, '?res=2 sobre el tope táctil');
  assert.equal(factorDeDibujo({ dpr: 1, ancho: 1500, res: 5 }), 1920 / 1500, 'nunca más de 1920 de ancho');
});

test('ritmo: los intervalos del rAF se ajustan al múltiplo de 1/120 s si están a menos de 1,2 ms', () => {
  const V = 1000 / 120;
  assert.equal(imanDeRitmo(17), 2 * V, '17 ms (marca redondeada a 1 ms) = 2/120 s');
  assert.equal(imanDeRitmo(16), 2 * V);
  assert.equal(imanDeRitmo(8), V, 'un rAF a 120 Hz');
  assert.equal(imanDeRitmo(33), 4 * V);
  assert.equal(imanDeRitmo(50), 50, 'una pausa larga (a más de 1,2 ms de un múltiplo) no se toca');
  assert.equal(imanDeRitmo(0), 0);
  assert.ok(imanDeRitmo(16.7) === 2 * V && imanDeRitmo(8.3) === V);
});

// simula el bucle de play.js con un reloj virtual: rAF cada `raf` ms; cada cuadro del juego tarda `dur` ms (el rAF sigue llegando mientras espera)
function simular({ raf, dur, seg = 5, max = 2, durSin = null }) {
  const r = crearReloj({ paso: PASO_MS, max, iman: imanDeRitmo, seguir: max === 1 }), fin = seg * 1000;
  let ahora = 0, cuadros = 0, rafs = 0, deEste = 0, maxPorRaf = 0, botado = 0, dibujados = 0;
  const llegan = () => { for (; rafs * raf <= ahora; rafs++) { botado += r.marca(rafs * raf); deEste = 0; } };
  while (ahora < fin) {
    ahora = Math.max(ahora, rafs * raf); llegan();
    r.empezar();
    while (ahora < fin && r.tomar()) {   // uno tras otro: dur cada uno (durSin los que no se dibujan: saltar dibujo)
      const dibuja = durSin === null || !r.otro();
      cuadros++; maxPorRaf = Math.max(maxPorRaf, ++deEste); if (dibuja) dibujados++;
      ahora += dibuja ? dur : durSin; llegan();
    }
    botado += r.soltar();
  }
  return { fps: cuadros / seg, dib: dibujados / seg, maxPorRaf, botado, rafs, acum: r.acum };
}

test('reloj: a 60 Hz con cuadros rápidos corre 60 cuadros por segundo, uno por rAF', () => {
  const r = simular({ raf: PASO_MS, dur: 3 });
  assert.ok(Math.abs(r.fps - 60) < 1.5, `fps ${r.fps}`);
  assert.equal(r.maxPorRaf, 1);
});

test('reloj: si el cuadro tarda más de un paso el bucle no se cuelga: en local nunca corre más de 2 por rAF y en línea da los cuadros que el equipo alcanza', () => {
  for (const dur of [20, 25, 30, 40]) {
    const r = simular({ raf: PASO_MS, dur });
    assert.ok(r.fps > 1000 / dur * 0.7 && r.fps <= 60, `${dur} ms: ${r.fps} fps`);
    assert.ok(r.maxPorRaf <= 2, `${dur} ms: máx por rAF ${r.maxPorRaf}`);
    assert.ok(r.acum <= 250, 'el atraso no pasa del tope');
  }
  for (const raf of [PASO_MS, PASO_MS / 2]) for (const dur of [15, 17, 20, 25, 30, 40]) {
    const r = simular({ raf, dur, max: 1 }), ideal = Math.min(60, 1000 / dur);
    assert.ok(r.fps > ideal * 0.95 && r.fps <= ideal + 0.5, `en línea, rAF ${raf.toFixed(1)}, ${dur} ms: ${r.fps} de ${ideal.toFixed(1)}`);
    assert.equal(r.maxPorRaf, 1);
  }
});

test('reloj: saltar dibujo (?saltar=1): con el dibujo lento y los cuadros sin dibujar baratos el juego va más rápido que dibujando todos', () => {
  for (const [raf, dur] of [[PASO_MS, 30], [PASO_MS, 45], [PASO_MS / 2, 30], [2 * PASO_MS, 25]]) {   // 60, 120 y 30 Hz (bajo consumo)
    const r = simular({ raf, dur, durSin: 3, max: 4 }), todos = simular({ raf, dur }).fps;
    assert.ok(r.fps > todos * 1.25, `rAF ${raf.toFixed(1)} ms, dibujo ${dur} ms: ${r.fps} contra ${todos} cuadros/s`);
    assert.ok(r.dib < r.fps && r.dib > 10, `se dibujan ${r.dib}/s`);
    assert.ok(r.maxPorRaf <= 4);
  }
  const rapido = simular({ raf: PASO_MS, dur: 3, durSin: 3, max: 4 });   // si alcanza, se dibuja todo
  assert.ok(Math.abs(rapido.dib - rapido.fps) < 1, `${rapido.dib} de ${rapido.fps}`);
});

test('reloj: en pausa se vacía y un salto largo (pestaña oculta) se limita al tope y a 2 cuadros por rAF', () => {
  const r = crearReloj({ max: 2 });
  r.marca(0);
  const botado = r.marca(2200);   // 2 s sin rAF
  assert.equal(r.acum, 250);
  assert.ok(botado > 1700);
  r.empezar(); let n = 0; while (r.tomar()) n++;
  assert.equal(n, 2, 'por rAF solo 2 cuadros');
  assert.ok(r.soltar() > 0, 'lo que sobra se bota');
  assert.ok(r.acum <= PASO_MS);
  r.marca(2300, { congelado: true });
  assert.equal(r.acum, 0);
});

test('reloj: el imán ajusta los intervalos y el refresco que se perdió mientras corría un cuadro lento se recupera; en línea (max 1), sin correr dos pasos en el mismo', () => {
  const r = crearReloj({ iman: imanDeRitmo });
  r.arrancar(0); r.marca(17);   // 17 ms → 16,67
  assert.ok(Math.abs(r.acum - PASO_MS) < 1e-9);
  r.empezar(); assert.equal(r.tomar(), true);
  r.marca(33); r.marca(50);   // el cuadro tardó más de un refresco
  r.empezar(); assert.equal(r.tomar() && r.tomar(), true); assert.equal(r.tomar(), false);
  const l = crearReloj({ iman: imanDeRitmo, max: 1, seguir: true });
  l.arrancar(0); l.marca(17); l.marca(33);
  l.empezar(); assert.equal(l.tomar(), true); assert.equal(l.tomar(), false); l.soltar();
  l.empezar(); assert.equal(l.tomar(), true, 'el que faltaba, en el refresco siguiente');
  l.marca(50); assert.equal(l.tomar(), true, 'llegó otro refresco mientras corría: se sigue sin esperar al próximo'); assert.equal(l.tomar(), false);
});

test('hayEntradaDirecta: solo con un motor que trae wp_arranque_mg; sin motor o sin red, no', async () => {
  const antes = globalThis.fetch, con = async (f) => { globalThis.fetch = f; return hayEntradaDirecta(); };
  try {
    assert.equal(await con(async (u) => ({ ok: u === `${BASE_54}wiiparty.js`, text: async () => 'M["_wp_arranque_mg"]=…' })), true);
    assert.equal(await con(async () => ({ ok: true, text: async () => 'M["_wp_arranque"]=…' })), false);
    assert.equal(await con(async () => ({ ok: false, text: async () => 'wp_arranque_mg' })), false);
    assert.equal(await con(async () => { throw new TypeError('sin red'); }), false);
  } finally { globalThis.fetch = antes; }
});
