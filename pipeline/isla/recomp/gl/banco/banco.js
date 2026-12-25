// Banco del renderizador WebGL2 de wiiparty-recomp: reproduce un .dff (lector de web/app/isla/gx/dff.js) con el gx.cpp del
// engine y compara el XFB con los cuadros de Dolphin.  banco.html?dff=/dff&cuadro=0&repetir=10
// window.banco = { listo, error, ms, info, leer() → {w,h,rgba}, comparar(url) }
import crearBanco from './banco.mjs';
import { leerDff } from '/app/isla/gx/dff.js';

const q = new URLSearchParams(location.search);
const B = window.banco = { listo: false, error: null, ms: [], tFifo: 0, tPres: 0 };
try {
  const g = leerDff(new Uint8Array(await (await fetch(q.get('dff'))).arrayBuffer()));
  const M = await crearBanco({ canvas: document.getElementById('canvas'), preRun: [(m) => { m.ENV.WP_GPU_THREAD = '0'; m.ENV.WP_CANVAS = '#canvas'; m.ENV.WP_GPU_TL = q.get('tl') ?? '1'; }] });
  const t0 = performance.now();
  if (!M._wp_banco_iniciar()) throw new Error('sin WebGL2 o sin memoria');
  B.msIniciar = performance.now() - t0;   // contexto + lanzar la compilación de los programas
  // ?espera=ms: como los logos de carga del juego, deja que el navegador termine de compilar antes del primer cuadro
  await new Promise((r) => setTimeout(r, +(q.get('espera') ?? 0)));
  const poner = (u8) => { const p = M._malloc(u8.length || 1); M.HEAPU8.set(u8, p); return p; };
  const u32le = (a) => { const b = new Uint8Array(a.length * 4), v = new DataView(b.buffer); a.forEach((x, i) => v.setUint32(i * 4, x, true)); return b; };
  const ps = [g.bpMem, g.cpMem, g.xfMem, g.xfRegs].map((a) => poner(u32le(a)));
  const pt = poner(g.tmem);
  M._wp_banco_estado(ps[0], ps[1], ps[2], ps[3], pt, g.tmem.length);
  ps.forEach((p) => M._free(p)); M._free(pt);
  const reproducir = (c) => {
    let o = 0;
    const fifo = (a, b) => { if (b > a) { const p = poner(c.fifo.subarray(a, b)); const t = performance.now(); M._wp_banco_fifo(p, b - a); B.tFifo += performance.now() - t; M._free(p); } };
    for (const m of c.memoria) {
      if (m.pos > o) { fifo(o, m.pos); o = m.pos; }
      const p = poner(m.datos); M._wp_banco_memoria(m.dir, p, m.datos.length); M._free(p);
    }
    fifo(o, c.fifo.length);
    const t = performance.now();
    M._wp_banco_presentar();
    B.tPres += performance.now() - t;
  };
  const cuadro = +(q.get('cuadro') ?? 0), veces = +(q.get('repetir') ?? 1);
  for (let i = 0; i < cuadro; i++) reproducir(g.cuadros[i]);
  const gl = document.getElementById('canvas').getContext('webgl2');
  B.msFifo = []; B.msPres = [];
  for (let k = 0; k < veces; k++) {
    B.tFifo = 0; B.tPres = 0;
    const t = performance.now();
    reproducir(g.cuadros[cuadro]);
    gl.finish();
    B.ms.push(performance.now() - t); B.msFifo.push(B.tFifo); B.msPres.push(B.tPres);
    await new Promise((r) => requestAnimationFrame(r));
  }
  B.leer = () => {
    const pw = M._malloc(8), p = M._wp_banco_leer(pw, pw + 4);
    const w = M.HEAPU32[pw >> 2], h = M.HEAPU32[(pw >> 2) + 1]; M._free(pw);
    return p ? { w, h, rgba: M.HEAPU8.slice(p, p + w * h * 4) } : null;
  };
  B.info = { juego: g.juego, cuadros: g.cuadros.length };
  B.listo = true;
} catch (e) { B.error = String(e?.stack ?? e); B.listo = true; console.error(e); }

// Diferencia por píxel del XFB contra un PNG de Dolphin (mismo criterio que web/app/isla/gx/prueba.js)
B.comparar = async (url, umbral = 8) => {
  const f = B.leer(); if (!f) return null;
  const img = new Image(); img.src = url;
  try { await img.decode(); } catch { return null; }   // PNG cortado (Dolphin cerrado a mitad de escritura): se salta
  const { w, h, rgba } = f;
  const k = new OffscreenCanvas(w, h).getContext('2d'); k.drawImage(img, 0, 0, w, h);
  const ref = k.getImageData(0, 0, w, h).data, dif = new ImageData(w, h);
  let suma = 0, malos = 0, max = 0;
  for (let i = 0; i < w * h; i++) {
    const a = i * 4, d = Math.max(Math.abs(rgba[a] - ref[a]), Math.abs(rgba[a + 1] - ref[a + 1]), Math.abs(rgba[a + 2] - ref[a + 2]));
    suma += d; if (d > umbral) malos++; if (d > max) max = d;
    dif.data[a] = dif.data[a + 1] = dif.data[a + 2] = Math.min(255, d * 4); dif.data[a + 3] = 255;
  }
  const png = async (data) => { const oc = new OffscreenCanvas(w, h); oc.getContext('2d').putImageData(data, 0, 0); const b = await oc.convertToBlob(); return await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); }); };
  return { w, h, wRef: img.naturalWidth, hRef: img.naturalHeight, media: suma / (w * h), malos: malos / (w * h), max, dif: await png(dif), img: await png(new ImageData(new Uint8ClampedArray(rgba), w, h)) };
};
