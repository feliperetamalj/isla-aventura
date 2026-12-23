// Isla Aventura (GPL-3.0) · trabajador que corre wiiparty-recomp en WebAssembly (docs/isla/RECOMP.md § Interfaz).
// El juego lee el disco de forma síncrona: por eso vive en un trabajador, con los archivos del disco y los wasm de cada REL como archivos
// perezosos (XHR síncrono, permitido en trabajadores) y el dibujo en un OffscreenCanvas (WebGL2, video_web.cpp).
// Sin WebGL2 en el trabajador, el dibujo va a un lienzo grabador cuyas llamadas GL se mandan a la página con cada respuesta
// (../gx/gl-remoto.js).
// Mensajes: {id, tipo, …} → {id, ok, …}. Tipos: iniciar, cuadro, tamano, huella, guardar, restaurar, olvidarAntes.
import { crearLienzoGrabador } from '../gx/gl-remoto.js';
import { accionesRed } from '../net/trabajadorRed.js';
import { simWasm } from '../net/simwasm.js';
import { crearCacheAcotada } from './cache-acotada.js';
import { conReintentos } from './reintentar.js';
import { vigilarPartida, vigilarEscena } from './eventos.js';

const MUESTRA = 15;
const AUDIO_MAX = 4096;
// NAND efectiva del perfil canónico (wp_iniciar la recrea): ahí van el guardado y los Mii de la cuenta, y de ahí sale el guardado nuevo
const NAND = '/nand/online/check/nand/';
const GUARDADO = NAND + 'title/00010000/53555045/data/wiiparty.bin';
let M = null;
let entradaPtr = 0;
let audioPtr = 0;
let grabador = null;
// un corte de red al leer un trozo del disco o un REL se reintenta en vez de matar la partida (Emscripten crea los XHR)
if (globalThis.XMLHttpRequest) globalThis.XMLHttpRequest = conReintentos(XMLHttpRequest);
const acotar = crearCacheAcotada();   // los trozos leídos del disco no crecen sin límite en una partida larga (isla-rend)
let firmaGuardado = null;
let vigilar = null;

// el juego escribe /tmp/wiiparty.bin y lo renombra: cambia el inodo o la fecha del definitivo
function firma() {
  try { const st = M.FS.stat(GUARDADO); return `${st.ino}:${+st.mtime}:${st.size}`; } catch { return null; }
}

function carpeta(ruta) {
  let dir = '';
  for (const p of ruta.split('/').slice(0, -1)) {
    dir += '/' + p;
    try { M.FS.mkdir(dir); } catch { /* ya existe */ }
  }
  return dir;
}

function perezoso(ruta, url) {
  acotar(M.FS.createLazyFile(carpeta(ruta), ruta.split('/').pop(), url, true, false).contents);
}

function huella() {
  return ((BigInt(M._wp_huella(1) >>> 0) << 32n) | BigInt(M._wp_huella(0) >>> 0)).toString(16).padStart(16, '0');
}

// vacía el anillo de audio del DSP (S16 estéreo) en trozos transferibles
function audio() {
  const trozos = [];
  for (;;) {
    const n = M._wp_audio_leer(audioPtr, AUDIO_MAX);
    if (!n) break;
    trozos.push(new Int16Array(M.HEAPU8.buffer, audioPtr, n * 2).slice());
    if (n < AUDIO_MAX) break;
  }
  return trozos;
}

