// La pantalla lenta (un paso de la red que tarda): ni la entrada quieta del temporizador ni pasos tan largos que no se dibuje
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearRedIsla, transporteHttp } from './red.js';
import { crearSimFalso } from './simfalso.js';

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

function pantallaLenta(msPorCuadro, distinto = {}) {
  let t = 100_000, cuadros = 0;
  const enviados = [], subidos = [], base = crearSimFalso({ seed: 1, humanos: 2 });
  const sim = { ...base, ...distinto, cuadro(...a) { t += msPorCuadro; cuadros++; return base.cuadro(...a); } };
  const oyentes = new Map(), ws = { state: 'open', send: (m) => enviados.push(m), on(t, fn) { oyentes.set(t, fn); return () => {}; } };
  const entrada = Uint8Array.from({ length: 15 }, (_, i) => (i === 0 ? 1 : i === 14 ? 0x80 : 0));   // un botón apretado
  const red = crearRedIsla({ ws, start: { partida: 1, seed: 1, startsAt: 100_000, humanos: 2 }, yo: 0, sim, entrada: () => entrada, now: () => t, transporte: { subir: async (q, x) => { subidos.push([q.f, x]); }, bajar: async () => null } });
  return { red, enviados, subidos, llega: (m) => oyentes.get(m.t)({ partida: 1, ...m }), cuadros: () => cuadros, costo: (ms) => { msPorCuadro = ms; }, pasar: (ms) => { t += ms; } };
}

test('un paso lento no hace creer que la pantalla está dormida', async () => {
  const p = pantallaLenta(40);
  p.pasar(500);
  p.red.paso();
  const antes = p.cuadros(), mandados = p.enviados.filter((m) => m.t === 'il.in').length;
  await dormir(150);   // el temporizador de la red corre cada 100 ms
  p.red.cerrar();
  assert.equal(p.cuadros(), antes, 'el temporizador no simuló nada');
  assert.equal(p.enviados.filter((m) => m.t === 'il.in').length, mandados, 'no mandó la entrada quieta');
});

test('en una pantalla lenta cada paso es corto para poder dibujar', () => {
  const p = pantallaLenta(20);
  p.pasar(1000); p.red.paso();   // mide lo que cuesta un cuadro
  const antes = p.cuadros();
  p.pasar(1000); p.red.paso();
  p.red.cerrar();
  assert.ok(p.cuadros() - antes <= 8, `${p.cuadros() - antes} cuadros en un paso`);
});

test('subir el estado por partes no rehace ni un cuadro y sale el mismo', async () => {
  const p = pantallaLenta(2), pasos = (n) => { for (let i = 0; i < n; i++) { p.pasar(1000 / 60); p.red.paso(); } };
  pasos(120);
  const { d: [[de]] } = p.enviados.find((m) => m.t === 'il.in');
  p.llega({ t: 'il.cf', f: 89, a: [de, -1] });
  pasos(1);
  const antes = [p.cuadros(), p.red.rb.cuadro];
  p.llega({ t: 'il.sube' });
  p.llega({ t: 'il.sube' });   // repetido: ya va uno
  pasos(20);
  await dormir(0);
  assert.equal(p.cuadros() - antes[0], p.red.rb.cuadro - antes[1], 'rehízo cuadros');
  assert.equal(p.subidos.length, 1);
  assert.equal(p.subidos[0][0], 89);
  assert.deepEqual(Buffer.concat(p.subidos[0][1]), Buffer.from(p.red.rb.exportar(89)));
  p.red.cerrar();
});

test('la referencia que se atrasa al subir su estado (motor sin partes) se pone al día sola: no pide el de otra', () => {
  const p = pantallaLenta(2, { partes: undefined }), pasos = (n) => { for (let i = 0; i < n; i++) { p.pasar(1000 / 60); p.red.paso(); } };
  pasos(120);
  const { d: [[de]] } = p.enviados.find((m) => m.t === 'il.in');
  p.llega({ t: 'il.cf', f: 89, a: [de, -1] });
  pasos(1);
  assert.ok(p.enviados.some((m) => m.t === 'il.h' && m.f === 89), 'avaló la huella de 89');
  p.llega({ t: 'il.sube' });
  assert.equal(p.red.dbg.subidas, 1);
  p.costo(200); pasos(1); p.costo(2);   // rehace ~30 cuadros en un paso de 6 s (una máquina ocupada)
  assert.ok(p.red.atraso() > 300, `solo se atrasó ${p.red.atraso()} cuadros`);
  pasos(200);
  p.red.cerrar();
  assert.equal(p.enviados.filter((m) => m.t === 'il.snap').length, 0, 'pidió un estado que ya tenía');
  assert.ok(p.red.atraso() <= 5, `quedó ${p.red.atraso()} cuadros atrás`);
});

