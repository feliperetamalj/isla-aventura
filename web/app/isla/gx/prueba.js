// Banco del GX genérico (solo desarrollo, no lo carga el sitio): reproduce una grabación FIFO de Dolphin en WebGL2.
//   prueba.html?dff=/dff/tablero.dff&cuadro=0&repetir=30&escala=1
// window.gxPrueba = { listo, error, ms: [ms de CPU por cuadro], gpu, est, info }. El lienzo queda con el último cuadro.
import { leerDff, reproducirCuadro } from './dff.js';
import { crearGX } from './gx.js';
import { crearMemoria } from './memoria.js';
import { crearBackendWebGL } from './webgl.js';

const q = new URLSearchParams(location.search);
const P = window.gxPrueba = { listo: false, error: null, ms: [], est: null };
try {
  const g = leerDff(new Uint8Array(await (await fetch(q.get('dff'))).arrayBuffer()));
  const canvas = document.getElementById('c'), escala = +(q.get('escala') ?? 1);
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: false });
  const ram = crearMemoria();
  const nuevo = () => {
    const be = crearBackendWebGL(gl, { ram, escala });
    be.tmem.set(g.tmem.subarray(0, be.tmem.length));
    const gx = crearGX({ ram, backend: be });
    gx.cargarEstado(g);
    return { be, gx };
  };
  const cuadro = +(q.get('cuadro') ?? 0), veces = +(q.get('repetir') ?? 1);
  let { be, gx } = nuevo();
  // la grabación trae todos los cuadros hasta el pedido: se reproducen en orden (el estado se arrastra)
  for (let i = 0; i < cuadro; i++) reproducirCuadro(gx, ram, g.cuadros[i]);
  for (let k = 0; k < veces; k++) {
    const t = performance.now();
    reproducirCuadro(gx, ram, g.cuadros[cuadro]);
    be.presentar();
    gl.finish?.();
    P.ms.push(performance.now() - t);
    await new Promise((r) => requestAnimationFrame(r));
  }
  const xfb = be.xfb;
  P.info = { juego: g.juego, version: g.version, cuadros: g.cuadros.length, xfb: xfb && [xfb.w, xfb.h], fifo: g.cuadros[cuadro].fifo.length, memoria: g.cuadros[cuadro].memoria.length };
  if (xfb) { canvas.width = xfb.w; canvas.height = xfb.h; be.presentar(xfb.w, xfb.h); }
  P.est = { gx: gx.est, gl: be.est };
  P.listo = true;
} catch (e) { P.error = String(e?.stack ?? e); P.listo = true; console.error(e); }

// Diferencia por píxel contra la imagen de Dolphin (PNG del volcado de cuadros). Devuelve medias y una imagen de
// diferencias (×4) en data URL. Si los tamaños no coinciden, la de Dolphin se escala al lienzo (vecino más cercano).
P.comparar = async (url, umbral = 8) => {
  const img = new Image(); img.src = url; await img.decode();
  const c = document.getElementById('c'), w = c.width, h = c.height;
  const gl = c.getContext('webgl2'), mio = new Uint8Array(w * h * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, mio);
  const k = new OffscreenCanvas(w, h).getContext('2d'); k.imageSmoothingEnabled = false; k.drawImage(img, 0, 0, w, h);
  const ref = k.getImageData(0, 0, w, h).data, dif = new ImageData(w, h);
  let suma = 0, malos = 0, max = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = (y * w + x) * 4, b = ((h - 1 - y) * w + x) * 4;       // readPixels viene de abajo hacia arriba
    const d = Math.max(Math.abs(mio[b] - ref[a]), Math.abs(mio[b + 1] - ref[a + 1]), Math.abs(mio[b + 2] - ref[a + 2]));
    suma += d; if (d > umbral) malos++; if (d > max) max = d;
    dif.data[a] = dif.data[a + 1] = dif.data[a + 2] = Math.min(255, d * 4); dif.data[a + 3] = 255;
  }
  const oc = new OffscreenCanvas(w, h); oc.getContext('2d').putImageData(dif, 0, 0);
  const blob = await oc.convertToBlob(), dataUrl = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
  return { w, h, wRef: img.naturalWidth, hRef: img.naturalHeight, media: suma / (w * h), malos: malos / (w * h), max, dif: dataUrl };
};
