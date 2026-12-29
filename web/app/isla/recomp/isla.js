// Isla Aventura (GPL-3.0) · crearIsla: la única puerta entre el sitio y wiiparty-recomp en WebAssembly (docs/isla/RECOMP.md § Interfaz).
// El juego corre en un trabajador (trabajador.js); aquí solo hay mensajes, el lienzo transferido y la salida de audio.
// Dibujo: WebGL2 en el trabajador (lienzo transferido) si el navegador lo permite; si no (WebKit sin WebGL2 en OffscreenCanvas),
// el trabajador graba las llamadas GL de cada cuadro y la página las reproduce en su WebGL2 (../gx/gl-remoto.js, docs/isla/GX.md).
import { tamanoGX } from '../../engine/fsr-gl.js';
import { crearSalida } from '../audio/salida.js';
import { crearEstirado } from '../audio/estirado.js';
import { infoContexto, crearReproductor, webgl2EnTrabajador } from '../gx/gl-remoto.js';

const ENV = {
  WP_DETERMINISTIC: '1',        // tiempo virtual: la misma huella en todos los navegadores
  WP_DETERMINISTIC_TURBO: '1',  // sin esperas dentro del trabajador: el ritmo lo pone quien llama a cuadro()
  WP_DETERMINISM_PROFILE: '1',  // consola canónica (sin guardado ni Mii locales del runtime)
  WP_HEADLESS: '1',
  WP_SAVE_BACKUPS: '0',
  WP_REL_DIR: '/rel',
  WP_REL_RETENER: 'mr001,mr011,inst,loading',   // REL que no se descargan al desenlazarse (rend/2: memoria del iPhone)
  WP_GPU_TL: '0',               // T&L en la CPU (el camino del nativo): la paleta de matrices en textura corta el pase de la GPU en cada dibujo (RENDIMIENTO.md)
  WP_RECONNECT_ON_POINTER: '0', // mejora de PC que no es del original y separa las pantallas en línea (la conecta A, como en la Wii)
};

