// SPDX-License-Identifier: GPL-3.0-or-later
// ms por cuadro, huellas y rollback del wasm de Wii Party (variante de medición enlazada con pre-memfs.js), igual en Node y en jsc
// (el motor del iPhone; en el Neo, candado neo-iphone):
//   node correr.mjs <dir con wiiparty.js> <lista> [cuadros=1800] [cada=300] [rollback=N:K]
//   jsc -m correr.mjs -- <dir> <lista> [cuadros] [cada] [rollback] [WP_X=1,WP_Y=2]   (en jsc, desde la carpeta del build)
// <lista>: una ruta por línea relativa a la carpeta de la lista (sys/…, files/… del disco y la sesión .wpin, que debe terminar en
// .wpin); se cargan en MEMFS bajo /disco y /sesion.wpin. Salida comparable a probar-wasm.mjs («cuadro N huella H»).
globalThis.TextDecoder ??= class { decode(b) { let s = ''; for (const x of b ?? []) s += String.fromCharCode(x); return s; } };
const jsc = typeof readFile === 'function';
if (jsc) globalThis.console ??= { log: print, warn: print, error: print };  // jsc no trae console (el glue a veces lo arma, a veces no)
const args = jsc ? [...(globalThis.scriptArgs ?? globalThis.arguments)] : process.argv.slice(2);
const [dir, lista, cuadrosTxt = '1800', cadaTxt = '300', rollback, extra = ''] = args;
const fs = jsc ? null : await import('node:fs');
const leer = (p) => (jsc ? new Uint8Array(readFile(p, 'binary')) : new Uint8Array(fs.readFileSync(p)));
const texto = (p) => (jsc ? readFile(p) : fs.readFileSync(p, 'utf8'));
const ahora = jsc ? () => preciseTime() * 1000 : () => performance.now();
const base = lista.slice(0, lista.lastIndexOf('/') + 1);
const rutas = texto(lista).split('\n').map((s) => s.trim()).filter(Boolean);
// uno a la vez (un generador): MEMFS copia cada archivo y el original queda suelto; sin dos copias de todo el disco a la vez
globalThis.ISLA_ARCHIVOS = (function* () { for (const r of rutas) yield [r.endsWith('.wpin') ? '/sesion.wpin' : `/disco/${r}`, leer(base + r)]; })();
globalThis.ISLA_ENV = { WP_DETERMINISTIC: '1', WP_DETERMINISTIC_TURBO: '1', WP_SAVE_BACKUPS: '0', WP_INPUT_REPLAY: '/sesion.wpin',
  ...Object.fromEntries(extra.split(',').filter(Boolean).map((kv) => kv.split('='))) };
