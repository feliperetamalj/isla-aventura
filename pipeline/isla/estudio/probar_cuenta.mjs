// Cuatro aperturas locales de una cuenta desechable. Solo se simula el transporte.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from '../../../server/db.js';
import { ARCHIVO, VERSION, suma } from '../../../server/isla/desbloqueos.js';
import { crearGuardado as servidor } from '../../../server/isla/guardado.js';
import { api } from '../../../web/app/api.js';
import { nivelMaximo } from '../../../web/app/isla/shell/arranque.js';
import { crearGuardado as pantalla } from '../../../web/app/isla/shell/guardado.js';

function perfil(selector) {
  const bytes = Buffer.alloc(ARCHIVO);
  bytes.writeUInt16BE(VERSION);
  bytes[0x10486] = selector;
  bytes.writeUInt32BE(suma(bytes), 0x1063c);
  return bytes;
}

const db = new DatabaseSync(':memory:');
const original = globalThis.fetch;
try {
  migrate(db);
  db.exec("INSERT INTO players (user_id, username, first_seen) VALUES (1, 'prueba', '2026-12-23')");
  const cuenta = servidor({ db });
  let fallos = 0, lecturas = 0, envios = 0;
  globalThis.fetch = async (url, { method, body }) => {
    const ruta = cuenta.rutas.find(r => r.path === url && r.method === method);
    assert.ok(ruta);
    if (method === 'GET') {
      lecturas++;
      if (fallos > 0) { fallos--; throw Error('Red interrumpida'); }
    } else envios++;
    try {
      return Response.json(await ruta.handler({ user: { user_id: 1 }, body: async () => JSON.parse(body) }));
    } catch (e) {
      return Response.json({ error: { code: e.code, message: e.message } }, { status: e.status });
    }
  };
  const abrir = (avisos = []) => pantalla({ api, esperar: async () => {}, aviso: a => avisos.push(a) });
  const alta = abrir(), base = perfil(0), experto = perfil(1);
  assert.equal(await alta.cargar(), null);
  await alta.guardar(base);
  assert.equal(cuenta.leer(1).rev, 1);
  lecturas = 0;
  fallos = 3;
  await assert.rejects(abrir().cargar(), /guardado/);
  assert.equal(lecturas, 3);
  assert.equal(envios, 1);

  lecturas = 0;
  fallos = 1;
  const avisos = [[], [], [], []], clientes = avisos.map(abrir);
  for (const cliente of clientes) assert.deepEqual(Buffer.from(await cliente.cargar()), base);
  assert.equal(lecturas, 5);
  await clientes[2].guardar(experto);
  for (const i of [0, 1, 3]) {
    const c = clientes[i];
    await Promise.all([c.guardar(base), c.guardar(base), c.guardar(base)]);
    assert.ok(c.congelado);
    assert.deepEqual(avisos[i], ['desfasado']);
    assert.equal(c.rev, 1);
  }
  assert.equal(envios, 5); // alta, actualización y un único conflicto por cada pantalla atrasada
  assert.equal(cuenta.leer(1).rev, 2);
  const recuperado = await abrir().cargar();
  assert.deepEqual(Buffer.from(recuperado), experto);
  assert.equal(nivelMaximo(recuperado), 3);
  console.log('Lectura fallida y reintento comprobados. Tres conflictos, seis envíos descartados y perfil Experto intacto.');
} finally {
  globalThis.fetch = original;
  db.close();
}
