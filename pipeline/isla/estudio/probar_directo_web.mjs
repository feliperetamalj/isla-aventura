// Compara crearIsla sin dibujo con un registro HUELLAS=1 de probar_directo.mjs.
// Uso: [IMPORTAR=...] node probar_directo_web.mjs http://127.0.0.1:puerto referencia.json
// La web local debe servir /app/ y /assets/isla/. Solo usar perfiles de prueba.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { valido } from '../../../server/isla/desbloqueos.js';
import { baseMiis } from '../../../web/app/isla/shell/miis.js';
import { arranqueDe, nivelMaximo } from '../../../web/app/isla/shell/arranque.js';
import { asientosDePrueba } from './miis_prueba.mjs';

const [base, ruta] = process.argv.slice(2);
const url = new URL(base);
assert.equal(url.hostname, '127.0.0.1');
assert.equal(url.protocol, 'http:');
const ref = JSON.parse(readFileSync(ruta, 'utf8'));
assert.match(ref.puestos, /^[mi-]{4}$/);
assert.ok(ref.huella && ref.intro && ref.hecho && ref.inicio && ref.cuadro > ref.intro);
assert.equal(ref.huellas.length, Math.floor(ref.cuadro / 30));
const previo = process.env.IMPORTAR ? readFileSync(process.env.IMPORTAR) : null;
const firma = bytes => createHash('sha256').update(bytes).digest('hex');
assert.equal(ref.nueva, !previo, 'Se requiere el mismo perfil de Node');
if (previo) {
  assert.ok(valido(previo));
  assert.equal(firma(previo), ref.guardado, 'El archivo de prueba no coincide con el de Node');
}
const asientos = asientosDePrueba(ref.puestos);
const { bytes, slots } = baseMiis(asientos);
const arranque = arranqueDe({ asientos, slots, nivel: ref.nivel, maximo: nivelMaximo(previo), nueva: !previo });
assert.equal(arranque.humanos, ref.h);
assert.equal(arranque.nivel, ref.nivel);
const archivos = { 'shared2/menu/FaceLib/RFL_DB.dat': Buffer.from(bytes).toString('base64') };
if (previo) archivos['title/00010000/53555045/data/wiiparty.bin'] = previo.toString('base64');

async function partida({ archivos, arranque, ref }) {
  const { crearIsla } = await import('/app/isla/recomp/isla.js');
  const { crearEntradaIsla } = await import('/app/isla/input/entrada.js');
  const entrada = crearEntradaIsla();
  for (const k in archivos) archivos[k] = Uint8Array.from(atob(archivos[k]), c => c.charCodeAt(0));
  let f = 0, hecho = 0, inicio = 0, intro = 0, guardado;
  const estados = [], huellas = [];
  const isla = await crearIsla({
    archivos, arranque,
    alGuardar(b) { guardado = b; },
    alEvento(ev) {
      if (ev.tipo === 'error') throw Error(String(ev.error));
      if (ev.tipo === 'arranque') {
        estados.push(ev.estado);
        if (ev.estado > 2) throw Error('Arranque rechazado en ' + f + ', estado ' + ev.estado);
        if (ev.estado === 2) hecho ||= f;
      }
      if (ev.tipo === 'escena' && ev.escena === 'mr001') inicio ||= f;
      if (ev.tipo === 'nueva') intro ||= f;
    },
  });
  try {
    for (f = 1; f <= ref.cuadro; f++) {
      for (let c = 0; c < ref.h; c++) {
        const puesto = ref.orden[c] + 1, pulso = ref.intro + 84 + 35 * (ref.h - 1 - c);
        if (f === pulso || f === pulso + 12) entrada.asiento(puesto).boton('A', f === pulso);
        isla.entrada(c, entrada.paquete(puesto, f - 1, (f - 1) * 1000 / 60));
      }
      await isla.cuadro({ dibujar: false });
      if (f === 1 && estados[0] !== 1) throw Error('El trabajador no confirmó el pedido de arranque');
      if (f % 30 === 0) huellas.push([f, await isla.huella()]);
    }
    const fichas = await isla.leer([0, 1, 2, 3].map(i => [0x80231990 + i * 0x30, 4]));
    const [h, nivel] = await isla.leer([[0x8024238c, 1], [0x80231d78, 1]]);
    return { indicador: isla.arranque, estados, hecho, inicio, intro, fichas, h, nivel, huellas, huella: await isla.huella(),
      guardado: guardado && Array.from(guardado) };
  } finally { isla.cerrar(); }
}

const pw = await import(process.env.PW_CORE || '/tmp/pw/node_modules/playwright-core/index.mjs');
const sinIndicador = [];
for (const motor of (process.env.NAVEGADORES || 'chromium,webkit').split(',')) {
  const nav = await pw[motor].launch();
  let limite;
  try {
    const pagina = await nav.newPage();
    await pagina.goto(url.href);
    assert.equal(new URL(pagina.url()).origin, url.origin);
    // Un módulo ausente puede dejar al trabajador sin contestar el primer mensaje.
    const falloCarga = new Promise((_, fallo) => {
      pagina.once('pageerror', fallo);
      pagina.on('response', r => {
        const ruta = new URL(r.url()).pathname;
        if (r.status() >= 400 && ruta.endsWith('.js')) fallo(Error(motor + ' HTTP ' + r.status() + ' ' + ruta));
      });
    });
    const res = await Promise.race([
      falloCarga,
      pagina.evaluate(partida, { archivos, arranque, ref }),
      new Promise((_, fallo) => { limite = setTimeout(() => fallo(Error(motor + ' sin resultado en 120 s')), 120000); }),
    ]);
    assert.deepEqual(res.estados, [1, 2], motor);
    for (const k of ['hecho', 'inicio', 'intro', 'h', 'nivel', 'fichas']) assert.deepEqual(res[k], ref[k], motor + ' ' + k);
    assert.equal(res.huellas.length, ref.huellas.length);
    ref.huellas.forEach(([f, h], i) => assert.deepEqual(res.huellas[i], [f, h], motor + ' cuadro ' + f));
    assert.equal(res.huella, ref.huella, motor + ' cuadro ' + ref.cuadro);
    const guardado = res.guardado ? Buffer.from(res.guardado) : previo;
    assert.ok(valido(guardado), 'Falta el alta');
    assert.equal(firma(guardado), ref.guardado, 'Guardado distinto en ' + motor);
    const cuadros = Math.ceil(ref.cuadro / 30);
    console.log(motor, ref.puestos, cuadros, 'huellas iguales a Node, final', res.huella);
    if (res.indicador !== true) sinIndicador.push(motor);
  } finally { clearTimeout(limite); await nav.close(); }
}
assert.ok(!sinIndicador.length, 'El motor llegó al tablero pero falta isla.arranque en crearIsla en ' + sinIndicador.join(', '));
