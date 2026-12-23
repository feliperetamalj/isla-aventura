// Isla Aventura · de dónde sale el motor de la pantalla del juego:
//   · el wasm de wiiparty-recomp (web/app/isla/recomp/isla.js → `crearIsla`, docs/isla/RECOMP.md § Interfaz) cuando está en el sitio;
//   · el simulador de pruebas (simulada.js), solo a propósito: ?isla=simulador o el botón «Probar el simulador» tras un fallo;
//   · sin ninguno de los dos, error `sinJuego`: la pantalla muestra «En construcción».
// Los dos motores hablan la misma interfaz (entrada, cuadro —sincrónico o con promesa—, huella, guardar/restaurar, cerrar).
import { crearIslaSimulada } from './simulada.js';

export const BASE = '/assets/isla/recomp/';   // wiiparty.js, wiiparty.wasm, rel/… (cuelgan de assets/isla/, solo con sesión)
export const DISCO = '/assets/isla/disco/';   // archivos de la partición del juego + manifiesto.json

// Rutas de la NAND del juego (relativas a su raíz) donde deja el guardado y la base de Mii (docs/isla/MAPA.md anexo B § 3, wiiparty-recomp
// engine/src/platform/mii.cpp): crearIsla las escribe en la NAND antes de arrancar (`archivos`) y avisa cada guardado del juego (`alGuardar`)
export const NAND_GUARDADO = 'title/00010000/53555045/data/wiiparty.bin';
export const NAND_MII = 'shared2/menu/FaceLib/RFL_DB.dat';

const quiereSimulador = () => (new URLSearchParams(globalThis.location?.search).get('isla') ?? '').split(',').includes('simulador');   // ?isla=simulador o ?isla=simulador,enlinea
const hayWasm = () => fetch(`${BASE}wiiparty.wasm`, { method: 'HEAD', credentials: 'same-origin' }).then((r) => r.ok, () => false);
// El audio del juego sale por un AudioContext del sitio (shell/masterVolume.js le pone el volumen general); hay gesto del usuario: acaba de pulsar Jugar
const contextoAudio = () => { try { const c = new (globalThis.AudioContext ?? globalThis.webkitAudioContext)(); c.resume?.(); return c; } catch { return null; } };

// Cuántos píxeles de dibujo por píxel CSS pide la pantalla al motor. Original: 640×480 (16:9 ≈ 854×480). Con tope de 2× y 1920 de ancho un iPhone Pro Max
// apaisado pedía ~1,7 Mpíxeles (5× el original): en pantallas táctiles el tope es 1280 de ancho. `?res=1` (o 0.75, 1.5…) fuerza el factor para comparar.
export const factorDeDibujo = ({ dpr = 1, ancho, tactil = false, res = null }) =>
  Math.min(res > 0 ? Math.min(res, 3) : Math.min(dpr || 1, 2), (tactil && !(res > 0) ? 1280 : 1920) / ancho);
export const resDeLaUrl = () => +new URLSearchParams(globalThis.location?.search).get('res') || null;

// Pila única (isla-verif-b 10:31): con los canales 1–3 conectados DESDE EL CUADRO 1 el juego se queda en el menú principal; conectados después del título
// (cuadro ≥ 700) llega al tablero igual que con un solo canal. Respaldo del sitio mientras el runtime no lo arregle (solo en local: en línea la red manda la entrada).
export const CUADRO_CANALES = 700;
export function conexionTardia(isla, desde = CUADRO_CANALES) {
  const entrada = isla.entrada.bind(isla), cuadro = isla.cuadro.bind(isla);
  let n = 0;
  isla.entrada = (asiento, muestra) => entrada(asiento, asiento > 0 && n < desde ? null : muestra);
  isla.cuadro = async (...a) => { const r = await cuadro(...a); if (r !== false) n++; return r; };
  return isla;
}

// El juego avisa guardados vacíos (archivo recién creado o a medias): al servidor no se mandan (respondería 400)
export const soloConDatos = (alGuardar) => (alGuardar ? (bytes) => { if (bytes?.length) return alGuardar(bytes); } : null);

/**
 * opciones: { canvas, guardado: Uint8Array|null, mii: Uint8Array, alGuardar(bytes), alEvento(ev), asientos: [{ humano }], simulador, semilla (la del il.start en línea) }
 * → { isla, simulado }   isla.cuadro() puede devolver una promesa (el juego corre en un trabajador)
 */
export async function crearMotor({ canvas, guardado, mii, alGuardar, alEvento, asientos, simulador = false, semilla = 1, canalesTardios = false }) {
  if (!simulador && !quiereSimulador() && await hayWasm()) {
    try {
      const { crearIsla } = await import('../recomp/isla.js');
      const archivos = { [NAND_MII]: mii, ...(guardado ? { [NAND_GUARDADO]: guardado } : {}) };
      const isla = await crearIsla({ base: BASE, disco: DISCO, idioma: 'es', canvas, sonido: contextoAudio(), archivos, alGuardar: soloConDatos(alGuardar), alEvento });
      return { isla: canalesTardios ? conexionTardia(isla) : isla, simulado: false };
    } catch (e) { console.warn('isla: el wasm no arrancó', e); throw new Error(`El juego no pudo arrancar en este navegador: ${e?.message ?? e}`); }   // nunca pantalla negra ni un simulador por sorpresa: la pantalla muestra el motivo
  }
  if (!simulador && !quiereSimulador()) throw Object.assign(new Error('El juego todavía no está en el sitio'), { sinJuego: true });
  return { isla: crearIslaSimulada({ canvas, humanos: asientos.map((a) => a.humano), alEvento, semilla }), simulado: true };
}
