#!/usr/bin/env node
// Corre banco.html en Chrome (CHROME=<lanzador de scripts/cdp.mjs>) con un .dff y una carpeta de cuadros de Dolphin; elige el
// cuadro de Dolphin más parecido y guarda la imagen y la diferencia.
//   node correr-banco.mjs <x.dff> <carpeta-verdad|png> [--repetir 10] [--salida dir] [--motor chrome|webkit] [--espera ms] [--perfil]
//   (REPO=<raíz del repo del sitio>; WebKit: PLAYWRIGHT=<ruta de playwright/index.mjs>)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const AQUI = path.dirname(fileURLToPath(import.meta.url)), REPO = process.env.REPO;
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : d; };
const espera = +opt('espera', 0), tl = opt('tl', '1'), modo = opt('modo', ''), perfil = a.includes('--perfil');
const dff = path.resolve(a[0]), verdad = a[1] && path.resolve(a[1]), salida = opt('salida', '/tmp/isla-gx'), rep = +opt('repetir', 10);
const T = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.wasm': 'application/wasm' };
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = null;
  if (u === '/dff') f = dff;
  else if (u.startsWith('/verdad/')) f = path.join(verdad, path.basename(u));
  else if (u.startsWith('/app/')) f = path.join(REPO, 'web', path.normalize(u));
  else if (u.startsWith('/salida/')) f = path.join(AQUI, 'salida', path.basename(u));
  else f = path.join(AQUI, path.basename(u));
  if (!f || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': T[path.extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const motor = opt('motor', 'chrome');
let b;
if (motor === 'webkit') {   // WebKit (motor del iPhone) por Playwright, perfil iPhone, sin sonido
  const pw = await import(process.env.PLAYWRIGHT ?? 'playwright');
  const br = await pw.webkit.launch(), ctx = await br.newContext({ ...pw.devices['iPhone 15 Pro'], viewport: { width: 700, height: 560 } });
  const page = await ctx.newPage();
  page.on('console', (m) => console.log('  [consola]', m.text().slice(0, 200)));
  page.on('pageerror', (e) => console.log('  [excepción]', e.message));
  b = { goto: (u) => page.goto(u), eval: (e) => page.evaluate(e), close: () => br.close() };
} else {
  const { launch } = await import(path.join(REPO, 'scripts/cdp.mjs'));
  b = await launch({ width: 700, height: 560, gl: process.env.ANGLE ?? 'swiftshader' });
}
const SAL = process.env.BANCO_SALIDA ?? path.join(AQUI, 'salida');
fs.writeFileSync(path.join(AQUI, 'banco.mjs'), fs.readFileSync(path.join(SAL, 'banco.mjs')));
fs.copyFileSync(path.join(SAL, 'banco.wasm'), path.join(AQUI, 'banco.wasm'));
try {
  if (perfil) { await b.send('Profiler.enable'); await b.send('Profiler.setSamplingInterval', { interval: 200 }); await b.send('Profiler.start'); }
  await b.goto(`http://127.0.0.1:${srv.address().port}/${process.env.BANCO_PAGINA ?? 'banco.html'}?dff=/dff&repetir=${rep}&espera=${espera}&tl=${tl}&modo=${modo}`);
  for (let t = Date.now(); !(await b.eval('window.banco?.listo')); await new Promise((r) => setTimeout(r, 200))) if (Date.now() - t > 180e3) throw new Error('tiempo agotado');
  if (perfil) {   // funciones con más tiempo propio (build con --profiling-funcs: PERFIL=1 compilar.sh)
    const { profile: p } = await b.send('Profiler.stop'), id = new Map(p.nodes.map((n) => [n.id, n])), self = new Map();
    p.samples.forEach((s, i) => { const n = id.get(s), k = n.callFrame.functionName || '(anónima)'; self.set(k, (self.get(k) ?? 0) + (p.timeDeltas[i] ?? 0)); });
    [...self].sort((x, y) => y[1] - x[1]).slice(0, 25).forEach(([k, v]) => console.log(`  ${(v / 1000).toFixed(0).padStart(6)} ms  ${k.slice(0, 110)}`));
  }
  const P = JSON.parse(await b.eval('JSON.stringify({ e: banco.error, ms: banco.ms, f: banco.msFifo, p: banco.msPres, i: banco.msIniciar, r: banco.msReproducir, kb: banco.kbCuadro, c: banco.comandos })'));
  if (P.e) throw new Error(P.e);
  const ms = P.ms.slice(1).sort((x, y) => x - y);
  const med = (a) => { const x = a.slice(1).sort((p, q) => p - q); return (x[x.length >> 1] ?? a[0]).toFixed(2); };
  console.log(`recomp GL→WebGL2 (${motor}): iniciar (contexto + programas) ${P.i.toFixed(0)} ms; ms por cuadro: primero ${P.ms[0].toFixed(1)}, mediana ${med(P.ms)} = gx.cpp ${med(P.f)} + presentar ${med(P.p)} + resto (finish)`);
  if (P.r?.length) console.log(`  dibujo en la página: reproducir ${P.r.map((x) => x.toFixed(1)).join(' ')} ms; transferido ${P.kb.map((x) => x.toFixed(0)).join(' ')} KB; comandos ${P.c.join(' ')}`);
  const pngs = verdad && fs.existsSync(verdad) && fs.statSync(verdad).isDirectory() ? fs.readdirSync(verdad).filter((x) => x.endsWith('.png')).map((x) => '/verdad/' + x) : [];
  let mejor = null;
  for (const u of pngs) { const d = JSON.parse(await b.eval(`banco.comparar(${JSON.stringify(u)}).then(JSON.stringify)`)); if (d && (!mejor || d.media < mejor.media)) mejor = { ...d, u }; }
  const base = path.join(salida, path.basename(dff, '.dff') + '-recomp-' + motor + (tl === '0' ? '-cpu' : ''));
  if (mejor) {
    fs.writeFileSync(base + '.png', Buffer.from(mejor.img.split(',')[1], 'base64'));
    fs.writeFileSync(base + '-dif.png', Buffer.from(mejor.dif.split(',')[1], 'base64'));
    console.log(`  vs Dolphin ${path.basename(mejor.u)} (${mejor.wRef}×${mejor.hRef}; ${pngs.length} candidatos): media ${mejor.media.toFixed(2)}/255, > 8: ${(mejor.malos * 100).toFixed(2)} %, máx ${mejor.max}; ${base}.png`);
  }
} finally { b.close(); srv.close(); }
