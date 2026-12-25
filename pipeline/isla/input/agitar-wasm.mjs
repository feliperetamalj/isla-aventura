// isla-mandos · ¿el atajo de un botón logra en el juego lo mismo que agitar? Con el juego real (wasm de Node, -sNODERAWFS, pila única):
// reproduce un guion de Juego libre (.wpin, 1 humano + 3 CPU) hasta que la escena activa es el minijuego (recomp/escena.js) y, desde ese
// cuadro, el asiento 1 juega con cada variante; los asientos 2–4 siguen el guion (CPU). Al salir del minijuego lee el resultado de cada
// jugador (MAPA § 5: +0x24 puntaje, +0x28 ganó/rango) y cuántos cuadros duró.
//   WP_DETERMINISTIC=1 WP_DETERMINISTIC_TURBO=1 node pipeline/isla/input/agitar-wasm.mjs <wiiparty.js> <guion.wpin> <mg> [variantes] [tope=9000]
//     variantes (coma): quieto, web (sacudida de gesto.js en el acelerómetro, la de antes), bit (SACUDIDA_BIT sostenido), toques (sacudir() cada 15
//     cuadros = 4 por segundo), boton (el botón A, libre en ese minijuego),
//     cel (celular o Wii Remote: 200 muestras/s por `rm`, van las del cuadro con wp_entrada_acel), una (las mismas muestras, solo una por cuadro).
//     AMPLITUD=g de la sacudida de cel/una (2.5), HZ (6), EJE=eje principal en el marco del celular (y = a lo largo, el que mira el juego), CRUZ=parte que va en los otros dos (0.3; con 0 el detector la descarta). TRAZA=n: en 12 cuadros desde n, las muestras de z que se mandan y las que lee el juego (la más nueva primero). Para cel el wiiparty.js debe exportar _wp_entrada_acel. DISCO=~/WiiPartyRE/disc. Nada del juego se escribe en el repo.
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
const AMPLITUD = +(process.env.AMPLITUD ?? 2.5), HZ = +(process.env.HZ ?? 6), CRUZ = +(process.env.CRUZ ?? 0.3), EJE = 'xyz'.indexOf(process.env.EJE ?? 'y');
if (!js || !guion || !mgTxt) { console.error('uso: node agitar-wasm.mjs <wiiparty.js> <guion.wpin> <mg> [variantes] [tope]'); process.exit(2); }
const mg = +mgTxt, escenaMg = `mg${mg}`, tope = +topeTxt;
const DISCO = process.env.DISCO ?? `${os.homedir()}/WiiPartyRE/disc`;
const nand = fs.mkdtempSync(path.join(os.tmpdir(), 'isla-agitar-'));
const M = await (await import(path.resolve(js))).default({ print: () => {}, printErr: () => {} });
if (M.ccall('wp_iniciar', 'number', ['string', 'string'], [DISCO, `${nand}/nand`])) throw new Error('wp_iniciar');
const ent = M._malloc(15 * 4), acelPtr = M._malloc(24);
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
console.log(`umbral de sacudida del juego: ${(() => { const d = new DataView(new ArrayBuffer(4)); d.setUint32(0, M._wp_leer(0x802f5644, 4) >>> 0); return d.getFloat32(0).toFixed(2); })()} g`);

// la tabla real no está en git: con un minijuego de prueba basta (solo agitar, sin botones), que es lo que tiene que lograr el atajo
const tabla = crearTabla({ [mg]: { tipo: '4', nombre: 'prueba', roles: [{ rol: 0, cont: 0, pose: 'vertical', botones: [], mov: ['agitar'] }] } });
const u32 = (p) => leer(p, 4) >>> 0;
const f32 = (p) => { const d = new DataView(new ArrayBuffer(4)); d.setUint32(0, u32(p)); return d.getFloat32(0); };
// lo que ve el juego del mando del canal 0 (MAPA anexo D A.3): Pad = vector 0x80246d04 [0]; Swing* en +0xfcc: u8 IsSwung (+0), cuenta (+0x2584),
// fuerza (+0x25c4); KPADStatus[0] en +0xa0: magnitud del acelerómetro (Pad_GetAccValue, +0xb8)
const pad = () => { const v = u32(0x80246d04); return v ? u32(v) : 0; };
const vista = () => { const P = pad(), S = P && u32(P + 0xfcc); return P && S ? { swung: leer(S, 1) & 0xff, cuenta: u32(S + 0x2584) | 0, fuerza: f32(S + 0x25c4), mag: f32(P + 0xb8), acc: [0, 4, 8].map((d) => f32(P + 0xa0 + 0x0c + d)) } : null; };
const resultado = () => [0, 1, 2, 3].map((i) => ({ puntaje: u32(0x80231980 + 0x30 * i + 0x24) | 0, gano: u32(0x80231980 + 0x30 * i + 0x28) | 0 }));

