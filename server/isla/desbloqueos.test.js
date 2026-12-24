// Isla Aventura · desbloqueos del guardado de Wii Party: validez del archivo, banderas y logros por la API.
import assert from 'node:assert/strict';
import { test, describe, before, after } from 'node:test';
import { startTest } from '../testkit.js';
import { ARCHIVO, BANDERAS, VERSION, desbloqueados, nuevos, suma, valido } from './desbloqueos.js';

/** wiiparty.bin sintético: versión, banderas pedidas y la suma al día. */
function guardado(banderas = []) {
  const b = Buffer.alloc(ARCHIVO);
  b.writeUInt16BE(VERSION, 0);
  b.writeUInt32BE(0x12345678, 0x40);   // relleno cualquiera
  for (const id of banderas) b[BANDERAS[id]] = id === 'cazatramposos' ? 2 : 1;
  b.writeUInt32BE(suma(b), 0x1063c);
  return b;
}

describe('desbloqueos: el archivo', () => {
  test('válido con su versión y su suma; la palabra de +0x10638 no cuenta', () => {
    const b = guardado();
    assert.equal(valido(b), true);
    b.writeUInt32BE(0xdeadbeef, 0x10638);
    assert.equal(valido(b), true, 'se omite esa palabra');
    b[0x80] ^= 1;
    assert.equal(valido(b), false, 'suma rota');
  });

  test('rechaza otro tamaño, otra versión y lo que no es un Buffer', () => {
    assert.equal(valido(Buffer.alloc(10)), false);
    const v = guardado(); v.writeUInt16BE(0x1641, 0); v.writeUInt32BE(suma(v), 0x1063c);
    assert.equal(valido(v), false);
    assert.equal(valido(null), false);
    assert.equal(valido(undefined), false);
  });

  test('Cazatramposos como el menú: byte con signo >= 2 (1 y 128…255 no la abren)', () => {
    const con = (v) => { const b = guardado(); b[BANDERAS.cazatramposos] = v; b.writeUInt32BE(suma(b), 0x1063c); return b; };
    for (const v of [0, 1, 128, 200, 255]) assert.deepEqual(desbloqueados(con(v)), [], `valor ${v}`);
    for (const v of [2, 3, 127]) assert.deepEqual(desbloqueados(con(v)), ['cazatramposos'], `valor ${v}`);
    assert.deepEqual(nuevos(con(1), con(2)), ['cazatramposos'], 'la ruta normal de Isla va de 0 a 2');
  });

  test('banderas: solo cuentan en un guardado válido; nuevos = de 0 a distinto de 0', () => {
    assert.deepEqual(desbloqueados(guardado()), []);
    assert.deepEqual(desbloqueados(guardado(['maestro', 'cazatramposos'])).sort(), ['cazatramposos', 'maestro']);
    const roto = guardado(['experto']); roto[0x90] ^= 1;
    assert.deepEqual(desbloqueados(roto), [], 'con la suma rota no se otorga nada');
    assert.deepEqual(nuevos(null, guardado(['experto'])), ['experto'], 'sin guardado anterior parte de ceros');
    assert.deepEqual(nuevos(guardado(['experto']), guardado(['experto', 'maestro'])), ['maestro']);
    assert.deepEqual(nuevos(guardado(['experto']), guardado(['experto'])), []);
  });
});

describe('desbloqueos: por la API', () => {
  let t, ana;
  before(async () => { t = await startTest(); ana = await t.player('anaisla', 1); });
  after(() => t.close());
  const subir = (bytes, base) => ana.post('/api/isla/guardado', { base, datos: bytes.toString('base64') });
  const logrosIsla = async () => (await ana.get('/api/logros/anaisla/isla')).json.logros.filter((l) => l.fecha).map((l) => l.id).sort();

  test('un guardado válido otorga los desbloqueos, uno inválido se rechaza y conserva el anterior', async () => {
    assert.deepEqual(await logrosIsla(), []);
    let r = await subir(guardado([]), 0);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(await logrosIsla(), []);
    r = await subir(guardado(['experto']), 1);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(await logrosIsla(), ['isla.experto']);
    const roto = guardado(['maestro']); roto[0x90] ^= 1;
    r = await subir(roto, 2);
    assert.equal(r.status, 422, r.text);
    assert.deepEqual(await logrosIsla(), ['isla.experto'], 'el roto no otorga nada');
    const l = await ana.get('/api/isla/guardado');
    assert.equal(l.json.rev, 2, 'queda la última revisión válida');
    r = await subir(guardado(['experto', 'maestro', 'equilibrio', 'cazatramposos']), 2);
    assert.equal(r.status, 200, r.text);
    // sin el platino: depende de cuántos logros tenga Isla en el catálogo, no del guardado (lo prueba logros.test.js)
    assert.deepEqual((await logrosIsla()).filter((id) => id !== 'isla.platino'), ['isla.cazatramposos', 'isla.equilibrio', 'isla.experto', 'isla.maestro']);
  });
});