const crear = (await import(`${dir}/wiiparty.js`)).default;
const M = await crear({ wasmBinary: leer(`${dir}/wiiparty.wasm`), print: () => {}, printErr: (t) => /released|cannot load|loaded .*rel/.test(t) && console.log(`  [wasm] ${t}`) });
globalThis.ISLA_ARCHIVOS = null;
globalThis.ISLA_SOLTADOS = [];   // los REL que el runtime descarga (WeakRef), para ver si el motor los recoge
const huella = () => ((BigInt(M._wp_huella(1) >>> 0) << 32n) | BigInt(M._wp_huella(0) >>> 0)).toString(16).padStart(16, '0');
const t0 = ahora();
const r = M.ccall('wp_iniciar', 'number', ['string', 'string'], ['/disco', '/nand/nand']);
if (r) throw new Error(`wp_iniciar: ${r}`);
console.log(`iniciado en ${(ahora() - t0).toFixed(0)} ms`);
let n = 0;
const cuadro = () => { globalThis.ISLA_CUADRO = ++n; const a = ahora(); M._wp_cuadro(); return ahora() - a; };
const pct =(t, q) => t[Math.min(t.length - 1, Math.floor(q * t.length))].toFixed(2);
const ciclos = extra.split(',').find((x) => x.startsWith('ISLA_CICLOS='))?.slice(12);
if (ciclos) {
  // ISLA_CICLOS=N:desde:hasta — juega hasta «desde», guarda un punto y repite N veces «desde → hasta» volviendo al punto: cada vuelta
  // vuelve a cargar y descargar los REL del tramo (prueba de memoria de muchas visitas a minijuegos sin un guion largo)
  const [nc, desde, hasta] = ciclos.split(':').map(Number);
  for (let i = 1; i <= desde; i++) {
    cuadro();
    if (i % 1500 === 0 && extra.includes('ISLA_GC=1')) { await new Promise((ok) => setTimeout(ok, 0)); if (jsc) fullGC(); else globalThis.gc?.(); }
  }
  let punto = M._wp_guardar();
  for (let v = 1; v <= nc; v++) {
    for (let i = desde; i < hasta; i++) cuadro();
    await new Promise((ok) => setTimeout(ok, 0));
    if (jsc) fullGC(); else globalThis.gc?.();
    const s = globalThis.ISLA_SOLTADOS ?? [];
    console.log(`vuelta ${v}: cuadro ${hasta} huella ${huella()} · REL descargados ${s.length}, aún vivos ${s.filter(([, w]) => w.deref()).length}${jsc ? '' : ` · rss ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB`}`);
    M._wp_restaurar(punto);
    punto = M._wp_guardar();
  }
} else if (rollback?.startsWith('red=')) {
  // red=D:C:V — el costo del rollback de la red (web/app/isla/net/rollback.js, docs/isla/EN-LINEA.md § Costo): en cada cuadro c llega un
  // registro ajeno D cuadros tarde → vuelve al último punto ≤ c − D, rehace hasta c sin dibujar (wp_dibujar(0)), con un punto cada C
  // cuadros, y simula c con dibujo; libera los puntos de más de V cuadros (wp_olvidar_antes). D = 0: sin rollback (la base, con los
  // mismos puntos). ms por cuadro = todo lo de ese cuadro (volver + rehechos + puntos + el nuevo); por tramo de `cada` cuadros
  const [D, C, V] = rollback.slice(4).split(':').map(Number);
  const N = +cuadrosTxt, cada = +cadaTxt, tiempos = [], puntos = new Map();
  const dibujar = (si) => M._wp_dibujar?.(si ? 1 : 0);
  const simular = (c, dib) => { if (c % C === 0) puntos.set(c, M._wp_guardar()); dibujar(dib); globalThis.ISLA_CUADRO = n = c + 1; M._wp_cuadro(); };
  let rehechos = 0, tramo = 0;
  for (let c = 0; c < N; c++) {
    const a = ahora();
    if (D > 0 && c >= D) {
      let base = -1;
      for (const k of puntos.keys()) if (k <= c - D && k > base) base = k;
      M._wp_restaurar(puntos.get(base));
      for (const k of puntos.keys()) if (k > base) puntos.delete(k);   // restaurar invalida los posteriores (state::rewind)
      for (let x = base; x < c; x++) simular(x, false);
      rehechos += c - base; tramo += c - base;
    }
    simular(c, true);
    const viejo = [...puntos.keys()].filter((k) => k < c - V);
    if (viejo.length) { for (const k of viejo) puntos.delete(k); if (puntos.size) M._wp_olvidar_antes?.(puntos.get(Math.min(...puntos.keys()))); }
    tiempos.push(ahora() - a);
    if ((c + 1) % cada === 0) {
      const t = tiempos.slice(-cada).sort((x, y) => x - y);
      console.log(`cuadro ${c + 1} huella ${huella()} · tramo p50 ${pct(t, 0.5)} p95 ${pct(t, 0.95)} p99 ${pct(t, 0.99)} máx ${pct(t, 1)} ms · rehechos/cuadro ${(tramo / cada).toFixed(2)} · puntos ${puntos.size}`);
      tramo = 0;
    }
  }
  const media = tiempos.reduce((s, x) => s + x, 0) / N;
  tiempos.sort((x, y) => x - y);
  console.log(`red D=${D} C=${C} V=${V}: ${N} cuadros · p50 ${pct(tiempos, 0.5)} p95 ${pct(tiempos, 0.95)} p99 ${pct(tiempos, 0.99)} media ${media.toFixed(2)} ms · rehechos/cuadro ${(rehechos / N).toFixed(2)}`);
} else if (rollback) {
  const [n, k] = rollback.split(':').map(Number);
  for (let i = 0; i < n; i++) cuadro();
  const primero = M._wp_guardar(), huellas = [];
  let marcar = 0, correr = 0;
  for (let i = 0; i < k; i++) {
    correr += cuadro();
    huellas.push(huella());
    const a = ahora(); M._wp_guardar(); marcar += ahora() - a;
  }
  const a = ahora(); M._wp_restaurar(primero); const volver = ahora() - a;
  let iguales = 0;
  for (let i = 0; i < k; i++) { cuadro(); if (huella() === huellas[i]) iguales++; M._wp_guardar(); }
  console.log(`rollback: ${iguales}/${k} iguales; marcar ${(marcar / k).toFixed(3)} ms/cuadro, volver ${volver.toFixed(2)} ms, correr ${(correr / k).toFixed(2)} ms/cuadro`);
} else {
  const N = +cuadrosTxt, cada = +cadaTxt, tiempos = [];
  // PERFIL=desde:hasta:archivo[,desde:hasta:archivo…] (solo Node): perfil de CPU de V8 de esos cuadros
  const ventanas = (jsc ? '' : process.env.PERFIL ?? '').split(',').filter(Boolean).map((v) => v.split(':'));
  const insp = ventanas.length ? new (await import('node:inspector')).Session() : null;
  const enviar = (m, p) => new Promise((ok) => insp.post(m, p, (e, r) => ok(r)));
  if (insp) { insp.connect(); await enviar('Profiler.enable'); await enviar('Profiler.setSamplingInterval', { interval: 200 }); }
  for (let i = 1; i <= N; i++) {
    for (const [desde, hasta, archivo] of insp ? ventanas : []) {
      if (i === +desde) await enviar('Profiler.start');
      if (i === +hasta) fs.writeFileSync(archivo, JSON.stringify((await enviar('Profiler.stop')).profile));
    }
    tiempos.push(cuadro());
    if (i % cada === 0) {
      // ISLA_SOLTAR_REL=1: borra de MEMFS el .wasm de cada REL ya enlazado (como una caché acotada en el trabajador web)
      if (extra.includes('ISLA_SOLTAR_REL=1')) for (const [, nombre] of globalThis.ISLA_RELS ?? []) try { globalThis.ISLA_FS.unlink(`/disco/rel/${nombre}.wasm`); } catch { /* ya no está */ }
      if (extra.includes('ISLA_GC=1')) {   // diagnóstico: ¿el pico es basura de JS? ¿se recogen los REL descargados?
        await new Promise((ok) => setTimeout(ok, 0));   // un WeakRef no se suelta dentro del mismo trabajo
        if (jsc) fullGC(); else globalThis.gc?.();
        const s = globalThis.ISLA_SOLTADOS ?? [];
        if (s.length) console.log(`  REL descargados ${s.length}, aún vivos: ${s.filter(([, w]) => w.deref()).map(([r]) => r).join(' ') || 'ninguno'}`);
      }
      const t = tiempos.slice(-cada).sort((x, y) => x - y);
      const rels = (globalThis.ISLA_RELS ?? []).filter(([c]) => c > i - cada).map(([c, r]) => `${r}@${c}`).join(' ');
      console.log(`cuadro ${i} huella ${huella()} · tramo p50 ${pct(t, 0.5)} p95 ${pct(t, 0.95)} máx ${pct(t, 1)} ms${jsc ? ` · montón JS ${(gcHeapSize() / 1048576).toFixed(0)} MB` : ` · externa ${(process.memoryUsage().external / 1048576).toFixed(0)} MB`}${rels && ` · ${rels}`}`);
    }
  }
  const media = tiempos.reduce((s, x) => s + x, 0) / N;
  tiempos.sort((x, y) => x - y);
  if (!jsc) {
    globalThis.gc?.();
    const m = process.memoryUsage(), mb = (x) => (x / 1048576).toFixed(0);
    console.log(`memoria (MB): rss ${mb(m.rss)}, montón JS ${mb(m.heapUsed)}, externa ${mb(m.external)} (ArrayBuffer ${mb(m.arrayBuffers)})`);
    // RSS por región (Linux): la memoria del wasm es la reserva de ≥ 4 GB; el código compilado, las regiones r-x anónimas
    const regiones = [];
    let r = null;
    for (const l of fs.readFileSync('/proc/self/smaps', 'utf8').split('\n')) {
      const c = /^([0-9a-f]+)-([0-9a-f]+) (\S+) \S+ \S+ \S+ ?(.*)$/.exec(l);
      if (c) regiones.push(r = { tam: (parseInt(c[2], 16) - parseInt(c[1], 16)) / 1048576, perm: c[3], nombre: c[4].trim(), rss: 0 });
      else if (r && l.startsWith('Rss:')) r.rss = parseInt(l.slice(4)) / 1024;
    }
    const grupo = (g) => g.tam >= 4096 ? 'memoria del wasm (reserva ≥ 4 GB)' : g.nombre ? g.nombre.split('/').pop() : g.perm.includes('x') ? 'anónima r-x (código JIT)' : 'anónima rw (montones)';
    const suma = {};
    for (const g of regiones) suma[grupo(g)] = (suma[grupo(g)] ?? 0) + g.rss;
    console.log('regiones más grandes (MB, rss/tamaño perm): ' + [...regiones].sort((x, y) => y.rss - x.rss).slice(0, 8).map((g) => `${g.rss.toFixed(0)}/${g.tam.toFixed(0)} ${g.perm}${g.nombre ? ' ' + g.nombre.split('/').pop() : ''}`).join(' · '));
    console.log('RSS por región (MB): ' + Object.entries(suma).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(' · '));
  }
  console.log(`${N} cuadros: p50 ${pct(tiempos, 0.5)} ms, p95 ${pct(tiempos, 0.95)} ms, p99 ${pct(tiempos, 0.99)} ms, media ${media.toFixed(2)} ms; total ${((ahora() - t0) / 1000).toFixed(1)} s`);
}
// ISLA_ESPERA=1 (jsc): GC y 25 s de espera al final para mirar el proceso con vmmap/footprint
if (jsc && extra.includes('ISLA_ESPERA=1')) { fullGC(); console.log('esperando'); const fin = ahora() + 25000; while (ahora() < fin); }