for (const v of variantesTxt.split(',')) {
  const p = M._malloc(copia.length); M.HEAPU8.set(copia, p); M._wp_importar(p, copia.length); M._free(p);
  const e = crearEntradaIsla({ asientos: 1, tabla }), a = e.asiento(1), g = crearGesto();
  e.fijarMinijuego(mg);
  if (v === 'bit') a.agitar(true);
  if (v === 'boton') a.boton('A', true);
  // celular / Wii Remote: sacudida sintética sobre todo en EJE, 3, 3 y 4 muestras de 5 ms por cuadro (con un colchón inicial)
  let k = 0;
  const muestras = (n) => Array.from({ length: n }, () => {
    const fase = (2 * Math.PI * HZ * k++) / 200, c = CRUZ * AMPLITUD;
    const acc = [0, 1, 2].map((i) => (i === EJE ? AMPLITUD * Math.sin(fase) : c * Math.sin(fase + 0.5 + i / 2)) + (i === 2 ? 1 : 0));
    return [0, 0, 0, ...acc];
  });
  const conSensor = v === 'cel' || v === 'una';
  if (conSensor) a.rm({ k: 'smp', s: muestras(6) }, 0);
  let c = 0, ultimo = resultado();
  const st = { swung: 0, cuentaMax: 0, fuerzaMax: 0, mag15: 0, magMax: 0, n: 0, ejes: [0, 0, 0] };
  for (; c < tope && escena() === escenaMg; c++) {
    if (v === 'toques' && c % 15 === 0) a.sacudir();
    const t = (c * 1000) / 60;
    if (conSensor) a.rm({ k: 'smp', s: muestras([3, 3, 4][c % 3]) }, t);
    let m = e.paquete(1, c, t);
    const acel = v === 'cel' ? e.acel(1, c, t) : null;
    if (M._wp_entrada_acel) { if (acel) new Int16Array(M.HEAPU8.buffer, acelPtr, acel.length).set(acel); M._wp_entrada_acel(0, acelPtr, acel ? acel.length / 3 : 0); }
    else if (acel) throw new Error('este wiiparty.js no exporta _wp_entrada_acel');
    if (v === 'web') { const r = g.cuadro({ agitar: true }).raw; m = empaquetar({ buttons: 0, pointer_valid: false, motion_valid: true, accel: r }); }
    poner(0, m);
    for (let s = 1; s < 4; s++) poner(s, filas[inicio + c]?.[s] ?? null);
    M._wp_cuadro();
    const tr = +(process.env.TRAZA ?? 0);
    if (tr && c >= tr && c < tr + 12) {
      const P = pad(), n = u32(P + 0xfa0), juego = Array.from({ length: Math.min(n, 16) }, (_, i) => f32(P + 0xa0 + 0xf0 * i + 0x14).toFixed(2));
      const mandadas = acel ? Array.from({ length: acel.length / 3 }, (_, i) => (-acel[3 * i + 1] / 4096).toFixed(2)) : [(new DataView(m.buffer).getInt16(10, true) / -4096).toFixed(2)];
      console.log(`${v} c${c} mandadas(−y del mando) ${mandadas.join(' ')} | juego z (${n}) ${juego.join(' ')} | ${vista().swung ? 'SACUDIDA' : ''}`);
    }
    if (escena() === escenaMg) ultimo = resultado();
    const w = vista();
    if (w) { st.n++; st.swung += w.swung ? 1 : 0; st.cuentaMax = Math.max(st.cuentaMax, w.cuenta); st.fuerzaMax = Math.max(st.fuerzaMax, w.fuerza || 0); st.magMax = Math.max(st.magMax, w.mag || 0); st.mag15 += w.mag > 1.5 ? 1 : 0; w.acc.forEach((x, i) => { st.ejes[i] = Math.max(st.ejes[i], x); }); }
  }
  console.log(`${v.padEnd(7)} mando del canal 0: IsSwung ${st.swung}/${st.n} cuadros · cuenta máx ${st.cuentaMax} · fuerza máx ${st.fuerzaMax.toFixed(2)} · |acc| máx ${st.magMax.toFixed(2)} g, >1,5 g en ${st.mag15} cuadros · máx por eje del juego x/y/z ${st.ejes.map((x) => x.toFixed(2)).join('/')}`);
  for (let k = 0; k < 120; k++) { for (let s = 0; s < 4; s++) poner(s, filas[inicio + c + k]?.[s] ?? null); M._wp_cuadro(); }   // ya en instrucciones/resultados
  const fmt = (rs) => rs.map((r, i) => `J${i + 1} ${r.puntaje}/${r.gano}`).join('  ');
  console.log(`${v.padEnd(7)} ${c} cuadros · en el minijuego: ${fmt(ultimo)} · después: ${fmt(resultado())}`);
}
fs.rmSync(nand, { recursive: true, force: true });
