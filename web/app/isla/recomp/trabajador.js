// Isla Aventura (GPL-3.0) · trabajador que corre wiiparty-recomp en WebAssembly (docs/isla/RECOMP.md § Interfaz).
// El juego lee el disco de forma síncrona: por eso vive en un trabajador, con los archivos del disco y los wasm de cada REL como archivos
// perezosos (XHR síncrono, permitido en trabajadores) y el dibujo en un OffscreenCanvas (WebGL2, video_web.cpp).
// Sin WebGL2 en el trabajador, el dibujo va a un lienzo grabador cuyas llamadas GL se mandan a la página con cada respuesta
// (../gx/gl-remoto.js); con WP_GX_REMOTO=1 ese lienzo está en el segundo trabajador.
// Mensajes: {id, tipo, …} → {id, ok, …}. Tipos: iniciar, cuadro, tamano, graficos, huella, guardar, restaurar, olvidarAntes.
import { tamanoGX } from '../../engine/fsr-gl.js';
import { crearLienzoGrabador } from '../gx/gl-remoto.js';
import { accionesRed } from '../net/trabajadorRed.js';
import { simWasm } from '../net/simwasm.js';
import { crearCacheAcotada } from './cache-acotada.js';
import { crearFila } from './fila.js';
import { crearAvance } from './avance.js';
import { conReintentos } from './reintentar.js';
import { vigilarPartida, vigilarEscena } from './eventos.js';
import { acelerarWebGL } from './webgl-rapido.js';

acelerarWebGL();   // antes de que el runtime cree su contexto (docs/isla/RENDIMIENTO.md § Dibujo en la GPU del iPhone)

const MUESTRA = 15;
const AUDIO_MAX = 4096;
// NAND efectiva del perfil canónico (wp_iniciar la recrea): ahí van el guardado y los Mii de la cuenta, y de ahí sale el guardado nuevo
const NAND = '/nand/online/check/nand/';
const GUARDADO = NAND + 'title/00010000/53555045/data/wiiparty.bin';
let M = null;
let entradaPtr = 0;
let acelPtr = 0;
let audioPtr = 0;
let grabador = null;
// Dibujo en un segundo trabajador (dibujante.js): cada mensaje espera su respuesta en orden; el juego se adelanta a lo más un cuadro
let dibujante = null;
const enDibujo = [];
function alDibujante(datos, transferir) {
  dibujante.postMessage(datos, transferir);
  return new Promise((resolver, fallar) => enDibujo.push({ resolver, fallar }));
}
function crearDibujante() {
  dibujante = new Worker(new URL('./dibujante.js', import.meta.url), { type: 'module' });
  dibujante.onmessage = ({ data }) => {
    if (data.sinGraficos) { postMessage(data); return; }
    if (data.grabacion) postMessage({ grabacion: { cmds: data.grabacion.cmds }, capturar: data.capturar }, data.grabacion.transferir);   // plan B: directo a la página, en orden
    const p = enDibujo.shift();
    if (data.ok) p.resolver(data); else p.fallar(new Error(data.error));
  };
  dibujante.onerror = (e) => { for (const p of enDibujo.splice(0)) p.fallar(new Error(e.message)); };
}
let ultimoDibujo = null, lienzoRemoto = null;
async function mandarDibujo(captura) {
  const n = M._wp_remoto_tam();
  if (!n) return null;
  const p = M._wp_remoto_datos(), datos = M.HEAPU8.slice(p, p + n).buffer;
  M._wp_remoto_vaciar();
  if (diag) diag.dibujoKB += n / 1024;
  const anterior = ultimoDibujo;
  ultimoDibujo = alDibujante({ tipo: 'cuadro', datos, captura }, [datos]).then((r) => { if (diag) diag.dibujoMs += r.ms; return r; });
  ultimoDibujo.catch(() => {});   // lo ve quien espera el cuadro siguiente
  return captura ? (await ultimoDibujo).png : (await anterior, null);
}
// ?fps=1 (docs/isla/RENDIMIENTO.md § iPhone): contadores que viajan con cada respuesta y se reinician; null = apagados, sin costo
let diag = null;
const nuevoDiag = () => ({ nuevos: 0, corre: 0, correMs: 0, puntos: 0, puntosMs: 0, vuelve: 0, vuelveMs: 0, copia: 0, copiaMs: 0, saltados: 0, rehechos: 0, audioFr: 0, precarga: 0, sincNombres: {}, trabajo: 0, wasm: 0, gl: 0, glMs: 0, dibujos: 0, bytes: 0, sinc: 0, sincMs: 0, sombr: 0, dibujoMs: 0, dibujoKB: 0, disco: 0, discoKB: 0, discoMs: 0 });
// ?fps=1: lo que la red le pide al motor además del cuadro nuevo (rehacer, puntos, volver, copiar el estado)
function contarMotor() {
  for (const [fn, k] of Object.entries({ _wp_cuadro: 'corre', _wp_guardar: 'puntos', _wp_restaurar: 'vuelve', _wp_exportar: 'copia', _wp_importar: 'copia' })) {
    const f = M[fn];
    if (f) M[fn] = (...a) => { const t = performance.now(); try { return f(...a); } finally { diag[k]++; diag[k + 'Ms'] += performance.now() - t; } };
  }
}
// un corte de red al leer un trozo del disco o un REL se reintenta en vez de matar la partida (Emscripten crea los XHR)
if (globalThis.XMLHttpRequest) {
  const ConReintentos = conReintentos(XMLHttpRequest);
  globalThis.XMLHttpRequest = class extends ConReintentos {
    send(cuerpo) {   // con ?fps=1: cuántas lecturas del disco/REL hubo y cuánto bloquearon el juego
      if (!diag) return super.send(cuerpo);
      const t = performance.now();
      try { return super.send(cuerpo); } finally { diag.disco++; diag.discoMs += performance.now() - t; diag.discoKB += (this.response?.byteLength ?? 0) / 1024; }
    }
  };
}
const acotar = crearCacheAcotada();   // los trozos leídos del disco no crecen sin límite en una partida larga (isla-rend)
let firmaGuardado = null;
let vigilar = null;
let silenciarHastaTablero = false;
let arranqueEstado = null;   // null sin pedido; -1 recién pedido; si no, el último wp_arranque_estado() avisado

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

