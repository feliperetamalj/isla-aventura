// Isla Aventura (GPL-3.0) · crearIsla: la única puerta entre el sitio y wiiparty-recomp en WebAssembly (docs/isla/RECOMP.md § Interfaz).
// El juego corre en un trabajador (trabajador.js); aquí solo hay mensajes, el lienzo transferido y la salida de audio.
import { crearSalida } from '../audio/salida.js';

const ENV = {
  WP_DETERMINISTIC: '1',        // tiempo virtual: la misma huella en todos los navegadores
  WP_DETERMINISTIC_TURBO: '1',  // sin esperas dentro del trabajador: el ritmo lo pone quien llama a cuadro()
  WP_DETERMINISM_PROFILE: '1',  // consola canónica (sin guardado ni Mii locales del runtime)
  WP_HEADLESS: '1',
  WP_SAVE_BACKUPS: '0',
  WP_REL_DIR: '/rel',
};

export async function crearIsla({
  base = '/assets/isla/recomp/',  // wiiparty.js, wiiparty.wasm, rel/<nombre>.wasm, rel/lista.json
  disco = '/assets/isla/disco/',  // archivos del disco + manifiesto.json
  idioma = 'es',
  canvas = null,                  // HTMLCanvasElement (WebGL2) o null = sin imagen
  sonido = null,                  // AudioContext (creado con un gesto) o null = en silencio
  sesion = null,                  // URL de un .wpin (pruebas): reemplaza la entrada
  env = {},                       // WP_* extra (pruebas y diagnóstico)
  alEvento = () => {},
} = {}) {
  const trabajador = new Worker(new URL('./trabajador.js', import.meta.url), { type: 'module' });
  const pendientes = new Map();
  let siguiente = 0;
  trabajador.onmessage = ({ data }) => {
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

  const [lista, rels] = await Promise.all([
    fetch(disco + 'manifiesto.json').then((r) => r.json()),
    fetch(base + 'rel/lista.json').then((r) => r.json()),
  ]);
  const lienzo = canvas ? canvas.transferControlToOffscreen() : null;
  const envFinal = { ...ENV, WP_NET_LANGUAGE: idioma, ...(sesion ? { WP_INPUT_REPLAY: '/sesion.wpin' } : {}), ...env };
  const abs = (u) => new URL(u, location.href).href;
  await llamar('iniciar', { base: abs(base), disco: abs(disco), lista, rels, env: envFinal, canvas: lienzo, sesion: sesion && abs(sesion) },
    lienzo ? [lienzo] : []);
  const salida = sonido ? await crearSalida({ contexto: sonido }) : null;

  const entradas = [null, null, null, null];
  return {
    // muestra: Uint8Array(15) en el formato .wpin, o null = asiento desconectado; vale desde el próximo cuadro
    entrada(asiento, muestra) { entradas[asiento] = muestra ? muestra.slice(0, 15) : null; },
    // corre hasta el próximo retrace; dibujar=false para los cuadros que el rollback vuelve a simular
    async cuadro({ dibujar, captura } = {}) {
      const r = await llamar('cuadro', { entradas, dibujar, captura });
      if (salida && dibujar !== false) for (const pcm of r.pcm) salida.alimentar(pcm, pcm.length / 2, r.tasa);
      return { ms: r.ms, png: r.png };
    },
    huella: async () => (await llamar('huella')).huella,
    guardar: async () => (await llamar('guardar')).punto,
    restaurar: (punto) => llamar('restaurar', { punto }),
    olvidarAntes: (punto) => llamar('olvidarAntes', { punto }),
    cerrar() { trabajador.terminate(); salida?.cerrar(); },
  };
}