test('la pantalla que va más de 32 s atrás sigue avalando huellas y puede subir su estado', () => {
  const p = pantallaLenta(1), pasos = (n) => { for (let i = 0; i < n; i++) { p.pasar(1000 / 60); p.red.paso(); } };
  pasos(60);
  const { d: [[de]] } = p.enviados.find((m) => m.t === 'il.in');
  p.llega({ t: 'il.cf', f: 29, a: [de, -1] });
  pasos(1);
  p.llega({ t: 'il.sube' });   // desde aquí se pone al día sola
  p.pasar(60_000);
  for (let f = 59; f < 3600; f += 30) p.llega({ t: 'il.cf', f, a: [de, -1] });
  pasos(12);
  assert.ok(p.red.atraso() > 1920, `va ${p.red.atraso()} cuadros atrás`);
  p.llega({ t: 'il.sube' });
  p.red.cerrar();
  assert.ok(p.enviados.some((m) => m.t === 'il.h' && m.f > 100), 'no avaló ninguna');
  assert.equal(p.red.dbg.subidas, 2);
});

test('la instantánea se comprime sin Blob (WebKit lo guarda en el proceso de red) y baja igual', async () => {
  const partes = [Uint8Array.from({ length: 1_300_000 }, (_, i) => i * 7), new Uint8Array(0), Uint8Array.of(1, 2, 3)];
  const { Blob, fetch } = globalThis;
  globalThis.Blob = class { constructor() { throw new Error('Blob'); } };
  try {
    let gz = null;
    globalThis.fetch = async (_, m) => (m.method === 'POST' ? (gz = m.body, new Response()) : new Response(gz, { headers: { 'X-Isla-Cuadro': '29' } }));
    assert.equal(await transporteHttp().subir({ partida: 1, f: 29 }, partes), gz.byteLength);
    const { f, bytes } = await transporteHttp().bajar({ partida: 1 });
    assert.equal(f, 29);
    assert.deepEqual(Buffer.from(bytes), Buffer.concat(partes));
  } finally { Object.assign(globalThis, { Blob, fetch }); }
});

test('sin estado que bajar (f = −1) vuelve al comienzo, que se guarda comprimido', async () => {
  const oyentes = new Map(), enviados = [], sim = crearSimFalso({ seed: 1, humanos: 2 }), comienzo = sim.exportar(), importados = [];
  const ws = { state: 'open', send: (m) => enviados.push(m), on(t, fn) { oyentes.set(t, fn); return () => {}; } };
  const red = crearRedIsla({ ws, start: { partida: 1, seed: 1, startsAt: 100_000, humanos: 2 }, yo: 0, reanudar: true, sim: { ...sim, importar(b) { importados.push(b); sim.importar(b); } },
    entrada: () => new Uint8Array(15), now: () => 100_000, transporte: { subir: async () => {}, bajar: async () => ({ f: -1, bytes: null }) } });
  oyentes.get('il.snap')({ t: 'il.snap', partida: 1, f: -1, regs: [] });
  for (let i = 0; !importados.length && i < 100; i++) await dormir(50);   // descomprimir tarda más con el equipo cargado
  red.cerrar();
  assert.equal(red.dbg.snaps, 1);
  assert.deepEqual(Buffer.from(importados[0]), Buffer.from(comienzo));
});

test('muy atrás pide el estado con su atraso; si nadie va más adelante (il.solo) sigue sola en vez de esperar', () => {
  const p = pantallaLenta(2);
  p.pasar(1000 / 60); p.red.paso();
  p.pasar(10_000); p.red.paso();   // más de 300 cuadros
  const pide = p.enviados.filter((m) => m.t === 'il.snap');
  assert.equal(pide.length, 1);
  assert.ok(pide[0].atraso > 300, `atraso ${pide[0].atraso}`);
  const antes = p.cuadros();
  p.red.paso();
  assert.equal(p.cuadros(), antes, 'espera la respuesta');
  p.llega({ t: 'il.solo' });
  p.red.paso();
  p.red.cerrar();
  assert.ok(p.cuadros() > antes, 'siguió con lo que tenía');
});
