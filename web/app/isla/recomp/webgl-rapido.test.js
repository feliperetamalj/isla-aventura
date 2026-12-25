// SPDX-License-Identifier: GPL-3.0-or-later
// acelerarWebGL sobre un contexto falso que anota lo que llega «a la GPU»
import test from 'node:test';
import assert from 'node:assert/strict';
import { acelerarWebGL } from './webgl-rapido.js';

function contexto() {
  const llamadas = [];
  class Falso {}
  const P = Falso.prototype;
  Object.assign(P, { ARRAY_BUFFER: 1, ELEMENT_ARRAY_BUFFER: 2, STREAM_DRAW: 3, FRAMEBUFFER: 4, DRAW_FRAMEBUFFER: 5, READ_FRAMEBUFFER: 6 });
  for (const k of ['vertexAttribPointer', 'vertexAttribIPointer', 'bufferSubData', 'bufferData', 'scissor', 'viewport', 'cullFace', 'frontFace', 'depthFunc',
    'depthMask', 'colorMask', 'blendFuncSeparate', 'blendEquationSeparate', 'blendColor', 'clearColor', 'clearDepth', 'blendFunc', 'blendEquation',
    'activeTexture', 'bindTexture', 'bindSampler', 'enable', 'disable', 'useProgram', 'bindVertexArray', 'bindBuffer', 'bindBufferBase', 'bindBufferRange',
    'bindFramebuffer', 'deleteTexture', 'deleteSampler', 'deleteBuffer', 'deleteProgram', 'deleteVertexArray', 'deleteFramebuffer']) {
    P[k] = function (...a) { llamadas.push([k, ...a]); };
  }
  acelerarWebGL(P);
  return { gl: new Falso(), llamadas };
}

test('cada lote va a un almacenamiento nuevo y sus índices vuelven a empezar en 0', () => {
  const { gl, llamadas } = contexto(), vb = {}, heap = new Uint8Array(4096);
  gl.bindBuffer(gl.ARRAY_BUFFER, vb);
  gl.vertexAttribPointer(0, 3, 0x1406, false, 116, 0);
  gl.bufferData(gl.ARRAY_BUFFER, 116 * 65536, gl.STREAM_DRAW);   // reinicio del anillo: no llega
  gl.bufferSubData(gl.ARRAY_BUFFER, 116 * 10, heap, 64, 116 * 3);
  new Uint32Array(heap.buffer, 1024, 3).set([10, 12, 11]);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, heap, gl.STREAM_DRAW, 1024, 12);
  const datos = llamadas.filter(([k]) => /^buffer/.test(k));
  assert.deepEqual(datos[0], ['bufferData', gl.ARRAY_BUFFER, heap, gl.STREAM_DRAW, 64, 348]);
  assert.deepEqual([...datos[1][2]], [0, 2, 1]);
  assert.equal(datos.length, 2);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, heap, gl.STREAM_DRAW, 1024, 12);   // sin lote nuevo: tal cual
  assert.equal(llamadas.at(-1)[2], heap);
});

test('no reenvía el estado que no cambia, y sí después de borrar o de una forma corta', () => {
  const { gl, llamadas } = contexto(), t = {}, otra = {};
  const n = (k) => llamadas.filter(([x]) => x === k).length;
  gl.activeTexture(0x84c0); gl.bindTexture(0xde1, t); gl.activeTexture(0x84c1); gl.bindTexture(0xde1, t);
  gl.activeTexture(0x84c0); gl.bindTexture(0xde1, t);
  assert.equal(n('bindTexture'), 2);
  gl.deleteTexture(t); gl.bindTexture(0xde1, t);
  assert.equal(n('bindTexture'), 3);
  gl.bindTexture(0xde1, otra);
  assert.equal(n('bindTexture'), 4);
  gl.blendFuncSeparate(1, 2, 1, 2); gl.blendFuncSeparate(1, 2, 1, 2);
  gl.blendFunc(3, 4); gl.blendFuncSeparate(1, 2, 1, 2);
  assert.equal(n('blendFuncSeparate'), 2);
  gl.enable(0xc11); gl.enable(0xc11); gl.disable(0xc11); gl.disable(0xc11);
  assert.deepEqual([n('enable'), n('disable')], [1, 1]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, otra);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  assert.equal(n('bindFramebuffer'), 3);
});
