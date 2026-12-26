// SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import { conReintentos } from './reintentar.js';

// servidor simulado (Node no tiene XHR síncrono): falla las N primeras peticiones por red o con un estado, después responde el rango
function servidor({ fallas = 0, modo = 'red', estado = 206, malo = null } = {}) {
  const s = { pedidos: [], esperas: [] };
  s.XHR = conReintentos(class {
    open(metodo, url) { this.metodo = metodo; this.url = url; this.cabeceras = {}; this.status = 0; }
    setRequestHeader(k, v) { this.cabeceras[k] = v; }
    send() {
      s.pedidos.push({ metodo: this.metodo, url: this.url, ...this.cabeceras });
      if (fallas-- > 0) {
        if (malo) { this.status = malo.estado; this.response = new ArrayBuffer(malo.bytes); return; }
        if (modo === 'red') throw new Error('NetworkError: Failed to execute send');
        this.status = modo;
        return;
      }
      this.status = estado;
      this.response = new Uint8Array([1, 2, 3]).buffer;
    }
  }, { dormir: (ms) => s.esperas.push(ms) });
  return s;
}

function pedir(s, url = '/assets/isla/disco/files/effect/e000_04.breff.lz', rango = 'bytes=0-2') {
  const x = new s.XHR();
  x.open('GET', url, false);
  x.setRequestHeader('Range', rango);
  x.send(null);
  return x;
}

test('reintenta tras errores de red y conserva el rango', () => {
  const s = servidor({ fallas: 2 });
  const x = pedir(s);
  assert.equal(x.status, 206);
  assert.deepEqual([...new Uint8Array(x.response)], [1, 2, 3]);
  assert.deepEqual(s.esperas, [100, 300]);
  assert.equal(s.pedidos.length, 3);
  for (const p of s.pedidos) assert.equal(p.Range, 'bytes=0-2');
});

test('reintenta los 5xx', () => {
  const s = servidor({ fallas: 4, modo: 503 });
  assert.equal(pedir(s).status, 206);
  assert.deepEqual(s.esperas, [100, 300, 800, 2000]);
});

test('después de 4 reintentos falla diciendo qué archivo', () => {
  const s = servidor({ fallas: 9 });
  assert.throws(() => pedir(s, '/assets/isla/recomp/rel/mg446.wasm'), /mg446\.wasm \(GET\) tras 5 intentos: Error: NetworkError/);
  assert.equal(s.pedidos.length, 5);
});

test('un 404 no se reintenta (Emscripten lo informa con la URL)', () => {
  const s = servidor({ fallas: 1, modo: 404 });
  assert.equal(pedir(s).status, 404);
  assert.equal(s.pedidos.length, 1);
});

test('un trozo incompleto, vacío o el archivo entero en su lugar se reintenta: el juego nunca recibe datos malos', () => {
  for (const malo of [{ estado: 206, bytes: 2 }, { estado: 206, bytes: 0 }, { estado: 200, bytes: 9 }]) {
    const s = servidor({ fallas: 1, malo }), x = pedir(s, '/a', 'bytes=3-5');
    assert.deepEqual([...new Uint8Array(x.response)], [1, 2, 3]);
    assert.deepEqual(s.pedidos.map((p) => p.Range), ['bytes=3-5', 'bytes=3-5']);
  }
  const s = servidor({ fallas: 9, malo: { estado: 206, bytes: 2 } });
  assert.throws(() => pedir(s), /e000_04\.breff\.lz \(GET\) tras 5 intentos: llegaron 2 bytes de 3 \(estado 206\)/);
});

test('un archivo chico completo con 200 vale: el rango era todo el archivo', () => {
  const s = servidor({ estado: 200 });
  assert.equal(pedir(s).status, 200);
  assert.equal(s.pedidos.length, 1);
});

test('las peticiones asíncronas no cambian', () => {
  const s = servidor({ fallas: 1 });
  const x = new s.XHR();
  x.open('GET', '/x', true);
  assert.throws(() => x.send(null), /NetworkError/);
  assert.equal(s.pedidos.length, 1);
});