export async function crearIsla({
  base = '/assets/isla/recomp/',  // wiiparty.js, wiiparty.wasm, rel/<nombre>.wasm, rel/lista.json
  disco = '/assets/isla/disco/',  // archivos del disco + manifiesto.json
  idioma = 'es',
  canvas = null,                  // HTMLCanvasElement (WebGL2) o null = sin imagen
  sonido = null,                  // AudioContext (creado con un gesto) o null = en silencio
  sesion = null,                  // URL de un .wpin (pruebas): reemplaza la entrada
  env = {},                       // WP_* extra (pruebas y diagnóstico)
  dibujo = 'auto',                // 'trabajador' | 'pagina' | 'auto' (?isla=dibujo-pagina fuerza 'pagina')
  archivos = {},                  // NAND de la cuenta: ruta → Uint8Array ('title/00010000/53555045/data/wiiparty.bin', 'shared2/menu/FaceLib/RFL_DB.dat')
  alGuardar = null,               // (Uint8Array) => void: el juego dejó su guardado definitivo
  arranque = null,                // {humanos 1–4, nivel 0–4, mii: [4 × u32], nueva, mg?, solo?}: entra directo al tablero de Isla (ESTADO-WASM § 4) o a ese minijuego
  alEvento = () => {},             // {tipo:'error'|'nueva'|'fin', …}
  graficos = null,                // {escala, muestras, cada}: calidad del dibujo (shell/graficos-isla.js); null = la original
  senal = null,                   // AbortSignal: corta el trabajador aunque todavía esté cargando (salir de la pantalla de carga)
} = {}) {
  if (senal?.aborted) throw new Error('cancelado');
  const trabajador = new Worker(new URL('./trabajador.js', import.meta.url), { type: 'module' });
  const pendientes = new Map();
  const sinGraficos = () => alEvento({ tipo: 'error', error: 'El navegador cerró los gráficos del juego (pasa al dejarlo mucho rato en segundo plano). Vuelve a entrar.' });
  senal?.addEventListener('abort', () => trabajador.terminate());
  let siguiente = 0;
  let gl = null, reproductor = null, capturado = null;
  // ?fps=1: desglose para el letrero (shell/play.js); se suma por respuesta y diag() lo entrega y lo reinicia
  const diagnostico = new URLSearchParams(location.search).get('fps') === '1';
  const D0 = () => ({ nuevos: 0, corre: 0, correMs: 0, puntos: 0, puntosMs: 0, vuelve: 0, vuelveMs: 0, copia: 0, copiaMs: 0, saltados: 0, rehechos: 0, audioFr: 0, precarga: 0, sincNombres: {}, resp: 0, ida: 0, planB: 0, planBCmds: 0, audio: 0, trabajo: 0, wasm: 0, gl: 0, glMs: 0, dibujos: 0, bytes: 0, sinc: 0, sincMs: 0, sombr: 0, dibujoMs: 0, dibujoKB: 0, disco: 0, discoKB: 0, discoMs: 0 });
  let D = D0(), fijo = { motivo: '' };
  trabajador.onmessage = ({ data }) => {
    if (data.sinGraficos) { sinGraficos(); return; }
    if (data.progreso) { alEvento({ tipo: 'progreso', ...data.progreso }); return; }
    const t = diagnostico ? performance.now() : 0;
    if (data.grabacion) {   // plan B: el cuadro grabado se dibuja aquí, en la misma tarea en que se lee la captura
      reproductor.ejecutar(data.grabacion);
      if (data.capturar) capturado = leerLienzo(gl);
      if (diagnostico) { D.planB += performance.now() - t; D.planBCmds += data.grabacion.cmds.length; }
    }
    if (!data.id) return;   // lo grabado por el segundo trabajador viene aparte de las respuestas
    if (data.capturar && capturado) { data.png = capturado; capturado = null; }
    const p = pendientes.get(data.id);
    pendientes.delete(data.id);
    if (data.diag) {
      const { ancho, alto, gpu, sincNombres, ...n } = data.diag;
      for (const k in sincNombres) D.sincNombres[k] = (D.sincNombres[k] ?? 0) + sincNombres[k];
      for (const k in n) D[k] += n[k];
      D.resp++; D.ida += t - p.t;
      Object.assign(fijo, { ancho, alto }, gpu ? { gpu } : {});
    }
    if (data.ok) p.resolver(data);
    else p.fallar(new Error(data.error));
  };
  trabajador.onerror = (e) => {   // lo que estaba en vuelo ya no va a contestar: quien espera se entera
    alEvento({ tipo: 'error', error: e.message });
    for (const p of pendientes.values()) p.fallar(new Error(e.message));
    pendientes.clear();
  };
  const llamar = (tipo, datos = {}, transferir = []) => new Promise((resolver, fallar) => {
    const id = ++siguiente;
    pendientes.set(id, { resolver, fallar, t: diagnostico ? performance.now() : 0 });
    trabajador.postMessage({ id, tipo, ...datos }, transferir);
  });

  const forzado = new URLSearchParams(location.search).get('isla') === 'dibujo-pagina';
  const t0 = performance.now();
  const bajar = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`no se pudo bajar el juego (error ${r.status})`); return r.json(); });
  const [lista, rels, enTrabajador, precargas] = await Promise.all([
    bajar(disco + 'manifiesto.json'),
    bajar(base + 'rel/lista.json'),
    canvas && dibujo === 'auto' && !forzado ? webgl2EnTrabajador().then((ok) => { fijo.deteccion = performance.now() - t0; return ok; }) : false,
    fetch(disco + 'precarga.json').then((r) => (r.ok ? r.json() : null), () => null).catch(() => null),   // opcional: precarga por escena
  ]);
  const modo = !canvas ? null : dibujo === 'auto' ? (enTrabajador ? 'trabajador' : 'pagina') : dibujo;
  // por qué se eligió el camino (lo muestra ?fps=1)
  fijo.motivo = modo !== 'pagina' ? '' : forzado ? '?isla=dibujo-pagina' : dibujo !== 'auto' ? 'pedido' : typeof OffscreenCanvas === 'undefined' ? 'sin OffscreenCanvas'
    : fijo.deteccion >= 2900 ? 'detección sin respuesta' : 'sin WebGL2 en trabajador';
  let info = null;
  if (modo === 'pagina') {   // los mismos atributos que video_web.cpp
    gl = canvas.getContext('webgl2', { alpha: false, depth: false, stencil: false, antialias: false, preserveDrawingBuffer: false,
      powerPreference: 'high-performance' });
    canvas.addEventListener('webglcontextlost', sinGraficos);
    if (gl) { reproductor = crearReproductor(gl); info = infoContexto(gl); }
    else alEvento({ tipo: 'error', error: 'este navegador no tiene WebGL2: el juego corre sin imagen' });
  }
  const lienzo = modo === 'trabajador' ? canvas.transferControlToOffscreen() : null;
  const envFinal = { ...ENV, WP_NET_LANGUAGE: idioma, ...(sesion ? { WP_INPUT_REPLAY: '/sesion.wpin' } : {}),
    ...(graficos ? { WP_SCALE: graficos.escala >= 1.5 ? '2' : '1' } : {}), ...env };   // un motor sin wp_graficos: escala entera, fija al empezar
  const abs = (u) => new URL(u, location.href).href;
  // copias: lo transferido queda desprendido y quien llama conserva sus bytes
  const pares = Object.entries(archivos).map(([ruta, bytes]) => [ruta, new Uint8Array(bytes).slice().buffer]);
  const inicio = await llamar('iniciar', { base: abs(base), disco: abs(disco), lista, rels, env: envFinal, canvas: lienzo, info, sesion: sesion && abs(sesion),
    archivos: pares, diagnostico, precargas, arranque }, [...(lienzo ? [lienzo] : []), ...pares.map(([, b]) => b)]);
  const calidad = graficos ? await llamar('graficos', graficos) : null;
  const salida = sonido ? await crearSalida({ contexto: sonido }).catch((e) => { console.warn('isla: sin sonido', e); return null; }) : null;   // sin sonido se puede jugar
  // si el juego va más lento que el tiempo real, el sonido se estira sin cambiar el tono en vez de cortarse (audio/estirado.js)
  const estirado = salida ? crearEstirado(salida) : null;

  const entradas = [null, null, null, null];
  const aceles = [null, null, null, null];
  return {
    arranque: inicio.arranque === true,
    calidadCompleta: calidad?.completo ?? null,   // false: motor anterior a wp_graficos (solo escala 1 o 2, fija al empezar)
    dibujo: gl ? 'pagina' : lienzo ? 'trabajador' : null,
    // muestra: Uint8Array(15) en el formato .wpin, o null = asiento desconectado; vale desde el próximo cuadro
    // acel (opcional): Int16Array(3 · n), n ≤ 4 muestras x, y, z (× 4096 = g) a 200 Hz para ese cuadro, de la más vieja a la más nueva
    entrada(asiento, muestra, acel = null) { entradas[asiento] = muestra ? muestra.slice(0, 15) : null; aceles[asiento] = acel ? Int16Array.from(acel.slice(0, 12)) : null; },
    // corre hasta el próximo retrace; dibujar=false para los cuadros que el rollback vuelve a simular
    // sonar: los cuadros sin dibujar del bucle local (saltar dibujo) sí suenan; los que el rollback rehace, no
    // saltar: cuadro de recuperación sin dibujar, salvo que copie el EFB a textura (entonces el trabajador lo rehace dibujando); suena
    async cuadro({ dibujar, captura, saltar = false, sonar = dibujar !== false } = {}) {
      const r = await llamar('cuadro', { entradas, aceles, dibujar, captura, saltar });
      const t = diagnostico ? performance.now() : 0;
      if (salida && sonar) estirado.cuadro(r.pcm, r.tasa);
      if (diagnostico) D.audio += performance.now() - t;
      if (r.guardado && alGuardar) alGuardar(new Uint8Array(r.guardado));
      for (const ev of r.eventos) if (ev.tipo === 'fundido') estirado?.colchon(ev.apaga);
      for (const ev of r.eventos) alEvento(ev);   // {tipo:'nueva'} y {tipo:'fin', puesto} de la partida local (eventos.js)
      return { ms: r.ms, png: r.png };
    },
    // tamaño del búfer de dibujo en píxeles (p. ej. el del lienzo en CSS × devicePixelRatio); el engine lo lee en cada cuadro
    tamano(ancho, alto, fsr) {
      if (gl) tamanoGX(canvas, ancho, alto, fsr);
      return llamar('tamano', { ancho, alto, fsr });
    },
    // la misma forma que la opción `graficos`; rige desde el cuadro siguiente (con calidadCompleta = false no cambia nada)
    graficos: (g) => llamar('graficos', g),
    huella: async () => (await llamar('huella')).huella,
    copiasSaltadas: async () => (await llamar('copiasSaltadas')).n,   // solo pruebas
    leer: async (pedidos) => (await llamar('leer', { pedidos })).valores,   // solo pruebas: memoria del juego, big endian
    guardar: async () => (await llamar('guardar')).punto,
    restaurar: (punto) => llamar('restaurar', { punto }),
    olvidarAntes: (punto) => llamar('olvidarAntes', { punto }),
    // en línea (net/enlinea.js): la red corre en el trabajador (net/trabajadorRed.js); aquí suena lo de los cuadros nuevos
    async red(tipo, datos = {}) {
      const r = await llamar('red.' + tipo, datos);
      if (salida) for (const pcm of r.pcm ?? []) estirado.cuadro([pcm], r.tasa);   // un trozo por cuadro del juego
      return r;
    },
    cerrar() { trabajador.terminate(); salida?.cerrar(); },
    // ?fps=1: sumas desde la llamada anterior + lo fijo (camino de dibujo y su motivo, búfer, GPU); null sin ?fps=1
    diag() {
      if (!diagnostico) return null;
      // cortes: veces que el mezclador se quedó sin sonido en el último segundo (huecos: desde el comienzo); cola: lo mínimo que tuvo en cola (ms); atraso: lo que hay ahora entre el juego y el parlante (ms)
      const e = salida?.estado, cola = e ? { cortes: e.faltan, huecos: e.huecos, cola: Math.round(e.min / 32), objetivo: e.objetivo ?? 60, atraso: Math.round((e.cola ?? 0) / 32) } : {};
      const r = { ...D, ...fijo, ...cola, dibujo: gl ? 'pagina' : lienzo ? 'trabajador' : null };
      D = D0();
      return r;
    },
  };
}

// lo presentado en el lienzo de la página (sin preserveDrawingBuffer: solo vale en la misma tarea), RGBA de abajo hacia arriba
function leerLienzo(gl) {
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, rgba = new Uint8Array(w * h * 4);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
  return { w, h, rgba: rgba.buffer };
}
