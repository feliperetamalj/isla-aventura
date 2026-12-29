// Isla Aventura (GPL-3.0) · segundo trabajador: el dibujo (GX) en paralelo con el juego (docs/isla/RENDIMIENTO.md § Dos trabajadores).
// Es otra instancia del mismo wasm que nunca corre el juego: recibe por cuadro las páginas de RAM escritas y los tramos del FIFO, y dibuja
// lo mismo que dibujaría el juego. Del dibujo no vuelve nada al juego, así que no cambia huellas ni rollback.
import { tamanoGX } from '../../engine/fsr-gl.js';
import { acelerarWebGL } from './webgl-rapido.js';
import { leerCopias } from '../net/simwasm.js';
import { crearLienzoGrabador } from '../gx/gl-remoto.js';

acelerarWebGL();
let M = null;
let ptr = 0, cabe = 0;
let grabador = null;   // sin WebGL2 en trabajadores: graba aquí y dibuja la página

function leer(gl) {   // lo presentado, en la misma tarea (sin preserveDrawingBuffer): solo pruebas
  const { width: w, height: h } = M.canvas, rgba = new Uint8Array(w * h * 4), antes = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, antes);
  return { w, h, rgba: rgba.buffer };
}

const acciones = {
  async iniciar({ base, env, canvas, info, aspecto }) {
    if (info) { grabador = crearLienzoGrabador(info); canvas = grabador.canvas; }
    else canvas.addEventListener('webglcontextlost', () => postMessage({ sinGraficos: true }));
    const crear = (await import(base + 'wiiparty.js')).default;
    M = await crear({ env, canvas, locateFile: (p) => base + p, print: () => {}, printErr: (t) => console.warn('[dibujo]', t) });
    M._wp_dibujante(aspecto);
    return {};
  },
  cuadro({ datos, captura }) {
    const t = performance.now(), n = datos.byteLength;
    if (n > cabe) { if (ptr) M._free(ptr); cabe = n * 2; ptr = M._malloc(cabe); }
    M.HEAPU8.set(new Uint8Array(datos), ptr);
    M._wp_dibujante_aplicar(ptr, n);
    const ms = performance.now() - t;
    return { ms, capturar: captura, png: captura && !grabador ? leer(M.canvas.getContext('webgl2')) : null };
  },
  // las texturas de una sola vez para la instantánea (net/simwasm.js § leerCopias): solo están aquí
  copias() { return { copias: grabador ? null : leerCopias(M) }; },
  tamano({ ancho, alto, fsr }) {
    if (grabador) grabador.tamano(ancho, alto); else tamanoGX(M.canvas, ancho, alto, fsr);
    return {};
  },
  graficos({ escala, muestras, cada }) { M._wp_graficos?.(escala, muestras, cada); return {}; },
};

let turno = Promise.resolve();   // en orden: iniciar es asíncrono
onmessage = ({ data }) => {
  turno = turno.then(async () => {
    try {
      const r = await acciones[data.tipo](data);
      const g = grabador?.tomar(), grabacion = g?.cmds.length ? g : null;
      postMessage({ ok: true, ...r, grabacion }, grabacion?.transferir ?? (r.png ? [r.png.rgba] : []));
    } catch (e) { postMessage({ ok: false, error: `${e}\n${e?.stack ?? ''}` }); }
  });
};
