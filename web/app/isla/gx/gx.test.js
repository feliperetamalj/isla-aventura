// Pruebas del GX genérico sin assets del disco: FIFO sintético (como lo arma el SDK) y decodificadores de textura.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearGX, FLOTANTES_VERTICE } from './gx.js';
import { crearMemoria } from './memoria.js';
import { leerDff, reproducirCuadro } from './dff.js';
import { decodeGX, decodePalette } from './gxtex.js';

const fb = (x) => { const b = new DataView(new ArrayBuffer(4)); b.setFloat32(0, x); return b.getUint32(0); };
function fifo() {
  const b = [];
  const u32 = (v) => b.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
  return {
    b,
    cp(reg, v) { b.push(0x08, reg); u32(v); },
    bp(reg, v) { b.push(0x61); u32(((reg << 24) | (v & 0xffffff)) >>> 0); },
    xf(dir, vals) { b.push(0x10); u32((((vals.length - 1) << 16) | dir) >>> 0); for (const v of vals) u32(v); },
    u8: (v) => b.push(v & 255), u16: (v) => b.push((v >> 8) & 255, v & 255), u32, f32: (x) => u32(fb(x)),
    bytes: () => new Uint8Array(b),
  };
}
function backendPrueba() {
  const lotes = [], copias = [], tluts = [];
  return { lotes, copias, tluts, dibujar: (l) => { // se expanden los índices: datos queda como lista de triángulos
    const V = FLOTANTES_VERTICE, d = new Float32Array(l.n * V);
    l.indices.forEach((k, i) => d.set(l.datos.subarray(k * V, (k + 1) * V), i * V));
    lotes.push({ ...l, datos: d }); }, copiarEfb: (bp, v) => copias.push(v), cargarTlut: (d, t) => tluts.push([d.slice(), t]) };
}
// Estado típico: matriz identidad en PNMTX0, ortográfica 640×480, viewport completo, 1 canal de color, 1 texgen
function base(f) {
  f.xf(0x0000, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0].map(fb));                // PNMTX0 = identidad
  f.xf(0x0400, [1, 0, 0, 0, 1, 0, 0, 0, 1].map(fb));                         // normal
  f.xf(0x0078, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0].map(fb));                // TEXMTX? fila 30 = 0x78 (no se usa aquí)
  // GXSetOrtho(top 0, bottom 480, left 0, right 640, near 0, far 1) → a = 2/640, b = -1, c = -2/480 (y abajo), d = 1
  f.xf(0x1020, [2 / 640, -1, -2 / 480, 1, -1, -1, 1].map((v, i) => (i === 6 ? 1 : fb(v))));
  // GXSetViewport(0, 0, 640, 480, 0, 1): wd 320, ht -240, zRange 2^24-1, xOrig 342+320, yOrig 342+240, farZ 2^24-1
  f.xf(0x101a, [320, -240, 16777215, 662, 582, 16777215].map(fb));
  f.xf(0x1009, [1]); f.xf(0x103f, [1]);
  f.xf(0x100e, [1]); f.xf(0x1010, [1]);                                      // canal 0: material = vértice, sin luz
  f.xf(0x1040, [5 << 7]);                                                     // texgen 0: TEX0, ST, AB11, matriz
  f.xf(0x1018, [0]);
  f.bp(0x59, 342 >> 1 | ((342 >> 1) << 10));                                  // desplazamiento de tijera 342
  f.bp(0x00, (1 << 4) | 1);                                                   // 1 texgen, 1 canal, 1 etapa, sin cull
}

