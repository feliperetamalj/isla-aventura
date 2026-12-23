// isla-mandos · ¿el atajo de un botón logra en el juego lo mismo que agitar? Con el juego real (wasm de Node, -sNODERAWFS, pila única):
// reproduce un guion de Juego libre (.wpin, 1 humano + 3 CPU) hasta que la escena activa es el minijuego (recomp/escena.js) y, desde ese
// cuadro, el asiento 1 juega con cada variante; los asientos 2–4 siguen el guion (CPU). Al salir del minijuego lee el resultado de cada
// jugador (MAPA § 5: +0x24 puntaje, +0x28 ganó/rango) y cuántos cuadros duró.
//   WP_DETERMINISTIC=1 WP_DETERMINISTIC_TURBO=1 node pipeline/isla/input/agitar-wasm.mjs <wiiparty.js> <guion.wpin> <mg> [variantes] [tope=9000]
//     variantes (coma): quieto, web (sacudida de gesto.js en el acelerómetro, la de antes), bit (SACUDIDA_BIT sostenido), toques (sacudir() cada 15
//     cuadros = 4 por segundo), boton (el botón A, libre en ese minijuego). DISCO=~/WiiPartyRE/disc. Nada del juego se escribe en el repo.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { leerWpin } from '../recomp/estado/simwasm.mjs';
import { leerEscena } from '../../../web/app/isla/recomp/escena.js';
import { crearEntradaIsla } from '../../../web/app/isla/input/entrada.js';
import { crearGesto } from '../../../web/app/isla/input/gesto.js';
import { empaquetar } from '../../../web/app/isla/input/muestra.js';
import { crearTabla } from '../../../web/app/isla/input/tabla.js';

const [js, guion, mgTxt, variantesTxt = 'quieto,web,bit,toques,boton', topeTxt = '9000'] = process.argv.slice(2);
if (!js || !guion || !mgTxt) { console.error('uso: node agitar-wasm.mjs <wiiparty.js> <guion.wpin> <mg> [variantes] [tope]'); process.exit(2); }
const mg = +mgTxt, escenaMg = `mg${mg}`, tope = +topeTxt;
const DISCO = process.env.DISCO ?? `${os.homedir()}/WiiPartyRE/disc`;
const nand = fs.mkdtempSync(path.join(os.tmpdir(), 'isla-agitar-'));
const M = await (await import(path.resolve(js))).default({ print: () => {}, printErr: () => {} });
if (M.ccall('wp_iniciar', 'number', ['string', 'string'], [DISCO, `${nand}/nand`])) throw new Error('wp_iniciar');
const ent = M._malloc(15 * 4);
const poner = (s, b) => { if (b) { M.HEAPU8.set(b, ent + 15 * s); M._wp_entrada(s, ent + 15 * s); } else M._wp_entrada(s, 0); };
const leer = (d, n) => M._wp_leer(d, n);
const escena = () => leerEscena(leer)?.escena ?? null;

// 1) el guion hasta que corre el minijuego
const filas = leerWpin(fs.readFileSync(guion));
let f = 0;
for (; f < filas.length && escena() !== escenaMg; f++) { for (let s = 0; s < 4; s++) poner(s, filas[f][s]); M._wp_cuadro(); }
if (escena() !== escenaMg) { console.error(`el guion no llegó a ${escenaMg} (${f} cuadros)`); process.exit(1); }
const inicio = f, punto = M._wp_exportar(), copia = M.HEAPU8.slice(M._wp_exportado(), M._wp_exportado() + punto);
console.log(`${escenaMg} corre desde el cuadro ${inicio}`);

// la tabla real no está en git: con un minijuego de prueba basta (solo agitar, sin botones), que es lo que tiene que lograr el atajo
const tabla = crearTabla({ [mg]: { tipo: '4', nombre: 'prueba', roles: [{ rol: 0, cont: 0, pose: 'vertical', botones: [], mov: ['agitar'] }] } });
const u32 = (p) => leer(p, 4) >>> 0;
const resultado = () => [0, 1, 2, 3].map((i) => ({ puntaje: u32(0x80231980 + 0x30 * i + 0x24) | 0, gano: u32(0x80231980 + 0x30 * i + 0x28) | 0 }));

for (const v of variantesTxt.split(',')) {
  const p = M._malloc(copia.length); M.HEAPU8.set(copia, p); M._wp_importar(p, copia.length); M._free(p);
  const e = crearEntradaIsla({ asientos: 1, tabla }), a = e.asiento(1), g = crearGesto();
  e.fijarMinijuego(mg);
  if (v === 'bit') a.agitar(true);
  if (v === 'boton') a.boton('A', true);
  let c = 0, ultimo = resultado();
  for (; c < tope && escena() === escenaMg; c++) {
    if (v === 'toques' && c % 15 === 0) a.sacudir();
    let m = e.paquete(1, c, 0);
    if (v === 'web') { const r = g.cuadro({ agitar: true }).raw; m = empaquetar({ buttons: 0, pointer_valid: false, motion_valid: true, accel: r }); }
    poner(0, m);
    for (let s = 1; s < 4; s++) poner(s, filas[inicio + c]?.[s] ?? null);
    M._wp_cuadro();
    if (escena() === escenaMg) ultimo = resultado();
  }
  for (let k = 0; k < 120; k++) { for (let s = 0; s < 4; s++) poner(s, filas[inicio + c + k]?.[s] ?? null); M._wp_cuadro(); }   // ya en instrucciones/resultados
  const fmt = (rs) => rs.map((r, i) => `J${i + 1} ${r.puntaje}/${r.gano}`).join('  ');
  console.log(`${v.padEnd(7)} ${c} cuadros · en el minijuego: ${fmt(ultimo)} · después: ${fmt(resultado())}`);
}
fs.rmSync(nand, { recursive: true, force: true });