// Cada lectura es un XHR síncrono: con la red de un celular (~80 ms por ida y vuelta) el juego quedaba bloqueado 16–26 s en cada escena
// (isla-iphone, docs/isla/RENDIMIENTO.md). Con el tamaño del manifiesto no se pide el HEAD de Emscripten; un REL se lee entero en un GET
// sin rango (una petición en vez de una por MB, y el servidor puede mandar su .br). Los trozos siguen pasando por la caché acotada.
const TROZO = 1 << 20;
function traer(url, desde, hasta) {
  const xhr = new XMLHttpRequest();   // el de arriba: con reintentos y contado en ?fps=1
  xhr.open('GET', url, false);
  if (desde !== undefined) xhr.setRequestHeader('Range', `bytes=${desde}-${hasta}`);
  xhr.responseType = 'arraybuffer';
  xhr.send(null);
  if (!(xhr.status >= 200 && xhr.status < 300)) throw new Error(`No se pudo leer ${url}: estado ${xhr.status}`);
  return new Uint8Array(xhr.response);
}
// Precarga por escena (precarga.json junto al disco, pipeline/isla/recomp/web/precarga.py): al leerse del disco el REL de una escena se piden en
// paralelo con fetch los archivos (≤ 4 trozos) que esa carga suele leer; el juego los va leyendo en los ~100 cuadros siguientes y entre
// cuadro y cuadro llegan. Lo que no alcanzó a llegar se lee como siempre: cambia cuándo llegan los bytes, no cuáles.
// «ruta#n» es solo ese trozo: el sonido de cada escena está en un archivo de 59 MB.
// El REL del disco se lee en cada entrada a la escena; su wasm (rel/*.wasm) solo la primera vez: se pide apenas se sabe qué escena viene.
let precarga = null;
const modulos = new Map();    // REL → { url, bytes, wasm (compilado) } de su wasm, mientras el juego no lo haya leído
const delDisco = new Map();   // ruta del disco → { c, url, tamano }
const listos = new Map();     // dirección del trozo → bytes traídos antes de que el juego los pidiera
let listosBytes = 0;
let topeListos = 48 << 20;    // el arranque pide ~46 MB de una vez; desde el primer minijuego, 32
const pidiendo = new Map();   // dirección → número de pedido, en orden
// Chrome atiende de a uno los pedidos a una misma dirección: cada trozo lleva la suya, o los de un archivo grande llegan en fila
const direccion = (a, n) => (a.tamano > TROZO ? `${a.url}?${n}` : a.url);
function guardar(clave, b) {
  listos.set(clave, b);
  listosBytes += b.length;
  for (const [k, v] of listos) {   // lo que nadie leyó no se acumula para siempre: sale lo más viejo
    if (listosBytes <= topeListos) break;
    listos.delete(k);
    listosBytes -= v.length;
  }
}
// Pantalla de carga: hasta destapar la escena pedida, cada archivo que se baja cuenta en la barra y se espera entero (avance.js)
let avance = null;
const CUADROS_HASTA_LA_ESCENA = 320;   // medido: 312 al tablero, 297 a un minijuego
// El HEAD describe el archivo sin comprimir; con «?version» no toca lo que Chrome guarda de la dirección del archivo (shell/motor.js)
const largoDe = (url) => fetch(`${url}?version`, { method: 'HEAD', credentials: 'same-origin', cache: 'no-store' }).then((r) => (r.ok && +r.headers.get('content-length')) || 0).catch(() => 0);
async function contar(r, clave) {
  if (!avance || !r.body) return;
  for (const lector = r.clone().body.getReader(); ;) {
    const { done, value } = await lector.read();
    if (done) return;
    avance?.llega(clave, value.length);
  }
}
async function todoListo() { while (pidiendo.size) await new Promise((r) => { alLlegar = r; }); }
// Se cuenta sobre una copia: la que se compila es la respuesta original, o Chrome no guarda el código compilado
function bajarMotor(base) {
  const url = `${base}wiiparty.wasm`, pedir = () => fetch(url, { credentials: 'same-origin' });
  avance.pide(url, largoDe(url));
  let instantiateWasm;
  const falla = new Promise((_, fallar) => {
    instantiateWasm = (info, listo) => {
      WebAssembly.instantiateStreaming(pedir().then((r) => { contar(r, url).catch(() => {}); return r; }), info)
        .catch(() => pedir().then((r) => r.arrayBuffer()).then((b) => WebAssembly.instantiate(b, info)))   // como el runtime si se corta a medias
        .then(({ instance, module }) => { avance?.termina(url); listo(instance, module); }).catch(fallar);
    };
  });
  return { instantiateWasm, falla };
}
function traerAntes(url, rango, dejar, bytes, largo = bytes) {
  if (listos.has(url) || pidiendo.has(url)) return;
  pidiendo.set(url, ++serie);
  avance?.pide(url, largo);
  porPedir.push({ url, rango, dejar, bytes });
  despachar();
}
// En el arranque se pide en orden y con pocos MB en vuelo: todo a la vez se reparte la red y lo que el juego lee primero llega al final
const EN_VUELO = 4 << 20, porPedir = [];
let serie = 0, enVuelo = 0, alLlegar = () => {};
function despachar() {
  while (porPedir.length && (!guiado || enVuelo < EN_VUELO)) {
    const { url, rango, dejar, bytes } = porPedir.shift();
    enVuelo += bytes;
    fetch(url, { credentials: 'same-origin', ...(rango && { headers: { Range: rango } }) })
      .then((r) => { if (r.ok) contar(r, url).catch(() => {}); return r.ok ? r.arrayBuffer() : null; }).catch(() => null)
      .then((b) => { enVuelo -= bytes; despachar(); avance?.termina(url); return b && dejar(new Uint8Array(b)); })   // la red no espera a que se compile
      .catch(() => {}).finally(() => { pidiendo.delete(url); alLlegar(); });
  }
}
// Arranque directo con la clave «arranque» de precarga.json: lo que se lee hasta la escena pedida, en orden; un número n dice que lo anterior se
// lee en el cuadro n (0 = al iniciar), y el último es el cuadro en que se lee esa escena. Son cuadros tapados y sin sonido: cada uno espera lo suyo
// en vez de leerlo de a uno con el juego detenido. Hasta que se lee el REL de la escena pedida, `guiado` reemplaza las listas por REL.
let guiado = null, cuadroArranque = 0;   // el REL de la escena pedida
const etapas = [];   // { en: cuadro, hasta: último número de pedido que ese cuadro lee }
function pedirArranque(rels) {
  for (const e of precarga.arranque) {
    if (typeof e === 'number') etapas.push({ en: e, hasta: serie });
    else if (e.startsWith('rel/')) pedirModulo(e.slice(4));
    else precargarUno(e);
  }
  for (const rel of rels) { pedirModulo(rel); precargar(rel); }
  if (etapas.length) etapas.at(-1).hasta = serie;
}
async function esperarLoSuyo(cuadro) {
  for (; etapas[0]?.en <= cuadro; etapas.shift()) {
    while (pidiendo.values().next().value <= etapas[0].hasta) await new Promise((r) => { alLlegar = r; });
  }
}
// media preparación es arrancar el motor y el dibujo (iniciar); la otra, los cuadros que corren tapados
const prepararHasta = (cuadro) => avance.prepara(0.5 + 0.5 * cuadro / CUADROS_HASTA_LA_ESCENA,
  cuadro <= 20 ? undefined : guiado ? 'Preparando el juego' : 'Preparando gráficos');   // los primeros cuadros son los que más tardan la primera vez: sigue el aviso de avance.js