test('quad directo: posición en recorte, color y UV', () => {
  const ram = crearMemoria(), be = backendPrueba(), gx = crearGX({ ram, backend: be });
  const f = fifo(); base(f);
  f.cp(0x50, (1 << 9) | (1 << 13));                                           // POS y CLR0 directos
  f.cp(0x60, 1);                                                              // TEX0 directo
  f.cp(0x70, 1 | (4 << 1) | (5 << 14) | (1 << 21) | (4 << 22));               // POS xyz f32, CLR0 rgba8, TEX0 st f32
  const v = [[0, 0], [640, 0], [640, 480], [0, 480]];
  f.u8(0x80); f.u16(4);
  v.forEach(([x, y], i) => { f.f32(x); f.f32(y); f.f32(0); f.u32(0xff8000ff - i); f.f32(x / 640); f.f32(y / 480); });
  gx.ejecutar(f.bytes()); gx.terminarCuadro();
  assert.equal(be.lotes.length, 1);
  const l = be.lotes[0];
  assert.equal(l.n, 6);
  const V = (k) => l.datos.subarray(k * FLOTANTES_VERTICE, (k + 1) * FLOTANTES_VERTICE);
  // vértice 0 = esquina de arriba a la izquierda: x = -1, y = +1 (arriba en NDC)
  assert.ok(Math.abs(V(0)[0] + 1) < 1e-6 && Math.abs(V(0)[1] - 1) < 1e-6, `${V(0)[0]} ${V(0)[1]}`);
  assert.ok(Math.abs(V(1)[0] - 1) < 1e-6);
  assert.ok(Math.abs(V(2)[1] + (2 * 480 / 528 - 1)) < 1e-5, `${V(2)[1]}`);   // abajo: 480 de 528 filas del EFB
  assert.deepEqual([...V(0).subarray(4, 8)].map((c) => Math.round(c * 255)), [255, 128, 0, 255]);
  assert.deepEqual([...V(2).subarray(12, 15)].map((c) => +c.toFixed(4)), [1, 1, 1]);
});

test('índices: posición de 16 bits con fracción desde un arreglo en MEM1 y lista de visualización', () => {
  const ram = crearMemoria(), be = backendPrueba(), gx = crearGX({ ram, backend: be });
  // arreglo de posiciones s16 con 4 bits de fracción en 0x00100000 (paso 6)
  const pos = new DataView(new ArrayBuffer(18));
  [[16, 32, 0], [160, 32, 0], [16, 320, 0]].forEach((p, i) => p.forEach((c, k) => pos.setInt16(i * 6 + k * 2, c)));
  ram.escribir(0x80100000, new Uint8Array(pos.buffer));
  const f = fifo(); base(f);
  f.cp(0x50, 2 << 9); f.cp(0x60, 0); f.cp(0x70, 1 | (3 << 1) | (4 << 4));
  f.cp(0xa0, 0x00100000); f.cp(0xb0, 6);
  // lista de visualización en RAM con el triángulo
  const dl = [0x90, 0, 3, 0, 1, 2, 0, 0, 0, 0];
  ram.escribir(0x00200000, new Uint8Array(dl));
  f.b.push(0x40); f.u32(0x80200000); f.u32(dl.length);
  gx.ejecutar(f.bytes()); gx.terminarCuadro();
  const d = be.lotes[0].datos;
  assert.equal(be.lotes[0].n, 3);
  assert.ok(Math.abs(d[0] - (2 * 1 / 640 - 1)) < 1e-6, `x ${d[0]}`);                 // 16/16 = 1 px
  assert.ok(Math.abs(d[FLOTANTES_VERTICE] - (2 * 10 / 640 - 1)) < 1e-6);
  assert.equal(gx.est.listas, 1);
});

test('el lote se corta al cambiar un registro BP de dibujo y no al cambiar matrices', () => {
  const ram = crearMemoria(), be = backendPrueba(), gx = crearGX({ ram, backend: be });
  const f = fifo(); base(f);
  f.cp(0x50, 1 << 9); f.cp(0x60, 0); f.cp(0x70, 1 | (4 << 1));
  const tri = () => { f.u8(0x90); f.u16(3); for (const [x, y] of [[0, 0], [10, 0], [0, 10]]) { f.f32(x); f.f32(y); f.f32(0); } };
  tri(); f.xf(0x0003, [fb(5)]); tri();            // cambia la traslación x de PNMTX0: mismo lote
  f.bp(0x41, 0x1f); tri();                         // cambia el blend: lote nuevo
  gx.ejecutar(f.bytes()); gx.terminarCuadro();
  assert.equal(be.lotes.length, 2);
  assert.equal(be.lotes[0].n, 6);
  assert.ok(be.lotes[0].datos[3 * FLOTANTES_VERTICE] > be.lotes[0].datos[0]);     // el segundo triángulo se movió
});

