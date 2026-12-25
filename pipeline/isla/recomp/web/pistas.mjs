// SPDX-License-Identifier: GPL-3.0-only
// isla-aventura · pistas de rama (isla-iphone, recorte 13). Paso posterior al enlace, sin recompilar; empaquetar.sh lo corre con PISTAS=1.
// pistas.mjs <carpeta del build> <carpeta de salida> [símbolos]: agrega a wiiparty.wasm y a rel/*.wasm la sección metadata.code.branch_hint.
// Son solo metadatos: el código queda igual. Hace falta porque el clang de emsdk todavía no la emite ([[unlikely]] se pierde al generar wasm)
// y sin ella el navegador deja los caminos lentos en medio del código rápido y les reserva registros. La leen Chrome 137 y Safari 16.
// Lenta = rama que llega en línea recta a una función de FRIAS o a tocar g_taken_resume_address (la reanudación).
import fs from 'node:fs';
const [de, a, simbolos] = process.argv.slice(2);
const FRIAS = /^_ZN2wp(\d+((read|write)\d+_slow|frame_slow|log_page|bad_resume|unresolved_jump|unsupported_instruction|illegal_instruction|poll_interrupts|(load|store)_quantized_general|trap)\w*$|4mmio)|^(abort|__cxa_throw|_ZSt9terminatev|_ZNSt3__2\d+__throw_\w+|_ZNKSt3__2\d+__\w*__throw_\w+|_ZdlPv\w*)$/;
let b, p; const u = () => { let r = 0, s = 0, x; do { x = b[p++]; r += (x & 127) * 2 ** s; s += 7; } while (x > 127); return r; };
const txt = () => { const n = u(), t = b.toString('latin1', p, p + n); p += n; return t; };
const lim = () => { const f = u(); u(); if (f & 1) u(); };
const leb = (v) => { const r = []; do { r.push((v & 127) | (v > 127 ? 128 : 0)); v = Math.floor(v / 128); } while (v); return Buffer.from(r); };
// pasa una instrucción; deja en A (llamada, índice, const o desplazamiento) lo que haga falta
let A = 0, D = 0;
const paso = () => {
  const o = b[p++]; A = -1; D = -1;
  if (o === 2 || o === 3 || o === 4 || o === 6) { if (b[p] === 0x40 || (b[p] >= 0x6f && b[p] < 0x80) || b[p] === 0x7b) p++; else u(); }
  else if (o === 0x1f) { if (b[p] === 0x40 || b[p] >= 0x6f && b[p] < 0x80) p++; else u(); for (let c = u(); c--;) { const k = b[p++]; if (k < 2) u(); u(); } }
  else if (o === 0x0c || o === 0x0d || o === 7 || o === 8 || o === 9 || o === 0x18) A = u();
  else if (o === 0x0e) { for (let c = u(); c--;) u(); u(); }
  else if (o === 0x10 || o === 0x12 || (o >= 0x20 && o <= 0x26) || o === 0xd2) A = u();
  else if (o === 0x11 || o === 0x13) { u(); u(); }
  else if (o === 0x1c) { for (let c = u(); c--;) p++; }
  else if (o >= 0x28 && o <= 0x3e) { const al = u(); if (al & 64) u(); D = u(); }
  else if (o === 0x3f || o === 0x40 || o === 0xd0) p++;
  else if (o === 0x41) { A = 0; let s = 0, x; do { x = b[p++]; A |= (x & 127) << s; s += 7; } while (x > 127); }
  else if (o === 0x42) { while (b[p++] > 127); }
  else if (o === 0x43) p += 4; else if (o === 0x44) p += 8;
  else if (o === 0xfc) { const k = u(); if (k >= 8) { if (k === 8 || k === 10 || k === 12 || k === 14) { u(); u(); } else u(); } }
  else if (o === 0xfd) { const k = u(); if (k <= 11 || k === 92 || k === 93) { u(); D = u(); } else if (k === 12 || k === 13) p += 16; else if (k >= 21 && k <= 34) p++; else if (k >= 84 && k <= 91) { u(); D = u(); p++; } }
  else if (o > 0xd2 || (o > 0xc4 && o < 0xd0) || (o > 0x13 && o < 0x18) || (o > 0x1c && o < 0x20 && o !== 0x1f) || o === 0x27) throw new Error(`código ${o.toString(16)} en ${p}`);
  return o;
};
const CORTE = new Set([0, 4, 5, 7, 8, 9, 0x0a, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f, 0x12, 0x13, 0x18, 0x19]);
const TOMADA = '_ZN2wp22g_taken_resume_addressE';
let dir = -1;   // su dirección fija, sacada del módulo principal
const pistas = (ent, sal, simb) => {
b = fs.readFileSync(ent); p = 8;
const frias = new Set(), pon = (i, n) => { if (FRIAS.test(n)) frias.add(i); };
const fijas = []; let nf = 0, ng = 0, gDir = -1, iniCod = -1, finCod = 0, posSec = 0;
if (simb) for (const l of fs.readFileSync(simb, 'latin1').split('\n')) { const k = l.indexOf(':'); if (k > 0) pon(+l.slice(0, k), l.slice(k + 1)); }
while (p < b.length) {
  const s0 = p, t = b[p++], n = u(), fin = p + n;
  if (t === 2) for (let c = u(); c--;) { const m = txt(), nom = txt(), q = b[p++]; if (q === 0) { u(); pon(nf++, nom); } else if (q === 1) { p++; lim(); } else if (q === 2) lim(); else if (q === 3) { p += 2; if (m === 'GOT.mem' && nom === TOMADA) gDir = ng; ng++; } else { p++; u(); } }
  else if (t === 6) for (let c = u(); c--;) { p += 2; fijas[ng++] = b[p] === 0x41 ? (paso(), A) : -1; while (b[p++] !== 0x0b); }
  else if (t === 7) for (let c = u(); c--;) { const nom = txt(), q = b[p++], i = u(); if (q === 0) pon(i, nom); else if (q === 3 && nom === TOMADA) dir = fijas[i]; }
  else if (t === 10) { posSec = s0; iniCod = p; finCod = fin; }
  p = fin;
}
const funs = []; let total = 0, ramas = 0; p = iniCod;
const cuantas = u();
for (let k = 0; k < cuantas; k++) {
  const tam = u(), ini = p, fin = p + tam, op = [], pila = [];
  for (let c = u(); c--;) { u(); if (b[p] === 0x63 || b[p] === 0x64) { p++; } p++; }
  while (p < fin) {   // [posición, código, fría aquí, fin del bloque]
    const q = p, o = paso(), i = op.length;
    const f = o === 0x10 ? frias.has(A) : (o === 0x23 && A === gDir) || (dir > 0 && (D === dir || (o === 0x41 && A === dir)));
    op.push([q, o, f, o === 0x0d ? A : -1, -1]);
    if (o === 2 || o === 3 || o === 4 || o === 6 || o === 0x1f) pila.push(i);
    else if (o === 5) op[pila[pila.length - 1]][3] = i;
    else if ((o === 0x0b || o === 0x18) && pila.length) op[pila.pop()][4] = i;
    else if (o === 0x0d) { const d = pila[pila.length - 1 - A]; op[i][4] = d === undefined || op[d][1] === 3 ? -1 : d; }
  }
  if (p !== fin) throw new Error(`función ${k} mal leída`);
  const fria = (i) => { for (; i < op.length; i++) { if (op[i][2]) return true; if (CORTE.has(op[i][1])) return false; } return false; };
  const h = [];
  for (let i = 0; i < op.length; i++) {
    const [q, o, , x, y] = op[i]; if (o !== 4 && o !== 0x0d) continue; ramas++;
    let v = -1;
    if (o === 4) v = fria(i + 1) ? 0 : x > 0 && fria(x + 1) ? 1 : -1;
    else v = fria(i + 1) ? 1 : y >= 0 && fria(op[y][4] + 1) ? 0 : -1;
    if (v >= 0) h.push(leb(q - ini), Buffer.from([1, v]));
  }
  if (h.length) { total += h.length / 2; funs.push(leb(nf + k), leb(h.length / 2), ...h); }
}
const nom = Buffer.from('metadata.code.branch_hint');
let nFun = 0; { let i = 0; while (i < funs.length) { nFun++; let n = 0, s = 1; for (const x of funs[i + 1]) { n += (x & 127) * s; s *= 128; } i += 2 + 2 * n; } }
const todo = Buffer.concat([leb(nom.length), nom, leb(nFun), ...funs]);
fs.writeFileSync(sal, Buffer.concat([b.subarray(0, posSec), Buffer.from([0]), leb(todo.length), todo, b.subarray(posSec)]));
console.log(ent.split('/').pop(), 'ramas', ramas, 'pistas', total);
};
fs.mkdirSync(`${a}/rel`, { recursive: true });
pistas(`${de}/wiiparty.wasm`, `${a}/wiiparty.wasm`, simbolos);
if (dir < 0) throw new Error('falta g_taken_resume_address en el módulo principal');
for (const f of fs.readdirSync(`${de}/rel`)) if (f.endsWith('.wasm')) pistas(`${de}/rel/${f}`, `${a}/rel/${f}`);
