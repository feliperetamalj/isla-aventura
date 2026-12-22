// Backend WebGL2 del GX genérico (gx.js): EFB de 640×528 (× escala), TEV entero en un solo sombreador («ubershader»
// que lee los registros BP crudos de un bloque uniforme: sin compilar programas por material), texturas GX desde la
// RAM con caché por dirección y huella, TLUT en TMEM, niebla, texturas indirectas, alpha compare, blend, z, tijera,
// copias del EFB a textura (se quedan en la GPU, como «EFB copies to texture only» de Dolphin) y al XFB.
// Matemática del TEV: Dolphin (PixelShaderGen / UberShaderPixel). En la fila 0 del EFB está la línea de arriba.
//
//   const r = crearBackendWebGL(gl, { ram, escala: 1 });
//   const gx = crearGX({ ram, backend: r });  …  r.presentar()  // dibuja el último XFB en el lienzo

import { decodeGX, gxTexSize } from './gxtex.js';
import { FLOTANTES_VERTICE } from './gx.js';

const EFB_W = 640, EFB_H = 528;

const VS = `#version 300 es
layout(location=0) in vec4 aPos; layout(location=1) in vec4 aC0; layout(location=2) in vec4 aC1;
layout(location=3) in vec3 aT0; layout(location=4) in vec3 aT1; layout(location=5) in vec3 aT2; layout(location=6) in vec3 aT3;
layout(location=7) in vec3 aT4; layout(location=8) in vec3 aT5; layout(location=9) in vec3 aT6; layout(location=10) in vec3 aT7;
out vec4 vC0; out vec4 vC1; out vec3 vT[8];
void main() {
  gl_Position = vec4(aPos.x, -aPos.y, 2.0 * aPos.z - aPos.w, aPos.w);
  vC0 = aC0; vC1 = aC1;
  vT[0] = aT0; vT[1] = aT1; vT[2] = aT2; vT[3] = aT3; vT[4] = aT4; vT[5] = aT5; vT[6] = aT6; vT[7] = aT7;
}`;

