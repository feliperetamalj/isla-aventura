// Canales de color de GX por vértice (XF 0x100A–0x1011 y luces en 0x600): material, ambiente, difusa
// CLAMP/SIGN/NONE y atenuación SPEC/SPOT (Dolphin, LightingShaderGen / TransformUnit del renderizador por software).
// Entrada: posición y normal en el espacio del ojo; colores de vértice (2 × RGBA8). Salida: 2 × RGBA8.

const mat = new Uint8Array(8), amb = new Uint8Array(8);
const ld = new Float32Array(3);

function factor(xfF, base, px, py, pz, nx, ny, nz, difusa, atn) {
  ld[0] = xfF[base + 10] - px; ld[1] = xfF[base + 11] - py; ld[2] = xfF[base + 12] - pz;
  const dx = xfF[base + 13], dy = xfF[base + 14], dz = xfF[base + 15];
  let a = 1;
  if (atn === 3) {                                          // SPOT: ángulo y distancia
    const d2 = ld[0] * ld[0] + ld[1] * ld[1] + ld[2] * ld[2], d = Math.sqrt(d2);
    if (d > 0) { ld[0] /= d; ld[1] /= d; ld[2] /= d; }
    const c = Math.max(0, ld[0] * dx + ld[1] * dy + ld[2] * dz);
    const ca = xfF[base + 4] + xfF[base + 5] * c + xfF[base + 6] * c * c;
    const da = xfF[base + 7] + xfF[base + 8] * d + xfF[base + 9] * d2;
    a = da === 0 ? (ca > 0 ? 1 : 0) : Math.max(0, ca) / da;
  } else {
    const l = Math.hypot(ld[0], ld[1], ld[2]);
    if (l > 0) { ld[0] /= l; ld[1] /= l; ld[2] /= l; } else { ld[0] = nx; ld[1] = ny; ld[2] = nz; }
    if (atn === 1) {                                        // SPEC: medio ángulo en dir, polinomios en cos y dist
      const t = (ld[0] * nx + ld[1] * ny + ld[2] * nz) >= 0 ? Math.max(0, dx * nx + dy * ny + dz * nz) : 0;
      let k0 = xfF[base + 7], k1 = xfF[base + 8], k2 = xfF[base + 9];
      if (difusa !== 0) { const n = Math.hypot(k0, k1, k2); if (n > 0) { k0 /= n; k1 /= n; k2 /= n; } }
      const num = Math.max(0, xfF[base + 4] + xfF[base + 5] * t + xfF[base + 6] * t * t);
      const den = k0 + k1 * t + k2 * t * t;
      a = den === 0 ? (num > 0 ? 1 : 0) : num / den;
    }
  }
  const nl = ld[0] * nx + ld[1] * ny + ld[2] * nz;
  return difusa === 1 ? a * nl : difusa === 2 ? a * Math.max(0, nl) : a;
}

const modular = (m, l) => { const v = Math.min(255, Math.max(0, l | 0)); return (m * (v + (v >> 7))) >> 8; };

export function calcularLuces(xf, xfF, p, n, vtx, out) {
  for (let k = 0; k < 2; k++) {
    const mc = xf[0x100c + k], ac = xf[0x100a + k];
    for (let i = 0; i < 4; i++) { mat[k * 4 + i] = mc >>> (24 - 8 * i); amb[k * 4 + i] = ac >>> (24 - 8 * i); }
  }
  for (let k = 0; k < 2; k++) {
    for (let alfa = 0; alfa < 2; alfa++) {
      const h = xf[(alfa ? 0x1010 : 0x100e) + k];
      const src = (h & 1) ? vtx : mat;
      const c0 = alfa ? 3 : 0, c1 = alfa ? 4 : 3;
      if (!(h & 2)) { for (let c = c0; c < c1; c++) out[k * 4 + c] = src[k * 4 + c]; continue; }
      const ambS = (h & 0x40) ? vtx : amb;
      const difusa = (h >> 7) & 3, atn = (h >> 9) & 3, mascara = ((h >> 2) & 15) | (((h >> 11) & 15) << 4);
      let r = ambS[k * 4 + c0], g = alfa ? 0 : ambS[k * 4 + 1], b = alfa ? 0 : ambS[k * 4 + 2];
      for (let l = 0; l < 8; l++) {
        if (!(mascara & (1 << l))) continue;
        const base = 0x600 + l * 16, col = xf[base + 3];
        const f = factor(xfF, base, p[0], p[1], p[2], n[0], n[1], n[2], difusa, atn);
        if (alfa) r += (col & 0xff) * f;
        else { r += (col >>> 24) * f; g += ((col >>> 16) & 0xff) * f; b += ((col >>> 8) & 0xff) * f; }
      }
      if (alfa) out[k * 4 + 3] = modular(src[k * 4 + 3], r);
      else { out[k * 4] = modular(src[k * 4], r); out[k * 4 + 1] = modular(src[k * 4 + 1], g); out[k * 4 + 2] = modular(src[k * 4 + 2], b); }
    }
  }
}
