// GPL-3.0. Compara dos grabaciones del audio del DSP (WAV S16 estéreo, p. ej. WP_DUMP_AUDIO del nativo y el anillo del wasm volcado a WAV
// con la misma sesión .wpin): longitud, primera muestra distinta y diferencia máxima; con --resumen imprime pico, RMS y tramos de silencio.
//   node pipeline/isla/recomp/audio/comparar-wav.mjs a.wav [b.wav] [--resumen]
import fs from 'node:fs';

function leerWav(ruta) {
  const b = fs.readFileSync(ruta);
  if (b.toString('latin1', 0, 4) !== 'RIFF') throw new Error(`${ruta}: no es WAV`);
  let p = 12, tasa = 0, datos = null;
  while (p + 8 <= b.length) {
    const id = b.toString('latin1', p, p + 4); let n = b.readUInt32LE(p + 4);
    if (id === 'fmt ') tasa = b.readUInt32LE(p + 12);
    if (id === 'data') { if (p + 8 + n > b.length || n === 0) n = b.length - p - 8; datos = new Int16Array(b.buffer.slice(b.byteOffset + p + 8, b.byteOffset + p + 8 + (n & ~3))); break; }
    p += 8 + n + (n & 1);
  }
  return { tasa, datos };
}
const args = process.argv.slice(2), resumen = args.includes('--resumen'), [ra, rb] = args.filter((x) => !x.startsWith('--'));
const A = leerWav(ra);
const res = (w) => {
  let pico = 0, ss = 0, silencio = 0, racha = 0, mayor = 0;
  for (let i = 0; i < w.datos.length; i += 2) {
    const v = Math.max(Math.abs(w.datos[i]), Math.abs(w.datos[i + 1])); pico = Math.max(pico, v); ss += w.datos[i] ** 2 + w.datos[i + 1] ** 2;
    if (v === 0) { racha++; silencio++; mayor = Math.max(mayor, racha); } else racha = 0;
  }
  const n = w.datos.length / 2;
  return `${n} cuadros a ${w.tasa} Hz (${(n / w.tasa).toFixed(2)} s), pico ${pico}, RMS ${Math.sqrt(ss / (2 * n)).toFixed(1)}, ${((100 * silencio) / n).toFixed(1)} % en silencio exacto (racha mayor ${(mayor / w.tasa).toFixed(2)} s)`;
};
if (resumen || !rb) console.log(ra, res(A));
if (rb) {
  const B = leerWav(rb);
  if (resumen) console.log(rb, res(B));
  const n = Math.min(A.datos.length, B.datos.length);
  let primera = -1, maxd = 0;
  for (let i = 0; i < n; i++) { const d = Math.abs(A.datos[i] - B.datos[i]); if (d) { if (primera < 0) primera = i >> 1; maxd = Math.max(maxd, d); } }
  console.log(`${A.datos.length / 2} contra ${B.datos.length / 2} cuadros; ` + (primera < 0 && A.datos.length === B.datos.length ? 'IGUALES muestra a muestra' : `primera diferencia en el cuadro ${primera}, máxima ${maxd}`));
  process.exit(primera < 0 && A.datos.length === B.datos.length ? 0 : 1);
}
