// SUPE01 en Node, pila única y NODERAWFS. Siempre usa una NAND temporal.
// Ver RELEVO-RE para repetir el arranque sin título y comparar las huellas.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { valido } from '../../../server/isla/desbloqueos.js';
import { baseMiis, CABECERA, REGISTRO } from '../../../web/app/isla/shell/miis.js';
import { arranqueDe, nivelMaximo } from '../../../web/app/isla/shell/arranque.js';
import { ordenDeJuego } from '../../../web/app/isla/shell/asientos.js';
import { crearEntradaIsla } from '../../../web/app/isla/input/entrada.js';
import { simWasm } from '../../../web/app/isla/net/simwasm.js';
import { vigilarPartida } from '../../../web/app/isla/recomp/eventos.js';
import { leerArranque, leerEscena } from './escena.mjs';
import { asientosDePrueba } from './miis_prueba.mjs';

const [js, humanos, dificultad] = process.argv.slice(2);
// Número = petición directa a la VM. Cuatro puestos = preparación local del sitio.
const sitio = /^[mi-]{4}$/.test(humanos) && humanos !== '----';
if (!js || (!sitio && !/^[1-4]$/.test(humanos)) || !/^[0-4]$/.test(dificultad))
  throw Error('Uso: node probar_directo.mjs wiiparty.js humanos|puestos nivel (m Mii, i invitado, - CPU)');
const motor = resolve(js), disco = resolve(process.env.DISCO || join(homedir(), 'WiiPartyRE/disc'));
const previo = process.env.IMPORTAR ? readFileSync(process.env.IMPORTAR) : null;
const destino = process.env.GUARDAR ? resolve(process.env.GUARDAR) : null;
if (previo) assert.ok(valido(previo), 'Guardado de prueba inválido');
const limite = previo?.[0x10486] ?? 0;
assert.ok(limite <= 2, 'Selector de dificultad inválido');
const asientos = asientosDePrueba(sitio ? humanos : 'mm');
const { bytes, slots } = baseMiis(asientos);
const orden = sitio ? ordenDeJuego(asientos) : [1, 0, 2, 3];
const { humanos: h, nivel, mii: ids, nueva } = sitio
  ? arranqueDe({ asientos, slots, nivel: +dificultad, maximo: nivelMaximo(previo), nueva: previo === null })
  : { humanos: +humanos, nivel: +dificultad, mii: [0x80000001, 0x80000000, 0x10000, 0x10001], nueva: previo === null };
assert.equal(nueva, previo === null);
const bloqueado = nivel >= 3 + limite;
const desde = Number(process.env.REPETIR_DESDE ?? 0);
if (desde !== 0) assert.ok(Number.isInteger(desde) && desde > 0 && sitio && !bloqueado && !process.env.ALTA,
  'REPETIR_DESDE requiere un cuadro positivo, cuatro puestos y alta a cargo del motor');
