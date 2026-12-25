// GX genérico: decodifica el flujo de comandos que el juego manda al FIFO (CP, XF, BP, primitivas y listas de
// visualización) y lo convierte en lotes de triángulos ya transformados para un backend (webgl.js o uno de prueba).
// La transformación y la iluminación por vértice se hacen en la CPU (como el renderizador por software de Dolphin y
// el runtime de wiiparty-recomp): así los lotes no se cortan cuando cambian las matrices y el TEV queda en el
// sombreador. Semántica de registros: Dolphin (VideoCommon/{CPMemory,XFMemory,BPMemory,VertexShaderGen}).
//
//   const gx = crearGX({ ram, backend });       // ram = memoria física (ver memoria.js)
//   gx.ejecutar(bytes, ini, fin);                // procesa comandos FIFO completos (grabaciones .dff)
//   gx.alimentar(bytes);                         // en vivo desde la VM: trozos arbitrarios (p. ej. ráfagas de 32 B)
//   eventos: { fin() (PE_DONE), token(valor, conInterrupcion) } → la VM levanta la interrupción de PE
//   backend.dibujar(lote) / backend.copiarEfb(bp, valor) / backend.cargarTlut(...) los llama gx
//
// Lote: { bp: Uint32Array(256) (copia), konst: Uint32Array(4) (RGBA8), vpAncho, datos: Float32Array (vértices),
//         indices: Uint32Array (triángulos), n (cantidad de índices) }
// Vértice en el lote (FLOTANTES_VERTICE): x y z w (recorte; y hacia arriba en NDC de GX, el sombreador la invierte
// para que la fila 0 del EFB quede arriba; z ya en [0,w]), c0 rgba, c1 rgba (0..1),
// 8 × (s t q).

import { calcularLuces } from './luces.js';

export const FLOTANTES_VERTICE = 4 + 4 + 4 + 8 * 3;
const EFB_ANCHO = 640, EFB_ALTO = 528, RANGO_Z = 16777216;

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
const comoFloat = (v) => { u32[0] = v; return f32[0]; };
const ESCALA = Array.from({ length: 32 }, (_, i) => 2 ** -i);
const TAM_COMP = [1, 1, 2, 2, 4, 4, 4, 4];
const TAM_COLOR = [2, 3, 4, 2, 3, 4, 4, 4];
const c4 = (v) => (v << 4) | v, c5 = (v) => (v << 3) | (v >> 2), c6 = (v) => (v << 2) | (v >> 4);

