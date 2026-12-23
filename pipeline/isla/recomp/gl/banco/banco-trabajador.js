// Trabajador del banco: crea el módulo con canvas = OffscreenCanvas (como trabajador.js de isla-recomp) y reproduce el .dff.
import crearBanco from './banco.mjs';
import { leerDff } from '/app/isla/gx/dff.js';
import { crearLienzoGrabador } from '/app/isla/gx/gl-remoto.js';
onmessage = async ({ data: { canvas, dff, repetir, tl, modo, info } }) => {
  try {
    const grabador = modo === 'pagina' ? crearLienzoGrabador(info) : null;
    if (grabador) canvas = grabador.canvas;
    const enviar = () => { if (grabador) { const g = grabador.tomar(); postMessage({ grabacion: g }, g.transferir); } };
    const g = leerDff(new Uint8Array(await (await fetch(dff)).arrayBuffer()));
    const M = await crearBanco({ canvas, preRun: [(m) => { m.ENV.WP_GPU_THREAD = '0'; m.ENV.WP_GPU_TL = tl; }] });
    const t0 = performance.now();
    if (!M._wp_banco_iniciar()) throw new Error('sin contexto WebGL2 en el OffscreenCanvas o sin memoria');
    enviar();
    const msIniciar = performance.now() - t0;
    const poner = (u8) => { const p = M._malloc(u8.length || 1); M.HEAPU8.set(u8, p); return p; };
    const u32le = (a) => { const b = new Uint8Array(a.length * 4), v = new DataView(b.buffer); a.forEach((x, i) => v.setUint32(i * 4, x, true)); return b; };
    const ps = [g.bpMem, g.cpMem, g.xfMem, g.xfRegs].map((a) => poner(u32le(a))), pt = poner(g.tmem);
    M._wp_banco_estado(ps[0], ps[1], ps[2], ps[3], pt, g.tmem.length);
    const ms = [], c = g.cuadros[0];
    for (let k = 0; k < repetir; k++) {
      const t = performance.now(); let o = 0;
      for (const m of c.memoria) { if (m.pos > o) { const p = poner(c.fifo.subarray(o, m.pos)); M._wp_banco_fifo(p, m.pos - o); M._free(p); o = m.pos; } const p = poner(m.datos); M._wp_banco_memoria(m.dir, p, m.datos.length); M._free(p); }
      const p = poner(c.fifo.subarray(o)); M._wp_banco_fifo(p, c.fifo.length - o); M._free(p);
      M._wp_banco_presentar();
      ms.push(performance.now() - t);
      enviar();
      await new Promise((r) => (globalThis.requestAnimationFrame ?? ((f) => setTimeout(f, 0)))(r));
    }
    let cuadro = null;
    if (!grabador) { const pw = M._malloc(8), q = M._wp_banco_leer(pw, pw + 4), W = M.HEAPU32[pw >> 2], H = M.HEAPU32[(pw >> 2) + 1];
      cuadro = q ? { w: W, h: H, rgba: M.HEAPU8.slice(q, q + W * H * 4) } : null; }
    postMessage({ res: { ms, msFifo: ms, msPres: ms.map(() => 0), msIniciar }, cuadro });
  } catch (e) { postMessage({ error: String(e?.stack ?? e) }); }
};
