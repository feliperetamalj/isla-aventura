// Isla Aventura · el guardado de la cuenta no se pierde ni se pisa (guardado.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearGuardado, enviarResultado } from './guardado.js';

const b64 = (t) => btoa(t);
const sinEspera = () => Promise.resolve();
// servidor falso con las mismas reglas que server/isla/guardado.js: POST con base ≠ rev → 409
function servidor({ rev = 0, datos = null, fallaGet = 0 } = {}) {
  const s = { rev, datos, llamadas: [], gets: 0 };
  s.api = {
    async islaGuardado() { s.gets++; if (s.gets <= fallaGet) throw new Error('red'); return { rev: s.rev, datos: s.datos }; },
    async guardarIsla(base, d) { s.llamadas.push(base); if (base !== s.rev) throw { status: 409 }; s.datos = d; return { rev: ++s.rev }; },
  };
  return s;
}

test('cuenta sin guardado (rev 0, sin datos): arranca de cero y su primera escritura crea el guardado', async () => {
  const s = servidor();
  const g = crearGuardado({ api: s.api, esperar: sinEspera });
  assert.equal(await g.cargar(), null);
  await g.guardar(new Uint8Array([1])); await g.guardar(new Uint8Array([2]));
  assert.deepEqual(s.llamadas, [0, 1], 'cada escritura parte de la revisión que dejó la anterior');
  assert.equal(s.rev, 2);
});

test('un GET que falla una vez se reintenta y entrega el guardado real; nunca se parte de cero', async () => {
  const s = servidor({ rev: 7, datos: b64('original'), fallaGet: 1 });
  const g = crearGuardado({ api: s.api, esperar: sinEspera });
  const bytes = await g.cargar();
  assert.equal(new TextDecoder().decode(bytes), 'original');
  assert.equal(g.rev, 7);
  await g.guardar(new Uint8Array([9]));
  assert.deepEqual(s.llamadas, [7]);
});

test('si el GET sigue fallando, cargar() lanza: no se juega con un guardado «nuevo» que pisaría el real', async () => {
  const s = servidor({ rev: 7, datos: b64('original'), fallaGet: 99 });
  const g = crearGuardado({ api: s.api, esperar: sinEspera });
  await assert.rejects(g.cargar(), /No se pudo leer tu guardado/);
  assert.equal(s.gets, 3, 'un intento y dos reintentos');
  assert.deepEqual(s.llamadas, [], 'no se escribió nada');
});

test('rev > 0 sin datos o una respuesta rara no cuentan como cuenta nueva', async () => {
  for (const respuesta of [{ rev: 4, datos: null }, { datos: null }, null, { rev: 'x', datos: null }]) {
    const g = crearGuardado({ api: { islaGuardado: async () => respuesta }, esperar: sinEspera });
    await assert.rejects(g.cargar(), /No se pudo leer/, JSON.stringify(respuesta));
  }
});

test('un 409 congela los envíos de esta pantalla: no adopta la revisión nueva ni pisa lo que guardó la otra', async () => {
  const s = servidor({ rev: 7, datos: b64('original') });
  const avisos = [];
  const g = crearGuardado({ api: s.api, esperar: sinEspera, aviso: (t) => avisos.push(t) });
  await g.cargar();
  s.rev++; s.datos = b64('otra pantalla');   // otra pantalla guardó antes
  await g.guardar(new Uint8Array([1])); await g.guardar(new Uint8Array([2])); await g.espera();
  assert.deepEqual(s.llamadas, [7], 'solo el primer intento llegó al servidor');
  assert.equal(s.datos, b64('otra pantalla'));
  assert.equal(g.congelado, true);
  assert.deepEqual(avisos, ['desfasado'], 'un solo aviso');
  assert.equal(g.rev, 7, 'no adoptó la revisión nueva');
});