const FS = `#version 300 es
precision highp float; precision highp int;
layout(std140) uniform GX {
  ivec4 regs[4]; ivec4 konst[4];
  uvec4 etapa[16];      // x color env, y alpha env, z orden (12 bits), w ksel (kc | ka << 5)
  uvec4 tevind[16];
  ivec4 indmtx[6];
  uvec4 ind;            // x etapas ind | texgens << 8, y iref, z ras1_ss0, w ras1_ss1
  uvec4 cab;            // x n.º de etapas TEV, y alpha compare, z alfa constante, w banderas (1 rgba6, 2 dither)
  uvec4 swaps;
  vec4 dims[8];         // xy tamaño del mapa i, zw escala de la coordenada i
  vec4 niebla;          // x A, y C, z centro, w ancho
  ivec4 nieblaI;        // x fsel|proj<<3|rango<<4, y B, z color, w desplazamiento B
  vec4 rango[3];
};
uniform sampler2D t0; uniform sampler2D t1; uniform sampler2D t2; uniform sampler2D t3;
uniform sampler2D t4; uniform sampler2D t5; uniform sampler2D t6; uniform sampler2D t7;
in vec4 vC0; in vec4 vC1; in vec3 vT[8];
out vec4 oCol;

vec2 proyectar(vec3 t) { return t.xy / t.z; }
vec2 uvDe(uint i) {
  switch (i) { case 0u: return proyectar(vT[0]); case 1u: return proyectar(vT[1]); case 2u: return proyectar(vT[2]);
    case 3u: return proyectar(vT[3]); case 4u: return proyectar(vT[4]); case 5u: return proyectar(vT[5]);
    case 6u: return proyectar(vT[6]); default: return proyectar(vT[7]); }
}
vec4 muestra(uint m, vec2 uv, vec2 dx, vec2 dy) {
  switch (m) { case 0u: return textureGrad(t0, uv, dx, dy); case 1u: return textureGrad(t1, uv, dx, dy);
    case 2u: return textureGrad(t2, uv, dx, dy); case 3u: return textureGrad(t3, uv, dx, dy);
    case 4u: return textureGrad(t4, uv, dx, dy); case 5u: return textureGrad(t5, uv, dx, dy);
    case 6u: return textureGrad(t6, uv, dx, dy); default: return textureGrad(t7, uv, dx, dy); }
}
ivec4 q8(vec4 v) { return ivec4(round(v * 255.0)); }
const int FRAC[8] = int[8](255, 223, 191, 159, 128, 96, 64, 32);
ivec3 kColor(uint s, ivec4 k[4]) {
  if (s < 8u) return ivec3(FRAC[s]);
  if (s >= 12u && s < 16u) return k[s - 12u].rgb;
  if (s >= 16u) return ivec3(k[(s - 16u) & 3u][(s - 16u) >> 2u]);
  return ivec3(0);
}
int kAlpha(uint s, ivec4 k[4]) {
  if (s < 8u) return FRAC[s];
  if (s >= 16u) return k[(s - 16u) & 3u][(s - 16u) >> 2u];
  return 0;
}
ivec3 entC(uint s, ivec4 r[4], ivec4 tx, ivec4 ra, ivec3 kc) {
  switch (s) { case 0u: return r[0].rgb; case 1u: return r[0].aaa; case 2u: return r[1].rgb; case 3u: return r[1].aaa;
    case 4u: return r[2].rgb; case 5u: return r[2].aaa; case 6u: return r[3].rgb; case 7u: return r[3].aaa;
    case 8u: return tx.rgb; case 9u: return tx.aaa; case 10u: return ra.rgb; case 11u: return ra.aaa;
    case 12u: return ivec3(255); case 13u: return ivec3(128); case 14u: return kc; default: return ivec3(0); }
}
int entA(uint s, ivec4 r[4], ivec4 tx, ivec4 ra, int ka) {
  switch (s) { case 0u: return r[0].a; case 1u: return r[1].a; case 2u: return r[2].a; case 3u: return r[3].a;
    case 4u: return tx.a; case 5u: return ra.a; case 6u: return ka; default: return 0; }
}
bool cmpA(uint m, int v, int ref) {
  switch (m) { case 0u: return false; case 1u: return v < ref; case 2u: return v == ref; case 3u: return v <= ref;
    case 4u: return v > ref; case 5u: return v != ref; case 6u: return v >= ref; default: return true; }
}
bool cmpEnt(uint m, bool eq, ivec3 a, ivec3 b) {
  int l = a.r, d = b.r;
  if (m == 1u) { l = a.r + (a.g << 8); d = b.r + (b.g << 8); }
  else if (m == 2u) { l = a.r + (a.g << 8) + (a.b << 16); d = b.r + (b.g << 8) + (b.b << 16); }
  return eq ? l == d : l > d;
}
ivec4 swp(ivec4 v, uint t) {
  uint o = (swaps[t >> 2u] >> (8u * (t & 3u))) & 255u; // tablas empaquetadas: swaps.x = 4 tablas de 8 bits
  int c[4] = int[4](v.r, v.g, v.b, v.a);
  return ivec4(c[o & 3u], c[(o >> 2u) & 3u], c[(o >> 4u) & 3u], c[(o >> 6u) & 3u]);
}
ivec3 lerp3(ivec3 a, ivec3 b, ivec3 c, ivec3 d, uint bias, bool sub, uint esc) {
  int bi = bias == 1u ? 128 : (bias == 2u ? -128 : 0);
  int sh = esc == 1u ? 1 : (esc == 2u ? 2 : 0);
  int rd = esc == 3u ? 0 : (sub ? 127 : 128);
  ivec3 l = ((((a << 8) + (b - a) * (c + (c >> 7))) << sh) + rd) >> 8;
  ivec3 base = (d + bi) << sh;
  ivec3 v = sub ? base - l : base + l;
  return esc == 3u ? v >> 1 : v;
}
int idot(ivec3 a, ivec3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
const int ENVOLT[5] = int[5](256 << 7, 128 << 7, 64 << 7, 32 << 7, 16 << 7);
const int FMT_SH[4] = int[4](0, 3, 4, 5);
const int BUMP_SH[4] = int[4](0, 5, 4, 3);
ivec2 fijo(uint c) { return ivec2(uvDe(c) * dims[c].zw * 128.0); }
ivec4 muestraFija(uint m, ivec2 co, vec2 dx, vec2 dy, uint c) {
  vec2 tam = dims[m].xy, k = dims[c].zw / tam;
  return q8(muestra(m, vec2(co) / (tam * 128.0), dx * k, dy * k));
}
void main() {
  vec2 gx_[8]; vec2 gy_[8];
  for (int g = 0; g < 8; g++) { vec2 v = proyectar(vT[g]); gx_[g] = dFdx(v); gy_[g] = dFdy(v); }
  ivec4 k[4] = ivec4[4](konst[0], konst[1], konst[2], konst[3]);
  ivec4 r[4] = ivec4[4](regs[0], regs[1], regs[2], regs[3]);
  ivec4 c0 = q8(vC0), c1 = q8(vC1);
  uint n = cab.x;
  uint nInd = ind.x & 7u, ntg = (ind.x >> 8u) & 15u;
  ivec3 it[4] = ivec3[4](ivec3(0), ivec3(0), ivec3(0), ivec3(0));
  for (uint j = 0u; j < nInd && j < 4u; j++) {
    uint ref = ind.y >> (6u * j), m = ref & 7u, c = (ref >> 3u) & 7u;
    uint esc = j < 2u ? ind.z : ind.w;
    uint ss = (esc >> ((j & 1u) * 8u)) & 15u, st = (esc >> ((j & 1u) * 8u + 4u)) & 15u;
    ivec2 b = fijo(c);
    it[j] = muestraFija(m, ivec2(b.x >> ss, b.y >> st), gx_[c], gy_[c], c).abg;
  }
  ivec2 tc = ivec2(0); int bump = 0;
  for (uint i = 0u; i < n; i++) {
    uint ce = etapa[i].x, ae = etapa[i].y, ord = etapa[i].z, ks = etapa[i].w;
    uint c = (ord >> 3u) & 7u;
    uint tv = tevind[i].x;
    uint bt = tv & 3u, fmt = (tv >> 2u) & 3u, bs = (tv >> 4u) & 7u, bsel = (tv >> 7u) & 3u;
    uint mi = (tv >> 9u) & 3u, mid = (tv >> 11u) & 3u, ws = (tv >> 13u) & 7u, wt = (tv >> 16u) & 7u;
    bool hay = bt < nInd;
    ivec2 b = c < ntg ? fijo(c) : ivec2(0), off = ivec2(0);
    if (hay && bsel != 0u) bump = (it[bt][bsel - 1u] << BUMP_SH[fmt]) & 248;
    if (hay && mi != 0u) {
      ivec3 cr = it[bt] >> FMT_SH[fmt];
      int ad = fmt == 0u ? -128 : 1;
      if ((bs & 1u) != 0u) cr.x += ad; if ((bs & 2u) != 0u) cr.y += ad; if ((bs & 4u) != 0u) cr.z += ad;
      uint m = 2u * (mi - 1u);
      if (mid == 0u) off = ivec2(idot(indmtx[m].xyz, cr), idot(indmtx[m + 1u].xyz, cr)) >> 3;
      else if (mid == 1u) off = (b * cr.xx) >> 8;
      else if (mid == 2u) off = (b * cr.yy) >> 8;
      int s = indmtx[m].w;
      off = s >= 0 ? off >> s : off << (-s);
    }
    ivec2 w;
    w.x = ws == 0u ? b.x : (ws >= 6u ? 0 : (b.x & (ENVOLT[ws - 1u] - 1)));
    w.y = wt == 0u ? b.y : (wt >= 6u ? 0 : (b.y & (ENVOLT[wt - 1u] - 1)));
    tc = ((tv >> 20u) & 1u) != 0u ? tc + w + off : w + off;
    tc = (tc << 8) >> 8;
    ivec4 tx = ivec4(255);
    if ((ord & 0x40u) != 0u) tx = swp(muestraFija(ord & 7u, tc, gx_[c], gy_[c], c), ((ae >> 2u) & 3u));
    ivec4 ra = ivec4(0);
    uint ch = (ord >> 7u) & 7u;
    if (ch == 0u) ra = c0; else if (ch == 1u) ra = c1; else if (ch == 5u) ra = ivec4(bump); else if (ch == 6u) ra = ivec4(bump | (bump >> 5));
    ra = swp(ra, ae & 3u);
    ivec3 kc = kColor(ks & 31u, k); int ka = kAlpha((ks >> 5u) & 31u, k);
    ivec3 a = entC((ce >> 12u) & 15u, r, tx, ra, kc) & 255, bb = entC((ce >> 8u) & 15u, r, tx, ra, kc) & 255;
    ivec3 cc = entC((ce >> 4u) & 15u, r, tx, ra, kc) & 255, d = entC(ce & 15u, r, tx, ra, kc);
    uint bias = (ce >> 16u) & 3u, esc = (ce >> 20u) & 3u; bool sub = ((ce >> 18u) & 1u) != 0u;
    ivec3 col;
    if (bias == 3u) {
      if (esc == 3u) { bvec3 p = sub ? equal(a, bb) : greaterThan(a, bb); col = d + ivec3(p.r ? cc.r : 0, p.g ? cc.g : 0, p.b ? cc.b : 0); }
      else col = d + (cmpEnt(esc, sub, a, bb) ? cc : ivec3(0));
    } else col = lerp3(a, bb, cc, d, bias, sub, esc);
    col = ((ce >> 19u) & 1u) != 0u ? clamp(col, 0, 255) : clamp(col, -1024, 1023);
    int xa = entA((ae >> 13u) & 7u, r, tx, ra, ka) & 255, xb = entA((ae >> 10u) & 7u, r, tx, ra, ka) & 255;
    int xc = entA((ae >> 7u) & 7u, r, tx, ra, ka) & 255, xd = entA((ae >> 4u) & 7u, r, tx, ra, ka);
    uint ab = (ae >> 16u) & 3u, aes = (ae >> 20u) & 3u; bool asub = ((ae >> 18u) & 1u) != 0u;
    int al;
    if (ab == 3u) {
      bool p = aes == 3u ? (asub ? xa == xb : xa > xb) : cmpEnt(aes, asub, a, bb);
      al = xd + (p ? xc : 0);
    } else al = lerp3(ivec3(xa, 0, 0), ivec3(xb, 0, 0), ivec3(xc, 0, 0), ivec3(xd, 0, 0), ab, asub, aes).x;
    al = ((ae >> 19u) & 1u) != 0u ? clamp(al, 0, 255) : clamp(al, -1024, 1023);
    r[(ce >> 22u) & 3u].rgb = col;
    r[(ae >> 22u) & 3u].a = al;
  }
  ivec4 res = r[0];
  if (n > 0u) res = ivec4(r[(etapa[n - 1u].x >> 22u) & 3u].rgb, r[(etapa[n - 1u].y >> 22u) & 3u].a);
  res &= 255;
  uint fs = uint(nieblaI.x) & 7u;
  if (fs >= 2u) {
    int z = clamp(int(gl_FragCoord.z * 16777216.0), 0, 0xFFFFFF);
    float ze = (nieblaI.x & 8) == 0 ? (niebla.x * 16777216.0) / float(nieblaI.y - (z >> nieblaI.w)) : niebla.x * float(z) / 16777216.0;
    if ((nieblaI.x & 16) != 0) {
      float o = (2.0 * (gl_FragCoord.x / niebla.w)) - 1.0 - niebla.z;
      float fi = clamp(9.0 - abs(o) * 9.0, 0.0, 9.0);
      uint lo = uint(fi), hi = min(lo + 1u, 9u);
      float kr = mix(rango[lo >> 2u][lo & 3u], rango[hi >> 2u][hi & 3u], fract(fi));
      ze *= sqrt(o * o + kr * kr) / kr;
    }
    float f = clamp(ze - niebla.y, 0.0, 1.0);
    if (fs == 4u) f = 1.0 - exp2(-8.0 * f);
    else if (fs == 5u) f = 1.0 - exp2(-8.0 * f * f);
    else if (fs == 6u) f = exp2(-8.0 * (1.0 - f));
    else if (fs == 7u) { f = 1.0 - f; f = exp2(-8.0 * f * f); }
    int w = int(round(f * 256.0));
    ivec3 fc = ivec3((nieblaI.z >> 16) & 255, (nieblaI.z >> 8) & 255, nieblaI.z & 255);
    res.rgb = (res.rgb * (256 - w) + fc * w) >> 8;
  }
  uint ac = cab.y;
  bool p0 = cmpA((ac >> 16u) & 7u, res.a, int(ac & 255u)), p1 = cmpA((ac >> 19u) & 7u, res.a, int((ac >> 8u) & 255u));
  uint lg = (ac >> 22u) & 3u;
  if (!(lg == 0u ? (p0 && p1) : lg == 1u ? (p0 || p1) : lg == 2u ? (p0 != p1) : (p0 == p1))) discard;
  if ((cab.w & 1u) != 0u) res = (res >> 2) << 2 | (res >> 6);   // EFB RGBA6: se pierden los 2 bits bajos
  oCol = vec4(res) / 255.0;
}`;