function pedir(a, n) {
  const url = direccion(a, n), desde = n * TROZO, hasta = Math.min(desde + TROZO, a.tamano);
  if (!a.c.chunks[n]) traerAntes(url, a.tamano > TROZO && `bytes=${desde}-${hasta - 1}`, (b) => { if (b.length === hasta - desde && !a.c.chunks[n]) guardar(url, b); }, hasta - desde);
}
// estos minijuegos traen el mismo código que otro REL: hay un solo wasm, con el nombre del primero
const MISMO_CODIGO = { mg408: 'mg215', mg411: 'mg110', mg417: 'mg111', mg418: 'mg103' };
function pedirModulo(rel) {
  const m = modulos.get(MISMO_CODIGO[rel] ?? rel);
  if (m && !m.bytes) traerAntes(m.url, null, (b) => { m.bytes = b; return WebAssembly.compile(b).then((w) => { m.wasm = w; }, () => {}); }, TROZO, avance ? largoDe(m.url) : TROZO);
}
const precargar = (rel) => precarga?.[rel]?.forEach(precargarUno);
function precargarUno(entrada) {
  const [ruta, solo] = entrada.split('#'), a = delDisco.get(ruta);
  if (!a || (!solo && a.tamano > 4 * TROZO)) return;
  for (let n = +(solo ?? 0); n * TROZO < a.tamano; n++) {
    const clave = direccion(a, n), b = listos.get(clave) ?? a.c.chunks[n];   // la caché acotada puede soltarlo antes de que la escena lo lea
    if (b) { sacar(clave); guardar(clave, b); }   // queda como lo más nuevo: lo de otra escena sale antes
    else pedir(a, n);
    if (solo) break;
  }
}
// el tablero elige el minijuego ~20 cuadros antes de leer sus instrucciones (escena.js, 0x80235d8c): su lista se pide ahí, no al cargarse su REL
let mgElegido = 0;
function adelantar() {
  const mg = M._wp_leer ? M._wp_leer(0x80235d8c, 4) >>> 0 : 0;
  if (mg === mgElegido) return;
  mgElegido = mg;
  if (guiado) return;   // el menú que pasa tapado deja uno cualquiera
  topeListos = 32 << 20;
  const rel = `mg${mg}`;
  if (precarga?.[rel]) precargar('inst');   // el juego puede pedir el audio apenas lee el REL de instrucciones
  precargar(rel);
  pedirModulo('inst');
  pedirModulo(rel);
}
function sacar(clave) {
  const b = listos.get(clave);
  if (!b) return null;
  listos.delete(clave);
  listosBytes -= b.length;
  return b;
}
function tomar(clave) {
  const b = sacar(clave);
  if (b && diag) diag.precarga++;
  return b;
}
function perezoso(ruta, url, { tamano = null, entero = false } = {}) {
  const nodo = M.FS.createLazyFile(carpeta(ruta), ruta.split('/').pop(), url, true, false), c = nodo.contents;
  acotar(c);
  const rel = /^disc\/files\/rel\/(\w+)\.rel\.lz$/.exec(ruta)?.[1];
  // Emscripten copia estos archivos byte por byte con get(): en WebKit, ~50 ms por MB con el juego detenido. De a trozos llega lo mismo.
  nodo.stream_ops.read = (_, destino, a, largo, pos) => {
    const fin = Math.min(c.length, pos + largo), T = c.chunkSize;
    // Menos de 32 bytes al comienzo de otro REL son relleno del archivo anterior (precarga.py).
    if (rel && pos === 0 && fin >= 32) {
      if (rel === guiado) { guiado = null; etapas.length = 0; despachar(); }
      if (!guiado) precargar(rel);
    }
    for (let p = pos; p < fin;) {
      const n = Math.floor(p / T), parte = c.getter(n).subarray(p - n * T, fin - n * T);
      if (!parte.length) return p - pos;   // archivo más corto que lo que dice el manifiesto
      destino.set(parte, a + p - pos);
      p += parte.length;
    }
    return Math.max(0, fin - pos);
  };
  if (entero) {   // el largo sale del mismo GET que trae los bytes
    const rel = ruta.split('/').pop().replace('.wasm', '');
    if (!modulos.has(rel)) modulos.set(rel, { url });   // el arranque guiado ya pudo traerlo
    c.cacheLength = function () {
      let primero = modulos.get(rel)?.bytes ?? traer(url);
      modulos.delete(rel);
      Object.assign(this, { _length: primero.length, _chunkSize: Math.max(1, primero.length), lengthKnown: true });
      this.setDataGetter(() => (this.chunks[0] ??= primero ?? traer(url), primero = null, this.chunks[0]));
    };
  } else if (tamano !== null) {
    Object.assign(c, { _length: tamano, _chunkSize: TROZO, lengthKnown: true });
    const a = { c, url, tamano }, musica = tamano > TROZO && ruta.startsWith('disc/files/sound/stream/');
    c.setDataGetter((n) => {
      // la música suena mientras se juega y vuelve a empezar: el trozo que sigue se pide con este, o su lectura detiene el juego y corta el sonido
      if (musica) pedir(a, (n + 1) % Math.ceil(tamano / TROZO));
      return (c.chunks[n] ??= tomar(direccion(a, n)) || traer(direccion(a, n), n * TROZO, Math.min((n + 1) * TROZO, tamano) - 1));
    });
    if (ruta.startsWith('disc/')) delDisco.set(ruta.slice(5), a);
  }
}