const entrada = sitio && crearEntradaIsla();
if (sitio) {
  const personas = asientos.flatMap((a, s) => a.humano ? [s] : []);
  assert.deepEqual(orden.slice(0, h), personas);
  assert.equal(nivel, Math.min(+dificultad, 2 + limite));
}
const neutro = Buffer.from('000000000000000000000000001080', 'hex');
Object.assign(process.env, { WP_DETERMINISTIC: '1', WP_DETERMINISTIC_TURBO: '1', WP_LANGUAGE: 'es' });
if (sitio) Object.assign(process.env, {
  WP_DETERMINISM_PROFILE: '1', WP_NET_LANGUAGE: 'es', WP_HEADLESS: '1', WP_SAVE_BACKUPS: '0', WP_GPU_TL: '0',
});
if (process.env.WP_REL_DIR) process.env.WP_REL_DIR = resolve(process.env.WP_REL_DIR);
const cwd = process.cwd(), dir = mkdtempSync(join(tmpdir(), 'isla-directo-'));
try {
  process.chdir(dir);
  const raiz = join(dir, 'nand');
  // online::prepare recrea la NAND de la web al iniciar. Montar los archivos después, como trabajador.js.
  const nand = sitio ? join(dir, 'online/check/nand') : raiz;
  const db = join(nand, 'shared2/menu/FaceLib/RFL_DB.dat');
  const archivo = join(nand, 'title/00010000/53555045/data/wiiparty.bin');
  function cargarPerfil() {
    mkdirSync(dirname(db), { recursive: true });
    writeFileSync(db, bytes);
    if (previo) {
      mkdirSync(dirname(archivo), { recursive: true });
      writeFileSync(archivo, previo);
    }
  }
  if (!sitio) cargarPerfil();
  const M = await (await import(motor)).default({ print() {}, printErr() {} });
  assert.ok(M._wp_arranque && M._wp_arranque_estado, 'Faltan los exports de arranque');
  if (process.env.HUELLAS === '1') {
    assert.ok(sitio && !process.env.ALTA, 'La comparación web requiere cuatro puestos y alta a cargo del motor');
    assert.equal(M._wp_arranque.length, 4, 'Se requiere wp_arranque(h, nivel, ptr, nueva)');
  }
  assert.equal(M.ccall('wp_iniciar', 'number', ['string', 'string'], [disco, raiz]), 0);
  if (sitio) {
    assert.ok(existsSync(nand), 'No se creó la NAND del perfil canónico');
    cargarPerfil();
  }
  if (nueva) assert.ok(!existsSync(archivo), 'Hay un guardado antes del alta');
  else assert.deepEqual(readFileSync(archivo), previo);
  const leer = (a, n = 4) => M._wp_leer(a, n) >>> 0;
  const vigilar = sitio && vigilarPartida(leer);
  const p = M._malloc(16 + 4 * neutro.length);
  new Uint32Array(M.HEAPU8.buffer, p, 4).set(ids);
  M._wp_arranque(h, nivel, p, Number(nueva));
  const firma = () => [1, 0].map(i => (M._wp_huella(i) >>> 0).toString(16).padStart(8, '0')).join('');
  const huellas = process.env.HUELLAS === '1' ? [] : null;
  const sim = desde && simWasm(M), pasos = [];
  let punto;
  let inicio = 0, terminado = false, alta = 0, hecho = 0, escena = 0, intro = 0;
  const flancos = Array(h).fill(0);
  // A por turno, del último canal humano al primero, durante la introducción.
  const pulso = c => intro + 84 + 35 * (h - 1 - c);
  for (let f = 1; f <= 1350; f++) {
    if (f === desde) punto = sim.guardar();
    for (let c = 0; c < 4; c++) {
      const pos = p + 16 + neutro.length * c;
      if (c < h) {
        const puesto = orden[c] + 1;
        if (sitio && intro && (f === pulso(c) || f === pulso(c) + 12))
          entrada.asiento(puesto).boton('A', f === pulso(c));
        M.HEAPU8.set(sitio ? entrada.paquete(puesto, f - 1, (f - 1) * 1000 / 60) : neutro, pos);
      }
      M._wp_entrada(c, c < h ? pos : 0);
    }
    const entradas = punto && Array.from({ length: h }, (_, c) => {
      const pos = p + 16 + neutro.length * c;
      return M.HEAPU8.slice(pos, pos + neutro.length);
    });
    M._wp_dibujar?.(0);
    M._wp_cuadro();
    const estado = M._wp_arranque_estado(), tarea = leerArranque(leer), aviso = tarea?.aviso;
    const memoria = (punto || huellas) && f % 30 === 0 ? firma() : null;
    if (memoria) huellas?.push([f, memoria]);
    if (punto) pasos.push({ f, entradas, estado, memoria });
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
    if (estado !== 1 && (estado !== 2 || bloqueado)) {
      const causa = { 3: 'fuera del punto de entrada', 4: 'nivel bloqueado', 5: 'Mii inválido' };
      assert.fail(`Cuadro ${f}, estado ${estado} (${causa[estado] ?? 'inesperado'}), ${JSON.stringify(tarea)}`);
    }
    if (estado === 2) hecho ||= f;
    if (sitio) for (const ev of vigilar()) {
      if (ev.tipo === 'escena' && ev.escena === 'mr001') escena = f;
      if (ev.tipo === 'nueva') {
        assert.ok(hecho && escena && !intro, 'Introducción fuera de orden o repetida');
        intro = f;
      }
    }
    if (tarea?.pantalla != null && tarea.pantalla !== 1)
      assert.fail(`Cuadro ${f}, estado ${estado}, entrada a otra pantalla del menú ${JSON.stringify(tarea)}`);
    if (leerEscena(leer)?.escena !== 'mr001') {
      assert.equal(inicio, 0, 'Se perdió el tablero');
      continue;
    }
    inicio ||= f;
    if (sitio) {
      assert.equal(escena, inicio);
      for (let c = 0; c < h; c++) {
        const pad = leer(leer(0x80246d04) + 4 * c);
        if (leer(pad + 4) & 0x800) {
          assert.ok(intro && f >= pulso(c) && f < pulso(c) + 35, 'A fuera de turno en canal ' + c);
          flancos[c] ||= f; // La misma pulsación puede seguir visible en el retrazado siguiente.
        }
      }
      if (!intro || f < pulso(0) + 34) continue;
      assert.ok(flancos.every(Boolean), 'Falta A en un canal humano');
    }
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
    // Al elegir Experto o Maestro con CPU solo se actualiza su marca en RAM.
    if (previo) for (const n of [3, 4]) {
      const marca = 0x104a5 + n - 3;
      assert.equal(leer(0x80231d68 + marca, 1), h < 4 && nivel === n ? 3 : previo[marca]);
    }
    assert.equal(leer(0x802f5e9c), new Set(slots.filter(s => s != null)).size);
    const fichas = [];
    for (let c = 0; c < 4; c++) {
      const ficha = 0x80231980 + 0x30 * c, id = leer(ficha + 16);
      assert.equal(leer(ficha), c);
      assert.equal(leer(ficha + 4), c);
      assert.equal(leer(ficha + 12, 1), Number(c >= h));
      if (c >= h) assert.equal(id >>> 16, 2);
      else if (slots[orden[c]] == null) assert.equal(id, ids[c]);
      else {
        assert.equal(id, slots[orden[c]]);
        const origen = CABECERA + REGISTRO * slots[orden[c]] + 24;
        for (let j = 0; j < 8; j++) assert.equal(leer(ficha + 20 + j, 1), bytes[origen + j]);
      }
      fichas.push(id);
    }
    const guardado = readFileSync(archivo);
    assert.ok(valido(guardado));
    if (previo) assert.deepEqual(guardado, previo);
    const huella = firma();
    const detalle = sitio ? { puestos: humanos, orden, hecho, intro, flancos } : {};
    if (huellas) Object.assign(detalle, {
      huellas, nueva, guardado: createHash('sha256').update(guardado).digest('hex'),
    });
    if (desde) {
      assert.ok(punto && desde <= hecho, 'El punto debe preceder al salto al tablero');
      sim.restaurar(punto);
      assert.equal(M._wp_arranque_estado(), 1);
      for (const paso of pasos) {
        sim.cuadro(paso.entradas, true);
        assert.equal(M._wp_arranque_estado(), paso.estado, 'Estado en ' + paso.f);
        if (paso.memoria) assert.equal(firma(), paso.memoria, 'Memoria en ' + paso.f);
      }
      assert.equal(firma(), huella, 'Memoria al terminar la repetición');
      assert.deepEqual(readFileSync(archivo), guardado);
      detalle.repetidos = pasos.length;
    }
    if (destino) writeFileSync(destino, guardado, { flag: 'wx', mode: 0o600 });
    console.log(JSON.stringify({ h, nivel, alta, inicio, cuadro: f, fichas, huella, ...detalle }));
    terminado = true;
    break;
  }
  if (!terminado) assert.fail('Sin resultado tras 1350 cuadros ' + JSON.stringify({
    estado: M._wp_arranque_estado(), tarea: leerArranque(leer), inicio, intro, flancos,
  }));
} finally {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
}