// Copia del EFB: región → textura, con el formato de destino (Dolphin TextureConverterShaderGen / recomp)
const VS_RECT = `#version 300 es
out vec2 uv; uniform vec4 dst;
void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1); uv = p; gl_Position = vec4(mix(dst.xy, dst.zw, p), 0.0, 1.0); }`;
const FS_COPIA = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D efb; uniform highp sampler2D prof;
uniform vec4 region; uniform uvec4 par; uniform float escala; uniform float gamma;
in vec2 uv; out vec4 o;
uvec4 leer(vec2 p) {
  ivec2 q = ivec2(p * escala);
  if (par.w != 0u) { uint z = min(uint(texelFetch(prof, q, 0).r * 16777216.0), 0xFFFFFFu); return uvec4((z >> 16u) & 255u, (z >> 8u) & 255u, z & 255u, 255u); }
  return uvec4(round(texelFetch(efb, q, 0) * 255.0));
}
void main() {
  vec2 p = region.xy + uv * region.zw;
  uvec4 v;
  if (par.z != 0u) { // media 2×2 (half_scale)
    vec2 b = floor(p / 2.0) * 2.0;
    v = (leer(b + vec2(0.5)) + leer(b + vec2(1.5, 0.5)) + leer(b + vec2(0.5, 1.5)) + leer(b + vec2(1.5))) >> 2u;
  } else v = leer(p);
  if (gamma != 1.0) v.rgb = uvec3(round(pow(vec3(v.rgb) / 255.0, vec3(gamma)) * 255.0));
  if (par.y != 0u) { // intensidad (YUV)
    vec4 s = vec4(vec3(v.rgb), 256.0);
    uint y = uint(dot(vec4(66.0, 129.0, 25.0, 16.0), s));
    v.rgb = uvec3(min((y >> 8u) + ((y >> 7u) & 1u), 255u));
  }
  vec4 f = vec4(v) / 255.0;
  switch (par.x) {
    case 0u: o = vec4(float(v.r & 0xF0u) / 240.0); break;
    case 1u: case 8u: o = f.rrrr; break;
    case 2u: { vec2 ra = vec2(uvec2(v.r, v.a) & 0xF0u) / 240.0; o = ra.rrrg; break; }
    case 3u: o = f.rrra; break;
    case 4u: o = vec4(vec2(uvec2(v.r, v.b) & 0xF8u) / 248.0, float(v.g & 0xFCu) / 252.0, 1.0).xzyw; break;
    case 5u: o = vec4(vec3(v.rgb & 0xF8u) / 248.0, float(v.a & 0xE0u) / 224.0); break;
    case 7u: o = f.aaaa; break;
    case 9u: o = f.gggg; break;
    case 10u: o = f.bbbb; break;
    case 11u: o = f.rrrg; break;
    case 12u: o = f.gggb; break;
    default: o = f;
  }
}`;
const FS_PRESENTAR = `#version 300 es
precision mediump float; uniform sampler2D src; in vec2 uv; out vec4 o;
void main() { o = vec4(texture(src, vec2(uv.x, 1.0 - uv.y)).rgb, 1.0); }`;
const FS_LIMPIAR = `#version 300 es
precision highp float; uniform vec4 color; in vec2 uv; out vec4 o; void main() { o = color; }`;

function programa(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('GX: sombreador: ' + gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('GX: programa: ' + gl.getProgramInfoLog(p));
  return p;
}

// Huella rápida de un trozo de RAM (FNV-1a sobre hasta 512 palabras repartidas + largo)
function huella(u8, i, n) {
  let h = 0x811c9dc5 ^ n;
  const paso = Math.max(4, ((n >> 9) & ~3));
  for (let k = 0; k + 3 < n; k += paso) {
    h = Math.imul(h ^ ((u8[i + k] << 24) | (u8[i + k + 1] << 16) | (u8[i + k + 2] << 8) | u8[i + k + 3]), 16777619);
  }
  return h >>> 0;
}

const BLEND = (gl) => [gl.ZERO, gl.ONE, null, null, gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.DST_ALPHA, gl.ONE_MINUS_DST_ALPHA];
const ZFUNC = (gl) => [gl.NEVER, gl.LESS, gl.EQUAL, gl.LEQUAL, gl.GREATER, gl.NOTEQUAL, gl.GEQUAL, gl.ALWAYS];

export function crearBackendWebGL(gl, { ram, escala = 1 } = {}) {
  const W = EFB_W * escala, H = EFB_H * escala;
  const prog = programa(gl, VS, FS), progCopia = programa(gl, VS_RECT, FS_COPIA);
  const progPres = programa(gl, VS_RECT, FS_PRESENTAR), progLimp = programa(gl, VS_RECT, FS_LIMPIAR);
  const tmem = new Uint8Array(1 << 20);
  const est = { lotes: 0, triangulos: 0, texturasDecodificadas: 0, copias: 0, xfb: 0 };

  // EFB: color RGBA8 + profundidad 24 (textura para poder copiarla)
  const efbColor = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, efbColor); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H);
  const efbZ = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, efbZ); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, W, H);
  for (const t of [efbColor, efbZ]) {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, efbColor, 0);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, efbZ, 0);
  gl.clearColor(0, 0, 0, 1); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const fboCopia = gl.createFramebuffer();

  // vértices
  const vao = gl.createVertexArray(), vbo = gl.createBuffer(), ibo = gl.createBuffer();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  const stride = FLOTANTES_VERTICE * 4;
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 16);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 32);
  for (let i = 0; i < 8; i++) { gl.enableVertexAttribArray(3 + i); gl.vertexAttribPointer(3 + i, 3, gl.FLOAT, false, stride, 48 + 12 * i); }
  const vaoVacio = gl.createVertexArray();
  gl.bindVertexArray(null);

  // bloque uniforme
  const UBO_BYTES = (4 + 4 + 16 + 16 + 6 + 1 + 1 + 1 + 8 + 1 + 1 + 3) * 16;
  const uboData = new ArrayBuffer(UBO_BYTES), uI = new Int32Array(uboData), uU = new Uint32Array(uboData), uF = new Float32Array(uboData);
  const ubo = gl.createBuffer();
  gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferData(gl.UNIFORM_BUFFER, UBO_BYTES, gl.DYNAMIC_DRAW);
  gl.uniformBlockBinding(prog, gl.getUniformBlockIndex(prog, 'GX'), 0);
  gl.useProgram(prog);
  for (let i = 0; i < 8; i++) gl.uniform1i(gl.getUniformLocation(prog, 't' + i), i);
  const uCopia = Object.fromEntries(['efb', 'prof', 'region', 'par', 'escala', 'gamma', 'dst'].map((n) => [n, gl.getUniformLocation(progCopia, n)]));
  const uPres = { src: gl.getUniformLocation(progPres, 'src'), dst: gl.getUniformLocation(progPres, 'dst') };
  const uLimp = { color: gl.getUniformLocation(progLimp, 'color'), dst: gl.getUniformLocation(progLimp, 'dst') };

  // Textura 1×1 blanca para mapas sin textura
  const blanca = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, blanca);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));

  // ---- texturas -----------------------------------------------------------------------------------------------
  const cache = new Map();            // clave → { tex, h, w, hgt, usado }
  const copias = new Map();           // dirección física → { tex, w, h }
  let cuadro = 0;
  const s11 = (v) => (v << 21) >> 21;
  function mapa(bp, i) {
    const g = i < 4 ? 0 : 0x20, j = i & 3;
    return { modo0: bp[0x80 + g + j], modo1: bp[0x84 + g + j], img0: bp[0x88 + g + j], img3: bp[0x94 + g + j], tlut: bp[0x98 + g + j] };
  }
  function texturaDe(bp, i, dims) {
    const m = mapa(bp, i);
    const w = (m.img0 & 0x3ff) + 1, h = ((m.img0 >> 10) & 0x3ff) + 1, fmt = (m.img0 >> 20) & 15;
    const dir = (m.img3 & 0xffffff) << 5;
    dims[i * 4] = w; dims[i * 4 + 1] = h;
    const cp = copias.get(dir);
    if (cp) { muestreo(m, cp.tex, 1); return cp.tex; }
    const pal = fmt === 8 || fmt === 9 || fmt === 10;
    const minF = (m.modo0 >> 5) & 7, mips = (minF & 3) !== 0 ? Math.min(Math.floor(((m.modo1 >> 8) & 0xff) / 16) + 1, 1 + Math.floor(Math.log2(Math.max(w, h)))) : 1;
    let bytes = 0; for (let l = 0, lw = w, lh = h; l < mips; l++, lw = Math.max(1, lw >> 1), lh = Math.max(1, lh >> 1)) bytes += gxTexSize(fmt, lw, lh);
    const iRam = ram.indice(dir);
    let hPal = 0, palD = null;
    const tlutDir = (m.tlut & 0x3ff) << 9, tlutFmt = (m.tlut >> 10) & 3;
    if (pal) { const n = fmt === 8 ? 32 : fmt === 9 ? 512 : 32768; palD = tmem.subarray(tlutDir, tlutDir + n); hPal = huella(palD, 0, n); }
    const clave = `${dir}:${fmt}:${w}:${h}:${mips}:${tlutFmt}:${hPal}`;
    const hh = huella(ram.u8, iRam, bytes);
    let e = cache.get(clave);
    if (!e || e.h !== hh) {
      if (!e) { e = { tex: gl.createTexture(), h: 0 }; cache.set(clave, e); }
      e.h = hh;
      gl.bindTexture(gl.TEXTURE_2D, e.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      let o = iRam;
      for (let l = 0, lw = w, lh = h; l < mips; l++, lw = Math.max(1, lw >> 1), lh = Math.max(1, lh >> 1)) {
        const n = gxTexSize(fmt, lw, lh);
        const rgba = decodeGX(fmt, lw, lh, ram.u8.subarray(o, o + n), palD, tlutFmt);
        gl.texImage2D(gl.TEXTURE_2D, l, gl.RGBA8, lw, lh, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        o += n;
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, mips - 1);
      est.texturasDecodificadas++;
    }
    e.usado = cuadro;
    muestreo(m, e.tex, mips);
    return e.tex;
  }
  function muestreo(m, tex, mips) {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const WRAP = [gl.CLAMP_TO_EDGE, gl.REPEAT, gl.MIRRORED_REPEAT, gl.REPEAT];
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, WRAP[m.modo0 & 3]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, WRAP[(m.modo0 >> 2) & 3]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, (m.modo0 >> 4) & 1 ? gl.LINEAR : gl.NEAREST);
    const minF = (m.modo0 >> 5) & 7, lin = minF >= 4, mip = minF & 3;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips <= 1 || mip === 0 ? (lin ? gl.LINEAR : gl.NEAREST)
      : mip === 1 ? (lin ? gl.LINEAR_MIPMAP_NEAREST : gl.NEAREST_MIPMAP_NEAREST) : (lin ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST_MIPMAP_LINEAR));
    gl.texParameterf(gl.TEXTURE_2D, gl.TEXTURE_MIN_LOD, (m.modo1 & 0xff) / 16);
    gl.texParameterf(gl.TEXTURE_2D, gl.TEXTURE_MAX_LOD, ((m.modo1 >> 8) & 0xff) / 16);
  }

  // ---- estado por lote ----------------------------------------------------------------------------------------
  const dims = new Float32Array(32);
  function llenarUbo(bp, konst) {
    let o = 0;
    for (let k = 0; k < 4; k++) {                           // registros de color (11 bits con signo)
      const ra = bp[0xe0 + 2 * k], bg = bp[0xe1 + 2 * k];
      const esKonst = (ra >> 23) & 1;
      uI[o++] = esKonst ? 0 : s11(ra & 0x7ff); uI[o++] = esKonst ? 0 : s11((bg >> 12) & 0x7ff);
      uI[o++] = esKonst ? 0 : s11(bg & 0x7ff); uI[o++] = esKonst ? 0 : s11((ra >> 12) & 0x7ff);
    }
    for (let k = 0; k < 4; k++) { const v = konst[k]; uI[o++] = v >>> 24; uI[o++] = (v >>> 16) & 255; uI[o++] = (v >>> 8) & 255; uI[o++] = v & 255; }
    for (let i = 0; i < 16; i++) {
      const ord = bp[0x28 + (i >> 1)], ks = bp[0xf6 + (i >> 1)];
      uU[o++] = bp[0xc0 + 2 * i]; uU[o++] = bp[0xc1 + 2 * i];
      uU[o++] = (i & 1) ? (ord >> 12) & 0xfff : ord & 0xfff;
      uU[o++] = (i & 1) ? (ks >> 14) & 0x3ff : (ks >> 4) & 0x3ff;
    }
    for (let i = 0; i < 16; i++) { uU[o++] = bp[0x10 + i]; uU[o++] = 0; uU[o++] = 0; uU[o++] = 0; }
    for (let m = 0; m < 3; m++) {
      const a = bp[0x06 + 3 * m], b = bp[0x07 + 3 * m], c = bp[0x08 + 3 * m];
      const sh = ((a >> 22) & 3) | (((b >> 22) & 3) << 2) | (((c >> 22) & 3) << 4);
      uI[o++] = s11(a & 0x7ff); uI[o++] = s11(b & 0x7ff); uI[o++] = s11(c & 0x7ff); uI[o++] = sh - 17;
      uI[o++] = s11((a >> 11) & 0x7ff); uI[o++] = s11((b >> 11) & 0x7ff); uI[o++] = s11((c >> 11) & 0x7ff); uI[o++] = sh - 17;
    }
    const gen = bp[0x00];
    uU[o++] = ((gen >> 16) & 7) | ((gen & 15) << 8); uU[o++] = bp[0x27]; uU[o++] = bp[0x25]; uU[o++] = bp[0x26];
    uU[o++] = ((gen >> 10) & 15) + 1; uU[o++] = bp[0xf3]; uU[o++] = bp[0x42]; uU[o++] = (bp[0x43] & 7) === 1 ? 1 : 0;
    let sw = 0;
    for (let t = 0; t < 4; t++) {
      const x = bp[0xf6 + 2 * t] & 15, y = bp[0xf7 + 2 * t] & 15;
      sw |= (((x & 3) | (((x >> 2) & 3) << 2) | ((y & 3) << 4) | (((y >> 2) & 3) << 6)) << (8 * t));
    }
    uU[o++] = sw >>> 0; uU[o++] = 0; uU[o++] = 0; uU[o++] = 0;
    for (let i = 0; i < 8; i++) {
      uF[o++] = dims[i * 4] || 1; uF[o++] = dims[i * 4 + 1] || 1;
      uF[o++] = (bp[0x30 + 2 * i] & 0xffff) + 1; uF[o++] = (bp[0x31 + 2 * i] & 0xffff) + 1;
    }
    // niebla (Dolphin FogParams: A y C con mantisa de 11 bits y exponente de 8)
    const flt = (v) => { const x = new Float32Array(new Uint32Array([((((v >> 19) & 1) << 31) | (((v >> 11) & 0xff) << 23) | ((v & 0x7ff) << 12)) >>> 0]).buffer)[0]; return x; };
    const f3 = bp[0xf1], rng = bp[0xe8];
    uF[o++] = flt(bp[0xee]); uF[o++] = flt(f3);
    const centro = (rng & 0x3ff) - 342, ancho = 2 * vpAncho;
    uF[o++] = (rng >> 10) & 1 ? (centro / ancho) * 2 - 1 : 0; uF[o++] = (rng >> 10) & 1 ? ancho * escala : 1;
    uI[o++] = ((f3 >> 21) & 7) | (((f3 >> 20) & 1) << 3) | (((rng >> 10) & 1) << 4); uI[o++] = bp[0xef] & 0xffffff;
    uI[o++] = bp[0xf2] & 0xffffff; uI[o++] = bp[0xf0] & 31;
    for (let i = 0; i < 5; i++) { const k = bp[0xe9 + i]; uF[o++] = (k & 0xfff) / 256 * 4; uF[o++] = ((k >> 12) & 0xfff) / 256 * 4; }
    o += 2;
  }
  let vpAncho = 320;

  function aplicarEstado(bp) {
    const cm = bp[0x41], zm = bp[0x40], pf = bp[0x43] & 7;
    // blend
    const blend = cm & 1, sub = (cm >> 11) & 1;
    if (sub) { gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT); gl.blendFunc(gl.ONE, gl.ONE); }
    else if (blend) {
      const B = BLEND(gl), s = (cm >> 8) & 7, d = (cm >> 5) & 7;
      const fs = s === 2 ? gl.DST_COLOR : s === 3 ? gl.ONE_MINUS_DST_COLOR : B[s];
      const fd = d === 2 ? gl.SRC_COLOR : d === 3 ? gl.ONE_MINUS_SRC_COLOR : B[d];
      gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD);
      const sinAlfa = pf !== 1;                                // EFB sin alfa: el alfa de destino vale 1
      const fix = (f) => (sinAlfa && f === gl.DST_ALPHA ? gl.ONE : sinAlfa && f === gl.ONE_MINUS_DST_ALPHA ? gl.ZERO : f);
      gl.blendFuncSeparate(fix(fs), fix(fd), gl.ONE, gl.ZERO);
    } else gl.disable(gl.BLEND);
    // la operación lógica (bit 1) se aproxima: COPY normal, CLEAR/SET/INVERT con colorMask (pendiente exacto)
    const alfaOn = ((cm >> 4) & 1) && pf === 1;
    gl.colorMask(!!((cm >> 3) & 1), !!((cm >> 3) & 1), !!((cm >> 3) & 1), !!alfaOn);
    // z
    if (zm & 1) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(ZFUNC(gl)[(zm >> 1) & 7]); gl.depthMask(!!((zm >> 4) & 1)); }
    else { gl.disable(gl.DEPTH_TEST); gl.depthMask(false); }
    // cull (GX: frente = horario en la pantalla; aquí, tras invertir y, frente = antihorario de GL)
    const cull = (bp[0] >> 14) & 3;
    if (cull === 0) gl.disable(gl.CULL_FACE);
    else { gl.enable(gl.CULL_FACE); gl.cullFace(cull === 1 ? gl.BACK : cull === 2 ? gl.FRONT : gl.FRONT_AND_BACK); }
    // tijera (coordenadas EFB: TL/BR con el desplazamiento de BP 0x59)
    const so = bp[0x59], xo = ((so << 22) >> 22) * 2, yo = ((so << 12) >> 22) * 2;
    const x0 = Math.max(0, ((bp[0x20] >> 12) & 0x7ff) - xo), y0 = Math.max(0, (bp[0x20] & 0x7ff) - yo);
    const x1 = Math.min(EFB_W, ((bp[0x21] >> 12) & 0x7ff) - xo + 1), y1 = Math.min(EFB_H, (bp[0x21] & 0x7ff) - yo + 1);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x0 * escala, y0 * escala, Math.max(0, x1 - x0) * escala, Math.max(0, y1 - y0) * escala);
  }

  function dibujar(lote) {
    const bp = lote.bp;
    vpAncho = lote.vpAncho || 320;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, W, H);
    gl.useProgram(prog);
    // texturas de los mapas que usan las etapas (y las indirectas)
    const usados = new Set(), nEt = ((bp[0] >> 10) & 15) + 1;
    for (let i = 0; i < nEt; i++) { const o = (i & 1) ? bp[0x28 + (i >> 1)] >> 12 : bp[0x28 + (i >> 1)]; if (o & 0x40) usados.add(o & 7); }
    for (let j = 0, nI = (bp[0] >> 16) & 7; j < nI; j++) usados.add((bp[0x27] >> (6 * j)) & 7);
    for (let i = 0; i < 8; i++) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, usados.has(i) ? texturaDe(bp, i, dims) : blanca);
    }
    llenarUbo(bp, lote.konst);
    gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, uboData);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo);
    aplicarEstado(bp);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, lote.datos, gl.STREAM_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, lote.indices, gl.STREAM_DRAW);
    gl.drawElements(gl.TRIANGLES, lote.n, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
    est.lotes++; est.triangulos += lote.n / 3;
  }

  function rect(p, u, x0, y0, x1, y1) { gl.uniform4f(u, x0, y0, x1, y1); gl.bindVertexArray(vaoVacio); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }

  let xfb = null;                     // { tex, w, h }
  function copiarEfb(bp, v) {
    est.copias++;
    const x = bp[0x49] & 0x3ff, y = (bp[0x49] >> 10) & 0x3ff, w = (bp[0x4a] & 0x3ff) + 1, h = ((bp[0x4a] >> 10) & 0x3ff) + 1;
    const aXfb = (v >> 14) & 1, half = !aXfb && ((v >> 9) & 1);
    const ow = half ? Math.max(1, w >> 1) : w, oh = half ? Math.max(1, h >> 1) : h;
    const fmtCod = (v >> 3) & 15, fmt = aXfb ? 6 : (fmtCod >> 1) + (fmtCod & 1) * 8;
    const intens = !aXfb && ((v >> 15) & 1) && ((v >> 16) & 1) && fmt < 8 ? 1 : 0;
    const profundidad = (bp[0x43] & 7) === 3;
    const dir = (bp[0x4b] & 0xffffff) << 5;
    let dst = aXfb ? xfb : copias.get(dir);
    const ancho = aXfb ? ow * escala : ow, alto = aXfb ? oh * escala : oh;
    if (!dst || dst.w !== ancho || dst.h !== alto) {
      if (dst) gl.deleteTexture(dst.tex);
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, ancho, alto);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      dst = { tex, w: ancho, h: alto };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboCopia);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dst.tex, 0);
    gl.viewport(0, 0, ancho, alto);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.CULL_FACE); gl.colorMask(true, true, true, true);
    gl.useProgram(progCopia);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, efbColor); gl.uniform1i(uCopia.efb, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, efbZ); gl.uniform1i(uCopia.prof, 1);
    gl.uniform4f(uCopia.region, x, y, w, h);
    gl.uniform4ui(uCopia.par, aXfb ? 6 : fmt, intens, half ? 1 : 0, profundidad ? 1 : 0);
    gl.uniform1f(uCopia.escala, escala);
    gl.uniform1f(uCopia.gamma, [1, 1.7, 2.2, 2.2][(v >> 7) & 3]);
    rect(progCopia, uCopia.dst, -1, -1, 1, 1);
    if (aXfb) { xfb = dst; est.xfb++; } else copias.set(dir, dst);
    if ((v >> 11) & 1) limpiar(bp, x, y, w, h);
  }

  function limpiar(bp, x, y, w, h) {
    const pf = bp[0x43] & 7, cm = bp[0x41];
    const col = !!((cm >> 3) & 1), alfa = !!((cm >> 4) & 1) && pf === 1, z = !!((bp[0x40] >> 4) & 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, W, H);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(x * escala, y * escala, w * escala, h * escala);
    gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    let r = bp[0x4f] & 0xff, a = (bp[0x4f] >> 8) & 0xff, g = (bp[0x50] >> 8) & 0xff, b = bp[0x50] & 0xff;
    if (pf === 1) { const s6 = (c) => ((c >> 2) << 2) | (c >> 6); r = s6(r); g = s6(g); b = s6(b); a = s6(a); }
    if (col || alfa) {
      gl.colorMask(col, col, col, alfa);
      gl.clearColor(r / 255, g / 255, b / 255, pf === 1 ? a / 255 : 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    if (z) { gl.depthMask(true); gl.clearDepth((bp[0x51] & 0xffffff) / 16777216); gl.clear(gl.DEPTH_BUFFER_BIT); }
    gl.colorMask(true, true, true, true);
  }

  return {
    tmem, est,
    get efb() { return { tex: efbColor, w: W, h: H }; },
    get xfb() { return xfb; },
    dibujar,
    copiarEfb,
    cargarTlut(datos, tmemDir) { tmem.set(datos.subarray(0, Math.min(datos.length, tmem.length - tmemDir)), tmemDir); },
    invalidarTexturas() {},
    precargarTmem() {},
    // Dibuja el último XFB (o el EFB si no hubo copia) en el lienzo, escalado a su tamaño
    presentar(ancho = gl.drawingBufferWidth, alto = gl.drawingBufferHeight) {
      cuadro++;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, ancho, alto);
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.CULL_FACE); gl.colorMask(true, true, true, true);
      gl.useProgram(progPres);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, xfb ? xfb.tex : efbColor); gl.uniform1i(uPres.src, 0);
      rect(progPres, uPres.dst, -1, -1, 1, 1);
      // tirar texturas que no se usan hace 600 cuadros
      if ((cuadro & 63) === 0) for (const [k, e] of cache) if (cuadro - (e.usado ?? 0) > 600) { gl.deleteTexture(e.tex); cache.delete(k); }
    },
  };
}
