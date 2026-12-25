# uso: python3 banco-salto.py <copia de web/app/isla>/recomp/trabajador.js
# banco del longjmp suelto: cada cuadro puede volver a un punto al azar y rehacer (como red.paso), sin red. Lee el jmp_buf al fallar.
import sys;p=sys.argv[1];s=open(p).read()
a="      M._wp_cuadro();\n    }\n    const ms";assert s.count(a)==1
s=s.replace(a,"      azar(dibujar);\n    }\n    const ms")
a="const acciones = {\n  async iniciar(";assert s.count(a)==1
s=s.replace(a,r"""// xorshift: la misma partida en todos los navegadores
let sem = 12345, nC = 0, proximo = 40; const pts = new Map(), est = { vueltas: 0, rehechos: 0, exc: 0 };
const rnd = (n) => { sem ^= sem << 13; sem ^= sem >>> 17; sem ^= sem << 5; return (sem >>> 0) % n; };
function uno(que) {
  try { M._wp_cuadro(); } catch (e) {
    let d = String(e);
    if (e instanceof WebAssembly.Exception) {
      const W = M.HEAPU32 ?? new Uint32Array(M.HEAPU8.buffer), tag = M.wasmExports?.__c_longjmp ?? globalThis.__tagLJ;
      d += ` longjmp ${tag ? e.is(tag) : '?'}`;
      try { const arg = e.getArg(tag, 0), env = new Uint32Array(M.HEAPU8.buffer)[arg >> 2], w = [...new Uint32Array(M.HEAPU8.buffer, env - 32, 32)].map((x) => x.toString(16)); d += ` arg ${arg.toString(16)} env ${env.toString(16)} alrededor(-32) ${w.join(' ')}`; } catch (x) { d += ` sin arg: ${x}`; }
    }
    if (est.exc++ < 5) console.warn('[LJ]', que, 'cuadro', nC, JSON.stringify(est), 'MB', M.HEAPU8.length >> 20, d);
    if (est.exc >= 5) throw e;
  }
}
function azar(dibujar) {
  if (nC % 2 === 0) pts.set(nC, M._wp_guardar());
  if (nC >= proximo) {
    const prof = 1 + rnd(rnd(4) ? 12 : 46), b = [...pts.keys()].filter((k) => k <= nC - prof).pop();
    if (b !== undefined) {
      M._wp_restaurar(pts.get(b)); for (const k of [...pts.keys()]) if (k > b) pts.delete(k);
      M._wp_dibujar(0);
      for (let x = b; x < nC; x++) { if (x > b && x % 2 === 0) pts.set(x, M._wp_guardar()); uno('rehecho'); est.rehechos++; }
      if (nC % 2 === 0) pts.set(nC, M._wp_guardar());
      M._wp_dibujar(dibujar === false ? 0 : 1); est.vueltas++;
      while (M._wp_audio_leer(audioPtr, AUDIO_MAX) === AUDIO_MAX);
    }
    proximo = nC + 1 + rnd(+(self.LJ_CADA ?? 12));
  }
  if (nC % 300 === 0) M._wp_exportar();
  uno('normal'); nC++;
  const v = [...pts.keys()].filter((k) => k < nC - 120); if (v.length) { v.forEach((k) => pts.delete(k)); M._wp_olvidar_antes(pts.get(Math.min(...pts.keys()))); }
  if (nC % 1000 === 0) console.warn('[LJ] va', nC, JSON.stringify(est), 'huella', huella(), 'MB', M.HEAPU8.length >> 20);
}

const acciones = {
  async iniciar(""")
# la etiqueta sale de los exports del módulo principal
a="let audioPtr = 0;\n";assert s.count(a)==1
s=s.replace(a,a+r"""for (const k of ['instantiate', 'instantiateStreaming']) { const f = WebAssembly[k]; WebAssembly[k] = async (m, i) => { const x = await f.call(WebAssembly, m, i); globalThis.__tagLJ ??= (x.instance ?? x).exports.__c_longjmp; return x; }; }
""")
open(p,'w').write(s)
