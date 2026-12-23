// SPDX-License-Identifier: GPL-3.0-or-later
// Banco de Isla para un navegador de verdad (Safari en un Mac con chip Apple ≈ iPhone): sirve la app (web/app/isla), el build y el disco
// sin caché (no-store: nada del disco queda en el equipo que mide) y una página que corre el juego con el MISMO bucle que shell/play.js
// (rAF, paso fijo de 60, un cuadro en vuelo). Cada segundo la página manda: FPS del juego, ms del juego en el trabajador (wp_cuadro),
// ms de ida y vuelta (lo que muestra ?fps=1), el peor cuadro y el modo de dibujo. Escribe una línea JSON por segundo en la salida.
//   ISLA_RECOMP=~/wsr-assets-isla/recomp-isla ISLA_DISCO=~/wsr-assets-isla/disco-isla ISLA_SESION=<.wpin> \
//     node pipeline/isla/recomp/rend/banco-safari.mjs [puerto=18431]
//   página: http://127.0.0.1:<puerto>/?s=120&ancho=932&alto=430[&res=1][&dibujo=pagina][&sesion=0]
// En el Neo (candado neo-iphone): ssh -R <puerto>:127.0.0.1:<puerto> … y `open -a Safari <url>`; el servidor termina con la página.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const casa = (p) => p.replace(/^~(?=\/)/, os.homedir());
const APP = process.env.ISLA_APP ? casa(process.env.ISLA_APP) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../web/app/isla');
const RECOMP = casa(process.env.ISLA_RECOMP ?? '~/wsr-assets-isla/recomp-isla');
const DISCO = casa(process.env.ISLA_DISCO ?? '~/wsr-assets-isla/disco-isla');
const SESION = process.env.ISLA_SESION && casa(process.env.ISLA_SESION);
const puerto = +(process.argv[2] ?? 18431);
const tipos = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.html': 'text/html' };

