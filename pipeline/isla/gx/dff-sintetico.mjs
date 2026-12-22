#!/usr/bin/env node
// Arma una grabación FIFO mínima (formato .dff de Dolphin) sin datos del disco: un cuadrado con textura RGB565 en
// tablero de ajedrez, color de vértice por esquina, TEV «textura × color», limpieza y copia al XFB. Sirve para probar
// el banco (render-dff.mjs) en Chrome y WebKit antes de tener grabaciones del juego.
//   node pipeline/isla/gx/dff-sintetico.mjs [/tmp/isla-gx/sintetico.dff]
import fs from 'node:fs';
import path from 'node:path';

const salida = process.argv[2] ?? '/tmp/isla-gx/sintetico.dff';
const b = [], u32 = (v) => b.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
const fbits = (x) => { const d = new DataView(new ArrayBuffer(4)); d.setFloat32(0, x); return d.getUint32(0); };
const cp = (r, v) => { b.push(0x08, r); u32(v); }, bp = (r, v) => { b.push(0x61); u32(((r << 24) | (v & 0xffffff)) >>> 0); };
const xf = (d, vals) => { b.push(0x10); u32((((vals.length - 1) << 16) | d) >>> 0); for (const v of vals) u32(v); };

const TEX = 0x00400000;
xf(0x0000, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0].map(fbits));
xf(0x0078, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0].map(fbits));
xf(0x1020, [2 / 640, -1, -2 / 480, 1, -1, -1].map(fbits).concat([1]));
xf(0x101a, [320, -240, 16777215, 662, 582, 16777215].map(fbits));
xf(0x1009, [1]); xf(0x103f, [1]); xf(0x100e, [1]); xf(0x1010, [1]); xf(0x1040, [5 << 7]); xf(0x1018, [0]); xf(0x1012, [0]);
bp(0x59, (171) | (171 << 10));
bp(0x20, (342 << 12) | 342); bp(0x21, ((342 + 639) << 12) | (342 + 479));
bp(0x00, 1 | (1 << 4));                                                       // 1 texgen, 1 canal, 1 etapa, sin cull
bp(0x43, 0); bp(0x40, 0); bp(0x41, (1 << 3) | (1 << 4));
bp(0xf3, (7 << 16) | (7 << 19));
bp(0xf6, 4); bp(0xf7, 14); bp(0xf8, 4); bp(0xf9, 14); bp(0xfa, 4); bp(0xfb, 14); bp(0xfc, 4); bp(0xfd, 14);
bp(0x28, 0 | (0 << 3) | (1 << 6) | (0 << 7));
bp(0xc0, 15 | (10 << 4) | (8 << 8) | (15 << 12) | (1 << 19));             // prev.rgb = tex × ras
bp(0xc1, (7 << 4) | (5 << 7) | (4 << 10) | (7 << 13) | (1 << 19));       // prev.a = tex.a × ras.a
bp(0x80, 1 | (1 << 2)); bp(0x84, 0); bp(0x88, 7 | (7 << 10) | (4 << 20)); bp(0x94, TEX >> 5);
bp(0x30, 7); bp(0x31, 7);
// limpiar a azul oscuro: copia del EFB con limpieza antes de dibujar
bp(0x4f, (255 << 8) | 0x20); bp(0x50, (0x30 << 8) | 0x60); bp(0x51, 0xffffff);
bp(0x49, 0); bp(0x4a, 639 | (479 << 10)); bp(0x4b, 0x00800000 >> 5); bp(0x4d, 640 * 2 >> 5);
bp(0x52, (1 << 11) | (1 << 14));
cp(0x50, (1 << 9) | (1 << 13)); cp(0x60, 1); cp(0x70, 1 | (4 << 1) | (5 << 14) | (1 << 21) | (4 << 22));
b.push(0x80, 0, 4);
[[80, 60, 0xff0000ff], [560, 60, 0x00ff00ff], [560, 420, 0x0000ffff], [80, 420, 0xffffffff]].forEach(([x, y, c]) => {
  u32(fbits(x)); u32(fbits(y)); u32(fbits(0)); u32(c); u32(fbits((x - 80) / 480 * 4)); u32(fbits((y - 60) / 360 * 3));
});
bp(0x52, (1 << 14));                                                           // copia al XFB (fin del cuadro)
const fifo = Uint8Array.from(b);
// textura 8×8 RGB565 en ajedrez blanco / gris
const tex = new Uint8Array(128);
for (let i = 0; i < 64; i++) { const blk = i >> 4, k = i & 15, x = (blk & 1) * 4 + (k & 3), y = (blk >> 1) * 4 + (k >> 2); const v = ((x >> 2) ^ (y >> 2)) & 1 ? 0xffff : 0x8410; tex[i * 2] = v >> 8; tex[i * 2 + 1] = v & 255; }

const H = 128, FR = 64, oBp = H + FR, oCp = oBp + 1024, oXf = oCp + 1024, oXfr = oXf + 16384, oTm = oXfr + 352;
const oFifo = oTm + 1024 * 1024, oMu = oFifo + fifo.length, oMd = oMu + 24;
const buf = new ArrayBuffer(oMd + tex.length), v = new DataView(buf), u8 = new Uint8Array(buf);
v.setUint32(0, 0x0d01f1f0, true); v.setUint32(4, 6, true); v.setUint32(8, 1, true);
const par = (o, off, n) => { v.setBigUint64(o, BigInt(off), true); v.setUint32(o + 8, n, true); };
par(12, oBp, 256); par(24, oCp, 256); par(36, oXf, 4096); par(48, oXfr, 88); par(76, oTm, 1024 * 1024);
v.setBigUint64(60, BigInt(H), true); v.setUint32(68, 1, true); v.setUint32(72, 1, true);
v.setUint32(88, 0x1800000, true); v.setUint32(92, 0x4000000, true);
u8.set(new TextEncoder().encode('SINTET'), 96);
par(H, oFifo, fifo.length); v.setBigUint64(H + 20, BigInt(oMu), true); v.setUint32(H + 28, 1, true);
v.setUint32(H + 12, 0x00700000, true); v.setUint32(H + 16, 0x00740000, true);   // FIFO del CP en la RAM (256 KB)
u8.set(fifo, oFifo);
v.setUint32(oMu, 0, true); v.setUint32(oMu + 4, TEX, true); v.setBigUint64(oMu + 8, BigInt(oMd), true); v.setUint32(oMu + 16, tex.length, true); u8[oMu + 20] = 1;
u8.set(tex, oMd);
fs.mkdirSync(path.dirname(salida), { recursive: true });
fs.writeFileSync(salida, u8);
console.log(salida, u8.length, 'bytes');
