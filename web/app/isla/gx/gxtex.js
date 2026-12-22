// Decodificadores de texturas GX (GameCube/Wii) → RGBA8. Copia de pipeline/lib/gxtex.js (cada deporte lleva la suya).
// Expansiones de bits y CMPR idénticos a Dolphin (TextureDecoder_Generic.cpp / LookUpTables.h).

export const GX_TF_I4 = 0, GX_TF_I8 = 1, GX_TF_IA4 = 2, GX_TF_IA8 = 3, GX_TF_RGB565 = 4,
  GX_TF_RGB5A3 = 5, GX_TF_RGBA8 = 6, GX_TF_C4 = 8, GX_TF_C8 = 9, GX_TF_C14X2 = 10, GX_TF_CMPR = 14;
export const GX_TL_IA8 = 0, GX_TL_RGB565 = 1, GX_TL_RGB5A3 = 2;

export const FORMAT_NAMES = Object.freeze({
  0: 'I4', 1: 'I8', 2: 'IA4', 3: 'IA8', 4: 'RGB565', 5: 'RGB5A3', 6: 'RGBA8',
  8: 'C4', 9: 'C8', 10: 'C14X2', 14: 'CMPR',
});
export const PALETTE_FORMAT_NAMES = Object.freeze({ 0: 'IA8', 1: 'RGB565', 2: 'RGB5A3' });
export const WRAP_NAMES = Object.freeze({ 0: 'CLAMP', 1: 'REPEAT', 2: 'MIRROR' });
export const FILTER_NAMES = Object.freeze({
  0: 'NEAR', 1: 'LINEAR', 2: 'NEAR_MIP_NEAR', 3: 'LIN_MIP_NEAR', 4: 'NEAR_MIP_LIN', 5: 'LIN_MIP_LIN',
});

// [ancho de bloque, alto de bloque, bits por texel]
const BLOCKS = {
  0: [8, 8, 4], 1: [8, 4, 8], 2: [8, 4, 8], 3: [4, 4, 16], 4: [4, 4, 16], 5: [4, 4, 16],
  6: [4, 4, 32], 8: [8, 8, 4], 9: [8, 4, 8], 10: [4, 4, 16], 14: [8, 8, 4],
};

export function gxBlockInfo(format) {
  const b = BLOCKS[format];
  if (!b) throw new Error(`formato GX desconocido: ${format}`);
  return { blockWidth: b[0], blockHeight: b[1], bitsPerPixel: b[2] };
}

// Bytes de un nivel de mip (con relleno a bloques completos).
export function gxTexSize(format, w, h) {
  const [bw, bh, bpp] = BLOCKS[format] ?? [];
  if (!bw) throw new Error(`formato GX desconocido: ${format}`);
  return (Math.ceil(w / bw) * bw * Math.ceil(h / bh) * bh * bpp) >> 3;
}

export function gxIsPaletted(format) { return format === 8 || format === 9 || format === 10; }
export function gxPaletteEntries(format) { return format === 8 ? 16 : format === 9 ? 256 : format === 10 ? 16384 : 0; }

export const c3to8 = (v) => ((v << 5) | (v << 2) | (v >> 1)) & 0xff;
export const c4to8 = (v) => ((v << 4) | v) & 0xff;
export const c5to8 = (v) => ((v << 3) | (v >> 2)) & 0xff;
export const c6to8 = (v) => ((v << 2) | (v >> 4)) & 0xff;
// std::midpoint para enteros: redondea hacia el primer argumento
const midpoint = (a, b) => (a <= b ? a + ((b - a) >> 1) : a - ((a - b) >> 1));
const dxtBlend = (v1, v2) => (v1 * 3 + v2 * 5) >> 3;

// Valor de 16 bits big-endian → RGBA (escribe en out[o..o+3])
function put565(out, o, v) {
  out[o] = c5to8((v >> 11) & 0x1f); out[o + 1] = c6to8((v >> 5) & 0x3f); out[o + 2] = c5to8(v & 0x1f); out[o + 3] = 255;
}
function put5A3(out, o, v) {
  if (v & 0x8000) {
    out[o] = c5to8((v >> 10) & 0x1f); out[o + 1] = c5to8((v >> 5) & 0x1f); out[o + 2] = c5to8(v & 0x1f); out[o + 3] = 255;
  } else {
    out[o] = c4to8((v >> 8) & 0xf); out[o + 1] = c4to8((v >> 4) & 0xf); out[o + 2] = c4to8(v & 0xf); out[o + 3] = c3to8((v >> 12) & 7);
  }
}

// Paleta (TLUT) → Uint8Array RGBA de n entradas. IA8: byte 0 = alfa, byte 1 = intensidad.
export function decodePalette(palette, paletteFormat = 0, count = (palette?.length ?? 0) >> 1) {
  const out = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    const b0 = palette[2 * i] ?? 0, b1 = palette[2 * i + 1] ?? 0, v = (b0 << 8) | b1, o = i * 4;
    if (paletteFormat === GX_TL_IA8) { out[o] = out[o + 1] = out[o + 2] = b1; out[o + 3] = b0; }
    else if (paletteFormat === GX_TL_RGB565) put565(out, o, v);
    else if (paletteFormat === GX_TL_RGB5A3) put5A3(out, o, v);
    else throw new Error(`formato de paleta desconocido: ${paletteFormat}`);
  }
  return out;
}

