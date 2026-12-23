// Determinismo Node = Chrome = WebKit del wasm con pila única (docs/isla/ESTADO-WASM.md § 3): el mismo build enlazado para la web
// (-sENVIRONMENT=web,worker, ver enlazar-web en ESTADO-WASM.md) corre N cuadros en un trabajador de Chromium y de WebKit (Playwright) con
// la sesión grabada y compara la huella cada `cada` cuadros con la referencia de Node (salida de probar-wasm.mjs: «cuadro N huella H»).
//   node pipeline/isla/recomp/estado/probar-navegador.mjs <dir del build web> <referencia de Node> [cuadros=1800] [cada=60]
//   DISCO=~/WiiPartyRE/disc  SESION=<.wpin>  PW=~/pw/node_modules/playwright  NAVEGADORES=chromium,webkit
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const [build, refArchivo, cuadrosTxt = '1800', cadaTxt = '60'] = process.argv.slice(2);
const DISCO = process.env.DISCO ?? `${os.homedir()}/WiiPartyRE/disc`;
const SESION = process.env.SESION;
const PW = process.env.PW ?? `${os.homedir()}/pw/node_modules/playwright`;
const navegadores = (process.env.NAVEGADORES ?? 'chromium,webkit').split(',');
const referencia = new Map(fs.readFileSync(refArchivo, 'utf8').split('\n').map((l) => l.match(/^cuadro (\d+) huella ([0-9a-f]{16})/)).filter(Boolean).map((m) => [+m[1], m[2]]));
const lista = [];
(function recorrer(dir, rel) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const r = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) recorrer(path.join(dir, e.name), r); else lista.push(r); } })(DISCO, '');
const tipos = { '.js': 'text/javascript', '.wasm': 'application/wasm', '.html': 'text/html', '.json': 'application/json' };
const servidor = http.createServer((q, s) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  let archivo;
  if (u === '/') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end('<!doctype html><title>isla</title>'); }
  if (u === '/manifiesto.json') { s.writeHead(200, { 'content-type': 'application/json' }); return s.end(JSON.stringify(lista)); }
  if (u === '/trabajador.js') archivo = new URL('./navegador/trabajador.js', import.meta.url).pathname;
  else if (u === '/sesion.wpin') archivo = SESION;
  else if (u.startsWith('/wasm/')) archivo = path.join(build, path.basename(u));
  else if (u.startsWith('/disco/')) archivo = path.join(DISCO, u.slice(7));
  if (!archivo || !fs.existsSync(archivo) || u.includes('..')) { s.writeHead(404); return s.end(); }
  const tam = fs.statSync(archivo).size, cab = { 'content-type': tipos[path.extname(archivo)] ?? 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'no-store' };
  const rango = q.headers.range?.match(/bytes=(\d+)-(\d*)/);
  if (rango) {
    const a = +rango[1], b = Math.min(tam - 1, rango[2] ? +rango[2] : tam - 1);
    s.writeHead(206, { ...cab, 'content-range': `bytes ${a}-${b}/${tam}`, 'content-length': b - a + 1 });
    if (q.method === 'HEAD') return s.end();
    return fs.createReadStream(archivo, { start: a, end: b }).pipe(s);
  }
  s.writeHead(200, { ...cab, 'content-length': tam });
  if (q.method === 'HEAD') return s.end();
  fs.createReadStream(archivo).pipe(s);
});
await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${servidor.address().port}/`;
const pw = createRequire(import.meta.url)(PW);
const env = { WP_DETERMINISTIC: '1', WP_DETERMINISTIC_TURBO: '1', ...(SESION ? { WP_INPUT_REPLAY: '/sesion.wpin' } : {}) };
let fallos = 0;
for (const nombre of navegadores) {
  const nav = await pw[nombre].launch({ args: nombre === 'chromium' ? ['--mute-audio'] : [] });
  const pagina = await nav.newPage();
  await pagina.goto(url);
  const resultado = await pagina.evaluate(({ cuadros, cada, env }) => new Promise((listo) => {
    const t = new Worker('/trabajador.js', { type: 'module' }), huellas = [];
    t.onmessage = ({ data }) => { if (data.error || data.fin) listo({ ...data, huellas }); else huellas.push([data.cuadro, data.huella]); };
    t.onerror = (e) => listo({ error: e.message, huellas });
    t.postMessage({ cuadros, cada, env });
  }), { cuadros: +cuadrosTxt, cada: +cadaTxt, env });
  await nav.close();
  let iguales = 0, primero = null;
  for (const [c, h] of resultado.huellas) { if (referencia.get(c) === h) iguales++; else primero ??= c; }
  if (resultado.error || primero !== null) fallos++;
  console.log(`${nombre}: ${iguales}/${resultado.huellas.length} huellas iguales a Node${primero !== null ? `, primera distinta en el cuadro ${primero}` : ''}` +
    (resultado.p50 ? `; p50 ${resultado.p50.toFixed(2)} ms, p95 ${resultado.p95.toFixed(2)} ms` : '') + (resultado.error ? `\n  error: ${resultado.error}` : ''));
}
servidor.close();
process.exit(fallos ? 1 : 0);