// ?fps=1: cada método del contexto WebGL2 cuenta llamadas y tiempo; aparte los dibujos, los bytes subidos (≈, texturas a 4 B/píxel),
// las llamadas que esperan a la GPU (get*, is*, check*, read*, finish, clientWaitSync) y las compilaciones de sombreadores
const TIPO_GL = (k) => (/^draw/.test(k) ? 1 : /^(get(?!Extension$)|is[A-Z]|check|read|finish$|clientWaitSync$)/.test(k) ? 2
  : /^(buffer(Sub)?Data|(compressed)?[tT]ex(Sub)?Image[23]D)$/.test(k) ? 3 : /^(compileShader|linkProgram)$/.test(k) ? 4 : 0);
function bytesSubidos(k, a) {
  if (/^buffer/.test(k)) {
    const i = [...a].findIndex((x) => ArrayBuffer.isView(x));
    if (i < 0) return typeof a[1] === 'number' && k === 'bufferData' ? a[1] : 0;
    // WebGL2: bufferData(t, vista, uso, desde, largo) y bufferSubData(t, pos, vista, desde, largo) (Emscripten pasa el heap entero)
    const [desde, largo] = k === 'bufferData' ? [a[i + 2], a[i + 3]] : [a[i + 1], a[i + 2]];
    return ((largo > 0 ? largo : a[i].length - (desde ?? 0)) || 0) * a[i].BYTES_PER_ELEMENT;
  }
  const [w, h, d] = /Sub/.test(k) ? (/3D/.test(k) ? [a[5], a[6], a[7]] : [a[4], a[5], 1]) : /3D/.test(k) ? [a[3], a[4], a[5]] : [a[3], a[4], 1];
  return (+w || 0) * (+h || 0) * (+d || 1) * 4;
}
let gpu = '';
const pisos = [];   // copias EFB→textura de los últimos cuadros saltados (saltar dibujo)
function contarGL(ctx) {
  try { const e = ctx.getExtension('WEBGL_debug_renderer_info'); gpu = String(ctx.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : ctx.RENDERER)); } catch { /* sin nombre */ }
  for (let o = Object.getPrototypeOf(ctx); o && o !== Object.prototype; o = Object.getPrototypeOf(o)) {
    for (const k of Object.getOwnPropertyNames(o)) {
      const f = ctx[k];
      if (typeof f !== 'function' || Object.hasOwn(ctx, k) || k === 'constructor') continue;
      const tipo = TIPO_GL(k);
      ctx[k] = function () {
        const t = performance.now();
        const r = f.apply(ctx, arguments);
        if (!diag) return r;
        const ms = performance.now() - t;
        diag.gl++; diag.glMs += ms;
        if (tipo === 1) diag.dibujos++;
        else if (tipo === 2) { diag.sinc++; diag.sincMs += ms; diag.sincNombres[k] = (diag.sincNombres[k] ?? 0) + 1; }
        else if (tipo === 3) diag.bytes += bytesSubidos(k, arguments);
        else if (tipo === 4) diag.sombr++;
        return r;
      };
    }
  }
}

