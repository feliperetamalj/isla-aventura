#!/usr/bin/env node
// Reproduce una grabación FIFO de Dolphin (.dff) con el GX web (web/app/isla/gx/prueba.html) en Chrome o WebKit,
// guarda el PNG del cuadro y, si se da la imagen de Dolphin, la diferencia por píxel. Mide ms por cuadro (CPU + GPU).
//   node pipeline/isla/gx/render-dff.mjs <archivo.dff> [--cuadro 0] [--verdad dolphin.png] [--motor chrome|webkit]
//        [--repetir 30] [--salida /tmp/isla-gx] [--escala 1]
// Chrome con GPU: CHROME=<lanzador> (scripts/cdp.mjs). WebKit: Playwright (PLAYWRIGHT=<ruta de playwright/index.mjs>; perfil iPhone).
// Las grabaciones y las imágenes son del disco: quedan fuera de git (~/WiiPartyRE/fifo, /tmp).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : d; };
const dff = path.resolve(a[0]), cuadro = +opt('cuadro', 0), verdad = opt('verdad'), motor = opt('motor', 'chrome');
const repetir = +opt('repetir', 10), salida = opt('salida', '/tmp/isla-gx'), escala = +opt('escala', 1);
fs.mkdirSync(salida, { recursive: true });
const TIPOS = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.png': 'image/png' };

const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const v = u.startsWith('/verdad/') && verdad && fs.statSync(verdad).isDirectory() ? path.join(verdad, path.basename(u)) : u === '/verdad.png' ? verdad : null;
  const f = u === '/dff' ? dff : v ?? path.join(RAIZ, 'web', path.normalize(u));
  if (!f || (!f.startsWith(path.join(RAIZ, 'web')) && f !== dff && f !== v) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TIPOS[path.extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${srv.address().port}/app/isla/gx/prueba.html?dff=/dff&cuadro=${cuadro}&repetir=${repetir}&escala=${escala}`;

let b;
if (motor === 'webkit') {
  const pw = await import(process.env.PLAYWRIGHT ?? 'playwright');
  const br = await pw.webkit.launch(), ctx = await br.newContext({ ...pw.devices['iPhone 15 Pro'], viewport: { width: 700, height: 600 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('  [excepción]', e.message));
  b = { goto: (u) => page.goto(u), eval: (e) => page.evaluate(e), close: () => br.close() };
} else {
  const { launch } = await import(path.join(RAIZ, 'scripts/cdp.mjs'));
  b = await launch({ width: 700, height: 600, gl: process.env.ANGLE ?? 'swiftshader' });
}
try {
  await b.goto(url);
  for (let t = Date.now(); !(await b.eval('window.gxPrueba?.listo')); await new Promise((r) => setTimeout(r, 200))) if (Date.now() - t > 120e3) throw new Error('tiempo agotado');
  const P = await b.eval('JSON.stringify({ error: gxPrueba.error, ms: gxPrueba.ms, est: gxPrueba.est, info: gxPrueba.info })').then(JSON.parse);
  if (P.error) throw new Error(P.error);
  const ms = P.ms.slice(1).sort((x, y) => x - y), med = ms[ms.length >> 1] ?? P.ms[0];
  console.log(`${motor}: ${P.info.juego} v${P.info.version}, cuadro ${cuadro}/${P.info.cuadros}, xfb ${P.info.xfb}, fifo ${P.info.fifo} B`);
  console.log(`  ms por cuadro: primero ${P.ms[0].toFixed(1)}, mediana ${med?.toFixed(2)}, p95 ${(ms[Math.floor(ms.length * 0.95)] ?? med)?.toFixed(2)}`);
  console.log('  gx', JSON.stringify(P.est.gx)); console.log('  gl', JSON.stringify(P.est.gl));
  const png = await b.eval(`document.getElementById('c').toDataURL('image/png')`);
  const nombre = path.join(salida, `${path.basename(dff, '.dff')}-c${cuadro}-${motor}.png`);
  fs.writeFileSync(nombre, Buffer.from(png.split(',')[1], 'base64'));
  console.log('  imagen:', nombre);
  if (verdad) {
    // --verdad puede ser un PNG o una carpeta de cuadros de Dolphin (grabar-fifo.sh): se elige el de menor diferencia
    const pngs = fs.statSync(verdad).isDirectory() ? fs.readdirSync(verdad).filter((x) => x.endsWith('.png')).map((x) => '/verdad/' + x) : ['/verdad.png'];
    let mejor = null;
    for (const u of pngs) {
      const d = await b.eval(`gxPrueba.comparar(${JSON.stringify(u)}).then((r) => JSON.stringify(r))`).then(JSON.parse);
      if (!mejor || d.media < mejor.media) mejor = { ...d, u };
    }
    const nd = nombre.replace(/\.png$/, '-dif.png');
    fs.writeFileSync(nd, Buffer.from(mejor.dif.split(',')[1], 'base64'));
    console.log(`  vs Dolphin ${path.basename(mejor.u)} (${mejor.wRef}×${mejor.hRef} → ${mejor.w}×${mejor.h}; ${pngs.length} candidatos): media ${mejor.media.toFixed(2)}/255, píxeles con diferencia > 8: ${(mejor.malos * 100).toFixed(2)} %, máx ${mejor.max}; ${nd}`);
  }
} finally { b.close(); srv.close(); }
