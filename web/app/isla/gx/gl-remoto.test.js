// Pruebas del WebGL2 remoto (plan B: el trabajador graba, la página dibuja) sin navegador: grabador + reproductor
// contra un WebGL2 falso que anota lo que recibe.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearLienzoGrabador, crearReproductor } from './gl-remoto.js';

const C = { RGBA: 0x1908, UNSIGNED_BYTE: 0x1401, FLOAT: 0x1406, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82, ACTIVE_UNIFORMS: 0x8b86,
  FRAMEBUFFER_COMPLETE: 0x8cd5, ALREADY_SIGNALED: 0x911a, VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, ARRAY_BUFFER: 0x8892, STREAM_DRAW: 0x88e0 };
const info = { constantes: C, parametros: { 0x1f02: 'WebGL 2.0' }, extensiones: ['EXT_color_buffer_float'], ancho: 640, alto: 480,
  metodos: ['bufferSubData', 'texImage2D', 'uniform1fv', 'uniform1i', 'useProgram', 'uniformBlockBinding', 'linkProgram', 'deleteShader'] };

function glFalso() {
  const llamadas = [];
  let n = 0;
  const gl = new Proxy({ canvas: { width: 0, height: 0 } }, {
    get(t, k) {
      if (k in t) return t[k];
      if (typeof k !== 'string') return undefined;
      if (k.startsWith('create')) return () => ({ real: k.slice(6), n: ++n });
      if (k === 'getUniformLocation') return (p, nombre) => ({ ubic: nombre, p: p.n });
      if (k === 'getUniformBlockIndex') return (p, nombre) => (nombre === 'GX' ? 7 : 3);
      return (...a) => { llamadas.push([k, ...a]); };
    },
  });
  return { gl, llamadas };
}

test('copia solo el tramo usado del heap (bufferSubData, texImage2D, uniform*fv)', () => {
  const { canvas, tomar } = crearLienzoGrabador(info);
  const ctx = canvas.getContext('webgl2');
  const heap = new Uint8Array(1 << 20); heap.set([1, 2, 3, 4], 100);
  const heapF = new Float32Array(heap.buffer);
  const b = ctx.createBuffer();
  ctx.bufferSubData(C.ARRAY_BUFFER, 16, heap, 100, 4);
  ctx.texImage2D(0x0de1, 0, 0x8058, 2, 1, 0, C.RGBA, C.UNSIGNED_BYTE, heap, 100);
  ctx.uniform1fv({ __u: 1, n: 'lod_bias', i: 0 }, heapF, 25, 8);
  const g = tomar();
  assert.deepEqual([...g.cmds[1][3]], [1, 2, 3, 4]);                    // 4 bytes, no el heap entero
  assert.equal(g.cmds[2][9].length, 8);                                   // 2×1 RGBA8 = 8 bytes
  assert.equal(g.cmds[3][2].length, 8);                                   // 8 flotantes
  assert.equal(g.transferir.reduce((a, x) => a + x.byteLength, 0), 4 + 8 + 32);
  assert.equal(b.__gl, 1);
  // propiedades propias de Emscripten (no métodos): no se graban y valen lo que se les asignó
  assert.equal(ctx.currentPixelUnpackBufferBinding, undefined);
  ctx.currentPixelUnpackBufferBinding = 0;
  assert.equal(ctx.currentPixelUnpackBufferBinding, 0);
});

test('consultas síncronas: compilación, uniformes activos desde el GLSL, ubicaciones y bloques como fichas', () => {
  const { canvas, tomar } = crearLienzoGrabador(info);
  const ctx = canvas.getContext('webgl2');
  const vs = ctx.createShader(C.VERTEX_SHADER), fs = ctx.createShader(C.FRAGMENT_SHADER);
  ctx.shaderSource(vs, '#version 300 es\nlayout(std140) uniform XF { vec4 a; uvec4 b; };\nuniform highp sampler2D paleta;\nvoid main(){}');
  ctx.shaderSource(fs, '#version 300 es\nuniform sampler2D t0;\nuniform float lod_bias[8];\nuniform int flip;\nvoid main(){}');
  const p = ctx.createProgram(); ctx.attachShader(p, vs); ctx.attachShader(p, fs); ctx.linkProgram(p);
  assert.equal(ctx.getShaderParameter(vs, C.COMPILE_STATUS), true);
  assert.equal(ctx.getProgramParameter(p, C.LINK_STATUS), true);
  assert.equal(ctx.getProgramParameter(p, C.ACTIVE_UNIFORMS), 4);
  assert.deepEqual(ctx.getActiveUniform(p, 2), { name: 'lod_bias[0]', size: 8, type: 0 });
  assert.equal(ctx.checkFramebufferStatus(0x8d40), C.FRAMEBUFFER_COMPLETE);
  const iBloque = ctx.getUniformBlockIndex(p, 'XF');
  ctx.useProgram(p);
  ctx.uniformBlockBinding(p, iBloque, 2);
  ctx.uniform1i(ctx.getUniformLocation(p, 'lod_bias[3]'), 5);
  assert.equal(canvas.getContext('2d'), null);
  // la página: los ids falsos pasan a objetos reales, la ficha de ubicación se resuelve por nombre, el bloque por nombre
  const { gl, llamadas } = glFalso();
  crearReproductor(gl).ejecutar(tomar());
  const usar = llamadas.find((c) => c[0] === 'useProgram'), unir = llamadas.find((c) => c[0] === 'uniformBlockBinding');
  const uni = llamadas.find((c) => c[0] === 'uniform1i');
  assert.equal(usar[1].real, 'Program');
  assert.equal(unir[2], 3);                                  // índice real del bloque «XF» según el contexto de la página
  assert.deepEqual(uni[1], { ubic: 'lod_bias[3]', p: usar[1].n });
  assert.equal(uni[2], 5);
});

test('tamaño del lienzo: el trabajador lo ve en drawingBuffer* y la página lo aplica', () => {
  const { canvas, tomar, tamano } = crearLienzoGrabador(info);
  const ctx = canvas.getContext('webgl2');
  tamano(1280, 960);
  assert.equal(ctx.drawingBufferWidth, 1280);
  const { gl } = glFalso();
  crearReproductor(gl).ejecutar(tomar());
  assert.deepEqual([gl.canvas.width, gl.canvas.height], [1280, 960]);
});