test('konst, TLUT y copia EFB llegan al backend', () => {
  const ram = crearMemoria(), be = backendPrueba(), gx = crearGX({ ram, backend: be });
  ram.escribir(0x00300000, new Uint8Array(64).fill(7));
  const f = fifo();
  f.bp(0xe0, 0x800000 | (0x40 << 12) | 0x10);      // konst 0: R = 0x10, A = 0x40
  f.bp(0xe1, 0x800000 | (0x30 << 12) | 0x20);      // konst 0: G = 0x30, B = 0x20
  f.bp(0x64, 0x00300000 >> 5); f.bp(0x65, (0x380 & 0x3ff) | (2 << 10)); // 2 líneas de 32 bytes a TMEM 0x380<<9
  f.bp(0x52, 1 << 14);
  gx.ejecutar(f.bytes());
  assert.equal(gx.konst[0] >>> 0, 0x10302040);
  assert.equal(be.tluts.length, 1); assert.equal(be.tluts[0][0].length, 64); assert.equal(be.tluts[0][1], 0x380 << 9);
  assert.deepEqual(be.copias, [1 << 14]);
});

test('dff: lee cabecera, cuadros y actualizaciones de memoria', () => {
  // archivo mínimo armado a mano con el formato de FifoDataFile.cpp
  const f = fifo(); f.bp(0x41, 0x18);
  const datos = f.bytes();
  const H = 128, FR = 64, BP = 256 * 4, CPm = 256 * 4, XF = 4096 * 4, XFR = 88 * 4, MU = 24;
  const oFr = H, oBp = oFr + FR, oCp = oBp + BP, oXf = oCp + CPm, oXfr = oXf + XF, oFifo = oXfr + XFR, oMu = oFifo + datos.length, oMd = oMu + MU;
  const buf = new ArrayBuffer(oMd + 4), v = new DataView(buf), u8 = new Uint8Array(buf);
  v.setUint32(0, 0x0d01f1f0, true); v.setUint32(4, 6, true); v.setUint32(8, 1, true);
  const par = (o, off, n) => { v.setBigUint64(o, BigInt(off), true); v.setUint32(o + 8, n, true); };
  par(12, oBp, 256); par(24, oCp, 256); par(36, oXf, 4096); par(48, oXfr, 88);
  v.setBigUint64(60, BigInt(oFr), true); v.setUint32(68, 1, true); v.setUint32(72, 1, true);
  u8.set(new TextEncoder().encode('SUPE01'), 96);
  v.setUint32(oBp + 0x40 * 4, 0x17, true);
  par(oFr, oFifo, datos.length); v.setBigUint64(oFr + 20, BigInt(oMu), true); v.setUint32(oFr + 28, 1, true);
  u8.set(datos, oFifo);
  v.setUint32(oMu, 0, true); v.setUint32(oMu + 4, 0x10000040, true); v.setBigUint64(oMu + 8, BigInt(oMd), true); v.setUint32(oMu + 16, 4, true); u8[oMu + 20] = 4;
  u8.set([1, 2, 3, 4], oMd);
  const g = leerDff(u8);
  assert.equal(g.juego, 'SUPE01'); assert.equal(g.wii, true); assert.equal(g.cuadros.length, 1);
  assert.equal(g.bpMem[0x40], 0x17); assert.equal(g.cuadros[0].memoria[0].dir, 0x10000040);
  const ram = crearMemoria(), gx = crearGX({ ram, backend: backendPrueba() });
  gx.cargarEstado(g);
  assert.equal(gx.bp[0x40], 0x17);
  reproducirCuadro(gx, ram, g.cuadros[0]);
  assert.deepEqual([...ram.leer(0x90000040, 4)], [1, 2, 3, 4]);
  assert.equal(gx.bp[0x41], 0x18);
});

