// Isla Aventura · desbloqueos del guardado de Wii Party: validez del archivo, banderas y logros por la API.
import assert from 'node:assert/strict';
import { test, describe, before, after } from 'node:test';
import { startTest } from '../testkit.js';
import { crearEstadisticasIsla } from './estadisticas.js';
import { ARCHIVO, BANDERAS, MARCAS, VERSION, desbloqueados, minijuegos, nuevos, suma, valido } from './desbloqueos.js';

/** wiiparty.bin sintético: versión, banderas pedidas, las primeras `jugados` marcas de minijuego y la suma al día. */
function guardado(banderas = [], jugados = 0) {
  const b = Buffer.alloc(ARCHIVO);
  b.writeUInt16BE(VERSION, 0);
  b.writeUInt32BE(0x12345678, 0x40);   // relleno cualquiera
  for (const id of banderas) b[BANDERAS[id]] = id === 'cazatramposos' ? 2 : 1;
  b.fill(1, MARCAS[0], MARCAS[0] + jugados);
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

test('minijuegos: cuenta las 88 marcas del guardado y nada de lo que las rodea', () => {
  assert.equal(minijuegos(guardado()), 0);
  assert.equal(minijuegos(guardado([], 88)), 88);
  const b = guardado([], 3);
  b[MARCAS[0] - 1] = 1; b[MARCAS[1]] = 1; b[MARCAS[1] - 1] = 255; b.writeUInt32BE(suma(b), 0x1063c);
  assert.equal(minijuegos(b), 4, 'los bytes vecinos no cuentan; la última marca sí');
  b[0x90] ^= 1;
  assert.equal(minijuegos(b), 0, 'con la suma rota no cuenta nada');
  assert.equal(minijuegos(undefined), 0);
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

  test('10 y 25 minijuegos distintos, terminar una en línea y, con todos los demás, el platino', async () => {
    const beto = await t.player('betoisla', 2), mios = async () => (await beto.get('/api/logros/betoisla/isla')).json.logros.filter((l) => l.fecha).map((l) => l.id).sort();
    let base = 0;
    const tras = async (...g) => { const r = await beto.post('/api/isla/guardado', { base: base++, datos: guardado(...g).toString('base64') }); assert.equal(r.status, 200, r.text); return mios(); };
    assert.deepEqual(await tras([], 9), []);
    assert.deepEqual(await tras([], 10), ['isla.minijuegos10']);
    assert.deepEqual(await tras([], 24), ['isla.minijuegos10']);
    assert.deepEqual(await tras([], 25), ['isla.minijuegos10', 'isla.minijuegos25']);
    const todos = await tras(Object.keys(BANDERAS), 57);
    assert.equal(todos.length, 6);
    assert.equal(todos.includes('isla.platino'), false, 'falta la partida en línea');
    const e = crearEstadisticasIsla({ db: t.db }), sala = { id: 's', partida: 1, asientos: [{ userId: beto.user.id }, { cpu: true }, { cpu: true }, { cpu: true }], cpu: new Set([0]) };
    e.abandono(sala, 0); e.alTerminar(sala, { puesto: [1, 2, 3, 4] }, sala.asientos);
    const conDerrota = [...todos, 'isla.primera'].sort();   // la partida abandonada se jugó, pero no se terminó
    assert.deepEqual(await mios(), conDerrota, 'abandonar no es terminar');
    e.alTerminar({ ...sala, partida: 2, cpu: new Set() }, { puesto: [4, 1, 2, 3] }, sala.asientos);
    assert.deepEqual(await mios(), [...conDerrota, 'isla.en_linea'].sort(), 'terminar 4.º sí cuenta');
    // lo que falta: ganar partidas (también en línea) y minijuegos sueltos → platino
    for (let i = 0; i < 10; i++) e.registrar(beto.user.id, { id: `g${i}`, puesto: 1, jugadores: 1, modo: i ? 'local' : 'enlinea' });
    for (let i = 0; i < 10; i++) e.registrar(beto.user.id, { id: `m${i}`, puesto: 1, jugadores: 1, modo: 'local', minijuego: 400 + i });
    t.app.logros.revisar(beto.user.id);
    assert.equal((await mios()).includes('isla.platino'), true);
  });
});