export function crearGX({ ram, backend, eventos = {} }) {
  const bp = new Uint32Array(256), konst = new Uint32Array(4);
  const cp = { vcdLo: 0, vcdHi: 0, vat: [new Uint32Array(8), new Uint32Array(8), new Uint32Array(8)],
    base: new Uint32Array(16), paso: new Uint32Array(16) };
  const xfMem = new Uint32Array(0x1100);                    // 0x0000–0x0FFF memoria, 0x1000–0x10FF registros
  const xfF = new Float32Array(xfMem.buffer);
  let mascaraBp = 0xffffff;
  const est = { comandos: 0, dibujos: 0, vertices: 0, triangulos: 0, lotes: 0, listas: 0, desconocidos: 0, copias: 0 };

  // ---- lote actual: vértices ya procesados + índices de triángulos --------------------------------------------
  let lote = null;                                          // { bp, konst, vpAncho, datos, indices, n (índices) }
  let buf = new Float32Array(FLOTANTES_VERTICE * 65536), nV = 0;
  let idx = new Uint32Array(3 * 65536), nI = 0;
  let bpSucio = true;
  function cerrarLote() {
    if (lote && nI > 0) {
      lote.datos = buf.subarray(0, nV * FLOTANTES_VERTICE); lote.indices = idx.subarray(0, nI); lote.n = nI;
      est.lotes++;
      backend.dibujar(lote);
    }
    lote = null; nV = 0; nI = 0;
  }
  function asegurar(nVerts, nIdx) {
    if (!lote || bpSucio) {
      cerrarLote();
      lote = { bp: bp.slice(), konst: konst.slice(), vpAncho: xfF[0x101a], datos: null, indices: null, n: 0 };
      bpSucio = false;
    }
    if ((nV + nVerts) * FLOTANTES_VERTICE > buf.length || nI + nIdx > idx.length) {
      if (nV === 0) { buf = new Float32Array(nVerts * FLOTANTES_VERTICE * 2); idx = new Uint32Array(nIdx * 2 + 3); }
      else { cerrarLote(); return asegurar(nVerts, nIdx); }
    }
  }

  // ---- registros ---------------------------------------------------------------------------------------------
  function cargarCp(reg, v) {
    if (reg === 0x50) cp.vcdLo = v;
    else if (reg === 0x60) cp.vcdHi = v;
    else if (reg >= 0x70 && reg < 0xa0) cp.vat[(reg >> 4) - 7][reg & 7] = v;
    else if (reg >= 0xa0 && reg < 0xb0) cp.base[reg - 0xa0] = v;
    else if (reg >= 0xb0 && reg < 0xc0) cp.paso[reg - 0xb0] = v & 0xff;
  }
  function escribirXf(dir, v) { if (dir < 0x1100) xfMem[dir] = v; }

  // Registros BP que no cambian cómo se dibuja (no cortan el lote)
  const BP_SIN_EFECTO = new Set([0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x4b, 0x4d, 0x4e, 0x4f, 0x50, 0x51, 0x52, 0x53, 0x54,
    0x55, 0x56, 0x57, 0x58, 0x5a, 0x5b, 0x5c, 0x5d, 0x5e, 0x5f, 0x60, 0x61, 0x62, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69]);
  function cargarBp(w) {
    const reg = w >>> 24, val = w & 0xffffff;
    if (reg === 0xfe) { mascaraBp = val; return; }
    const m = mascaraBp; mascaraBp = 0xffffff;
    if (reg >= 0xe0 && reg <= 0xe7 && (val & 0x800000)) {   // constante (konst) en vez de registro de color
      konstCrudo[reg - 0xe0] = (konstCrudo[reg - 0xe0] & ~m) | (val & m);
      armarKonst((reg - 0xe0) >> 1);
      bpSucio = true;
      return;
    }
    const nuevo = ((bp[reg] & ~m) | (val & m)) >>> 0;
    if (BP_SIN_EFECTO.has(reg)) { bp[reg] = nuevo; return accionBp(reg, nuevo); }
    if (bp[reg] !== nuevo) { bp[reg] = nuevo; bpSucio = true; }
    if (reg === 0x00 || (reg >= 0x80 && reg <= 0xbf)) bpSucio = true; // texturas: recargar aunque el valor sea igual
  }
  // konst: par = (R en 0–10, A en 12–22), impar = (B en 0–10, G en 12–22); 11 bits con signo en registros de color
  const konstCrudo = new Uint32Array(8);
  function armarKonst(k) {
    const ra = konstCrudo[k * 2], bg = konstCrudo[k * 2 + 1];
    konst[k] = ((ra & 0xff) << 24) | ((bg >> 12 & 0xff) << 16) | ((bg & 0xff) << 8) | (ra >> 12 & 0xff);
  }
  function accionBp(reg, v) {
    if (reg === 0x52) { cerrarLote(); est.copias++; backend.copiarEfb?.(bp.slice(), v); }
    else if (reg === 0x65) {                                  // LOADTLUT1: copia RAM → TMEM
      cerrarLote();
      const dir = (bp[0x64] & 0xffffff) << 5, tmem = (v & 0x3ff) << 9, bytes = ((v >> 10) & 0x7ff) << 5;
      backend.cargarTlut?.(ram.leer(dir, bytes), tmem);
    } else if (reg === 0x66) { cerrarLote(); backend.invalidarTexturas?.(); }
    else if (reg === 0x45 && (v & 2)) { cerrarLote(); eventos.fin?.(); }        // PE_DONE (GXDrawDone / GXSetDrawDone)
    else if (reg === 0x47) eventos.token?.(v & 0xffff, false);                  // PE_TOKEN (GXSetDrawSync, sin interrupción)
    else if (reg === 0x48) { cerrarLote(); eventos.token?.(v & 0xffff, true); } // PE_TOKEN_INT
    else if (reg === 0x63) { cerrarLote(); backend.precargarTmem?.(bp.slice()); } // PRELOAD_MODE (pendiente)
  }

  // ---- vértices ----------------------------------------------------------------------------------------------
  const cacheFormato = new Map();
  const ultimo = new Array(8).fill(null);                  // último formato por VAT (comprobado con los 5 registros)
  function formato(vat) {
    const a = cp.vat[0][vat], b = cp.vat[1][vat], c = cp.vat[2][vat], lo = cp.vcdLo, hi = cp.vcdHi;
    const u = ultimo[vat];
    if (u && u.a === a && u.b === b && u.c === c && u.lo === lo && u.hi === hi) return u.F;
    const clave = `${vat}:${a}:${b}:${c}:${lo}:${hi}`;
    let F = cacheFormato.get(clave);
    if (F) { ultimo[vat] = { a, b, c, lo, hi, F }; return F; }
    const el = (modo, comps, fmt, frac, directo) => ({ modo, comps, fmt, frac, directo,
      tam: modo === 1 ? directo : modo === 2 ? 1 : modo === 3 ? 2 : 0 });
    const pos = el((lo >> 9) & 3, (a & 1) ? 3 : 2, (a >> 1) & 7, (a >> 4) & 31, 0);
    pos.directo = pos.comps * TAM_COMP[pos.fmt]; if (pos.modo === 1) pos.tam = pos.directo;
    const nbt = (a >> 9) & 1, nfmt = (a >> 10) & 7, ind3 = (a >>> 31) & 1;
    const nrm = el((lo >> 11) & 3, nbt ? 9 : 3, nfmt, 0, (nbt ? 9 : 3) * TAM_COMP[nfmt]);
    if (nrm.modo === 1) nrm.tam = nrm.directo; else if (nrm.modo && nbt && ind3) nrm.tam *= 3;
    nrm.ind3 = !!(nbt && ind3);
    const col = [0, 1].map((k) => { const fmt = (a >> (14 + 4 * k)) & 7; const e = el((lo >> (13 + 2 * k)) & 3, 4, fmt, 0, TAM_COLOR[fmt]); if (e.modo === 1) e.tam = e.directo; return e; });
    const cnt = [(a >> 21) & 1, b & 1, (b >> 9) & 1, (b >> 18) & 1, (b >> 27) & 1, (c >> 5) & 1, (c >> 14) & 1, (c >> 23) & 1];
    const fmts = [(a >> 22) & 7, (b >> 1) & 7, (b >> 10) & 7, (b >> 19) & 7, (b >> 28) & 7, (c >> 6) & 7, (c >> 15) & 7, (c >> 24) & 7];
    const fracs = [(a >> 25) & 31, (b >> 4) & 31, (b >> 13) & 31, (b >> 22) & 31, c & 31, (c >> 9) & 31, (c >> 18) & 31, (c >>> 27) & 31];
    const tex = cnt.map((n, i) => { const e = el((hi >> (2 * i)) & 3, n + 1, fmts[i], fracs[i], (n + 1) * TAM_COMP[fmts[i]]); if (e.modo === 1) e.tam = e.directo; return e; });
    const pnIdx = lo & 1, texIdx = (lo >> 1) & 0xff;
    let tam = pnIdx; for (let i = 0; i < 8; i++) if (texIdx & (1 << i)) tam++;
    tam += pos.tam + nrm.tam + col[0].tam + col[1].tam; for (const t of tex) tam += t.tam;
    F = { pnIdx, texIdx, pos, nrm, col, tex, tam };
    cacheFormato.set(clave, F);
    ultimo[vat] = { a, b, c, lo, hi, F };
    return F;
  }

  // Lector big-endian sobre la RAM física o sobre el flujo
  function num(m, o, fmt, frac) {
    let v;
    switch (fmt) {
      case 0: v = m[o]; break;
      case 1: v = (m[o] << 24) >> 24; break;
      case 2: v = (m[o] << 8) | m[o + 1]; break;
      case 3: v = (((m[o] << 8) | m[o + 1]) << 16) >> 16; break;
      default: return comoFloat(((m[o] << 24) | (m[o + 1] << 16) | (m[o + 2] << 8) | m[o + 3]) >>> 0);
    }
    return v * ESCALA[frac];
  }
  const FRAC_NORMAL = [7, 6, 15, 14, 0, 0, 0, 0];
  function color(m, o, fmt, out, k) {
    let r, g, b, a = 255;
    switch (fmt) {
      case 0: { const v = (m[o] << 8) | m[o + 1]; r = c5(v >> 11); g = c6((v >> 5) & 63); b = c5(v & 31); break; }
      case 1: case 2: r = m[o]; g = m[o + 1]; b = m[o + 2]; break;
      case 3: { const v = (m[o] << 8) | m[o + 1]; r = c4(v >> 12); g = c4((v >> 8) & 15); b = c4((v >> 4) & 15); a = c4(v & 15); break; }
      case 4: { const v = (m[o] << 16) | (m[o + 1] << 8) | m[o + 2]; r = c6(v >> 18); g = c6((v >> 12) & 63); b = c6((v >> 6) & 63); a = c6(v & 63); break; }
      default: r = m[o]; g = m[o + 1]; b = m[o + 2]; a = m[o + 3];
    }
    out[k] = r; out[k + 1] = g; out[k + 2] = b; out[k + 3] = a;
  }

  // Devuelve [memoria, desplazamiento] del dato del elemento (directo en el flujo o indexado en un arreglo de la RAM)
  let fm = null, fo = 0;
  function tomar(e, arreglo, s, so) {
    if (e.modo === 1) { fm = s; fo = so; return so + e.directo; }
    const idx = e.modo === 2 ? s[so] : (s[so] << 8) | s[so + 1];
    const dir = (cp.base[arreglo] & 0x1fffffff) + idx * cp.paso[arreglo];
    fm = ram.u8; fo = ram.indice(dir);
    return so + (e.modo === 2 ? 1 : 2);
  }

  // Vértice crudo decodificado (reutilizado)
  const V = { pos: new Float32Array(3), nrm: new Float32Array(9), col: new Uint8Array(8), tieneCol: [false, false],
    tex: new Float32Array(16), pm: 0, tm: new Uint8Array(8) };
  function leerVertice(F, s, so) {
    V.pm = F.pnIdx ? s[so++] & 63 : K.pmDef;
    if (F.texIdx) for (let i = 0; i < 8; i++) V.tm[i] = (F.texIdx & (1 << i)) ? s[so++] & 63 : K.tmDef[i];
    else V.tm.set(K.tmDef);
    V.pos[2] = 0;
    if (F.pos.modo) {
      so = tomar(F.pos, 0, s, so); const t = TAM_COMP[F.pos.fmt];
      for (let i = 0; i < F.pos.comps; i++) V.pos[i] = num(fm, fo + i * t, F.pos.fmt, F.pos.frac);
    }
    if (F.nrm.modo) {
      const n = F.nrm, t = TAM_COMP[n.fmt], fr = FRAC_NORMAL[n.fmt];
      if (n.ind3) {
        for (let k = 0; k < 3; k++) { so = tomar({ modo: n.modo, directo: 0 }, 1, s, so); for (let i = 0; i < 3; i++) V.nrm[k * 3 + i] = num(fm, fo + (k * 3 + i) * t, n.fmt, fr); }
      } else {
        so = tomar(n, 1, s, so);
        for (let i = 0; i < n.comps; i++) V.nrm[i] = num(fm, fo + i * t, n.fmt, fr);
      }
    } else { V.nrm[0] = 0; V.nrm[1] = 0; V.nrm[2] = 1; }
    for (let k = 0; k < 2; k++) {
      V.tieneCol[k] = !!F.col[k].modo;
      if (F.col[k].modo) { so = tomar(F.col[k], 2 + k, s, so); color(fm, fo, F.col[k].fmt, V.col, k * 4); }
    }
    for (let k = 0; k < 8; k++) {
      const e = F.tex[k];
      V.tex[k * 2] = 0; V.tex[k * 2 + 1] = 0;
      if (!e.modo) continue;
      so = tomar(e, 4 + k, s, so); const t = TAM_COMP[e.fmt];
      for (let i = 0; i < e.comps; i++) V.tex[k * 2 + i] = num(fm, fo + i * t, e.fmt, e.frac);
    }
    return so;
  }

  // ---- transformación, luces y texgen (Dolphin VertexShaderGen) ------------------------------------------------
  const ojo = new Float32Array(3), nOjo = new Float32Array(3), colIn = new Uint8Array(8), colOut = new Uint8Array(8);
  const ent = new Float32Array(4), tc = new Float32Array(3);
  // Lo que no cambia entre los vértices de una primitiva se calcula una vez (prep), no por vértice
  const K = { orto: 0, p0: 0, p1: 0, p2: 0, p3: 0, p4: 0, p5: 0, sx: 0, ox: 0, sy: 0, oy: 0, sz: 0, oz: 0, nc: 0, ntg: 0, dual: 0,
    luz: false, normal: false, tg: Array.from({ length: 8 }, () => ({ tipo: 0, fuente: 0, stq: 0, abc1: 0, src: 0, post: 0 })),
    tmDef: new Uint8Array(8), pmDef: 0 };
  function prep() {
    const P = 0x1020;
    K.orto = xfMem[0x1026]; K.p0 = xfF[P]; K.p1 = xfF[P + 1]; K.p2 = xfF[P + 2]; K.p3 = xfF[P + 3]; K.p4 = xfF[P + 4]; K.p5 = xfF[P + 5];
    // ventana: EFB 640×528; el origen es el desplazamiento de la tijera (BP 0x59, ×2), como en Dolphin
    const so = bp[0x59], xoff = ((so << 22) >> 22) * 2, yoff = ((so << 12) >> 22) * 2;
    K.sx = 2 * xfF[0x101a] / EFB_ANCHO; K.ox = 2 * (xfF[0x101d] - xoff) / EFB_ANCHO - 1;
    K.sy = -2 * xfF[0x101b] / EFB_ALTO; K.oy = 1 - 2 * (xfF[0x101e] - yoff) / EFB_ALTO;
    K.sz = xfF[0x101c] / RANGO_Z; K.oz = xfF[0x101f] / RANGO_Z;
    K.nc = xfMem[0x1009] & 3; K.ntg = Math.min(xfMem[0x103f] & 15, 8); K.dual = xfMem[0x1012] & 1;
    K.luz = !!((xfMem[0x100e] | xfMem[0x100f] | xfMem[0x1010] | xfMem[0x1011]) & 2);
    K.normal = K.luz;
    for (let i = 0; i < K.ntg; i++) {
      const info = xfMem[0x1040 + i], t = K.tg[i];
      t.tipo = (info >> 4) & 7; t.fuente = (info >> 7) & 31; t.stq = (info >> 1) & 1; t.abc1 = (info >> 2) & 1; t.src = (info >> 15) & 7;
      t.post = xfMem[0x1050 + i];
      if (t.tipo === 0 && t.fuente >= 1 && t.fuente <= 4) K.normal = true;
    }
    const ma = xfMem[0x1018], mb = xfMem[0x1019];
    K.pmDef = ma & 63;
    for (let i = 0; i < 8; i++) K.tmDef[i] = i < 4 ? (ma >> (6 + 6 * i)) & 63 : (mb >> (6 * (i - 4))) & 63;
  }
  function procesar(out, o) {
    const pb = V.pm * 4, x = V.pos[0], y = V.pos[1], z = V.pos[2];
    const e0 = xfF[pb] * x + xfF[pb + 1] * y + xfF[pb + 2] * z + xfF[pb + 3];
    const e1 = xfF[pb + 4] * x + xfF[pb + 5] * y + xfF[pb + 6] * z + xfF[pb + 7];
    const e2 = xfF[pb + 8] * x + xfF[pb + 9] * y + xfF[pb + 10] * z + xfF[pb + 11];
    const nx = V.nrm[0], ny = V.nrm[1], nz = V.nrm[2];
    if (K.normal) {
      const nb = 0x400 + (V.pm & 31) * 3;
      for (let r = 0; r < 3; r++) { const b = nb + r * 3; nOjo[r] = xfF[b] * nx + xfF[b + 1] * ny + xfF[b + 2] * nz; }
      const l = Math.hypot(nOjo[0], nOjo[1], nOjo[2]); if (l > 0) { nOjo[0] /= l; nOjo[1] /= l; nOjo[2] /= l; }
    }
    let X, Y, Z, W;
    if (K.orto) { X = K.p0 * e0 + K.p1; Y = K.p2 * e1 + K.p3; Z = K.p4 * e2 + K.p5; W = 1; }
    else { X = K.p0 * e0 + K.p1 * e2; Y = K.p2 * e1 + K.p3 * e2; Z = K.p4 * e2 + K.p5; W = -e2; }
    out[o] = X * K.sx + W * K.ox;
    out[o + 1] = Y * K.sy + W * K.oy;
    out[o + 2] = Z * K.sz + W * K.oz;
    out[o + 3] = W;
    // colores de vértice: canal 0 = color0 (o color1 si falta), canal 1 = color1 solo si están ambos
    const c0 = V.tieneCol[0], c1 = V.tieneCol[1];
    const s0 = c0 ? 0 : c1 ? 1 : -1, s1 = c0 && c1 ? 1 : -1;
    for (let i = 0; i < 4; i++) { colIn[i] = s0 < 0 ? 255 : V.col[s0 * 4 + i]; colIn[4 + i] = s1 < 0 ? 255 : V.col[4 + i]; }
    if (K.luz) { ojo[0] = e0; ojo[1] = e1; ojo[2] = e2; calcularLuces(xfMem, xfF, ojo, nOjo, colIn, colOut); }
    else for (let k = 0; k < 2; k++) {                       // sin luz: material de registro o de vértice
      const mc = xfMem[0x100c + k], cc = xfMem[0x100e + k] & 1, ac = xfMem[0x1010 + k] & 1;
      colOut[k * 4] = cc ? colIn[k * 4] : mc >>> 24; colOut[k * 4 + 1] = cc ? colIn[k * 4 + 1] : (mc >>> 16) & 255;
      colOut[k * 4 + 2] = cc ? colIn[k * 4 + 2] : (mc >>> 8) & 255; colOut[k * 4 + 3] = ac ? colIn[k * 4 + 3] : mc & 255;
    }
    const nc = K.nc;
    for (let i = 0; i < 8; i++) out[o + 4 + i] = (i < 4 ? nc >= 1 : nc >= 2) ? colOut[i] / 255 : 0;
    // texgen
    const ntg = K.ntg, dual = K.dual;
    for (let i = 0; i < 8; i++) {
      const t = o + 12 + i * 3;
      if (i >= ntg) { out[t] = 0; out[t + 1] = 0; out[t + 2] = 1; continue; }
      const G = K.tg[i], tipo = G.tipo, fuente = G.fuente, stq = G.stq;
      if (tipo === 2 || tipo === 3) { const c = (tipo - 2) * 4; out[t] = colOut[c] / 255; out[t + 1] = colOut[c + 1] / 255; out[t + 2] = 1; continue; }
      if (tipo === 1) { // mapa de relieve (emboss): se aproxima con la coordenada de origen (pendiente: binormales)
        const src = G.src; out[t] = out[o + 12 + src * 3]; out[t + 1] = out[o + 12 + src * 3 + 1]; out[t + 2] = 1; continue;
      }
      if (fuente === 0) { ent[0] = x; ent[1] = y; ent[2] = z; }
      else if (fuente === 1) { ent[0] = nx; ent[1] = ny; ent[2] = nz; }
      else if (fuente === 3 || fuente === 4) { const b = (fuente - 2) * 3; ent[0] = V.nrm[b]; ent[1] = V.nrm[b + 1]; ent[2] = V.nrm[b + 2]; }
      else if (fuente >= 5 && fuente < 13) { ent[0] = V.tex[(fuente - 5) * 2]; ent[1] = V.tex[(fuente - 5) * 2 + 1]; ent[2] = 1; }
      else { ent[0] = 0; ent[1] = 0; ent[2] = 1; }
      if (!G.abc1) ent[2] = 1;
      const mb = V.tm[i] * 4;
      tc[0] = xfF[mb] * ent[0] + xfF[mb + 1] * ent[1] + xfF[mb + 2] * ent[2] + xfF[mb + 3];
      tc[1] = xfF[mb + 4] * ent[0] + xfF[mb + 5] * ent[1] + xfF[mb + 6] * ent[2] + xfF[mb + 7];
      tc[2] = stq ? xfF[mb + 8] * ent[0] + xfF[mb + 9] * ent[1] + xfF[mb + 10] * ent[2] + xfF[mb + 11] : 1;
      if (dual) {
        const post = G.post, pi = post & 63;
        if (post & 0x100) { const n = Math.hypot(tc[0], tc[1], tc[2]); if (n > 0) { tc[0] /= n; tc[1] /= n; tc[2] /= n; } }
        const a0 = tc[0], a1 = tc[1], a2 = tc[2];
        for (let r = 0; r < 3; r++) { const b = 0x500 + ((pi + r) & 63) * 4; tc[r] = xfF[b] * a0 + xfF[b + 1] * a1 + xfF[b + 2] * a2 + xfF[b + 3]; }
      }
      if (tc[2] === 0) { tc[0] = Math.min(1, Math.max(-1, tc[0] / 2)); tc[1] = Math.min(1, Math.max(-1, tc[1] / 2)); }
      out[t] = tc[0]; out[t + 1] = tc[1]; out[t + 2] = stq || dual ? tc[2] : 1;
    }
  }

  // ---- primitivas --------------------------------------------------------------------------------------------
  const V_ = FLOTANTES_VERTICE;
  const copiar = (d, o) => { for (let i = 0; i < V_; i++) buf[d + i] = buf[o + i]; };
  function primitiva(cmd, s, so, n) {
    const F = formato(cmd & 7), tipo = (cmd >> 3) & 7, cull = (bp[0] >> 14) & 3;
    let nIdx, extra = 0;
    if (tipo <= 1) nIdx = (n >> 2) * 6; else if (tipo === 2) nIdx = ((n / 3) | 0) * 3;
    else if (tipo <= 4) nIdx = Math.max(0, n - 2) * 3;
    else { const q = tipo === 5 ? n >> 1 : tipo === 6 ? Math.max(0, n - 1) : n; extra = q * 4; nIdx = q * 6; }
    asegurar(n + extra, nIdx);
    const b0 = nV;
    prep();
    for (let i = 0; i < n; i++) { so = leerVertice(F, s, so); procesar(buf, (b0 + i) * V_); }
    nV += n;
    est.dibujos++; est.vertices += n;
    if (tipo >= 5) { lineasYPuntos(tipo, n, b0); return so; }
    if (cull === 3) { nV = b0; return so; }
    const tri = (a, b, c) => { idx[nI++] = b0 + a; idx[nI++] = b0 + b; idx[nI++] = b0 + c; };
    if (tipo <= 1) for (let i = 0; i + 3 < n; i += 4) { tri(i, i + 1, i + 2); tri(i, i + 2, i + 3); }
    else if (tipo === 2) for (let i = 0; i + 2 < n; i += 3) tri(i, i + 1, i + 2);
    else if (tipo === 3) for (let i = 0; i + 2 < n; i++) (i & 1) ? tri(i + 1, i, i + 2) : tri(i, i + 1, i + 2);
    else for (let i = 1; i + 1 < n; i++) tri(0, i, i + 1);
    est.triangulos += nIdx / 3;
    return so;
  }

  // Líneas y puntos: GX los dibuja como cuadriláteros de ancho BP 0x22 (1/6 de píxel); las líneas se ensanchan en x o en
  // y según su pendiente, no en perpendicular (Dolphin, GenerateLineOffset). Sin cull. Desplazamiento de UV: pendiente.
  // Cada cuadrilátero agrega 4 vértices (copias desplazadas) al final del lote.
  function cuad(va, vb, ax, ay, bx, by) {                   // esquinas: va−a, va+a, vb+b, vb−b (desplazamiento × w)
    const q = nV;
    [[va, -1, ax, ay], [va, 1, ax, ay], [vb, 1, bx, by], [vb, -1, bx, by]].forEach(([v, sg, ox, oy], k) => {
      const d = (q + k) * V_, o = v * V_, w = buf[o + 3];
      copiar(d, o); buf[d] += sg * ox * w; buf[d + 1] += sg * oy * w;
    });
    nV += 4;
    idx[nI++] = q; idx[nI++] = q + 1; idx[nI++] = q + 2; idx[nI++] = q; idx[nI++] = q + 2; idx[nI++] = q + 3;
    est.triangulos += 2;
  }
  function lineasYPuntos(tipo, n, b0) {
    const lp = bp[0x22];
    if (tipo === 7) {                                         // puntos: cuadrado de lado pointsize/6 px
      const h = ((lp >> 8) & 0xff) / 6 / 2, hx = h * 2 / EFB_ANCHO, hy = h * 2 / EFB_ALTO;
      for (let i = 0; i < n; i++) cuad(b0 + i, b0 + i, hx, hy, -hx, hy);
      return;
    }
    const ancho = (lp & 0xff) / 6;
    const seg = (a, b) => {
      const oa = (b0 + a) * V_, ob = (b0 + b) * V_;
      const ax = buf[oa] / buf[oa + 3], ay = buf[oa + 1] / buf[oa + 3], bx = buf[ob] / buf[ob + 3], by = buf[ob + 1] / buf[ob + 3];
      const alto = EFB_ALTO * Math.abs(ay - by) > EFB_ANCHO * Math.abs(ax - bx);
      const ox = alto ? ancho / EFB_ANCHO : 0, oy = alto ? 0 : ancho / EFB_ALTO;
      cuad(b0 + a, b0 + b, ox, oy, ox, oy);
    };
    if (tipo === 5) for (let i = 0; i + 1 < n; i += 2) seg(i, i + 1);
    else for (let i = 0; i + 1 < n; i++) seg(i, i + 1);
  }

  // ---- intérprete de comandos ----------------------------------------------------------------------------------
  const be32 = (m, o) => ((m[o] << 24) | (m[o + 1] << 16) | (m[o + 2] << 8) | m[o + 3]) >>> 0;
  // Devuelve cuántos bytes consumió (0 si el comando está incompleto)
  function uno(m, o, fin, enLista) {
    const c = m[o];
    est.comandos++;
    if (c === 0x00 || c === 0x44 || c === 0x48) return 1;
    if (c === 0x08) { if (fin - o < 6) return 0; cargarCp(m[o + 1], be32(m, o + 2)); return 6; }
    if (c === 0x10) {
      if (fin - o < 5) return 0;
      const h = be32(m, o + 1), n = (h >>> 16) + 1, dir = h & 0xffff;
      if (fin - o < 5 + 4 * n) return 0;
      for (let i = 0; i < n; i++) escribirXf(dir + i, be32(m, o + 5 + 4 * i));
      return 5 + 4 * n;
    }
    if ((c & 0xe7) === 0x20) {                                 // carga indexada de XF (arreglos 12–15)
      if (fin - o < 5) return 0;
      const w = be32(m, o + 1), arr = 12 + ((c >> 3) & 3), idx = w >>> 16, n = ((w >> 12) & 15) + 1, dir = w & 0xfff;
      const src = (cp.base[arr] & 0x1fffffff) + idx * cp.paso[arr];
      for (let i = 0; i < n; i++) escribirXf(dir + i, ram.u32(src + 4 * i));
      return 5;
    }
    if (c === 0x40) {
      if (fin - o < 9) return 0;
      const dir = be32(m, o + 1) & 0x1fffffff, len = be32(m, o + 5);
      est.listas++;
      if (!enLista) { const i = ram.indice(dir); ejecutarEn(ram.u8, i, i + len, true); }
      return 9;
    }
    if (c === 0x61) { if (fin - o < 5) return 0; cargarBp(be32(m, o + 1)); return 5; }
    if (c & 0x80) {
      if (fin - o < 3) return 0;
      const n = (m[o + 1] << 8) | m[o + 2], F = formato(c & 7), total = 3 + n * F.tam;
      if (fin - o < total) return 0;
      primitiva(c, m, o + 3, n);
      return total;
    }
    est.desconocidos++;
    return 1;
  }
  function ejecutarEn(m, o, fin, enLista = false) {
    while (o < fin) { const k = uno(m, o, fin, enLista); if (!k) break; o += k; }
    return o;
  }

  // Entrada en vivo (VM): trozos arbitrarios del FIFO; lo que quede de un comando incompleto espera al siguiente trozo
  let pend = new Uint8Array(4096), nPend = 0;
  function alimentar(bytes) {
    if (nPend === 0) {
      const o = ejecutarEn(bytes, 0, bytes.length);
      if (o < bytes.length) { if (pend.length < bytes.length - o) pend = new Uint8Array((bytes.length - o) * 2); pend.set(bytes.subarray(o)); nPend = bytes.length - o; }
      return;
    }
    if (pend.length < nPend + bytes.length) { const n = new Uint8Array((nPend + bytes.length) * 2); n.set(pend.subarray(0, nPend)); pend = n; }
    pend.set(bytes, nPend); nPend += bytes.length;
    const o = ejecutarEn(pend, 0, nPend);
    pend.copyWithin(0, o, nPend); nPend -= o;
  }

  return {
    bp, konst, konstCrudo, cp, xfMem, est,
    ejecutar: (bytes, ini = 0, fin = bytes.length) => ejecutarEn(bytes, ini, fin),
    alimentar,
    // Estado inicial de una grabación de Dolphin (dff.js): registros crudos
    cargarEstado({ bpMem, cpMem, xfMem: xm, xfRegs }) {
      for (let i = 0; i < 256; i++) {
        if ([0x45, 0x52, 0x65, 0x67, 0x47, 0x48, 0x63].includes(i)) { bp[i] = bpMem[i]; continue; }
        cargarBp(((i << 24) | (bpMem[i] & 0xffffff)) >>> 0);
      }
      cargarCp(0x50, cpMem[0x50]); cargarCp(0x60, cpMem[0x60]);
      for (let i = 0; i < 8; i++) { cargarCp(0x70 + i, cpMem[0x70 + i]); cargarCp(0x80 + i, cpMem[0x80 + i]); cargarCp(0x90 + i, cpMem[0x90 + i]); }
      for (let i = 0; i < 16; i++) { cargarCp(0xa0 + i, cpMem[0xa0 + i]); cargarCp(0xb0 + i, cpMem[0xb0 + i]); }
      xfMem.set(xm.subarray(0, 0x1000));
      xfMem.set(xfRegs.subarray(0, 0x58), 0x1000);
      bpSucio = true;
    },
    terminarCuadro() { cerrarLote(); },
  };
}
