// SPDX-License-Identifier: GPL-3.0-or-later
// Isla Aventura (GPL-3.0) · dos arreglos de costo para el WebGL2 del trabajador (docs/isla/RENDIMIENTO.md § Dibujo en la GPU del
// iPhone). Medidos en WebKit sobre la GPU Apple A18: el tablero pasaba de ~13 a ~79 cuadros por segundo; la imagen es la misma.
//  1. Vértices: el renderizador escribe cada lote con bufferSubData dentro de un anillo de 7,6 MB que la GPU todavía está leyendo y
//     ANGLE/Metal copia el búfer entero en cada escritura. Aquí cada lote va solo a un almacenamiento nuevo (bufferData) y los índices
//     del lote, que el renderizador corrió hasta su lugar en el anillo, vuelven a empezar en 0. Mismos vértices, mismos triángulos.
//  2. Estado: no se reenvían al proceso de GPU las llamadas que dejan el estado como estaba (texturas y samplers por unidad, programa,
//     VAO, búferes, enable/disable, scissor, viewport, mezcla, profundidad, colorMask, framebuffer).
// Se instala una vez en el prototipo, antes de que el runtime cree su contexto.
export function acelerarWebGL(P = globalThis.WebGL2RenderingContext?.prototype) {
  if (!P || P.__isla) return;
  P.__isla = true;
  const o = {};
  for (const k of Object.getOwnPropertyNames(P)) {
    const d = Object.getOwnPropertyDescriptor(P, k);
    if (typeof d.value === 'function') o[k] = d.value;
  }
  // estado por contexto (un trabajador tiene uno, pero no cuesta nada separarlo)
  const estados = new WeakMap();
  const de = (gl) => {
    let e = estados.get(gl);
    if (!e) estados.set(gl, e = { atado: new Map(), paso: new WeakMap(), base: 0, unidad: -1, tex: new Map(), samp: new Map(), cap: new Map(), uno: new Map() });
    return e;
  };

  // 1. vértices
  P.vertexAttribPointer = function (i, n, tipo, norm, paso, desde) {
    const b = de(this).atado.get(this.ARRAY_BUFFER);
    if (b) de(this).paso.set(b, paso);
    return o.vertexAttribPointer.call(this, i, n, tipo, norm, paso, desde);
  };
  P.vertexAttribIPointer = function (i, n, tipo, paso, desde) {
    const b = de(this).atado.get(this.ARRAY_BUFFER);
    if (b) de(this).paso.set(b, paso);
    return o.vertexAttribIPointer.call(this, i, n, tipo, paso, desde);
  };
  P.bufferSubData = function (t, pos, datos, desde, largo) {
    const e = de(this), paso = t === this.ARRAY_BUFFER && e.paso.get(e.atado.get(t));
    if (!paso || !ArrayBuffer.isView(datos) || pos % paso) return o.bufferSubData.apply(this, arguments);
    e.base = pos / paso;
    return o.bufferData.call(this, t, datos, this.STREAM_DRAW, desde ?? 0, largo ?? 0);
  };
  P.bufferData = function (t, datos, uso, desde, largo) {
    const e = de(this);
    if (t === this.ELEMENT_ARRAY_BUFFER && e.base && ArrayBuffer.isView(datos)) {
      const n = (largo || datos.length - (desde ?? 0)) * datos.BYTES_PER_ELEMENT >> 2;
      const viejos = new Uint32Array(datos.buffer, datos.byteOffset + (desde ?? 0) * datos.BYTES_PER_ELEMENT, n), nuevos = new Uint32Array(n);
      for (let i = 0; i < n; i++) nuevos[i] = viejos[i] - e.base;
      e.base = 0;
      return o.bufferData.call(this, t, nuevos, uso);
    }
    if (t === this.ARRAY_BUFFER && typeof datos === 'number' && e.paso.get(e.atado.get(t))) return undefined;   // reinicio del anillo: ya no se usa
    return o.bufferData.apply(this, arguments);
  };

  // 2. estado
  const igual = (e, clave, args) => {
    const v = e.uno.get(clave);
    if (v && v.length === args.length && v.every((x, i) => x === args[i])) return true;
    e.uno.set(clave, [...args]);
    return false;
  };
  for (const k of ['scissor', 'viewport', 'cullFace', 'frontFace', 'depthFunc', 'depthMask', 'colorMask', 'blendFuncSeparate', 'blendEquationSeparate',
    'blendColor', 'clearColor', 'clearDepth']) {
    P[k] = function (...a) { return igual(de(this), k, a) ? undefined : o[k].apply(this, a); };
  }
  // las formas cortas cambian el mismo estado que las Separate
  P.blendFunc = function (s, d) { de(this).uno.delete('blendFuncSeparate'); return o.blendFunc.call(this, s, d); };
  P.blendEquation = function (m) { de(this).uno.delete('blendEquationSeparate'); return o.blendEquation.call(this, m); };
  P.activeTexture = function (u) { const e = de(this); if (u === e.unidad) return undefined; e.unidad = u; return o.activeTexture.call(this, u); };
  P.bindTexture = function (t, x) {
    const e = de(this), k = e.unidad + ':' + t;
    if (e.tex.has(k) && e.tex.get(k) === x) return undefined;
    e.tex.set(k, x);
    return o.bindTexture.call(this, t, x);
  };
  P.bindSampler = function (u, x) { const e = de(this); if (e.samp.has(u) && e.samp.get(u) === x) return undefined; e.samp.set(u, x); return o.bindSampler.call(this, u, x); };
  P.enable = function (c) { const e = de(this); if (e.cap.get(c) === true) return undefined; e.cap.set(c, true); return o.enable.call(this, c); };
  P.disable = function (c) { const e = de(this); if (e.cap.get(c) === false) return undefined; e.cap.set(c, false); return o.disable.call(this, c); };
  P.useProgram = function (x) { const e = de(this); if (e.uno.has('prog') && e.uno.get('prog') === x) return undefined; e.uno.set('prog', x); return o.useProgram.call(this, x); };
  // el ELEMENT_ARRAY_BUFFER es estado del VAO: al cambiar de VAO se olvida
  P.bindVertexArray = function (x) {
    const e = de(this);
    if (e.uno.has('vao') && e.uno.get('vao') === x) return undefined;
    e.uno.set('vao', x); e.atado.delete(this.ELEMENT_ARRAY_BUFFER);
    return o.bindVertexArray.call(this, x);
  };
  P.bindBuffer = function (t, x) { const e = de(this); if (e.atado.has(t) && e.atado.get(t) === x) return undefined; e.atado.set(t, x); return o.bindBuffer.call(this, t, x); };
  P.bindBufferBase = function (t, i, x) { de(this).atado.set(t, x); return o.bindBufferBase.call(this, t, i, x); };
  P.bindBufferRange = function (t, i, x, desde, n) { de(this).atado.set(t, x); return o.bindBufferRange.call(this, t, i, x, desde, n); };
  P.bindFramebuffer = function (t, x) {
    const e = de(this), d = this.DRAW_FRAMEBUFFER, r = this.READ_FRAMEBUFFER;
    const ya = t === this.FRAMEBUFFER ? e.uno.has(d) && e.uno.has(r) && e.uno.get(d) === x && e.uno.get(r) === x : e.uno.has(t) && e.uno.get(t) === x;
    if (ya) return undefined;
    if (t === this.FRAMEBUFFER) { e.uno.set(d, x); e.uno.set(r, x); } else e.uno.set(t, x);
    return o.bindFramebuffer.call(this, t, x);
  };
  const olvidar = (m, x) => { for (const [k, v] of m) if (v === x) m.delete(k); };
  P.deleteTexture = function (x) { olvidar(de(this).tex, x); return o.deleteTexture.call(this, x); };
  P.deleteSampler = function (x) { olvidar(de(this).samp, x); return o.deleteSampler.call(this, x); };
  P.deleteBuffer = function (x) { olvidar(de(this).atado, x); return o.deleteBuffer.call(this, x); };
  P.deleteProgram = function (x) { olvidar(de(this).uno, x); return o.deleteProgram.call(this, x); };
  P.deleteVertexArray = function (x) { olvidar(de(this).uno, x); return o.deleteVertexArray.call(this, x); };
  P.deleteFramebuffer = function (x) { olvidar(de(this).uno, x); return o.deleteFramebuffer.call(this, x); };
}
