// Isla Aventura · el guardado de la cuenta no se pierde ni se pisa (guardado.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearGuardado } from './guardado.js';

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

test('otros errores del POST avisan pero no congelan: el siguiente punto de guardado reintenta con la misma revisión', async () => {
  const s = servidor({ rev: 3, datos: b64('x') });
  let falla = true; const avisos = [];
  const api = { ...s.api, guardarIsla: async (b, d) => { if (falla) { falla = false; throw { status: 500 }; } return s.api.guardarIsla(b, d); } };
  const g = crearGuardado({ api, esperar: sinEspera, aviso: (t) => avisos.push(t) });
  await g.cargar();
  await g.guardar(new Uint8Array([1])); await g.guardar(new Uint8Array([2]));
  assert.deepEqual(avisos, ['error']);
  assert.deepEqual(s.llamadas, [3]);
  assert.equal(s.rev, 4);
});
