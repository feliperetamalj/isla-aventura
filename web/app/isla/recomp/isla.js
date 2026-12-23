// Isla Aventura (GPL-3.0) · crearIsla: la única puerta entre el sitio y wiiparty-recomp en WebAssembly (docs/isla/RECOMP.md § Interfaz).
// El juego corre en un trabajador (trabajador.js); aquí solo hay mensajes, el lienzo transferido y la salida de audio.
// Dibujo: WebGL2 en el trabajador (lienzo transferido) si el navegador lo permite; si no (WebKit sin WebGL2 en OffscreenCanvas),
// el trabajador graba las llamadas GL de cada cuadro y la página las reproduce en su WebGL2 (../gx/gl-remoto.js, docs/isla/GX.md).
import { crearSalida } from '../audio/salida.js';
import { infoContexto, crearReproductor, webgl2EnTrabajador } from '../gx/gl-remoto.js';

const ENV = {
  WP_DETERMINISTIC: '1',        // tiempo virtual: la misma huella en todos los navegadores
  WP_DETERMINISTIC_TURBO: '1',  // sin esperas dentro del trabajador: el ritmo lo pone quien llama a cuadro()
  WP_DETERMINISM_PROFILE: '1',  // consola canónica (sin guardado ni Mii locales del runtime)
  WP_HEADLESS: '1',
  WP_SAVE_BACKUPS: '0',
  WP_REL_DIR: '/rel',
  WP_REL_RETENER: 'mr001,mr011,inst,loading',   // REL que no se descargan al desenlazarse (rend/2: memoria del iPhone)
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
  alEvento = () => {},             // {tipo:'error'|'nueva'|'fin', …}
} = {}) {
  const trabajador = new Worker(new URL('./trabajador.js', import.meta.url), { type: 'module' });
  const pendientes = new Map();
  let siguiente = 0;
  let gl = null, reproductor = null;
  trabajador.onmessage = ({ data }) => {
    if (data.grabacion) {   // plan B: el cuadro grabado se dibuja aquí, en la misma tarea en que se lee la captura
      reproductor.ejecutar(data.grabacion);
      if (data.capturar) data.png = leerLienzo(gl);
    }
    const p = pendientes.get(data.id);
    pendientes.delete(data.id);
    if (data.ok) p.resolver(data);
    else p.fallar(new Error(data.error));
  };
  trabajador.onerror = (e) => alEvento({ tipo: 'error', error: e.message });
  const llamar = (tipo, datos = {}, transferir = []) => new Promise((resolver, fallar) => {
    const id = ++siguiente;
    pendientes.set(id, { resolver, fallar });
    trabajador.postMessage({ id, tipo, ...datos }, transferir);
  });

  const [lista, rels, enTrabajador] = await Promise.all([
    fetch(disco + 'manifiesto.json').then((r) => r.json()),
    fetch(base + 'rel/lista.json').then((r) => r.json()),
    canvas && dibujo === 'auto' && new URLSearchParams(location.search).get('isla') !== 'dibujo-pagina' ? webgl2EnTrabajador() : false,
  ]);
  const modo = !canvas ? null : dibujo === 'auto' ? (enTrabajador ? 'trabajador' : 'pagina') : dibujo;
  let info = null;
  if (modo === 'pagina') {   // los mismos atributos que video_web.cpp
    gl = canvas.getContext('webgl2', { alpha: false, depth: false, stencil: false, antialias: false, preserveDrawingBuffer: false,
      powerPreference: 'high-performance' });
    if (gl) { reproductor = crearReproductor(gl); info = infoContexto(gl); }
    else alEvento({ tipo: 'error', error: 'este navegador no tiene WebGL2: el juego corre sin imagen' });
  }
  const lienzo = modo === 'trabajador' ? canvas.transferControlToOffscreen() : null;
  const envFinal = { ...ENV, WP_NET_LANGUAGE: idioma, ...(sesion ? { WP_INPUT_REPLAY: '/sesion.wpin' } : {}), ...env };
  const abs = (u) => new URL(u, location.href).href;
  // copias: lo transferido queda desprendido y quien llama conserva sus bytes
  const pares = Object.entries(archivos).map(([ruta, bytes]) => [ruta, new Uint8Array(bytes).slice().buffer]);
  await llamar('iniciar', { base: abs(base), disco: abs(disco), lista, rels, env: envFinal, canvas: lienzo, info, sesion: sesion && abs(sesion),
    archivos: pares }, [...(lienzo ? [lienzo] : []), ...pares.map(([, b]) => b)]);
  const salida = sonido ? await crearSalida({ contexto: sonido }) : null;

  const entradas = [null, null, null, null];
  return {
    dibujo: gl ? 'pagina' : lienzo ? 'trabajador' : null,
    // muestra: Uint8Array(15) en el formato .wpin, o null = asiento desconectado; vale desde el próximo cuadro
    entrada(asiento, muestra) { entradas[asiento] = muestra ? muestra.slice(0, 15) : null; },
    // corre hasta el próximo retrace; dibujar=false para los cuadros que el rollback vuelve a simular
    async cuadro({ dibujar, captura } = {}) {
      const r = await llamar('cuadro', { entradas, dibujar, captura });
      if (salida && dibujar !== false) for (const pcm of r.pcm) salida.alimentar(pcm, pcm.length / 2, r.tasa);
      if (r.guardado && alGuardar) alGuardar(new Uint8Array(r.guardado));
      for (const ev of r.eventos) alEvento(ev);   // {tipo:'nueva'} y {tipo:'fin', puesto} de la partida local (eventos.js)
      return { ms: r.ms, png: r.png };
    },
    // tamaño del búfer de dibujo en píxeles (p. ej. el del lienzo en CSS × devicePixelRatio); el engine lo lee en cada cuadro
    tamano: (ancho, alto) => llamar('tamano', { ancho, alto }),
    huella: async () => (await llamar('huella')).huella,
    leer: async (pedidos) => (await llamar('leer', { pedidos })).valores,   // solo pruebas: memoria del juego, big endian
    guardar: async () => (await llamar('guardar')).punto,
    restaurar: (punto) => llamar('restaurar', { punto }),
    olvidarAntes: (punto) => llamar('olvidarAntes', { punto }),
    // en línea (net/enlinea.js): la red corre en el trabajador (net/trabajadorRed.js); aquí suena lo de los cuadros nuevos
    async red(tipo, datos = {}) {
      const r = await llamar('red.' + tipo, datos);
      if (salida) for (const pcm of r.pcm ?? []) salida.alimentar(pcm, pcm.length / 2, r.tasa);
      return r;
    },
    cerrar() { trabajador.terminate(); salida?.cerrar(); },
  };
}

// lo presentado en el lienzo de la página (sin preserveDrawingBuffer: solo vale en la misma tarea), RGBA de abajo hacia arriba
function leerLienzo(gl) {
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, rgba = new Uint8Array(w * h * 4);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
  return { w, h, rgba: rgba.buffer };
}
