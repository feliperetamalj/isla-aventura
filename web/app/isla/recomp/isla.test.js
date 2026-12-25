// crearIsla con un trabajador de mentira: lo que pasa cuando el trabajador muere, se pierde el dibujo o se sale a media carga
import test from 'node:test';
import assert from 'node:assert/strict';
let w = null, mudo = false;
globalThis.location = { search: '', href: 'http://x/' };
globalThis.Worker = class { constructor() { w = this; this.cortado = 0; this.pedidos = []; } postMessage(m) { this.pedidos.push(m); if (m.tipo === 'iniciar' && !mudo) queueMicrotask(() => this.onmessage({ data: { id: m.id, ok: true, arranque: true } })); } terminate() { this.cortado++; } };
globalThis.fetch = async () => ({ ok: true, json: async () => ({}) });
const { crearIsla } = await import('./isla.js');

test('si el trabajador muere, el cuadro en vuelo falla en vez de quedar esperando', async () => {
  const avisos = [], isla = await crearIsla({ alEvento: (e) => avisos.push(e) });
  const c = isla.cuadro();
  w.onerror({ message: 'sin memoria' });
  await assert.rejects(c, /sin memoria/);
  assert.deepEqual(avisos, [{ tipo: 'error', error: 'sin memoria' }]);
});

test('perder los gráficos avisa un error con explicación', async () => {
  const avisos = []; await crearIsla({ alEvento: (e) => avisos.push(e) });
  w.onmessage({ data: { sinGraficos: true } });
  assert.equal(avisos[0].tipo, 'error'); assert.match(avisos[0].error, /gráficos/);
});

test('si un archivo del juego no baja, el error lo dice', async () => {
  const antes = globalThis.fetch;
  globalThis.fetch = async (u) => ({ ok: !u.endsWith('lista.json'), status: 502, json: async () => ({}) });
  try { await assert.rejects(crearIsla(), /no se pudo bajar el juego \(error 502\)/); } finally { globalThis.fetch = antes; }
});

test('salir a media carga corta el trabajador; con la señal ya cortada ni se crea', { timeout: 5000 }, async () => {
  w = null;
  const salir = new AbortController();
  mudo = true;
  crearIsla({ senal: salir.signal }).catch(() => {});
  while (!w?.pedidos.length) await new Promise((r) => setImmediate(r));
  salir.abort();
  assert.equal(w.cortado, 1);
  w = null;
  await assert.rejects(crearIsla({ senal: salir.signal }), /cancelado/);
  assert.equal(w, null);
});