test('texturas GX: I4, IA8, RGB5A3, CMPR y C8 con TLUT contra valores conocidos', () => {
  // I4 8×8: nibble alto primero
  const i4 = new Uint8Array(32); i4[0] = 0xf1;
  const a = decodeGX(0, 8, 8, i4);
  assert.deepEqual([...a.subarray(0, 8)], [255, 255, 255, 255, 17, 17, 17, 17]);
  // IA8 4×4: byte 0 = alfa, byte 1 = intensidad
  const ia8 = new Uint8Array(32); ia8[0] = 0x80; ia8[1] = 0x40;
  assert.deepEqual([...decodeGX(3, 4, 4, ia8).subarray(0, 4)], [0x40, 0x40, 0x40, 0x80]);
  // RGB5A3: con bit 15 → RGB555 opaco; sin él → ARGB3444
  const r5 = new Uint8Array(32); r5[0] = 0xfc; r5[1] = 0x00; r5[2] = 0x3f; r5[3] = 0x00;
  const b = decodeGX(5, 4, 4, r5);
  assert.deepEqual([...b.subarray(0, 4)], [255, 0, 0, 255]);
  assert.deepEqual([...b.subarray(4, 8)], [255, 0, 0, 0x6d]);                 // a = 3 → 0x6d, r = 0xf → 0xff
  // CMPR: c1 > c2 → 4 colores opacos; índice 3 = 3/8 c1 + 5/8 c2 … (fórmula de Dolphin)
  const cm = new Uint8Array(32); cm.set([0xf8, 0x00, 0x00, 0x1f, 0b00011011, 0, 0, 0]);
  const c = decodeGX(14, 8, 8, cm);
  assert.deepEqual([...c.subarray(0, 4)], [255, 0, 0, 255]);
  assert.deepEqual([...c.subarray(4, 8)], [0, 0, 255, 255]);
  assert.deepEqual([...c.subarray(8, 12)], [(0 * 3 + 255 * 5) >> 3, 0, (255 * 3 + 0) >> 3, 255]);
  // C8 con TLUT RGB565
  const pal = new Uint8Array(512); pal[2] = 0x07; pal[3] = 0xe0;               // entrada 1 = verde puro
  const c8 = new Uint8Array(32); c8[0] = 1;
  assert.deepEqual([...decodeGX(9, 8, 4, c8, pal, 1).subarray(0, 4)], [0, 255, 0, 255]);
  assert.deepEqual([...decodePalette(new Uint8Array([0x7f, 0x22]), 0, 1)], [0x22, 0x22, 0x22, 0x7f]);
});

test('alimentar en trozos de 1 a 32 bytes da lo mismo que de una vez, y avisa fin y token', () => {
  const armar = () => { const f = fifo(); base(f); f.cp(0x50, 1 << 9); f.cp(0x60, 0); f.cp(0x70, 1 | (4 << 1));
    f.u8(0x90); f.u16(3); for (const [x, y] of [[0, 0], [10, 0], [0, 10]]) { f.f32(x); f.f32(y); f.f32(0); }
    f.bp(0x48, 0x1234); f.bp(0x45, 2); return f.bytes(); };
  const bytes = armar();
  const correr = (trozo) => {
    const ram = crearMemoria(), be = backendPrueba(), ev = [];
    const gx = crearGX({ ram, backend: be, eventos: { fin: () => ev.push('fin'), token: (t, i) => ev.push(`token ${t.toString(16)} ${i}`) } });
    for (let o = 0, k = 0; o < bytes.length; o += trozo(k++)) gx.alimentar(bytes.subarray(o, o + trozo(k)));
    gx.terminarCuadro();
    return { datos: [...be.lotes[0].datos], ev };
  };
  const entero = correr(() => 1 << 20);
  assert.deepEqual(entero.ev, ['token 1234 true', 'fin']);
  for (const t of [1, 3, 7, 32]) assert.deepEqual(correr(() => t), entero);
  assert.deepEqual(correr((k) => 1 + (k * 7) % 13), entero);
});

test('líneas: se ensanchan en y si son horizontales (ancho BP 0x22 en sextos de píxel)', () => {
  const ram = crearMemoria(), be = backendPrueba(), gx = crearGX({ ram, backend: be });
  const f = fifo(); base(f);
  f.bp(0x22, 12);                                              // 2 px
  f.cp(0x50, 1 << 9); f.cp(0x60, 0); f.cp(0x70, 1 | (4 << 1));
  f.u8(0xa8); f.u16(2); for (const [x, y] of [[100, 100], [300, 100]]) { f.f32(x); f.f32(y); f.f32(0); }
  gx.ejecutar(f.bytes()); gx.terminarCuadro();
  const d = be.lotes[0].datos, V = FLOTANTES_VERTICE;
  assert.equal(be.lotes[0].n, 6);
  const ys = [0, 1, 2, 3, 4, 5].map((k) => d[k * V + 1]), xs = [0, 1, 2, 3, 4, 5].map((k) => d[k * V]);
  const alto = (Math.max(...ys) - Math.min(...ys)) * 528 / 2;
  assert.ok(Math.abs(alto - 2) < 1e-3, `alto ${alto}`);
  assert.ok(Math.abs((Math.max(...xs) - Math.min(...xs)) * 320 - 200) < 1e-3);
});