const PAGINA = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width">
<body style="margin:0;background:#000;color:#fff;font:12px monospace"><canvas id=c style="display:block"></canvas><pre id=o></pre>
<script type=module>
const q = new URLSearchParams(location.search), o = document.getElementById('o');
const enviar = (d) => fetch('/r', { method: 'POST', body: JSON.stringify(d) }).catch(() => {});
const canvas = document.getElementById('c'), w = +q.get('ancho') || 932, h = +q.get('alto') || 430;
Object.assign(canvas.style, { width: w + 'px', height: h + 'px' });
try {
  const { crearIsla } = await import('/app/isla/recomp/isla.js');
  const t0 = performance.now();
  const env = Object.fromEntries((q.get('env') ?? '').split(',').filter(Boolean).map((kv) => kv.split('=')));   // ?env=WP_X=1,WP_Y=0
  const isla = await crearIsla({ canvas, env, sesion: q.get('sesion') === '0' ? null : '/sesion.wpin', dibujo: q.get('dibujo') ?? 'auto',
    alEvento: (e) => enviar({ evento: e }) });
  const k = +q.get('res') || Math.min(devicePixelRatio || 1, 2, 1280 / w);
  await isla.tamano(Math.round(w * k), Math.round(h * k));
  enviar({ arranque: Math.round(performance.now() - t0), dibujo: isla.dibujo, dpr: devicePixelRatio, bufer: [Math.round(w * k), Math.round(h * k)], ua: navigator.userAgent });
  const CUADRO = 1000 / 60, fin = performance.now() + 1000 * (+q.get('s') || 120);
  let acum = 0, antes = performance.now(), ocupado = false, cuadro = 0, ventana = performance.now(), rafs = 0;
  let rt = [], juego = [];
  const pct = (a, p) => a.length ? +a[Math.min(a.length - 1, Math.floor(p * a.length))].toFixed(2) : null;
  const tick = async (t) => {
    if (t > fin) { if (q.get('modo') !== 'continuo') enviar({ fin: true, cuadro }); o.textContent = 'fin'; return; }
    if (q.get('modo') !== 'continuo') requestAnimationFrame(tick);
    rafs++;
    acum = Math.min(acum + (t - antes), 250); antes = t;
    if (ocupado) return;
    ocupado = true;
    while (acum >= CUADRO || cuadro < (+q.get('saltar') || 0)) {   // el salto va seguido, sin esperar al rAF
      acum = Math.max(0, acum - CUADRO);
      const a = performance.now();
      const cap = cuadro >= (+q.get('saltar') || 0) && +q.get('capturas') > 0 && (cuadro + 1) % +q.get('capturas') === 0;
      const salto = cuadro < (+q.get('saltar') || 0);   // ?saltar=N: los primeros N cuadros sin dibujar (llegar rápido a una escena)
      const r = await isla.cuadro(q.get('dibujar') === '0' || salto ? { dibujar: false } : { dibujar: true, captura: cap });
      cuadro++;
      if (cap) { let f = 2166136261; for (const x of new Uint8Array(r.png.rgba)) f = Math.imul(f ^ x, 16777619); enviar({ captura: cuadro, firma: (f >>> 0).toString(16) }); continue; }
      rt.push(performance.now() - a); juego.push(r.ms);
    }
    ocupado = false;
    const ahora = performance.now();
    if (ahora - ventana >= 1000) {
      rt.sort((x, y) => x - y); juego.sort((x, y) => x - y);
      const d = { s: Math.round((ahora - t0) / 1000), cuadro, fps: Math.round(rt.length * 1000 / (ahora - ventana)), rafHz: Math.round(rafs * 1000 / (ahora - ventana)),
        ida: [pct(rt, 0.5), pct(rt, 0.95), pct(rt, 1)], juego: [pct(juego, 0.5), pct(juego, 0.95), pct(juego, 1)] };
      enviar(d); o.textContent = JSON.stringify(d);
      rt = []; juego = []; rafs = 0; ventana = ahora;
    }
  };
  // ?modo=continuo: cuadros seguidos sin rAF (como el e2e): sirve con la pantalla bloqueada, donde el navegador no da rAF
  if (q.get('modo') === 'continuo') {
    acum = 0;
    for (let ahora = performance.now(); ahora < fin; ahora = performance.now()) { acum = CUADRO; antes = ahora; ocupado = false; await tick(ahora); }
    enviar({ fin: true, cuadro }); o.textContent = 'fin';
  } else requestAnimationFrame(tick);
} catch (e) { enviar({ error: String(e?.stack ?? e) }); o.textContent = 'fin'; }
</script>`;

// ?gl=1: cuenta y cronometra cada método de WebGL2 en el trabajador; manda los 15 más caros cada segundo
let contarGl = false, arreglos = [];
const CONTAR_GL = `const P = WebGL2RenderingContext.prototype, st = new Map();
for (const k of Object.getOwnPropertyNames(P)) {
  const d = Object.getOwnPropertyDescriptor(P, k);
  if (typeof d.value !== 'function' || k === 'constructor') continue;
  const f = d.value;
  P[k] = function (...a) { const t = performance.now(); const r = f.apply(this, a); const s = st.get(k) ?? st.set(k, [0, 0]).get(k); s[0]++; s[1] += performance.now() - t; return r; };
}
// ?arreglo=…: pruebas A/B del costo de WebKit (proceso de GPU), sin recompilar el engine
//   fbs: checkFramebufferStatus sin ida y vuelta (el engine solo lo usa para comprobar)  ubo: bufferData de un UBO del mismo tamaño → bufferSubData
const tam = new WeakMap(), atado = {};
const { bindBuffer, bufferData, bufferSubData } = P;
if (ARREGLOS.includes('fbs')) P.checkFramebufferStatus = function () { return this.FRAMEBUFFER_COMPLETE; };
if (ARREGLOS.includes('ubo')) {
  P.bindBuffer = function (t, b) { atado[t] = b; return bindBuffer.call(this, t, b); };
  P.bufferData = function (t, d, u, off, len) {
    const b = atado[t], n = typeof d === 'number' ? d : len ?? d.byteLength;
    if (t === this.UNIFORM_BUFFER && b && typeof d !== 'number' && tam.get(b) === n) return bufferSubData.call(this, t, 0, d, off ?? 0, len ?? 0);
    if (b) tam.set(b, n);
    return bufferData.apply(this, arguments);
  };
}
//   dedup: no reenviar al proceso de GPU las llamadas que no cambian el estado (texturas y samplers por unidad, programa, VAO,
//   búferes genéricos, enable/disable, scissor, viewport, mezcla, profundidad, colorMask, framebuffer)
if (ARREGLOS.includes('dedup')) {
  let unidad = -1, omitidas = 0;
  const tex = new Map(), samp = new Map(), cap = new Map(), unico = new Map(), buf = new Map();
  const igual = (k, args) => { const v = unico.get(k); if (v && v.length === args.length && v.every((x, i) => x === args[i])) return true; unico.set(k, [...args]); return false; };
  const orig = {};
  for (const k of ['activeTexture', 'bindTexture', 'bindSampler', 'enable', 'disable', 'useProgram', 'bindVertexArray', 'bindBuffer', 'bindBufferBase',
    'bindBufferRange', 'bindFramebuffer', 'deleteTexture', 'deleteSampler', 'deleteBuffer', 'deleteProgram', 'deleteVertexArray', 'deleteFramebuffer']) orig[k] = P[k];
  const simple = ['scissor', 'viewport', 'cullFace', 'depthFunc', 'depthMask', 'colorMask', 'blendFunc', 'blendFuncSeparate', 'blendEquation',
    'blendEquationSeparate', 'blendColor', 'frontFace', 'clearColor', 'clearDepth'];
  for (const k of simple) { const f = P[k]; P[k] = function (...a) { if (igual(k, a)) { omitidas++; return; } return f.apply(this, a); }; }
  P.activeTexture = function (u) { if (u === unidad) { omitidas++; return; } unidad = u; return orig.activeTexture.call(this, u); };
  P.bindTexture = function (t, x) { const k = unidad + ':' + t; if (tex.has(k) && tex.get(k) === x) { omitidas++; return; } tex.set(k, x); return orig.bindTexture.call(this, t, x); };
  P.bindSampler = function (u, x) { if (samp.has(u) && samp.get(u) === x) { omitidas++; return; } samp.set(u, x); return orig.bindSampler.call(this, u, x); };
  P.enable = function (c) { if (cap.get(c) === true) { omitidas++; return; } cap.set(c, true); return orig.enable.call(this, c); };
  P.disable = function (c) { if (cap.get(c) === false) { omitidas++; return; } cap.set(c, false); return orig.disable.call(this, c); };
  P.useProgram = function (x) { if (unico.has('prog') && unico.get('prog') === x) { omitidas++; return; } unico.set('prog', x); return orig.useProgram.call(this, x); };
  // el ELEMENT_ARRAY_BUFFER es estado del VAO: al cambiar de VAO se olvida
  P.bindVertexArray = function (x) { if (unico.has('vao') && unico.get('vao') === x) { omitidas++; return; } unico.set('vao', x); buf.delete(this.ELEMENT_ARRAY_BUFFER); return orig.bindVertexArray.call(this, x); };
  P.bindBuffer = function (t, x) { if (buf.has(t) && buf.get(t) === x) { omitidas++; return; } buf.set(t, x); return orig.bindBuffer.call(this, t, x); };
  P.bindBufferBase = function (t, i, x) { buf.set(t, x); return orig.bindBufferBase.call(this, t, i, x); };
  P.bindBufferRange = function (t, i, x, o, n) { buf.set(t, x); return orig.bindBufferRange.call(this, t, i, x, o, n); };
  P.bindFramebuffer = function (t, x) {
    const fb = this.FRAMEBUFFER, d = this.DRAW_FRAMEBUFFER, r = this.READ_FRAMEBUFFER;
    if (t === fb ? unico.get(d) === x && unico.get(r) === x && unico.has(d) && unico.has(r) : unico.has(t) && unico.get(t) === x) { omitidas++; return; }
    if (t === fb) { unico.set(d, x); unico.set(r, x); } else unico.set(t, x);
    return orig.bindFramebuffer.call(this, t, x);
  };
  const olvidar = (m, x) => { for (const [k, v] of m) if (v === x) m.delete(k); };
  P.deleteTexture = function (x) { olvidar(tex, x); return orig.deleteTexture.call(this, x); };
  P.deleteSampler = function (x) { olvidar(samp, x); return orig.deleteSampler.call(this, x); };
  P.deleteBuffer = function (x) { olvidar(buf, x); return orig.deleteBuffer.call(this, x); };
  P.deleteProgram = function (x) { olvidar(unico, x); return orig.deleteProgram.call(this, x); };
  P.deleteVertexArray = function (x) { olvidar(unico, x); return orig.deleteVertexArray.call(this, x); };
  P.deleteFramebuffer = function (x) { olvidar(unico, x); return orig.deleteFramebuffer.call(this, x); };
  setInterval(() => { st.set('(omitidas)', [omitidas, 0]); omitidas = 0; }, 999);
}
//   frag: (diagnóstico, imagen falsa) cada shader de fragmentos se cambia por uno de color fijo: ¿el costo es el TEV en la GPU?
if (ARREGLOS.includes('frag')) {
  const tipo = new WeakMap(), { createShader, shaderSource } = P;
  P.createShader = function (t) { const x = createShader.call(this, t); tipo.set(x, t); return x; };
  P.shaderSource = function (x, src) {
    if (tipo.get(x) === this.FRAGMENT_SHADER) src = '#version 300 es\\nprecision mediump float;\\nout vec4 c;\\nvoid main() { c = vec4(1.0, 0.0, 1.0, 1.0); }';
    return shaderSource.call(this, x, src);
  };
}
//   volcar: manda una vez cada shader de fragmentos tal como lo recibe WebGL
//   vtx: cambia el shader de vértices del T&L en la GPU (el que lee la paleta) por /tevraw.glsl (ISLA_TEVRAW)
//   tev: cambia el shader del TEV (el que declara stage[16]) por /tev.glsl (ISLA_TEV): optimizarlo sin recompilar
if (ARREGLOS.includes('volcar') || ARREGLOS.includes('tev') || ARREGLOS.includes('vtx')) {
  const tipo = new WeakMap(), vistos = new Set(), { createShader, shaderSource } = P;
  let tev = null;
  P.createShader = function (t) { const x = createShader.call(this, t); tipo.set(x, t); return x; };
  P.shaderSource = function (x, src) {
    if (tipo.get(x) === this.VERTEX_SHADER && src.includes('sampler2D paleta')) {
      if (ARREGLOS.includes('volcar') && !vistos.has(src)) { vistos.add(src); fetch('/r', { method: 'POST', body: JSON.stringify({ shader: src }) }); }
      if (ARREGLOS.includes('vtx')) { const q = new XMLHttpRequest(); q.open('GET', '/tevraw.glsl', false); q.send(); src = q.responseText; }
    }
    if (tipo.get(x) === this.FRAGMENT_SHADER) {
      if (ARREGLOS.includes('volcar') && !vistos.has(src)) { vistos.add(src); fetch('/r', { method: 'POST', body: JSON.stringify({ shader: src }) }); }
      if (ARREGLOS.includes('tev') && src.includes('uvec4 stage[16]')) {
        if (tev === null) { const q = new XMLHttpRequest(); q.open('GET', '/tev.glsl', false); q.send(); tev = q.responseText; }
        src = tev;
      }
    }
    return shaderSource.call(this, x, src);
  };
}
//   vert: (diagnóstico, imagen falsa) los shaders de vértices del TEV no dibujan nada: ¿el costo es el T&L / los vértices?
if (ARREGLOS.includes('vert')) {
  const tipo = new WeakMap(), { createShader, shaderSource } = P;
  P.createShader = function (t) { const x = createShader.call(this, t); tipo.set(x, t); return x; };
  P.shaderSource = function (x, src) {
    if (tipo.get(x) === this.VERTEX_SHADER && src.includes('out vec3 v_uv[8]'))
      src = '#version 300 es\\nout vec4 v_c0;\\nout vec4 v_c1;\\nout vec3 v_uv[8];\\nvoid main() { v_c0 = vec4(0.0); v_c1 = vec4(0.0); for (int i = 0; i < 8; i++) v_uv[i] = vec3(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }';
    return shaderSource.call(this, x, src);
  };
}
//   orfan: cada dibujo sube solo sus vértices a un almacenamiento nuevo (bufferData) en vez de escribir con bufferSubData dentro del
//   anillo de 7,6 MB que la GPU aún usa (ANGLE/Metal lo copiaría entero); los índices del dibujo se corren en lo mismo. Misma imagen.
if (ARREGLOS.includes('orfan')) {
  const { bindBuffer, bufferData, bufferSubData, vertexAttribPointer, vertexAttribIPointer } = P;
  const paso = new WeakMap(), atado = {};
  let base = 0;
  P.bindBuffer = function (t, b) { atado[t] = b; return bindBuffer.call(this, t, b); };
  P.vertexAttribPointer = function (i, n, ty, no, st, off) { if (atado[this.ARRAY_BUFFER]) paso.set(atado[this.ARRAY_BUFFER], st); return vertexAttribPointer.call(this, i, n, ty, no, st, off); };
  P.vertexAttribIPointer = function (i, n, ty, st, off) { if (atado[this.ARRAY_BUFFER]) paso.set(atado[this.ARRAY_BUFFER], st); return vertexAttribIPointer.call(this, i, n, ty, st, off); };
  P.bufferSubData = function (t, off, src, srcOff, len) {
    const st = t === this.ARRAY_BUFFER && paso.get(atado[t]);
    if (!st || typeof src === 'number' || off % st) return bufferSubData.apply(this, arguments);
    base = off / st;
    return bufferData.call(this, t, src, this.STREAM_DRAW, srcOff ?? 0, len ?? 0);
  };
  P.bufferData = function (t, src, u, srcOff, len) {
    if (t === this.ELEMENT_ARRAY_BUFFER && base && typeof src !== 'number') {
      const n = (len ?? src.byteLength) >> 2, idx = new Uint32Array(n);
      const de = new Uint32Array(src.buffer, src.byteOffset + (srcOff ?? 0), n);
      for (let i = 0; i < n; i++) idx[i] = de[i] - base;
      base = 0;
      return bufferData.call(this, t, idx, u);
    }
    if (t === this.ARRAY_BUFFER && typeof src === 'number' && paso.get(atado[t])) return;   // el anillo se reinicia: ya no se usa
    return bufferData.apply(this, arguments);
  };
}
//   paleta: la paleta de matrices (textura RGBA32F de 1024 de ancho) se sube con texImage2D, almacenamiento nuevo con todas las filas
//   desde la 0, en vez de texSubImage2D del tramo nuevo sobre la textura que la GPU aún usa. Mismos datos en las mismas coordenadas.
if (ARREGLOS.includes('paleta')) {
  const { texSubImage2D, texImage2D } = P;
  P.texSubImage2D = function (t, nivel, x, y, w, h, fmt, ty, src, srcOff) {
    if (ty !== this.FLOAT || x !== 0 || w !== 1024 || typeof srcOff !== 'number') return texSubImage2D.apply(this, arguments);
    return texImage2D.call(this, t, nivel, this.RGBA32F, 1024, y + h, 0, fmt, ty, src, srcOff - y * 1024 * 4);
  };
}
//   nopal: (diagnóstico, imagen falsa) solo la primera subida de cada textura en flotantes (la paleta del T&L en la GPU)
if (ARREGLOS.includes('nopal')) {
  const { texSubImage2D } = P; let ya = 0;
  P.texSubImage2D = function (...a) { if (a[7] === this.FLOAT && ya++ > 0) return; return texSubImage2D.apply(this, a); };
}
// índices dibujados por informe
{ const { drawElements } = P; let n = 0; P.drawElements = function (...a) { n += a[1]; return drawElements.apply(this, a); }; setInterval(() => { st.set('(indices)', [n, 0]); n = 0; }, 998); }
// cuadros por informe: cada respuesta del trabajador es un cuadro (o un mensaje)
let cuadros = 0; const pm = self.postMessage.bind(self); self.postMessage = (...a) => { cuadros++; return pm(...a); };
setInterval(() => {
  st.set('(mensajes)', [cuadros, 0]); cuadros = 0;
  const gl = [...st].sort((a, b) => b[1][1] - a[1][1]).filter(([k], i) => i < 15 || k[0] === '(' || k === 'drawElements').map(([k, [n, ms]]) => [k, n, +ms.toFixed(1)]);
  st.clear(); fetch('/r', { method: 'POST', body: JSON.stringify({ gl }) }).catch(() => {});
}, 1000);`;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  r.setHeader('cache-control', 'no-store');
  if (q.method === 'POST' && u === '/r') {
    let b = '';
    q.on('data', (c) => { b += c; });
    q.on('end', () => { console.log(b); r.end(); if (b.includes('"fin":true') || b.includes('"error"')) setTimeout(() => process.exit(0), 300); });
    return;
  }
  if (u === '/') { r.setHeader('content-type', 'text/html'); { const sp = new URL(q.url, 'http://x').searchParams; contarGl = sp.get('gl') === '1' || sp.has('arreglo'); arreglos = (sp.get('arreglo') ?? '').split(','); } return r.end(PAGINA); }
  if (u === '/tev.glsl') return r.end(fs.readFileSync(casa(process.env.ISLA_TEV ?? path.join(path.dirname(fileURLToPath(import.meta.url)), 'tev.glsl'))));
  if (u === '/tevraw.glsl') return r.end(fs.readFileSync(casa(process.env.ISLA_TEVRAW ?? path.join(path.dirname(fileURLToPath(import.meta.url)), 'tevraw.glsl'))));
  if (u === '/contar-gl.js') { r.setHeader('content-type', 'text/javascript'); return r.end(`const ARREGLOS = ${JSON.stringify(arreglos)};\n` + CONTAR_GL); }
  if (u === '/app/isla/recomp/trabajador.js' && contarGl) {
    r.setHeader('content-type', 'text/javascript');
    return r.end("import '/contar-gl.js';\n" + fs.readFileSync(path.join(APP, 'recomp/trabajador.js'), 'utf8'));
  }
  let f = null;
  if (u.startsWith('/app/isla/')) f = path.join(APP, u.slice('/app/isla/'.length));
  else if (u.startsWith('/assets/isla/recomp/')) f = path.join(RECOMP, u.slice('/assets/isla/recomp/'.length));
  else if (u.startsWith('/assets/isla/disco/')) f = path.join(DISCO, u.slice('/assets/isla/disco/'.length));
  else if (u === '/sesion.wpin' && SESION) f = SESION;
  if (!f || u.includes('..') || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.statusCode = 404; return r.end(); }
  const tam = fs.statSync(f).size;
  r.setHeader('content-type', tipos[path.extname(f)] ?? 'application/octet-stream');
  r.setHeader('accept-ranges', 'bytes');
  const rango = /bytes=(\d+)-(\d+)?/.exec(q.headers.range ?? '');
  if (rango) {
    const a = +rango[1], b = Math.min(rango[2] ? +rango[2] : tam - 1, tam - 1);
    r.statusCode = 206; r.setHeader('content-range', `bytes ${a}-${b}/${tam}`); r.setHeader('content-length', b - a + 1);
    return q.method === 'HEAD' ? r.end() : fs.createReadStream(f, { start: a, end: b }).pipe(r);
  }
  r.setHeader('content-length', tam);
  return q.method === 'HEAD' ? r.end() : fs.createReadStream(f).pipe(r);
});
srv.listen(puerto, '127.0.0.1', () => console.error(`banco en http://127.0.0.1:${puerto}/`));
