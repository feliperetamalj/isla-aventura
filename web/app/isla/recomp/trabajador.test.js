// El trabajador con un motor de mentira: qué contesta a «iniciar» cuando se pide el arranque directo en el tablero
import test from 'node:test';
import assert from 'node:assert/strict';
const respuestas = [];
globalThis.onmessage = null;
globalThis.postMessage = (m) => respuestas.push(m);
await import('./trabajador.js');

// base + 'wiiparty.js' es un módulo data: (lo que sigue a la coma del final queda como comentario)
const motor = (extra) => `data:text/javascript,${encodeURIComponent(`export default async () => ({ FS: { mkdir() {}, stat() { throw 0; }, writeFile() {} }, ccall: () => 0,
  _malloc: () => 0, HEAPU8: new Uint8Array(64), ${extra} }); //`)}`;
const iniciar = async (extra, arranque) => {
  await globalThis.onmessage({ data: { id: 1, tipo: 'iniciar', base: motor(extra), disco: '', lista: {}, rels: [], arranque } });
  return respuestas.pop();
};
const pedido = { humanos: 1, nivel: 2, mii: [1, 0, 0, 0], nueva: true };

test('un motor sin arranque directo da error y nunca sigue al título de Wii Party', async () => {
  const r = await iniciar('', pedido);
  assert.equal(r.ok, false);
  assert.match(r.error.split('\n')[0], /versión del juego desactualizada, recarga/);
});

test('con arranque directo lo pide; sin pedirlo, un motor viejo sirve igual', async () => {
  const r = await iniciar('_wp_arranque: (...a) => { globalThis.pedidoAlMotor = a; }, _wp_arranque_estado: () => 1', pedido);
  assert.equal(r.ok, true, r.error); assert.equal(r.arranque, true);
  assert.deepEqual(globalThis.pedidoAlMotor, [1, 2, 0, 1]);
  assert.equal((await iniciar('', null)).ok, true);
});

test('el motivo del error va en la primera línea aunque la pila no lo traiga (Safari)', async () => {
  const r = await iniciar("get _wp_leer() { const e = new Error('se rompió'); e.stack = 'iniciar@x.js:1:1'; throw e; }", null);
  assert.equal(r.error, 'Error: se rompió\niniciar@x.js:1:1');
});

test('la calidad del dibujo llega al motor; uno anterior, sin wp_graficos, sigue igual', async () => {
  const pedir = async () => { await globalThis.onmessage({ data: { id: 2, tipo: 'graficos', escala: 1.25, muestras: 4, cada: 2 } }); return respuestas.pop(); };
  await iniciar('_wp_graficos: (...a) => { globalThis.calidad = a; }', null);
  assert.equal((await pedir()).completo, true);
  assert.deepEqual(globalThis.calidad, [1.25, 4, 2]);
  await iniciar('', null);
  const r = await pedir();
  assert.equal(r.ok, true); assert.equal(r.completo, false);
});

test('un mensaje que llega con un cuadro a medias espera a que termine (WebKit, lectura síncrona del disco)', async () => {
  globalThis.visto = [];
  await iniciar(`_wp_entrada() {}, _wp_audio_tasa: () => 32000, _wp_graficos: (e) => visto.push('graficos ' + e), _wp_cuadro() {
    visto.push('entra'); onmessage({ data: { id: 4, tipo: 'graficos', escala: 2 } }); visto.push('sale'); }`, null);
  await globalThis.onmessage({ data: { id: 3, tipo: 'cuadro' } });
  assert.deepEqual(globalThis.visto, ['entra', 'sale']);
  await new Promise((ok) => setTimeout(ok, 20));
  assert.deepEqual(globalThis.visto, ['entra', 'sale', 'graficos 2']);
});
