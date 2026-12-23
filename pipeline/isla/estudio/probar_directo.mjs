// SUPE01 en Node, pila única y NODERAWFS. Siempre usa una NAND temporal.
// Ver RELEVO-RE para repetir el arranque sin título y comparar las huellas.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { valido } from '../../../server/isla/desbloqueos.js';
import { CABECERA, REGISTRO } from '../../../web/app/isla/shell/miis.js';
import { leerArranque, leerEscena } from './escena.mjs';
import { baseDePrueba } from './miis_prueba.mjs';

const [js, humanos, dificultad] = process.argv.slice(2);
if (!js || !/^[1-4]$/.test(humanos) || !/^[0-4]$/.test(dificultad))
  throw Error('Uso: node probar_directo.mjs wiiparty.js humanos nivel');
const h = +humanos, nivel = +dificultad;
const motor = resolve(js), disco = resolve(process.env.DISCO || join(homedir(), 'WiiPartyRE/disc'));
const previo = process.env.IMPORTAR ? readFileSync(process.env.IMPORTAR) : null;
const destino = process.env.GUARDAR ? resolve(process.env.GUARDAR) : null;
if (previo) assert.ok(valido(previo), 'Guardado de prueba inválido');
const limite = previo?.[0x10486] ?? 0;
assert.ok(limite <= 2, 'Selector de dificultad inválido');
const bloqueado = nivel >= 3 + limite;
const { bytes, slots } = baseDePrueba(2);
const ids = [0x80000000 + slots[1], 0x80000000 + slots[0], 0x10000, 0x10001];
const neutro = Buffer.from('000000000000000000000000001080', 'hex');
Object.assign(process.env, { WP_DETERMINISTIC: '1', WP_DETERMINISTIC_TURBO: '1', WP_LANGUAGE: 'es' });
if (process.env.WP_REL_DIR) process.env.WP_REL_DIR = resolve(process.env.WP_REL_DIR);
const cwd = process.cwd(), dir = mkdtempSync(join(tmpdir(), 'isla-directo-'));
try {
  process.chdir(dir);
  const nand = join(dir, 'nand'), db = join(nand, 'shared2/menu/FaceLib/RFL_DB.dat');
  const archivo = join(nand, 'title/00010000/53555045/data/wiiparty.bin');
  mkdirSync(dirname(db), { recursive: true });
  writeFileSync(db, bytes);
  if (previo) {
    mkdirSync(dirname(archivo), { recursive: true });
    writeFileSync(archivo, previo);
  }
  const M = await (await import(motor)).default({ print() {}, printErr() {} });
  assert.ok(M._wp_arranque && M._wp_arranque_estado, 'Faltan los exports de arranque');
  assert.equal(M.ccall('wp_iniciar', 'number', ['string', 'string'], [disco, nand]), 0);
  const leer = (a, n = 4) => M._wp_leer(a, n) >>> 0;
  const p = M._malloc(32);
  new Uint32Array(M.HEAPU8.buffer, p, 4).set(ids);
  M._wp_arranque(h, nivel, p);
  let inicio = 0, terminado = false, alta = 0;
  for (let f = 1; f <= 1350; f++) {
    M.HEAPU8.set(neutro, p + 16);
    for (let c = 0; c < 4; c++) M._wp_entrada(c, c < h ? p + 16 : 0);
    M._wp_dibujar?.(0);
    M._wp_cuadro();
    const estado = M._wp_arranque_estado(), tarea = leerArranque(leer), aviso = tarea?.aviso;
    assert.notEqual(aviso?.tipo, 'error', 'Error de la cuenta');
    if (aviso && aviso.fase === 2 && aviso.eleccion === -1 && process.env.ALTA === '1') {
      // Solo para motores de diagnóstico que aún esperan la confirmación del perfil nuevo.
      assert.ok(!previo && !alta && aviso.tipo === 'alta' && aviso.escritura === 1 && aviso.resultadoNand === 0);
      assert.ok(!(leer(0x802f5d4c) & 4) && !leer(0x802f5e8a, 1) && valido(readFileSync(archivo)));
      for (let i = 0; i < 4; i++) M._wp_escribir8(aviso.direccionEleccion + i, 0);
      alta = f;
    }
    if (bloqueado && estado === 4) {
      if (previo) assert.deepEqual(readFileSync(archivo), previo);
      console.log(JSON.stringify({ h, nivel, rechazado: f }));
      terminado = true;
      break;
    }
    assert.ok(estado === 1 || (estado === 2 && !bloqueado), 'Estado de arranque inesperado ' + estado);
    assert.ok(tarea?.pantalla == null || tarea.pantalla === 1, 'Se mostró otra pantalla del menú');
    if (leerEscena(leer)?.escena !== 'mr001') {
      assert.equal(inicio, 0, 'Se perdió el tablero');
      continue;
    }
    inicio ||= f;
    if (f - inicio < 39) continue;
    assert.equal(estado, 2);
    assert.equal(leer(0x80231d6c), 0);
    assert.equal(leer(0x80231d70), 2);
    assert.equal(leer(0x80231d74, 1), 4);
    assert.equal(leer(0x80235d94, 1), 4);
    assert.equal(leer(0x8024238c, 1), h);
    assert.equal(leer(0x80231d78, 1), nivel);
    assert.equal(leer(0x802f5d50, 1), nivel);
    assert.equal(leer(0x802421ee, 1), limite);
    assert.equal(leer(0x802f5e9c), 2);
    const fichas = [];
    for (let c = 0; c < 4; c++) {
      const ficha = 0x80231980 + 0x30 * c, id = leer(ficha + 16);
      assert.equal(leer(ficha), c);
      assert.equal(leer(ficha + 4), c);
      assert.equal(leer(ficha + 12, 1), Number(c >= h));
      if (c >= h) assert.equal(id >>> 16, 2);
      else if (c >= 2) assert.equal(id, ids[c]);
      else {
        assert.equal(id, 1 - c);
        const origen = CABECERA + REGISTRO * slots[1 - c] + 24;
        for (let j = 0; j < 8; j++) assert.equal(leer(ficha + 20 + j, 1), bytes[origen + j]);
      }
      fichas.push(id);
    }
    const guardado = readFileSync(archivo);
    assert.ok(valido(guardado));
    if (previo) assert.deepEqual(guardado, previo);
    if (destino) writeFileSync(destino, guardado, { flag: 'wx', mode: 0o600 });
    const huella = [1, 0].map(i => (M._wp_huella(i) >>> 0).toString(16).padStart(8, '0')).join('');
    console.log(JSON.stringify({ h, nivel, alta, inicio, cuadro: f, fichas, huella }));
    terminado = true;
    break;
  }
  assert.ok(terminado, 'No se alcanzó el resultado esperado en 1350 cuadros');
} finally {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
}