function huella() {
  return ((BigInt(M._wp_huella(1) >>> 0) << 32n) | BigInt(M._wp_huella(0) >>> 0)).toString(16).padStart(16, '0');
}

// WebKit deja ~45 KB de basura por cuadro fuera de la cuenta de su recolector (al menos un tercio, la pila de las excepciones de wasm con
// que el juego cambia de hilo): sin esto se junta hasta pasar de 1 GB. Un búfer que nadie toca ni conserva sí cuenta y lo hace recolectar.
// shortcut: 32 MB cada 75 cuadros, medido en WebKit de Linux; quitarlo si el motor deja de cambiar de hilo con excepciones.
let cuadrosSinSoltar = 0;
function soltarBasura() {
  if (++cuadrosSinSoltar < 75) return;
  cuadrosSinSoltar = 0;
  try { new ArrayBuffer(32 << 20); } catch { /* sin memoria para reservarlo: se sigue igual */ }
}

// vacía el anillo de audio del DSP (S16 estéreo) en trozos transferibles
function audio() {
  const trozos = [];
  for (;;) {
    const n = M._wp_audio_leer(audioPtr, AUDIO_MAX);
    if (!n) break;
    trozos.push(new Int16Array(M.HEAPU8.buffer, audioPtr, n * 2).slice());
    if (diag) diag.audioFr += n;   // ?fps=1: cuadros de audio que entregó el DSP (a 32 kHz deberían ser ~533 por cuadro del juego)
    if (n < AUDIO_MAX) break;
  }
  return trozos;
}

