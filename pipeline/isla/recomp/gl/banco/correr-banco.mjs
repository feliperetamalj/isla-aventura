#!/usr/bin/env node
// Corre banco.html en Chrome (CHROME=<lanzador de scripts/cdp.mjs>) con un .dff y una carpeta de cuadros de Dolphin; elige el
// cuadro de Dolphin más parecido y guarda la imagen y la diferencia.
//   node correr-banco.mjs <x.dff> <carpeta-verdad|png> [--repetir 10] [--salida dir] (REPO=<raíz del repo del sitio>)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const AQUI = path.dirname(fileURLToPath(import.meta.url)), REPO = process.env.REPO;
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : d; };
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
const { launch } = await import(path.join(REPO, 'scripts/cdp.mjs'));
const b = await launch({ width: 700, height: 560, gl: process.env.ANGLE ?? 'swiftshader' });
fs.writeFileSync(path.join(AQUI, 'banco.mjs'), fs.readFileSync(path.join(AQUI, 'salida/banco.mjs')));
fs.copyFileSync(path.join(AQUI, 'salida/banco.wasm'), path.join(AQUI, 'banco.wasm'));
try {
  await b.goto(`http://127.0.0.1:${srv.address().port}/banco.html?dff=/dff&repetir=${rep}`);
  for (let t = Date.now(); !(await b.eval('window.banco?.listo')); await new Promise((r) => setTimeout(r, 200))) if (Date.now() - t > 180e3) throw new Error('tiempo agotado');
  const P = JSON.parse(await b.eval('JSON.stringify({ e: banco.error, ms: banco.ms })'));
  if (P.e) throw new Error(P.e);
  const ms = P.ms.slice(1).sort((x, y) => x - y);
  console.log(`recomp GL→WebGL2: ms por cuadro: primero ${P.ms[0].toFixed(1)}, mediana ${(ms[ms.length >> 1] ?? P.ms[0]).toFixed(2)}`);
  const pngs = fs.statSync(verdad).isDirectory() ? fs.readdirSync(verdad).filter((x) => x.endsWith('.png')).map((x) => '/verdad/' + x) : [];
  let mejor = null;
  for (const u of pngs) { const d = JSON.parse(await b.eval(`banco.comparar(${JSON.stringify(u)}).then(JSON.stringify)`)); if (d && (!mejor || d.media < mejor.media)) mejor = { ...d, u }; }
  const base = path.join(salida, path.basename(dff, '.dff') + '-recomp');
  if (mejor) {
    fs.writeFileSync(base + '.png', Buffer.from(mejor.img.split(',')[1], 'base64'));
    fs.writeFileSync(base + '-dif.png', Buffer.from(mejor.dif.split(',')[1], 'base64'));
    console.log(`  vs Dolphin ${path.basename(mejor.u)} (${mejor.wRef}×${mejor.hRef}; ${pngs.length} candidatos): media ${mejor.media.toFixed(2)}/255, > 8: ${(mejor.malos * 100).toFixed(2)} %, máx ${mejor.max}; ${base}.png`);
  }
} finally { b.close(); srv.close(); }
