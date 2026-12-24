// GPL-3.0. Compara dos grabaciones del audio del DSP (WAV S16 estéreo, p. ej. WP_DUMP_AUDIO del nativo y el anillo del wasm volcado a WAV
// con la misma sesión .wpin): longitud, primera muestra distinta y diferencia máxima; con --resumen imprime pico, RMS y tramos de silencio.
//   node pipeline/isla/recomp/audio/comparar-wav.mjs a.wav [b.wav] [--resumen]
import fs from 'node:fs';

function leerWav(ruta) {
  const b = fs.readFileSync(ruta);
  const id = (p) => b.toString('latin1', p, p + 4);
  if (id(0) !== 'RIFF' || id(8) !== 'WAVE') throw new Error(`${ruta}: no es WAV`);
  const fin = b.readUInt32LE(4) + 8;
  if (fin > b.length) throw new Error(`${ruta}: WAV truncado`);
  let tasa = 0;
  for (let p = 12; p + 8 <= fin;) {
    const inicio = p + 8, n = b.readUInt32LE(p + 4);
    if (inicio + n > fin) throw new Error(`${ruta}: bloque WAV truncado`);
    if (id(p) === 'fmt ') {
      if (n < 16 || b.readUInt16LE(inicio) !== 1 || b.readUInt16LE(inicio + 2) !== 2 ||
          b.readUInt16LE(inicio + 12) !== 4 || b.readUInt16LE(inicio + 14) !== 16) {
        throw new Error(`${ruta}: se espera PCM S16 estéreo`);
      }
      tasa = b.readUInt32LE(inicio + 4);
    }
    if (id(p) === 'data') {
      // WP_DUMP_AUDIO actualiza ambos tamaños cada 16.000 cuadros. En su cabecera
      // de 44 bytes, la cola escrita tras el final RIFF también es PCM.
      const volcado = inicio === 44 && inicio + n === fin && fin < b.length;
      if (volcado && (n / 4) % 16000 + (b.length - fin) / 4 >= 16000) {
        throw new Error(`${ruta}: cola incompatible con WP_DUMP_AUDIO`);
      }
      const bytes = volcado ? b.length - inicio : n;
      if (!tasa || !bytes || n % 4 || bytes % 4) throw new Error(`${ruta}: PCM estéreo vacío o incompleto`);
      return { tasa, datos: new Int16Array(b.buffer, b.byteOffset + inicio, bytes / 2) };
    }
    p = inicio + n + (n & 1);
  }
  throw new Error(`${ruta}: falta el bloque de datos`);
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
  if (A.tasa !== B.tasa) {
    console.error(`Frecuencias distintas, ${A.tasa} Hz contra ${B.tasa} Hz`);
    process.exit(1);
  }
  const n = Math.min(A.datos.length, B.datos.length);
  let primera = -1, maxd = 0;
  for (let i = 0; i < n; i++) { const d = Math.abs(A.datos[i] - B.datos[i]); if (d) { if (primera < 0) primera = i >> 1; maxd = Math.max(maxd, d); } }
  const iguales = primera < 0 && A.datos.length === B.datos.length;
  const detalle = primera >= 0 ? `primera diferencia en el cuadro ${primera}, máxima ${maxd}`
    : iguales ? 'IGUALES muestra a muestra' : `primera diferencia en el cuadro ${n / 2} por longitud`;
  console.log(`${A.datos.length / 2} contra ${B.datos.length / 2} cuadros, ${detalle}`);
  process.exit(iguales ? 0 : 1);
}