const acciones = {
  async iniciar({ base, disco, lista, rels, env, canvas, info, sesion, archivos = [], diagnostico = false, precargas = null, arranque = null }) {
    precarga = precargas;
    const remoto = env?.WP_GX_REMOTO === '1' && !!(canvas || info), lienzo = canvas;   // sin imagen, un solo trabajador
    if (info && !remoto) { grabador = crearLienzoGrabador(info); canvas = grabador.canvas; }
    if (diagnostico) diag = nuevoDiag();
    // iOS puede quitar el contexto con la página en segundo plano: el juego no sabe rehacer sus texturas y quedaría en negro sin explicación
    if (!info) canvas?.addEventListener('webglcontextlost', () => postMessage({ sinGraficos: true }));
    // el runtime crea su contexto al primer dibujo (video_web.cpp): se envuelve al nacer, con sus mismos atributos
    const original = canvas?.getContext;
    if (original && diagnostico) {
      canvas.getContext = function (tipo, attrs) {
        const c = original.call(this, tipo, attrs);
        if (c && tipo === 'webgl2' && !c.__contado) { c.__contado = 1; contarGL(c); }
        return c;
      };
    }
    env = { ...env, WP_GX_REMOTO: remoto ? '1' : '0' };
    if (remoto) { crearDibujante(); canvas = null; }
    avance = arranque ? crearAvance((progreso) => postMessage({ progreso })) : null;
    const motor = avance && bajarMotor(base), js = `${base}wiiparty.js`;
    avance?.pide(js, largoDe(js));
    const destino = arranque && (arranque.mg ? ['inst', `mg${arranque.mg}`] : ['mr001']);
    if (destino && precarga?.arranque && !Array.isArray(lista)) {   // antes que el motor: baja mientras él se baja y se compila
      guiado = destino.at(-1);
      for (const [ruta, tamano] of Object.entries(lista)) delDisco.set(ruta, { c: { chunks: [] }, url: disco + ruta, tamano });
      for (const nombre of rels) modulos.set(nombre, { url: `${base}rel/${nombre}.wasm` });
      pedirArranque(destino);
    }
    const crear = (await import(js)).default;
    avance?.termina(js);
    const corre = crear({ env, canvas, locateFile: (p) => base + p, print: () => {}, printErr: (t) => console.warn('[wasm]', t), ...(motor && { instantiateWasm: motor.instantiateWasm }) });
    M = await (motor ? Promise.race([corre, motor.falla]) : corre);
    avance?.prepara(0.2);
    if (diag) contarMotor();
    // el motor (v5.16) toma de aquí el REL ya compilado: ni lo lee ni lo compila con el juego detenido. El que no se retiene se podrá pedir otra vez
    M.wpRel = (rel) => {
      const m = modulos.get(rel), w = m?.wasm;
      if (w) env.WP_REL_RETENER?.split(',').includes(rel) ? modulos.delete(rel) : modulos.set(rel, { url: m.url });
      if (arranque?.mg && rel.startsWith('mg')) pedirModulo('menu');   // al salir del minijuego suelto se vuelve al menú, que ya se descargó
      return w;
    };
    // un motor anterior al arranque directo mostraría el título y el menú de Wii Party: error con «Volver», nunca el título
    if (arranque && !(M._wp_arranque && M._wp_arranque_estado && (!arranque.mg || M._wp_arranque_mg))) throw new Error('versión del juego desactualizada, recarga la página');
    // manifiesto: lista de rutas o {ruta: bytes}
    for (const [ruta, tamano] of Array.isArray(lista) ? lista.map((r) => [r, null]) : Object.entries(lista)) perezoso('disc/' + ruta, disco + ruta, { tamano });
    for (const nombre of rels) perezoso(`rel/${nombre}.wasm`, `${base}rel/${nombre}.wasm`, { entero: true });
    if (sesion) perezoso('sesion.wpin', sesion);
    M.FS.mkdir('/nand');
    await esperarLoSuyo(0);
    const r = M.ccall('wp_iniciar', 'number', ['string', 'string'], ['/disc', '/nand/nand']);
    if (r) throw new Error(`wp_iniciar: ${r}`);
    avance?.prepara(0.3);
    // antes del primer cuadro: el juego abre estos archivos recién al leerlos
    for (const [ruta, bytes] of archivos) {
      carpeta(NAND.slice(1) + ruta);
      M.FS.writeFile(NAND + ruta, new Uint8Array(bytes));
    }
    if (remoto) await alDibujante({ tipo: 'iniciar', base, env: { ...env, WP_GX_REMOTO: '0' }, canvas: lienzo, info, aspecto: M._wp_aspecto() }, lienzo ? [lienzo] : []);
    avance?.prepara(0.5);
    firmaGuardado = firma();
    vigilar = M._wp_leer ? vigilarPartida((d, n) => M._wp_leer(d, n)) : () => [];   // avisos fin/nueva para el perfil
    // arranque directo en el tablero de Isla (docs/isla/ESTADO-WASM.md § 4): antes del primer cuadro; los Mii como 4 × u32 en el wasm
    arranqueEstado = arranque ? -1 : null;
    const directo = !!arranque;
    if (directo && !guiado) {   // la pantalla de carga y el menú pasan antes de la escena pedida
      for (const rel of ['loading', destino.at(-1)]) precargar(rel);
      for (const rel of ['menu', destino.at(-1)]) pedirModulo(rel);
    }
    silenciarHastaTablero = directo;
    if (directo) {
      if (arranque.nueva ? firmaGuardado : !firmaGuardado)
        throw Error('El guardado montado no coincide con el perfil solicitado.');
      const mii = M._malloc(16);
      new Uint32Array(M.HEAPU8.buffer, mii, 4).set(arranque.mii);
      M._wp_arranque(arranque.humanos, arranque.nivel, mii, arranque.nueva ? 1 : 0);
      if (arranque.mg) M._wp_arranque_mg(arranque.mg, arranque.solo);   // un minijuego suelto en vez del tablero
    }
    entradaPtr = M._malloc(MUESTRA * 4);
    acelPtr = M._malloc(24 * 4);
    audioPtr = M._malloc(AUDIO_MAX * 4);
    return { arranque: directo };
  },
  async cuadro({ entradas, aceles, dibujar, captura, saltar = false }) {
    if (avance) prepararHasta(++cuadroArranque);
    if (etapas.length) await esperarLoSuyo(cuadroArranque);
    const fijarEntradas = () => { for (let a = 0; a < 4; a++) {
      if (entradas?.[a]) {
        M.HEAPU8.set(entradas[a], entradaPtr + MUESTRA * a);
        M._wp_entrada(a, entradaPtr + MUESTRA * a);
      } else M._wp_entrada(a, 0);
      // acelerómetro a 200 Hz del cuadro (wp_entrada_acel; el k-ésimo reporte de 5 ms usa la muestra min(k, n − 1))
      if (M._wp_entrada_acel) {
        const acel = aceles?.[a], n = acel ? Math.min(4, Math.floor(acel.length / 3)) : 0;
        if (n) new Int16Array(M.HEAPU8.buffer, acelPtr + 24 * a, 3 * n).set(acel.subarray(0, 3 * n));
        M._wp_entrada_acel(a, acelPtr + 24 * a, n);
      }
    } };
    fijarEntradas();
    const t = performance.now();
    if (saltar && M._wp_copias_saltadas) {
      // Saltar dibujo sin perder la escena (isla-iphone 23-12): el cuadro corre sin dibujar desde un punto guardado; si en él el juego
      // copió el EFB a una textura (copias que sin dibujo no se hacen: fondos, render a textura), se vuelve al punto y se rehace DIBUJANDO.
      // El rollback es exacto: mismas huellas; el audio de la vuelta descartada no se manda.
      // saltar 'piso' (por omisión): las copias periódicas de la escena (el mínimo de los últimos 8 cuadros saltados) no obligan a rehacer,
      // el próximo cuadro dibujado las vuelve a hacer; solo las de más (una de una vez: un fondo) se rehacen. saltar 'exacto': cualquier copia.
      const punto = M._wp_guardar();
      const antes = M._wp_copias_saltadas();
      M._wp_dibujar(0);
      M._wp_cuadro();
      const copias = M._wp_copias_saltadas() - antes;
      const piso = saltar === 'exacto' || !pisos.length ? 0 : Math.min(...pisos);
      pisos.push(copias); if (pisos.length > 8) pisos.shift();
      if (copias > piso) {
        audio();
        M._wp_restaurar(punto);
        fijarEntradas();
        M._wp_dibujar(1);
        M._wp_cuadro();
        if (diag) diag.rehechos++;
      } else if (diag) diag.saltados++;
      M._wp_olvidar_antes(M._wp_guardar());   // el punto ya no sirve: se suelta (el registro de páginas queda en uno vacío)
      M._wp_dibujar(1);
    } else {
      if (dibujar !== undefined) M._wp_dibujar(dibujar ? 1 : 0);
      M._wp_cuadro();
    }
    const ms = performance.now() - t;
    if (diag) diag.wasm += ms;
    soltarBasura();
    const eventos = vigilar();
    adelantar();
    // {tipo:'arranque', estado} al cambiar: 1 esperando, 2 hecho; 3–6 no se pudo (sigue el título normal)
    if (arranqueEstado !== null && arranqueEstado < 2) {
      const e = M._wp_arranque_estado();
      if (e !== arranqueEstado) { arranqueEstado = e; eventos.push({ tipo: 'arranque', estado: e }); }
      if (e !== 1) arranqueEstado = Math.max(e, 2);
    }
    if (silenciarHastaTablero && eventos.some(e => e.tipo === 'escena' && /^(mr001|inst)$/.test(e.escena))) {
      await todoListo();   // la página destapa con este aviso: nada de la escena queda por bajar ni por compilar
      silenciarHastaTablero = false; avance = null;
    }
    const pcm = audio();
    if (silenciarHastaTablero) pcm.length = 0;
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
  tamano: async ({ ancho, alto, fsr }) => {
    if (dibujante) { lienzoRemoto = { width: ancho, height: alto }; await alDibujante({ tipo: 'tamano', ancho, alto, fsr }); return {}; }
    if (grabador) grabador.tamano(ancho, alto);
    else if (M.canvas) tamanoGX(M.canvas, ancho, alto, fsr);
    return {};
  },
  // un motor anterior a wp_graficos sigue como partió (WP_SCALE)
  graficos: async ({ escala, muestras, cada }) => {
    if (dibujante) await alDibujante({ tipo: 'graficos', escala, muestras, cada });
    else M._wp_graficos?.(escala, muestras, cada);
    return { completo: !!M._wp_graficos };
  },
  huella: () => ({ huella: huella() }),
  copiasSaltadas: () => ({ n: M._wp_copias_saltadas ? M._wp_copias_saltadas() : 0 }),   // pruebas: copias del EFB a textura no hechas (dibujo apagado)
  leer: ({ pedidos }) => ({ valores: pedidos.map(([d, n]) => M._wp_leer(d, n)) }),   // pruebas: [[dirección, bytes]] → enteros
  guardar: () => ({ punto: M._wp_guardar() }),
  restaurar: ({ punto }) => { M._wp_restaurar(punto); return {}; },
  olvidarAntes: ({ punto }) => { M._wp_olvidar_antes(punto); return {}; },
};
const fila = crearFila();   // nadie toca el juego con un cuadro a medias
// en línea (docs/isla/EN-LINEA.md): la red y su rollback corren aquí, sobre el juego síncrono; la página solo reenvía (net/enlinea.js)
Object.assign(acciones, accionesRed(() => simWasm(M, { audio, alDia: () => enDibujo.length < 2,
  copias: grabador ? () => null : dibujante ? async () => (await alDibujante({ tipo: 'copias' })).copias : undefined }), { entrar: fila.entrar }));
// en línea también cambia la escena (los controles de cada minijuego): solo lecturas, después de cada paso de la red
const pasoRed = acciones['red.paso'];
let escenaRed = null, cuadroRed = 0, cuadroTapado = -1;
acciones['red.lista'] = async () => { await todoListo(); return {}; };   // en línea un paso corre varios cuadros: se espera todo antes de empezar
acciones['red.paso'] = (d) => {
  const r = pasoRed(d);
  if (avance && r.tapada) {
    if (r.cuadro === cuadroTapado) avance.prepara(1, 'Esperando a que todos carguen'); else prepararHasta(r.cuadro);
    cuadroTapado = r.cuadro;
  } else avance = null;
  if (diag) { diag.nuevos += Math.max(0, r.cuadro - cuadroRed); cuadroRed = r.cuadro; }
  escenaRed ??= M._wp_leer ? vigilarEscena((a, n) => M._wp_leer(a, n)) : () => [];
  if (!r.tapada) r.eventos.push(...escenaRed());   // cargó antes de su hora: la pantalla de carga sigue puesta hasta que toque
  adelantar();
  return r;
};

onmessage = ({ data }) => fila.entrar(() => atender(data));
async function atender(data) {
  try {
    const t = performance.now();
    const { transferir = [], ...r } = await acciones[data.tipo](data);
    if (diag) {   // ?fps=1: lo acumulado desde la respuesta anterior (incluye el plan B: grabar)
      diag.trabajo += performance.now() - t;
      r.diag = { ...diag, ancho: (lienzoRemoto ?? M?.canvas)?.width ?? 0, alto: (lienzoRemoto ?? M?.canvas)?.height ?? 0, gpu };
      diag = nuevoDiag();
    }
    if (dibujante) {   // lo que se dibuja en esta llamada (cuadro, paso de la red…) va al otro trabajador
      // en línea no se espera al dibujo: la respuesta lleva lo que va al servidor, en orden, y a los 200 ms sin paso la red manda la entrada quieta
      const dibujo = mandarDibujo(data.captura), png = data.tipo.startsWith('red.') ? null : await dibujo;
      if (data.tipo.startsWith('red.')) dibujo.catch(() => postMessage({ sinGraficos: true }));   // nadie espera este cuadro: la falla se avisa aparte
      if (png) { r.png = png; transferir.push(png.rgba); }
    }
    if (grabador) {   // lo que se grabó en esta llamada (cuadro, iniciar, restaurar…) va con la respuesta
      const g = grabador.tomar();
      if (g.cmds.length) { r.grabacion = { cmds: g.cmds }; transferir.push(...g.transferir); }
    }
    postMessage({ id: data.id, ok: true, ...r }, transferir);
  } catch (e) {
    const pila = String(e?.stack ?? '');   // la de Safari no trae el mensaje, y la pantalla muestra la primera línea
    postMessage({ id: data.id, ok: false, error: pila.includes(String(e)) ? pila : `${e}\n${pila}` });
  }
}
