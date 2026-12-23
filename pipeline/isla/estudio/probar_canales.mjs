// Diagnóstico de arranque en Node (NODERAWFS). Ver RELEVO-RE, «Varios mandos».
// El proceso solo escribe en su directorio temporal, siempre sin partida previa.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { leerWpin } from '../recomp/estado/simwasm.mjs';
import { baseMiis } from '../../../web/app/isla/shell/miis.js';
import { randomMii, seededRng, miiToJSON } from '../../../web/app/mii/charData.js';
import { leerArranque, leerEscena } from './escena.mjs';

const [js, wpin, limite] = process.argv.slice(2);
const { MIIS, CANALES = '4', PULSO, NEUTROS, CORREA, ALTA } = process.env;
const total = Number(limite);
if (!js || !wpin || !Number.isSafeInteger(total) || total < 1 || !/^[1-4]$/.test(CANALES) ||
    (MIIS !== undefined && !/^[0-4]$/.test(MIIS)) ||
    (PULSO !== undefined && !(Number.isInteger(+PULSO) && +PULSO > 0 && +PULSO <= total)))
  throw Error('Uso: node probar_canales.mjs wiiparty.js archivo.wpin cuadros');
const filas = leerWpin(readFileSync(wpin), total);
if (filas.length !== total || filas.some(f => f.some(e => e && e.length !== 15))) throw Error('WPIN incompleto');
const motor = resolve(js), disco = resolve(process.env.DISCO || join(homedir(), 'WiiPartyRE/disc'));
process.env.WP_REL_DIR = resolve(process.env.WP_REL_DIR || join(dirname(motor), 'rel'));
Object.assign(process.env, { WP_DETERMINISTIC: '1', WP_DETERMINISTIC_TURBO: '1', WP_LANGUAGE: 'es' });
const cwd = process.cwd(), dir = mkdtempSync(join(tmpdir(), 'isla-canales-'));
try {
  process.chdir(dir);
  const nand = join(dir, 'nand');
  if (MIIS !== undefined) {
    const personas = [13, 17, 23, 27].slice(0, +MIIS).map(n => ({
      humano: true, mii: miiToJSON(randomMii({ rng: seededRng(n) })),
    }));
    const db = join(nand, 'shared2/menu/FaceLib/RFL_DB.dat');
    mkdirSync(dirname(db), { recursive: true });
    writeFileSync(db, baseMiis(personas).bytes);
  }
  const M = await (await import(motor)).default({ print() {}, printErr() {} });
  if (M.ccall('wp_iniciar', 'number', ['string', 'string'], [disco, nand])) throw Error('wp_iniciar');
  const p = M._malloc(60), leer = (a, n = 4) => M._wp_leer(a, n) >>> 0;
  const valido = a => (a >= 0x80000000 && a <= 0x817ff000) || (a >= 0x90000000 && a <= 0x93fff000);
  const hitos = {}, canales = Array.from({ length: 4 }, () => ({}));
  for (const [i, fila] of filas.entries()) {
    const f = i + 1;
    for (const [c, entrada] of fila.entries()) {
      const e = c < +CANALES ? entrada : null;
      if (e && NEUTROS === '1') e.writeUInt32LE(0);
      if (f === +PULSO && c && c < +CANALES) {
        if (!e) throw Error('Pulso en canal ausente');
        e.writeUInt32LE(0x800);
      }
      if (e) M.HEAPU8.set(e, p + 15 * c);
      M._wp_entrada(c, e ? p + 15 * c : 0);
    }
    M._wp_dibujar?.(0);
    M._wp_cuadro();
    const estado = leerArranque(leer), escena = estado?.escena ?? leerEscena(leer)?.escena;
    if (escena) hitos[escena] ??= f;
    if (estado?.pantalla != null) hitos['pantalla' + estado.pantalla] ??= f;
    if (CORREA === '1' && !hitos.marca && estado?.pulsado === 0) {
      M._wp_escribir8(estado.marca, 1);
      if (leer(estado.marca, 1) !== 1) throw Error('Falló la marca de boot');
      hitos.marca = f;
    }
    const aviso = estado?.aviso;
    if (aviso?.fase === 2) {
      hitos[aviso.tipo] ??= f;
      if (ALTA === '1' && aviso.eleccion === -1 && !hitos.confirmacion) {
        if (aviso.tipo !== 'alta' || aviso.escritura !== 1 || aviso.resultadoNand !== 0 ||
            (leer(0x802f5d4c) & 4) || leer(0x802f5e8a, 1)) throw Error('Alta sin verificar');
        for (let j = 0; j < 4; j++) M._wp_escribir8(aviso.direccionEleccion + j, 0);
        if (leer(aviso.direccionEleccion) !== 0) throw Error('Falló la elección del alta');
        hitos.confirmacion = f;
        console.log('Mii enumerados', leer(0x802f5e9c));
      }
    }
    if (leer(0x802ba9e8, 1) === 3) hitos.wpad ??= f;
    const vector = leer(0x80246d04);
    for (const [c, canal] of canales.entries()) {
      const cb = leer(0x802b62d0 + 4 * c);
      if (!valido(vector) || c >= leer(0x80246d08)) continue;
      const pad = leer(vector + 4 * c);
      if (!valido(pad)) continue;
      if (valido(cb) && leer(cb + 0x920) === 1 && leer(pad + 0xfd4, 1)) canal.listo ??= f;
      if (leer(pad + 0xfa0)) canal.muestras ??= f;
      if (leer(pad + 4)) canal.flanco ??= f;
      const sondeo = leer(pad + 0x98) | 0;
      if (sondeo === -2) canal.ocupado ??= f;
      if (sondeo === -1 && canal.ocupado) canal.perdido ??= f;
      canal.sondeo = sondeo;
    }
  }
  console.log(JSON.stringify({ total, hitos, canales }, null, 2));
} finally {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
}
