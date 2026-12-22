// Ilustración de portada de /home/isla (propia del sitio: sin arte del disco). Dibuja una isla con volcán, palmeras y un camino de
// casillas en SVG y la guarda como WebP de 480, 864 y 1440 px (16∶9) en web/home/capturas/isla-<ancho>.webp.
//   node pipeline/isla/shell/portada.mjs           (con CHROME=<ruta> si no es el de siempre; en el Asus: ~/wsr/chrome-win.mjs)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../../server/config.js';
import { launch } from '../../../scripts/cdp.mjs';

const CASILLAS = ['#FFFFFF', '#FFB02E', '#FF6F5B', '#14A5E3', '#3DBB5C'];
// camino: curva de Bézier cúbica desde la orilla (abajo a la izquierda) hasta la falda del volcán
const B = (t, [a, b, c, d]) => { const u = 1 - t; return [0, 1].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]); };
const CURVA = [[250, 720], [520, 640], [1000, 800], [1130, 640]];
const tramo2 = [[1130, 640], [1230, 520], [900, 520], [800, 470]];
const casillas = [...Array.from({ length: 11 }, (_, i) => B(i / 10, CURVA)), ...Array.from({ length: 5 }, (_, i) => B((i + 1) / 5, tramo2))]
  .map(([x, y], i) => `<ellipse cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" rx="34" ry="19" fill="${CASILLAS[i % CASILLAS.length]}" stroke="#1D2024" stroke-width="6"/>`).join('');
const nube = (x, y, k = 1) => `<g transform="translate(${x} ${y}) scale(${k})" fill="#fff" stroke="#8FD6F7" stroke-width="5"><circle cx="0" cy="0" r="38"/><circle cx="44" cy="-14" r="46"/><circle cx="96" cy="2" r="34"/><rect x="-38" y="0" width="172" height="34" rx="17" stroke="none"/></g>`;
const palma = (x, y, k = 1) => `<g transform="translate(${x} ${y}) scale(${k})" stroke="#1D2024" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
  <path d="M0 0c-6-50-2-100 14-150" fill="none"/>
  <path d="M14-150c-30-40-80-44-118-16 40-8 78 0 118 16Zm0 0c10-52 56-76 104-60-44 4-80 28-104 60Zm0 0c40-24 86-14 112 26-34-20-72-28-112-26Zm0 0c-26-34-24-76 4-104-8 38 0 72-4 104Z" fill="#3DBB5C"/>
  <circle cx="6" cy="-140" r="9" fill="#FFB02E"/><circle cx="26" cy="-136" r="9" fill="#FFB02E"/></g>`;
export const svg = (w = 1440, h = 810) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1440 810">
<defs><linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8FD6F7"/><stop offset=".7" stop-color="#E2F5FD"/></linearGradient>
<linearGradient id="mar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#45BDEE"/><stop offset="1" stop-color="#0A87C4"/></linearGradient></defs>
<rect width="1440" height="810" fill="url(#cielo)"/>
<circle cx="1190" cy="150" r="74" fill="#FFB02E" stroke="#1D2024" stroke-width="7"/>
${nube(150, 170)}${nube(620, 96, .8)}${nube(1000, 300, .7)}
<path d="M0 520c120-30 240-30 360 0s240 30 360 0 240-30 360 0 240 30 360 0V810H0Z" fill="url(#mar)"/>
<g fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="6" stroke-linecap="round"><path d="M60 690c40-14 80-14 120 0"/><path d="M1180 740c40-14 80-14 120 0"/><path d="M1020 560c30-10 60-10 90 0"/><path d="M110 580c30-10 60-10 90 0"/><path d="M640 770c40-14 80-14 120 0"/></g>
<!-- volcán -->
<path d="M470 600L640 250h160L970 600Z" fill="#00658E" stroke="#1D2024" stroke-width="8" stroke-linejoin="round"/>
<path d="M640 250c4-30 36-48 80-48s76 18 80 48Z" fill="#FF6F5B" stroke="#1D2024" stroke-width="7" stroke-linejoin="round"/>
<path d="M690 252l-12 54 28-20 12 46 22-52 18 30 10-58" fill="none" stroke="#FF9D1C" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
<g fill="#fff" stroke="#8FD6F7" stroke-width="5"><circle cx="740" cy="160" r="26"/><circle cx="770" cy="118" r="20"/><circle cx="800" cy="82" r="14"/></g>
<!-- isla -->
<ellipse cx="720" cy="660" rx="560" ry="140" fill="#F6D58E" stroke="#1D2024" stroke-width="8"/>
<ellipse cx="720" cy="630" rx="500" ry="110" fill="#3DBB5C" stroke="#1D2024" stroke-width="8"/>
${casillas}
<!-- tesoro en la cima del camino -->
<g transform="translate(780 400)" stroke="#1D2024" stroke-width="6" stroke-linejoin="round"><rect x="-34" y="-22" width="68" height="44" rx="8" fill="#A9611A"/><path d="M-34 -22a34 24 0 0 1 68 0Z" fill="#C97A25"/><rect x="-8" y="-12" width="16" height="22" rx="4" fill="#FFB02E"/></g>
${palma(250, 600)}${palma(1190, 590, .85)}
</svg>`;

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = path.join(ROOT, 'web', 'home', 'capturas');
  const b = await launch({ width: 1440, height: 810, log: false });
  try {
    for (const w of [480, 864, 1440]) {
      const h = Math.round(w * 9 / 16);
      await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await b.goto('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg(w, h)));
      const r = await b.send('Page.captureScreenshot', { format: 'webp', quality: 86 });
      fs.writeFileSync(path.join(out, `isla-${w}.webp`), Buffer.from(r.data, 'base64'));
      console.log('isla-' + w + '.webp', fs.statSync(path.join(out, `isla-${w}.webp`)).size, 'bytes');
    }
  } finally { b.close(); }
}
