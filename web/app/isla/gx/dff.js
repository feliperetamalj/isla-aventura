// Lector de grabaciones FIFO de Dolphin (.dff, versión ≤ 6; Core/FifoPlayer/FifoDataFile.cpp). Cabecera y tablas en
// little-endian (las escribe un x86); los datos FIFO y la memoria van tal cual (big-endian de la Wii).
//   const g = leerDff(bytes) → { juego, wii, bpMem, cpMem, xfMem, xfRegs, tmem, cuadros: [{ fifo, inicio, fin, memoria: [{ pos, dir, datos, tipo }] }] }
// tipo: 1 textura, 2 datos XF, 4 arreglo de vértices, 8 TMEM (los bytes de la RAM de donde copia la carga de TLUT o
// la precarga). Todas se escriben en la RAM. pos = desplazamiento dentro de fifo donde se aplica.

export function leerDff(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (v.getUint32(0, true) !== 0x0d01f1f0) throw new Error('no es una grabación FIFO de Dolphin');
  const off = (o) => Number(v.getBigUint64(o, true));
  const u32s = (o, n) => { const r = new Uint32Array(n); for (let i = 0; i < n; i++) r[i] = v.getUint32(o + 4 * i, true); return r; };
  const h = {
    version: v.getUint32(4, true),
    bp: [off(12), v.getUint32(20, true)], cp: [off(24), v.getUint32(32, true)], xf: [off(36), v.getUint32(44, true)],
    xfr: [off(48), v.getUint32(56, true)], lista: off(60), ncuadros: v.getUint32(68, true), flags: v.getUint32(72, true),
    tmem: [off(76), v.getUint32(84, true)],
  };
  const juego = new TextDecoder().decode(b.subarray(96, 104)).replace(/\0.*$/, '');
  const cuadros = [];
  for (let i = 0; i < h.ncuadros; i++) {
    const o = h.lista + i * 64;
    const fifo = b.subarray(off(o), off(o) + v.getUint32(o + 8, true));
    const nm = v.getUint32(o + 28, true), mo = off(o + 20), memoria = [];
    for (let k = 0; k < nm; k++) {
      const p = mo + k * 24, d = off(p + 8);
      memoria.push({ pos: v.getUint32(p, true), dir: v.getUint32(p + 4, true), datos: b.subarray(d, d + v.getUint32(p + 16, true)), tipo: b[p + 20] });
    }
    cuadros.push({ fifo, inicio: v.getUint32(o + 12, true), fin: v.getUint32(o + 16, true), memoria });
  }
  return {
    version: h.version, juego, wii: !!(h.flags & 1),
    bpMem: u32s(h.bp[0], h.bp[1]), cpMem: u32s(h.cp[0], h.cp[1]), xfMem: u32s(h.xf[0], h.xf[1]), xfRegs: u32s(h.xfr[0], h.xfr[1]),
    tmem: h.tmem[1] ? b.subarray(h.tmem[0], h.tmem[0] + h.tmem[1]) : new Uint8Array(0),
    cuadros,
  };
}

// Reproduce un cuadro: aplica cada actualización de memoria justo antes de su posición en el FIFO (como FifoPlayer).
export function reproducirCuadro(gx, ram, cuadro) {
  let o = 0;
  for (const m of cuadro.memoria) {
    if (m.pos > o) o = gx.ejecutar(cuadro.fifo, o, m.pos);
    ram.escribir(m.dir, m.datos);
  }
  gx.ejecutar(cuadro.fifo, o, cuadro.fifo.length);
  gx.terminarCuadro();
}
