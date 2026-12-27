import test from 'node:test';
import assert from 'node:assert/strict';
import { motorEnLinea } from './version.js';

test('marca del motor: la misma con y sin compresión, otra al instalar otro motor o cambiar de carpeta, y lleva las reglas de la red', async () => {
  const real = globalThis.fetch;
  let consulta;
  const con = (etag, base, ok = true) => {
    globalThis.fetch = async (url, init) => {
      consulta = { url, ...init };
      return { ok, status: ok ? 200 : 404, headers: { get: () => etag } };
    };
    return motorEnLinea(base);
  };
  try {
    const uno = await con('W/"1451d12-19b5a0c3f10"');
    assert.equal(uno, 'recomp54.r2:1451d12-19b5a0c3f10');
    assert.equal(consulta.url, '/assets/isla/recomp54/wiiparty.wasm?version');
    assert.equal(consulta.method, 'HEAD');
    assert.equal(consulta.cache, 'no-store');
    assert.equal(consulta.credentials, 'same-origin');
    assert.ok(consulta.signal instanceof AbortSignal);
    assert.equal(await con('W/"1451d12-19b5a0c3f10-br"'), uno);
    assert.notEqual(await con('W/"1451d12-19b5a0c3f11"'), uno);
    assert.notEqual(await con('W/"1451d12-19b5a0c3f10"', '/assets/isla/recomp/'), uno);
    assert.equal(await con(null), 'recomp54.r2');
    assert.equal(await con('W/"9-9"', undefined, false), 'recomp54.r2');
    let veces = 0;
    globalThis.fetch = async () => { if (++veces < 3) throw new Error('sin red'); return { ok: true, status: 200, headers: { get: () => 'W/"a-b"' } }; };
    assert.equal(await motorEnLinea(undefined, 0), 'recomp54.r2:a-b');
    globalThis.location = { search: '?isla=enlinea&motor=53' };   // la vuelta atrás: la marca sigue al motor que se va a cargar
    assert.equal(await motorEnLinea(undefined, 0), 'recomp.r2:a-b');
    delete globalThis.location;
    globalThis.fetch = async () => { throw new Error('sin red'); };
    assert.equal(await motorEnLinea(undefined, 0), 'recomp54.r2');
  } finally { globalThis.fetch = real; }
});
