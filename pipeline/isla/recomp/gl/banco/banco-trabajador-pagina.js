// Como banco.js, pero el wasm corre en un trabajador con el lienzo transferido (OffscreenCanvas), igual que
// web/app/isla/recomp/trabajador.js. Expone la misma API window.banco para correr-banco.mjs.
import { infoContexto, crearReproductor } from '/app/isla/gx/gl-remoto.js';
const q = new URLSearchParams(location.search);
const pagina = q.get('modo') === 'pagina';   // plan B: el wasm graba el GL en el trabajador y la página lo reproduce
const B = window.banco = { listo: false, error: null, ms: [], msFifo: [], msPres: [], msIniciar: 0 };
const w = new Worker('./banco-trabajador.js', { type: 'module' });
let ultimo = null, gl = null, rep = null;
B.msReproducir = []; B.kbCuadro = []; B.comandos = [];
w.onmessage = ({ data }) => {
  if (data.error) { B.error = data.error; B.listo = true; return; }
  if (data.grabacion) {   // un cuadro grabado: se reproduce en el WebGL2 de la página
    const t = performance.now();
    rep.ejecutar(data.grabacion);
    B.msReproducir.push(performance.now() - t);
    B.kbCuadro.push(data.grabacion.transferir.reduce((a, b) => a + b.byteLength, 0) / 1024);
    B.comandos.push(data.grabacion.cmds.length);
    return;
  }
  Object.assign(B, data.res); ultimo = data.cuadro;
  if (pagina) {   // XFB presentado en el lienzo de la página (640×480): se lee de ahí, de abajo hacia arriba
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, px = new Uint8Array(W * H * 4), rgba = new Uint8Array(W * H * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let y = 0; y < H; y++) rgba.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
    ultimo = { w: W, h: H, rgba };
  }
  B.listo = true;
};
const base = { dff: q.get('dff'), repetir: +(q.get('repetir') ?? 3), tl: q.get('tl') ?? '1' };
if (pagina) {
  gl = document.getElementById('canvas').getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, preserveDrawingBuffer: true });
  rep = crearReproductor(gl);
  w.postMessage({ ...base, modo: 'pagina', info: infoContexto(gl) });
} else {
  const off = document.getElementById('canvas').transferControlToOffscreen();
  w.postMessage({ ...base, canvas: off }, [off]);
}
B.leer = () => ultimo;
B.comparar = async (url, umbral = 8) => {
  const f = B.leer(); if (!f) return null;
  const img = new Image(); img.src = url;
  try { await img.decode(); } catch { return null; }
  const { w: W, h: H, rgba } = f;
  const k = new OffscreenCanvas(W, H).getContext('2d'); k.drawImage(img, 0, 0, W, H);
  const ref = k.getImageData(0, 0, W, H).data, dif = new ImageData(W, H);
  let suma = 0, malos = 0, max = 0;
  for (let i = 0; i < W * H; i++) {
    const a = i * 4, d = Math.max(Math.abs(rgba[a] - ref[a]), Math.abs(rgba[a + 1] - ref[a + 1]), Math.abs(rgba[a + 2] - ref[a + 2]));
    suma += d; if (d > umbral) malos++; if (d > max) max = d;
    dif.data[a] = dif.data[a + 1] = dif.data[a + 2] = Math.min(255, d * 4); dif.data[a + 3] = 255;
  }
  const png = async (data) => { const oc = new OffscreenCanvas(W, H); oc.getContext('2d').putImageData(data, 0, 0); const b = await oc.convertToBlob(); return await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); }); };
  return { w: W, h: H, wRef: img.naturalWidth, hRef: img.naturalHeight, media: suma / (W * H), malos: malos / (W * H), max, dif: await png(dif), img: await png(new ImageData(new Uint8ClampedArray(rgba), W, H)) };
};
