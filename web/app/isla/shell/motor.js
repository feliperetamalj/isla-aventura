// Isla Aventura · de dónde sale el motor de la pantalla del juego: el wasm de wiiparty-recomp (web/app/isla/recomp/isla.js, `crearIsla` de
// docs/isla/RECOMP.md) cuando está en el sitio; el simulador solo con ?isla=simulador; sin ninguno de los dos, SIN_JUEGO (la pantalla muestra «En construcción») de pruebas (simulada.js). Los dos hablan la misma interfaz, así que
// la pantalla (play.js) no cambia cuando llega el juego de verdad.
import { crearIslaSimulada } from './simulada.js';

export const BASE = '/assets/isla/recomp';     // <BASE>/wiiparty.wasm y <BASE>/rel/<nombre>.wasm (cuelgan de assets/isla/, solo con sesión)
export const DISCO = '/assets/isla/disco';     // archivos de la partición del juego, por ruta de la FST

// Los archivos del disco se piden por fetch: shell/carga.js cuenta sus bytes y alimenta la barra de progreso de verdad
export async function disco(ruta) {
  const r = await fetch(`${DISCO}/${ruta}`, { credentials: 'same-origin' });
  if (!r.ok) throw new Error(`falta ${ruta} (${r.status})`);
  return r.arrayBuffer();
}

// El simulador de pruebas solo se abre a propósito (?isla=simulador); si no, el juego de verdad o «En construcción»
const quiereSimulador = () => new URLSearchParams(globalThis.location?.search).get('isla') === 'simulador';
const hayWasm = () => fetch(`${BASE}/wiiparty.wasm`, { method: 'HEAD', credentials: 'same-origin' }).then((r) => r.ok, () => false);

/**
 * opciones: { canvas, guardado: Uint8Array|null, mii: Uint8Array, alGuardar, alEvento, asientos: [{ humano }] }
 * → { isla, simulado }   isla: entrada(asiento, muestra) · cuadro() · huella() · guardar()/restaurar(id) · estado()/cargarEstado() · cerrar()
 */
export async function crearMotor({ canvas, guardado, mii, alGuardar, alEvento, asientos, simulador = false }) {
  if (!simulador && !quiereSimulador() && await hayWasm()) {
    try {
      const { crearIsla } = await import('../recomp/isla.js');
      const isla = await crearIsla({ base: BASE, disco, idioma: 'es', guardado, mii, canvas, sonido: null, alGuardar, alEvento });
      return { isla, simulado: false };
    } catch (e) { console.warn('isla: el wasm no arrancó', e); throw new Error(`El juego no pudo arrancar en este navegador: ${e?.message ?? e}`); }   // nunca pantalla negra ni un simulador por sorpresa: la pantalla muestra el motivo
  }
  if (!simulador && !quiereSimulador()) throw Object.assign(new Error('El juego todavía no está en el sitio'), { sinJuego: true });
  return { isla: crearIslaSimulada({ canvas, humanos: asientos.map((a) => a.humano), alEvento }), simulado: true };
}