test('un corte pasajero del POST se reintenta solo, sin avisar', async () => {
  const s = servidor({ rev: 3, datos: b64('x') });
  let fallas = 2; const avisos = [];
  const api = { ...s.api, guardarIsla: async (b, d) => { if (fallas-- > 0) throw fallas ? new TypeError('red') : { status: 502 }; return s.api.guardarIsla(b, d); } };
  const g = crearGuardado({ api, esperar: sinEspera, aviso: (t) => avisos.push(t) });
  await g.cargar();
  await g.guardar(new Uint8Array([1]));
  assert.deepEqual(avisos, []);
  assert.deepEqual([s.rev, s.datos], [4, btoa('\x01')]);
});

test('si el corte dura más que los reintentos avisa pero no congela: el siguiente guardado parte de la misma revisión', async () => {
  const s = servidor({ rev: 3, datos: b64('x') });
  let caido = true; const avisos = [];
  const api = { ...s.api, guardarIsla: async (b, d) => { if (caido) throw { status: 500 }; return s.api.guardarIsla(b, d); } };
  const g = crearGuardado({ api, esperar: sinEspera, aviso: (t) => avisos.push(t) });
  await g.cargar();
  await g.guardar(new Uint8Array([1])); caido = false; await g.guardar(new Uint8Array([2]));
  assert.deepEqual(avisos, ['error']);
  assert.deepEqual([s.llamadas, s.rev, s.datos], [[3], 4, btoa('\x02')]);
});

test('si el servidor guardó y solo se perdió la respuesta, el 409 del reintento no congela: era nuestro', async () => {
  for (const cortes of [1, 4]) {   // 4 = se agotan los reintentos y lo descubre el guardado siguiente
    const s = servidor({ rev: 3, datos: b64('x') });
    let n = 0; const avisos = [];
    const api = { ...s.api, guardarIsla: async (b, d) => { if (++n === 1) { await s.api.guardarIsla(b, d); throw new TypeError('red'); } if (n <= cortes) throw new TypeError('red'); return s.api.guardarIsla(b, d); } };
    const g = crearGuardado({ api, esperar: sinEspera, aviso: (t) => avisos.push(t) });
    await g.cargar();
    await g.guardar(new Uint8Array([1])); await g.guardar(new Uint8Array([2]));
    assert.equal(g.congelado, false);
    assert.deepEqual([s.rev, s.datos, g.rev], [5, btoa('\x02'), 5], `${cortes} cortes`);
    assert.deepEqual(avisos, cortes === 1 ? [] : ['error']);
  }
});

test('con un envío dudoso, un 409 por lo que guardó OTRA pantalla sí congela', async () => {
  const s = servidor({ rev: 3, datos: b64('x') });
  let n = 0; const avisos = [];
  const api = { ...s.api, guardarIsla: async (b, d) => { if (++n === 1) { s.rev++; s.datos = b64('otra pantalla'); throw new TypeError('red'); } return s.api.guardarIsla(b, d); } };
  const g = crearGuardado({ api, esperar: sinEspera, aviso: (t) => avisos.push(t) });
  await g.cargar();
  await g.guardar(new Uint8Array([1]));
  assert.deepEqual([g.congelado, s.datos, avisos], [true, b64('otra pantalla'), ['desfasado']]);
});

test('el resultado local se reintenta con la red cortada, siempre con el mismo id, y se rinde si el servidor lo rechaza', async () => {
  const r = { id: 'p1', puesto: 1, jugadores: 2 }, probar = async (falla) => {
    const vistos = [], esperas = [];
    const api = { islaPartida: async (x) => { vistos.push(x.id); const e = falla(vistos.length); if (e) throw e; } };
    return [await enviarResultado(api, r, { esperar: async (ms) => { esperas.push(ms); } }), vistos.length, new Set(vistos).size, esperas];
  };
  assert.deepEqual(await probar(() => null), [true, 1, 1, []]);
  assert.deepEqual(await probar((n) => (n < 3 ? new TypeError('red') : null)), [true, 3, 1, [1000, 4000]]);
  assert.deepEqual(await probar(() => Object.assign(new Error(), { status: 503 })), [false, 4, 1, [1000, 4000, 15000]]);
  assert.deepEqual(await probar(() => Object.assign(new Error(), { status: 400 })), [false, 1, 1, []], 'un 400 no se repite');
});