const acciones = {
  async iniciar({ base, disco, lista, rels, env, canvas, info, sesion, archivos = [] }) {
    if (info) { grabador = crearLienzoGrabador(info); canvas = grabador.canvas; }
    const crear = (await import(base + 'wiiparty.js')).default;
    M = await crear({ env, canvas, locateFile: (p) => base + p, print: () => {}, printErr: (t) => console.warn('[wasm]', t) });
    for (const ruta of lista) perezoso('disc/' + ruta, disco + ruta);
    for (const nombre of rels) perezoso(`rel/${nombre}.wasm`, `${base}rel/${nombre}.wasm`);
    if (sesion) perezoso('sesion.wpin', sesion);
    M.FS.mkdir('/nand');
    const r = M.ccall('wp_iniciar', 'number', ['string', 'string'], ['/disc', '/nand/nand']);
    if (r) throw new Error(`wp_iniciar: ${r}`);
    // antes del primer cuadro: el juego abre estos archivos recién al leerlos
    for (const [ruta, bytes] of archivos) {
      carpeta(NAND.slice(1) + ruta);
      M.FS.writeFile(NAND + ruta, new Uint8Array(bytes));
    }
    firmaGuardado = firma();
    vigilar = M._wp_leer ? vigilarPartida((d, n) => M._wp_leer(d, n)) : () => [];   // avisos fin/nueva para el perfil
    entradaPtr = M._malloc(MUESTRA * 4);
    audioPtr = M._malloc(AUDIO_MAX * 4);
    return {};
  },
  async cuadro({ entradas, dibujar, captura }) {
    for (let a = 0; a < 4; a++) {
      if (entradas?.[a]) {
        M.HEAPU8.set(entradas[a], entradaPtr + MUESTRA * a);
        M._wp_entrada(a, entradaPtr + MUESTRA * a);
      } else M._wp_entrada(a, 0);
    }
    if (dibujar !== undefined) M._wp_dibujar(dibujar ? 1 : 0);
    const t = performance.now();
    M._wp_cuadro();
    const ms = performance.now() - t;
    const eventos = vigilar();
    const pcm = audio();
    const transferir = pcm.map((p) => p.buffer);
    let guardado = null;
    const f = firma();
    if (f && f !== firmaGuardado) {
      firmaGuardado = f;
      guardado = M.FS.readFile(GUARDADO).slice().buffer;
      transferir.push(guardado);
    }
    // captura del lienzo en la misma tarea del cuadro (sin preserveDrawingBuffer, después se borra): solo para pruebas
    let png = null;
    const gl = captura && M.canvas && !grabador ? M.canvas.getContext('webgl2') : null;   // el mismo contexto que usa el runtime
    if (gl) {
      const { width: w, height: h } = M.canvas;
      const rgba = new Uint8Array(w * h * 4);
      const antes = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);   // lo presentado (el runtime deja atado su FBO del EFB)
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, antes);
      png = { w, h, rgba: rgba.buffer };          // RGBA de abajo hacia arriba
      transferir.push(rgba.buffer);
    }
    return { ms, pcm, tasa: M._wp_audio_tasa(), png, capturar: !!captura, guardado, eventos, transferir };
  },
  tamano: ({ ancho, alto }) => {
    if (grabador) grabador.tamano(ancho, alto);
    else if (M.canvas) { M.canvas.width = ancho; M.canvas.height = alto; }
    return {};
  },
  huella: () => ({ huella: huella() }),
  leer: ({ pedidos }) => ({ valores: pedidos.map(([d, n]) => M._wp_leer(d, n)) }),   // pruebas: [[dirección, bytes]] → enteros
  guardar: () => ({ punto: M._wp_guardar() }),
  restaurar: ({ punto }) => { M._wp_restaurar(punto); return {}; },
  olvidarAntes: ({ punto }) => { M._wp_olvidar_antes(punto); return {}; },
};
// en línea (docs/isla/EN-LINEA.md): la red y su rollback corren aquí, sobre el juego síncrono; la página solo reenvía (net/enlinea.js)
Object.assign(acciones, accionesRed(() => simWasm(M, { audio })));
// en línea también cambia la escena (los controles de cada minijuego): solo lecturas, después de cada paso de la red
const pasoRed = acciones['red.paso'];
let escenaRed = null;
acciones['red.paso'] = (d) => {
  const r = pasoRed(d);
  escenaRed ??= M._wp_leer ? vigilarEscena((a, n) => M._wp_leer(a, n)) : () => [];
  r.eventos.push(...escenaRed());
  return r;
};

onmessage = async ({ data }) => {
  try {
    const { transferir = [], ...r } = await acciones[data.tipo](data);
    if (grabador) {   // lo que se grabó en esta llamada (cuadro, iniciar, restaurar…) va con la respuesta
      const g = grabador.tomar();
      if (g.cmds.length) { r.grabacion = { cmds: g.cmds }; transferir.push(...g.transferir); }
    }
    postMessage({ id: data.id, ok: true, ...r }, transferir);
  } catch (e) {
    postMessage({ id: data.id, ok: false, error: String(e?.stack ?? e) });
  }
};
