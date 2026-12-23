// Trabajador de la prueba de determinismo en el navegador (probar-navegador.mjs): arma el disco con archivos perezosos (XHR síncrono
// por rangos, solo en trabajadores), corre N cuadros con wp_cuadro y manda la huella cada `cada` cuadros.
onmessage = async ({ data: { cuadros, cada, env } }) => {
  try {
    const crear = (await import('/wasm/wiiparty.js')).default;
    const M = await crear({ env, print: () => {}, printErr: () => {} });
    const lista = await (await fetch('/manifiesto.json')).json();
    for (const ruta of lista) {
      const partes = ruta.split('/'), nombre = partes.pop();
      let dir = '/disc';
      for (const p of ['', ...partes]) { if (p) dir += '/' + p; try { M.FS.mkdir(dir); } catch {} }
      M.FS.createLazyFile(dir, nombre, '/disco/' + ruta, true, false);
    }
    M.FS.mkdir('/nand');
    if (env.WP_INPUT_REPLAY) M.FS.createLazyFile('/', 'sesion.wpin', '/sesion.wpin', true, false);
    if (M.ccall('wp_iniciar', 'number', ['string', 'string'], ['/disc', '/nand/nand'])) throw new Error('wp_iniciar');
    const huella = () => ((BigInt(M._wp_huella(1) >>> 0) << 32n) | BigInt(M._wp_huella(0) >>> 0)).toString(16).padStart(16, '0');
    const tiempos = [];
    for (let i = 1; i <= cuadros; i++) {
      const a = performance.now(); M._wp_cuadro(); tiempos.push(performance.now() - a);
      if (i % cada === 0) postMessage({ cuadro: i, huella: huella() });
    }
    tiempos.sort((a, b) => a - b);
    postMessage({ fin: true, p50: tiempos[tiempos.length >> 1], p95: tiempos[Math.floor(tiempos.length * 0.95)] });
  } catch (e) { postMessage({ error: String(e?.stack ?? e) }); }
};
