// gzip de las instantáneas (~100 MB sueltas) en un trabajador de un solo uso: el juego sigue mientras se comprime y al cerrarlo se devuelve la
// memoria. Sin Blob: en WebKit los bytes de un Blob viven en el proceso de red hasta que se recolecta (docs/isla/EN-LINEA.md)
export async function gzip(partes) {
  const gz = new CompressionStream('gzip'), w = gz.writable.getWriter();
  const meter = async () => { for (const p of partes) await w.write(p); await w.close(); };
  return (await Promise.all([new Response(gz.readable).arrayBuffer(), meter()]))[0];
}
export async function gzipYSube(partes, url) {
  const b = await gzip(partes);
  await fetch(url, { method: 'POST', body: b, headers: { 'Content-Type': 'application/octet-stream' }, credentials: 'same-origin' });
  return b.byteLength;
}
// partes: Uint8Array que nadie más usa (se transfieren: quien llama se queda sin ellas)
function enTrabajador(partes, url) {
  return new Promise((ok, mal) => {
    const w = new Worker(new URL('./gzip-trabajador.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { w.terminate(); if (e.data) ok(e.data); else mal(new Error('no se pudo comprimir')); };
    w.onerror = (e) => { w.terminate(); mal(new Error(e.message || 'no se pudo comprimir')); };
    w.postMessage(url ? { partes, url } : partes, partes.map((p) => p.buffer));
  });
}
// sin Worker: pruebas en Node
export const comprimir = (partes) => (globalThis.Worker ? enTrabajador(partes) : gzip(partes));
// → bytes mandados. También el envío va allá: mandar ~25 MB con fetch detenía ~65 ms al trabajador del juego (Chrome, 26-12)
export const comprimirYSubir = (partes, url) => (globalThis.Worker ? enTrabajador : gzipYSube)(partes, url);
export const descomprimir = async (flujo) => new Uint8Array(await new Response(flujo.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
