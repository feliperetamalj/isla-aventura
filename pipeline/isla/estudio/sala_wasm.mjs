// Extensión de probar_sala.mjs para un motor de Node con NODERAWFS y pila única.
// El reloj y la entrega de mensajes son locales. Cada pantalla usa su propia NAND.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DT } from '../../../server/isla/salas.js';
import { valido } from '../../../server/isla/desbloqueos.js';
import { crearEntradaIsla } from '../../../web/app/isla/input/entrada.js';
import { crearRedIsla } from '../../../web/app/isla/net/red.js';
import { simWasm } from '../../../web/app/isla/net/simwasm.js';
import { leerEscena } from '../../../web/app/isla/recomp/escena.js';

async function iniciar(p, crear, disco) {
  mkdirSync(p.dir);
  process.chdir(p.dir);
  const M = await crear({ print() {}, printErr() {} });
  assert.equal(M._wp_arranque.length, 4);
  assert.equal(M.ccall('wp_iniciar', 'number', ['string', 'string'], [disco, join(p.dir, 'nand')]), 0);
  const nand = join(p.dir, 'online/check/nand');
  const db = join(nand, 'shared2/menu/FaceLib/RFL_DB.dat');
  p.archivo = join(nand, 'title/00010000/53555045/data/wiiparty.bin');
  mkdirSync(dirname(db), { recursive: true });
  writeFileSync(db, p.bytes);
  const ptr = M._malloc(16);
  new Uint32Array(M.HEAPU8.buffer, ptr, 4).set(p.pedido.mii);
  M._wp_arranque(p.pedido.humanos, p.pedido.nivel, ptr, Number(p.pedido.nueva));
  assert.equal(M._wp_arranque_estado(), 1);
  p.leer = (a, n = 4) => M._wp_leer(a, n) >>> 0;
  p.sim = simWasm(M);
  const restaurar = p.sim.restaurar;
  p.sim.restaurar = punto => {
    const desde = p.sim.cuadroActual, estado = p.sim.arranque();
    restaurar(punto);
    if (estado === 2 && p.sim.arranque() === 1) p.retroceso = [desde, p.sim.cuadroActual];
  };
  p.huella = new Map();
  p.recibir = {};
  p.flancos = [0, 0, 0, 0];
}

function conectar(p, yo, acciones, reloj) {
  process.chdir(p.dir);
  const ws = {
    state: 'open',
    on(t, fn) { p.recibir[t] = fn; },
    send(m) {
      if (m.t === 'il.h') p.huella.set(m.f, m.h);
      acciones[m.t](p, structuredClone(m));
    },
  };
  const mando = crearEntradaIsla();
  function entrada(f) {
    const t = 530 + 35 * (3 - yo);
    const pulsa = (yo === 0 && f >= 333 && f < 339) || (f >= t && f < t + 12);
    mando.asiento(yo + 1).boton('A', pulsa);
    return mando.paquete(yo + 1, f, f * DT);
  }
  p.red = crearRedIsla({ ws, start: p.start, yo, sim: p.sim, entrada, now: () => reloj.ahora });
}

function paso(p, retener) {
  process.chdir(p.dir);
  if (!retener) for (const m of p.cola.splice(0)) {
    assert.notEqual(m.t, 'il.snap');
    p.recibir[m.t]?.(m);
  }
  p.red.paso();
  const { leer, sim } = p, f = sim.cuadroActual;
  const estado = sim.arranque();
  assert.ok(estado === 1 || estado === 2, p.username + ' estado ' + estado + ' en ' + f);
  if (estado === 2) p.hecho ||= f;
  if (!p.tablero && leerEscena(leer)?.escena === 'mr001') p.tablero = f;
  if (f > 490) for (let c = 0; c < 4; c++) {
    const pad = leer(leer(0x80246d04) + 4 * c);
    if (leer(pad + 4) & 0x800) p.flancos[c] ||= f;
  }
}

export async function jugar(js, { gente, salas, code, acciones, reloj }) {
  Object.assign(process.env, {
    WP_DETERMINISTIC: '1', WP_DETERMINISTIC_TURBO: '1', WP_DETERMINISM_PROFILE: '1',
    WP_LANGUAGE: 'es', WP_NET_LANGUAGE: 'es', WP_HEADLESS: '1', WP_SAVE_BACKUPS: '0', WP_GPU_TL: '0',
  });
  if (process.env.WP_REL_DIR) process.env.WP_REL_DIR = resolve(process.env.WP_REL_DIR);
  const disco = resolve(process.env.DISCO || join(homedir(), 'WiiPartyRE/disc'));
  const crear = (await import(resolve(js))).default;
  const cwd = process.cwd(), raiz = mkdtempSync(join(tmpdir(), 'isla-sala-'));
  const sala = salas.sala(code);
  try {
    for (const [yo, p] of gente.entries()) {
      p.dir = join(raiz, String(yo));
      await iniciar(p, crear, disco);
    }
    for (const [yo, p] of gente.entries()) conectar(p, yo, acciones, reloj);
    for (let c = 0; c <= 700; c++) {
      reloj.ahora = sala.startsAt + (c + 0.25) * DT;
      salas.avanzar(code);
      // J4 predice sin la A de J1 y recibe los mensajes en orden después del salto de menú.
      for (const [yo, p] of gente.entries()) paso(p, yo === 3 && c >= 327 && c < 350);
      if (c % 100 === 0) console.log(c, gente.map(p => p.sim.cuadroActual), 'desvíos', sala.desvios);
    }
    const comunes = [...gente[0].huella.keys()];
    for (const p of gente) {
      const { leer, hecho, tablero, flancos } = p;
      console.log(p.username, { hecho, tablero, flancos, rehechos: p.red.dbg.stats.cuadrosRehechos });
      assert.ok(hecho && tablero > hecho && flancos.every((f, i) => f > tablero && (!i || f < flancos[i - 1])));
      assert.deepEqual([hecho, tablero, ...flancos], [gente[0].hecho, gente[0].tablero, ...gente[0].flancos]);
      assert.deepEqual([...p.huella.keys()], comunes);
      assert.equal(p.sim.arranque(), 2);
      assert.equal(leer(0x8024238c, 1), 4);
      assert.equal(leer(0x80231d78, 1), p.pedido.nivel);
      for (let i = 0; i < 4; i++) assert.equal(leer(0x80231990 + 0x30 * i), i);
      const bytes = readFileSync(p.archivo);
      assert.ok(valido(bytes) && bytes.equals(readFileSync(gente[0].archivo)));
      for (const f of comunes) assert.equal(p.huella.get(f), gente[0].huella.get(f), 'huella en ' + f);
    }
    const j4 = gente[3];
    assert.ok(j4.retroceso, 'J4 no restauró el pedido de arranque pendiente');
    console.log('J4 volvió del cuadro', j4.retroceso[0], 'al', j4.retroceso[1]);
    assert.equal(sala.desvios, 0);
    assert.deepEqual(comunes, Array.from({ length: Math.floor(700 / sala.start.cada) }, (_, i) => (i + 1) * sala.start.cada - 1));
    console.log(comunes.length, 'huellas comunes e iguales hasta', comunes.at(-1));
  } finally {
    for (const p of gente) p.red?.cerrar();
    process.chdir(cwd);
    rmSync(raiz, { recursive: true, force: true });
  }
}