export function decodeGX(format, width, height, data, palette = null, paletteFormat = 0) {
  const [bw, bh, bpp] = BLOCKS[format] ?? [];
  if (!bw) throw new Error(`formato GX desconocido: ${format}`);
  const need = gxTexSize(format, width, height);
  if (data.length < need) throw new Error(`datos insuficientes para ${FORMAT_NAMES[format]} ${width}x${height}: ${data.length} < ${need}`);
  const out = new Uint8Array(width * height * 4);
  const bxN = Math.ceil(width / bw), byN = Math.ceil(height / bh);
  const blockBytes = (bw * bh * bpp) >> 3;
  let pal = null;
  if (gxIsPaletted(format)) {
    if (!palette) throw new Error(`${FORMAT_NAMES[format]} requiere paleta`);
    pal = decodePalette(palette, paletteFormat);
  }
  const d = data;
  const setPal = (o, idx) => {
    const p = idx * 4;
    if (p + 3 < pal.length) { out[o] = pal[p]; out[o + 1] = pal[p + 1]; out[o + 2] = pal[p + 2]; out[o + 3] = pal[p + 3]; }
  };

  let src = 0;
  for (let by = 0; by < byN; by++) {
    for (let bx = 0; bx < bxN; bx++, src += blockBytes) {
      const x0 = bx * bw, y0 = by * bh;
      if (format === GX_TF_CMPR) { decodeCMPRBlock(out, width, height, x0, y0, d, src); continue; }
      for (let iy = 0; iy < bh; iy++) {
        const y = y0 + iy;
        for (let ix = 0; ix < bw; ix++) {
          const x = x0 + ix, k = iy * bw + ix;
          if (x >= width || y >= height) continue;
          const o = (y * width + x) * 4;
          switch (format) {
            case GX_TF_I4: case GX_TF_C4: {
              const byte = d[src + (k >> 1)], n = (k & 1) ? byte & 0xf : byte >> 4; // nibble alto primero
              if (format === GX_TF_C4) setPal(o, n);
              else { const i = c4to8(n); out[o] = out[o + 1] = out[o + 2] = out[o + 3] = i; }
              break;
            }
            case GX_TF_I8: { const i = d[src + k]; out[o] = out[o + 1] = out[o + 2] = out[o + 3] = i; break; }
            case GX_TF_C8: setPal(o, d[src + k]); break;
            case GX_TF_IA4: {
              const v = d[src + k], i = c4to8(v & 0xf);
              out[o] = out[o + 1] = out[o + 2] = i; out[o + 3] = c4to8(v >> 4);
              break;
            }
            case GX_TF_IA8: {
              const a = d[src + 2 * k], i = d[src + 2 * k + 1];
              out[o] = out[o + 1] = out[o + 2] = i; out[o + 3] = a;
              break;
            }
            case GX_TF_RGB565: put565(out, o, (d[src + 2 * k] << 8) | d[src + 2 * k + 1]); break;
            case GX_TF_RGB5A3: put5A3(out, o, (d[src + 2 * k] << 8) | d[src + 2 * k + 1]); break;
            case GX_TF_C14X2: setPal(o, ((d[src + 2 * k] << 8) | d[src + 2 * k + 1]) & 0x3fff); break;
            case GX_TF_RGBA8: {
              // 32 bytes AR seguidos de 32 bytes GB
              out[o + 3] = d[src + 2 * k]; out[o] = d[src + 2 * k + 1];
              out[o + 1] = d[src + 32 + 2 * k]; out[o + 2] = d[src + 33 + 2 * k];
              break;
            }
          }
        }
      }
    }
  }
  return out;
}

// Bloque CMPR 8x8 = 4 sub-bloques DXT1 de 4x4 (orden: arriba-izq, arriba-der, abajo-izq, abajo-der).
function decodeCMPRBlock(out, width, height, x0, y0, d, src) {
  const colors = new Uint8Array(16);
  for (let sb = 0; sb < 4; sb++) {
    const s = src + sb * 8, sx = x0 + (sb & 1) * 4, sy = y0 + (sb >> 1) * 4;
    const c1 = (d[s] << 8) | d[s + 1], c2 = (d[s + 2] << 8) | d[s + 3];
    const r1 = c5to8((c1 >> 11) & 0x1f), g1 = c6to8((c1 >> 5) & 0x3f), b1 = c5to8(c1 & 0x1f);
    const r2 = c5to8((c2 >> 11) & 0x1f), g2 = c6to8((c2 >> 5) & 0x3f), b2 = c5to8(c2 & 0x1f);
    colors.set([r1, g1, b1, 255, r2, g2, b2, 255]);
    if (c1 > c2) {
      colors.set([dxtBlend(r2, r1), dxtBlend(g2, g1), dxtBlend(b2, b1), 255,
        dxtBlend(r1, r2), dxtBlend(g1, g2), dxtBlend(b1, b2), 255], 8);
    } else {
      // color 3 = promedio pero transparente (distinto de DXT1 de PC)
      const mr = midpoint(r1, r2), mg = midpoint(g1, g2), mb = midpoint(b1, b2);
      colors.set([mr, mg, mb, 255, mr, mg, mb, 0], 8);
    }
    for (let iy = 0; iy < 4; iy++) {
      const y = sy + iy; let val = d[s + 4 + iy];
      for (let ix = 0; ix < 4; ix++, val <<= 2) {
        const x = sx + ix;
        if (x >= width || y >= height) continue;
        const c = ((val >> 6) & 3) * 4, o = (y * width + x) * 4;
        out[o] = colors[c]; out[o + 1] = colors[c + 1]; out[o + 2] = colors[c + 2]; out[o + 3] = colors[c + 3];
      }
    }
  }
}
