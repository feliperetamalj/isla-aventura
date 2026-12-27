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

test('el relleno de otro REL no inicia su precarga, la entrada real sí, incluso al volver', async (t) => {
  const antes = { XMLHttpRequest: globalThis.XMLHttpRequest, fetch: globalThis.fetch }, sincronas = [];
  t.after(() => Object.assign(globalThis, antes));
  globalThis.XMLHttpRequest = class { open(_, url) { this.url = url; } setRequestHeader() {} send() { sincronas.push(this.url); this.status = 206; this.response = new ArrayBuffer(64); } };
  const pedidas = [];
  globalThis.fetch = async (url) => { pedidas.push(url); return { ok: true, arrayBuffer: async () => new ArrayBuffer(64) }; };
  const discos = globalThis.discos = {}, soltar = (r) => { delete discos[r].contents.chunks[0]; };
  const leer = (r, n = 32, pos = 0) => discos[r].stream_ops.read(null, new Uint8Array(n), 0, n, pos);
  const A = 'files/rel/mg400.rel.lz', B = 'files/rel/mr001.rel.lz', C = 'files/dado';
  await globalThis.onmessage({ data: { id: 5, tipo: 'iniciar', disco: '', rels: [], lista: { [A]: 64, [B]: 64, [C]: 64 }, precargas: { mg400: [B, C] },
    base: `data:text/javascript,${encodeURIComponent(`export default async () => ({ ccall: () => 0, _malloc: () => 0, HEAPU8: new Uint8Array(64), FS: { mkdir() {}, writeFile() {}, stat() { throw 0; }, createLazyFile: (d, n) => (discos[(d + '/' + n).slice(6)] = {
      contents: { chunks: [], get length() { return this._length; }, get chunkSize() { return this._chunkSize; } }, stream_ops: {} }) } }); //`)}` } });
  const r = respuestas.pop(); assert.equal(r.ok, true, r.error);
  assert.equal(leer(A, 12), 12);   // relleno del archivo anterior, aún no se entra al minijuego
  assert.equal(leer(A, 32, 12), 32);   // la lectura anticipada continúa dentro del archivo
  assert.deepEqual(pedidas, []);
  leer(B);   // el tablero ya se leyó: está en memoria cuando empieza el minijuego
  for (let ronda = 0; ronda < 2; ronda++) {
    leer(A); await new Promise((ok) => setTimeout(ok));
    soltar(B); leer(B); leer(C);
    soltar(A); soltar(C);
  }
  assert.deepEqual(sincronas, [A, B, A]);
});

test('la música pide el trozo que sigue mientras suena el actual, y al final vuelve a pedir el primero', async (t) => {
  const antes = { XMLHttpRequest: globalThis.XMLHttpRequest, fetch: globalThis.fetch }, sincronas = [], pedidas = [], MB = 1 << 20;
  t.after(() => Object.assign(globalThis, antes));
  const largo = (r) => { const [a, b] = r.slice(6).split('-'); return b - a + 1; };
  globalThis.XMLHttpRequest = class { open() {} setRequestHeader(_, v) { this.rango = v; } send() { sincronas.push(this.rango); this.status = 206; this.response = new ArrayBuffer(largo(this.rango)); } };
  globalThis.fetch = async (_, { headers }) => { pedidas.push(headers.Range); return { ok: true, arrayBuffer: async () => new ArrayBuffer(largo(headers.Range)) }; };
  const discos = globalThis.discos = {}, M = 'files/sound/stream/x.brstm', O = 'files/otro';
  await globalThis.onmessage({ data: { id: 6, tipo: 'iniciar', disco: '', rels: [], lista: { [M]: MB + 10, [O]: 4 },
    base: `data:text/javascript,${encodeURIComponent(`export default async () => ({ ccall: () => 0, _malloc: () => 0, HEAPU8: new Uint8Array(64), FS: { mkdir() {}, writeFile() {}, stat() { throw 0; }, createLazyFile: (d, n) => ({
      contents: discos[(d + '/' + n).slice(6)] = { chunks: [], setDataGetter(g) { this.getter = g; } }, stream_ops: {} }) } }); //m`)}` } });
  const r = respuestas.pop(); assert.equal(r.ok, true, r.error);
  const m = discos[M], espera = () => new Promise((ok) => setTimeout(ok, 5));
  m.getter(0); await espera();
  assert.equal(m.getter(1).length, 10);
  discos[O].getter(0); delete m.chunks[0]; m.getter(1); await espera();   // la caché acotada soltó el comienzo: la vuelta tampoco detiene el juego
  assert.equal(m.getter(0).length, MB);
  assert.deepEqual(sincronas, [`bytes=0-${MB - 1}`, 'bytes=0-3']);
  assert.deepEqual(pedidas, [`bytes=${MB}-${MB + 9}`, `bytes=0-${MB - 1}`]);
});

test('al elegir el minijuego se piden primero las instrucciones y en el mismo cuadro el minijuego', async (t) => {
  const antes = { XMLHttpRequest: globalThis.XMLHttpRequest, fetch: globalThis.fetch }, pedidas = [];
  t.after(() => Object.assign(globalThis, antes));
  globalThis.XMLHttpRequest = class { open(_, url) { assert.fail(`detuvo el juego por ${url}`); } };
  const discos = globalThis.discos = {}, V = 'files/video', I = 'files/instrucciones';
  const S = 'files/sonidos', MB = 1 << 20;
  globalThis.fetch = async (url, { headers }) => { pedidas.push(headers ? `${headers.Range} ${url.split('?')[1]}` : url); return { ok: true, arrayBuffer: async () => new ArrayBuffer(headers ? MB : 4) }; };
  globalThis.elegido = 0;
  await globalThis.onmessage({ data: { id: 7, tipo: 'iniciar', disco: '', rels: ['mg441'], lista: { [V]: 4, [I]: 4, [S]: 9 * MB }, precargas: { inst: [I], mg441: [V, I, `${S}#7`, S] },
    base: `data:text/javascript,${encodeURIComponent(`export default async () => ({ ccall: () => 0, _malloc: () => 0, HEAPU8: new Uint8Array(64), _wp_entrada() {}, _wp_audio_tasa: () => 32000, _wp_cuadro() {},
      _wp_leer: (d) => (d === 0x80235d8c ? elegido : 0), FS: { mkdir() {}, writeFile() {}, stat() { throw 0; }, createLazyFile: (d, n) => ({
      contents: discos[(d + '/' + n).slice(6)] = { chunks: [], setDataGetter(g) { this.getter = g; } }, stream_ops: {} }) } }); //e`)}` } });
  const r = respuestas.pop(); assert.equal(r.ok, true, r.error);
  const cuadro = () => globalThis.onmessage({ data: { id: 8, tipo: 'cuadro' } });
  await cuadro(); assert.deepEqual(pedidas, []);
  globalThis.elegido = 441; await cuadro();
  assert.deepEqual(pedidas.slice(0, 2), [I, V]);
  await cuadro(); await new Promise((ok) => setTimeout(ok, 5));
  assert.equal(pedidas.length, 4);   // instrucciones sin duplicar, video, solo el trozo 7 de los sonidos (9 MB) y el wasm del minijuego
  assert.ok(pedidas.includes(`bytes=${7 * MB}-${8 * MB - 1} 7`));   // con dirección propia, o Chrome los atiende de a uno
  assert.equal(discos[I].getter(0).length, 4);
  assert.equal(discos[V].getter(0).length, 4);
  assert.equal(discos[S].getter(7).length, MB);
  const wasm = discos[Object.keys(discos).find((r) => r.endsWith('441.wasm'))];
  wasm.cacheLength(); assert.equal(wasm.getter(0).length, 4);
});

test('el código de la escena que viene se pide junto con su lista, y leerlo no detiene el juego; la copia sale igual byte a byte', async (t) => {
  const antes = { XMLHttpRequest: globalThis.XMLHttpRequest, fetch: globalThis.fetch }, pedidas = [], sincronas = [], MB = 1 << 20;
  t.after(() => Object.assign(globalThis, antes));
  const bytes = Uint8Array.from({ length: MB + 10 }, (_, i) => i * 7);
  globalThis.XMLHttpRequest = class { open(_, url) { sincronas.push(url); } setRequestHeader(_, v) { [this.a, this.b] = v.slice(6).split('-').map(Number); }
    send() { this.status = 206; this.response = bytes.slice(this.a, this.b + 1).buffer; } };
  globalThis.fetch = async (url) => { pedidas.push(url.split('/').at(-1)); return { ok: true, arrayBuffer: async () => new Uint8Array([9, 8, 7]).buffer }; };
  const nodos = globalThis.nodos = {}, D = 'disc/files/dato', R = 'rel/mg445.wasm';
  globalThis.elegido = 445;
  await globalThis.onmessage({ data: { id: 9, tipo: 'iniciar', disco: '', rels: ['mg445'], lista: { 'files/dato': MB + 10 },
    base: `data:text/javascript,${encodeURIComponent(`export default async () => ({ ccall: () => 0, _malloc: () => 0, HEAPU8: new Uint8Array(64), _wp_entrada() {}, _wp_audio_tasa: () => 32000, _wp_cuadro() {},
      _wp_leer: (d) => (d === 0x80235d8c ? elegido : 0), FS: { mkdir() {}, writeFile() {}, stat() { throw 0; }, createLazyFile: (d, n) => (nodos[(d + '/' + n).slice(1)] = {
      contents: { chunks: [], setDataGetter(g) { this.getter = g; }, get length() { if (!this.lengthKnown) this.cacheLength(); return this._length; }, get chunkSize() { return this._chunkSize; } }, stream_ops: {} }) } }); //c`)}/` } });
  const r = respuestas.pop(); assert.equal(r.ok, true, r.error);
  await globalThis.onmessage({ data: { id: 10, tipo: 'cuadro' } }); await new Promise((ok) => setTimeout(ok, 5));
  assert.deepEqual(pedidas, ['mg445.wasm']);
  const leer = (ruta, largo, pos) => { const d = new Uint8Array(largo + 2); return [nodos[ruta].stream_ops.read(null, d, 1, largo, pos), d]; };
  assert.deepEqual(leer(R, 5, 0), [3, Uint8Array.of(0, 9, 8, 7, 0, 0, 0)]);
  assert.deepEqual(sincronas, []);
  const [n, d] = leer(D, 40, MB - 20);   // cruza de un trozo al otro y pasa el final
  assert.equal(n, 30); assert.deepEqual(d.slice(1, 31), bytes.slice(MB - 20)); assert.equal(d[31], 0);
  assert.equal(leer(D, 4, MB + 10)[0], 0);
});

test('el motor recibe el REL ya compilado: el que se descarga se vuelve a pedir y el que se retiene no; uno dañado sale del archivo', async (t) => {
  const antes = globalThis.fetch, pedidas = [];
  t.after(() => { globalThis.fetch = antes; });
  globalThis.fetch = async (url) => { const n = url.split('/').at(-1); pedidas.push(n); return { ok: true, arrayBuffer: async () => new Uint8Array([0, 97, 115, 109, n === 'mg447.wasm' ? 9 : 1, 0, 0, 0]).buffer }; };
  globalThis.elegido = 0;
  await globalThis.onmessage({ data: { id: 13, tipo: 'iniciar', disco: '', rels: ['inst', 'mg446', 'mg447', 'mg215'], lista: {}, env: { WP_REL_RETENER: 'mr001,inst' },
    base: `data:text/javascript,${encodeURIComponent(`export default async () => (globalThis.motor = { ccall: () => 0, _malloc: () => 0, HEAPU8: new Uint8Array(64), _wp_entrada() {}, _wp_audio_tasa: () => 32000, _wp_cuadro() {},
      _wp_leer: (d) => (d === 0x80235d8c ? elegido : 0), FS: { mkdir() {}, writeFile() {}, stat() { throw 0; }, createLazyFile: () => ({ contents: { chunks: [], setDataGetter() {} }, stream_ops: {} }) } }); //r`)}/` } });
  const r = respuestas.pop(); assert.equal(r.ok, true, r.error);
  const elegir = async (mg) => { globalThis.elegido = mg; await globalThis.onmessage({ data: { id: 14, tipo: 'cuadro' } }); await new Promise((ok) => setTimeout(ok, 20)); };
  const { wpRel } = globalThis.motor;
  const compilado = async (n) => { let m; for (let i = 0; !(m = wpRel(n)) && i < 100; i++) await new Promise((ok) => setTimeout(ok, 50)); return m; };   // compilar tarda más con el equipo cargado
  assert.equal(wpRel('mg446'), undefined);   // sin pedir: el motor lo lee del archivo
  await elegir(446);
  assert.deepEqual(pedidas, ['inst.wasm', 'mg446.wasm']);
  for (const n of ['inst', 'mg446']) { assert.ok(await compilado(n) instanceof WebAssembly.Module); assert.equal(wpRel(n), undefined); }   // se entrega una vez: nadie más lo guarda
  await elegir(447); assert.equal(wpRel('mg447'), undefined);
  await elegir(446);
  assert.deepEqual(pedidas.slice(2), ['mg447.wasm', 'mg446.wasm']);
  assert.ok(await compilado('mg446') instanceof WebAssembly.Module);
  await elegir(408); assert.ok(await compilado('mg215') instanceof WebAssembly.Module);   // comparten el código
});

test('arranque guiado: se pide en orden antes de bajar el motor, cada cuadro espera lo suyo y no se detiene en ninguna lectura', async (t) => {
  const antes = { XMLHttpRequest: globalThis.XMLHttpRequest, fetch: globalThis.fetch }, enCurso = [], pedidas = [];
  t.after(() => Object.assign(globalThis, antes));
  globalThis.XMLHttpRequest = class { open(_, url) { assert.fail(`detuvo el juego por ${url}`); } };
  globalThis.fetch = (url, { method } = {}) => {
    if (method === 'HEAD') return Promise.resolve({ ok: true, headers: new Headers({ 'content-length': '32' }) });   // el tamaño, para la barra
    pedidas.push(url.split('/').at(-1)); return new Promise((ok) => enCurso.push(() => ok({ ok: true, arrayBuffer: async () => new ArrayBuffer(32) })));
  };
  const llega = async (n) => { enCurso.splice(0, n).forEach((f) => f()); await new Promise((ok) => setTimeout(ok, 5)); };
  const discos = globalThis.discos = {}, T = 'files/rel/mr001.rel.lz', corridos = globalThis.corridos = [];
  globalThis.elegido = 0;
  const base = `data:text/javascript,${encodeURIComponent(`export default async () => ({ ccall: () => (corridos.push('iniciar'), 0), _malloc: () => 0, HEAPU8: new Uint8Array(64), _wp_entrada() {}, _wp_audio_tasa: () => 32000, _wp_audio_leer: () => 0,
      _wp_arranque() {}, _wp_arranque_estado: () => 1, _wp_cuadro: () => corridos.push('cuadro'),
      _wp_leer: (d) => (d === 0x80235d8c ? elegido : 0), FS: { mkdir() {}, writeFile() {}, stat() { throw 0; }, createLazyFile: (d, n) => (discos[(d + '/' + n).slice(6)] = {
      contents: { chunks: [], get length() { return this._length; }, get chunkSize() { return this._chunkSize; } }, stream_ops: {} }) } }); //g`)}/`;
  const listo = globalThis.onmessage({ data: { id: 11, tipo: 'iniciar', disco: '', rels: ['boot', 'mr001'], arranque: pedido, base, lista: { 'sys/a': 32, 'files/b': 32, 'files/nadie': 32, [T]: 32, 'files/c': 32 },
    precargas: { arranque: ['sys/a', 0, 'files/b', 'rel/boot', 2, 3], mr001: [T, 'files/c'], mg100: ['files/nadie'] } } });
  await llega(0);
  assert.deepEqual(pedidas, ['a', 'b', 'boot.wasm', 'mr001.wasm', 'mr001.rel.lz', 'c']);
  assert.deepEqual(corridos, []);   // falta sys/
  await llega(1); await listo;
  const r = respuestas.pop(); assert.equal(r.ok, true, r.error); assert.equal(r.arranque, true);
  const cuadro = () => globalThis.onmessage({ data: { id: 12, tipo: 'cuadro' } });
  globalThis.elegido = 100; await cuadro();   // el menú que pasa tapado: no se pide la lista de nadie
  const segundo = cuadro(); await llega(1);
  assert.deepEqual(corridos, ['iniciar', 'cuadro']);   // el código de boot también se lee en el cuadro 2
  await llega(1); await segundo;
  const tercero = cuadro(); await llega(2);
  assert.equal(corridos.length, 3);
  await llega(9); await tercero;
  assert.equal(corridos.length, 4);
  for (const f of ['sys/a', 'files/b', T, 'files/c']) assert.equal(discos[f].stream_ops.read(null, new Uint8Array(32), 0, 32, 0), 32);
  assert.equal(pedidas.length, 6);
  globalThis.elegido = 101; await cuadro(); globalThis.elegido = 100; await cuadro();   // en el tablero, las listas de siempre
  assert.equal(pedidas.at(-1), 'nadie');
  await llega(9);   // lo pedido queda en el módulo, que es el mismo para todas las pruebas
});

test('al entrar a un minijuego suelto se vuelve a pedir el código del menú para salir', async (t) => {
  const antes = globalThis.fetch, pedidas = [];
  t.after(() => { globalThis.fetch = antes; delete globalThis.retorno; });
  globalThis.fetch = async (url, { method } = {}) => {
    if (method === 'HEAD') return { ok: false };
    pedidas.push(url.split('/').at(-1));
    return { ok: true, arrayBuffer: async () => Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0).buffer };
  };
  const base = motor(`_wp_arranque() {}, _wp_arranque_estado: () => 1, _wp_arranque_mg() { globalThis.retorno = this.wpRel; },
    FS: { mkdir() {}, stat() { throw 0; }, createLazyFile: () => ({ contents: { chunks: [] }, stream_ops: {} }) }`) + '/';
  await globalThis.onmessage({ data: { id: 15, tipo: 'iniciar', base, disco: '', lista: {}, rels: ['menu', 'mg900'], arranque: { ...pedido, mg: 900 } } });
  const r = respuestas.pop(); assert.equal(r.ok, true, r.error);
  await new Promise((ok) => setTimeout(ok, 20));
  assert.ok(globalThis.retorno('menu') instanceof WebAssembly.Module);
  assert.deepEqual(pedidas, ['menu.wasm', 'mg900.wasm']);
  globalThis.retorno('mg900');
  assert.deepEqual(pedidas, ['menu.wasm', 'mg900.wasm', 'menu.wasm']);
});

test('la escena no se avisa hasta tener todo lo que se pidió, y la barra cuenta los bytes de los archivos', async (t) => {
  const antes = globalThis.fetch, LARGO = { 'wiiparty.js': 600, 'mg901.wasm': 1000, dato: 400 }, soltar = [];
  t.after(() => { globalThis.fetch = antes; delete globalThis.memoria; });
  globalThis.fetch = async (url, { method } = {}) => {
    const n = LARGO[url.split('/').at(-1).split('?')[0]];
    if (method === 'HEAD') return n ? { ok: true, headers: new Headers({ 'content-length': String(n) }) } : { ok: false };
    let c; const r = new Response(new ReadableStream({ start: (x) => { c = x; } }));
    c.enqueue(new Uint8Array(n / 2)); soltar.push(() => { c.enqueue(new Uint8Array(n / 2)); c.close(); });
    return r;
  };
  const [N, O, R] = [0x80300000, 0x80300100, 0x80300200];
  globalThis.memoria = {};
  const base = motor(`_wp_arranque() {}, _wp_arranque_mg() {}, _wp_arranque_estado: () => 1, _wp_entrada() {}, _wp_audio_tasa: () => 32000, _wp_audio_leer: () => 0, _wp_cuadro() {}, _wp_leer: (d) => memoria[d] ?? 0,
    FS: { mkdir() {}, stat() { throw 0; }, createLazyFile: () => ({ contents: { chunks: [], setDataGetter() {} }, stream_ops: {} }) }`) + '/';
  respuestas.length = 0;
  await globalThis.onmessage({ data: { id: 16, tipo: 'iniciar', base, disco: '', lista: { 'files/dato': 400 }, precargas: { mg901: ['files/dato'] }, rels: ['mg901'], arranque: { ...pedido, mg: 901 } } });
  assert.equal(respuestas.at(-1).ok, true, respuestas.at(-1).error);
  Object.assign(memoria, { 0x802f5d9c: N, 0x800030c8: R, [N]: O, [O + 12]: R, [N + 4]: 5 }, Object.fromEntries([...'mr001'].map((c, i) => [N + 5 + i, c.charCodeAt(0)])));
  const espera = () => new Promise((ok) => setTimeout(ok, 120)), llego = () => respuestas.find((m) => m.id === 17);
  const cuadro = globalThis.onmessage({ data: { id: 17, tipo: 'cuadro' } });
  await espera(); soltar.shift()(); await espera();
  assert.equal(llego(), undefined);   // falta un archivo: la página sigue tapada
  const media = respuestas.at(-1).progreso;
  assert.deepEqual([media.bytes, media.total], [600 + 400 + 500, 2000]);   // el motor, el dato entero y el código por la mitad
  soltar.splice(0).forEach((f) => f()); await cuadro;
  assert.ok(llego().eventos.some((e) => e.escena === 'mr001'));
  const avisos = respuestas.flatMap((m) => m.progreso ?? []);
  assert.equal(avisos.at(-1).bytes, 2000); assert.ok(avisos.at(-1).f >= 0.8);
  const n = respuestas.length;
  await globalThis.onmessage({ data: { id: 18, tipo: 'cuadro' } });
  assert.equal(respuestas.length, n + 1);   // destapado: no avisa más
});
