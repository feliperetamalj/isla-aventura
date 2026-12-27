// Isla Aventura · de dónde sale el motor de la pantalla del juego:
//   · el wasm de wiiparty-recomp (web/app/isla/recomp/isla.js → `crearIsla`, docs/isla/RECOMP.md § Interfaz) cuando está en el sitio;
//   · el simulador de pruebas (simulada.js), solo a propósito: ?isla=simulador o el botón «Probar el simulador» tras un fallo;
//   · sin ninguno de los dos, error `sinJuego`: la pantalla muestra «En construcción».
// Los dos motores hablan la misma interfaz (entrada, cuadro —sincrónico o con promesa—, huella, guardar/restaurar, cerrar).
import { crearIslaSimulada } from './simulada.js';

export const BASE = '/assets/isla/recomp/';   // el motor de respaldo: wiiparty.js, wiiparty.wasm, rel/… (cuelgan de assets/isla/, solo con sesión)
export const BASE_54 = '/assets/isla/recomp54/';   // el motor nuevo (una imagen por retrazado, dibujo en un segundo trabajador)
export const NUEVO_POR_OMISION = true;   // sin ?motor= en la dirección: true = el de BASE_54, false = el de BASE. ?motor=54 y ?motor=53 mandan siempre
export const DISCO = '/assets/isla/disco/';   // archivos de la partición del juego + manifiesto.json

// Rutas de la NAND del juego (relativas a su raíz) donde deja el guardado y la base de Mii (docs/isla/MAPA.md anexo B § 3, wiiparty-recomp
// engine/src/platform/mii.cpp): crearIsla las escribe en la NAND antes de arrancar (`archivos`) y avisa cada guardado del juego (`alGuardar`)
export const NAND_GUARDADO = 'title/00010000/53555045/data/wiiparty.bin';
export const NAND_MII = 'shared2/menu/FaceLib/RFL_DB.dat';

const quiereSimulador = () => (new URLSearchParams(globalThis.location?.search).get('isla') ?? '').split(',').includes('simulador');   // ?isla=simulador o ?isla=simulador,enlinea
const quiereNuevo = () => { const m = new URLSearchParams(globalThis.location?.search).get('motor'); return m === '54' || (NUEVO_POR_OMISION && m !== '53'); };
// En línea, el que pide la dirección y sin respaldo si falta: las pantallas de una sala tienen que correr el mismo o se desincronizan (la marca de
// net/version.js no deja entrar con otro)
export const baseEnLinea = () => (quiereNuevo() ? BASE_54 : BASE);
// ¿El motor instalado sabe entrar directo a un minijuego (wp_arranque_mg, desde la v5.10)? El menú no ofrece el modo Minijuegos si no
export const hayEntradaDirecta = () => fetch(`${baseEnLinea()}wiiparty.js`, { credentials: 'same-origin' }).then(async (r) => r.ok && (await r.text()).includes('wp_arranque_mg')).catch(() => false);
// El HEAD describe el archivo sin comprimir. En Chrome, con la misma URL que el GET, invalida hasta el código compilado.
export const consultarMotor = (base, signal) => fetch(`${base}wiiparty.wasm?version`, {
  method: 'HEAD', credentials: 'same-origin', cache: 'no-store', signal,
});
const hayWasm = (base) => consultarMotor(base).then((r) => r.ok, () => false);
// Un motor compilado con SIMD de wasm no se puede ni leer en un navegador viejo (Safari < 16.4). El paquete lo dice en `necesita.json` (lo escribe
// pipeline/isla/recomp/web/empaquetar.sh); sin ese archivo no se exige nada. Solo lo pide el navegador que no tiene SIMD: a los demás no les cuesta otra descarga.
const SONDA_SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);   // i8x16.splat + popcnt
const faltaSimd = async (base) => !globalThis.WebAssembly?.validate(SONDA_SIMD)
  && fetch(`${base}necesita.json`, { credentials: 'same-origin' }).then(async (r) => r.ok && (await r.json()).includes('simd')).catch(() => false);
// El audio del juego sale por un AudioContext del sitio (shell/masterVolume.js le pone el volumen general); hay gesto del usuario: acaba de pulsar Jugar
// latencyHint: 30 ms para el parlante; con lo mínimo ('interactive', por omisión) Chrome cruje si el equipo está exigido (Safari no lo mira)
// catch: si «Cancelar» lo cierra con el resume pendiente, WebKit rechaza esa promesa (InvalidStateError)
const contextoAudio = () => { try { const c = new (globalThis.AudioContext ?? globalThis.webkitAudioContext)({ latencyHint: 0.03 }); c.resume?.()?.catch(() => {}); return c; } catch { return null; } };

// Cuántos píxeles de dibujo por píxel CSS pide la pantalla al motor. Original: 640×480 (16:9 ≈ 854×480). Con tope de 2× y 1920 de ancho un iPhone Pro Max
// apaisado pedía ~1,7 Mpíxeles (5× el original): en pantallas táctiles el tope es 1280 de ancho. `?res=1` (o 0.75, 1.5…) fuerza el factor para comparar.
export const factorDeDibujo = ({ dpr = 1, ancho, tactil = false, res = null }) =>
  Math.min(res > 0 ? Math.min(res, 3) : Math.min(dpr || 1, 2), (tactil && !(res > 0) ? 1280 : 1920) / ancho);
export const resDeLaUrl = () => +new URLSearchParams(globalThis.location?.search).get('res') || null;

// Ritmo (isla-opus56 12:30): Safari redondea a 1 ms las marcas del rAF y el acumulador del bucle cruzaba el umbral de 1/60 s a destiempo (dos cuadros
// en un rAF o uno atrasado). Cada intervalo se ajusta al múltiplo de 1/120 s más cercano si está a menos de 1,2 ms. Solo en local: en línea no, porque a
// 59,94 Hz el juego correría a 59,94 y la red lo tiene que ver (isla-red).
const V_RITMO = 1000 / 120;
export const imanDeRitmo = (d) => { const r = Math.round(d / V_RITMO) * V_RITMO; return r > 0 && Math.abs(d - r) < 1.2 ? r : d; };

// El reloj del bucle (isla-opus 13:58): paso fijo de 1/60 s sobre el rAF. Si el juego tarda más de un paso por cuadro, el `while` de tick() no salía nunca (el tiempo
// seguía acumulándose mientras esperaba cada cuadro: la entrada usaba una hora vieja y el contador de cuadros no avanzaba). Ahora por rAF se corren como máximo `max`
// cuadros y el atraso que queda se bota en vez de perseguirlo: el juego va más lento (~40 cuadros/s con 25 ms por cuadro), no se cuelga. `iman` = imanDeRitmo en local.
// `seguir` (en línea, isla-iphone 26-12): los refrescos que llegan mientras corre un cuadro también cuentan. Sin eso el bucle espera siempre al siguiente, y con
// cuadros de 17 ms en una pantalla de 60 Hz va a 38 por segundo, no a 58. En local no: medido, no mostró más imágenes.
export const PASO_MS = 1000 / 60;
export function crearReloj({ paso = PASO_MS, tope = 250, max = 2, iman = (d) => d, seguir = false } = {}) {
  let acum = 0, antes = null, hechos = 0, botado = 0, llego = false;   // llego: hubo otro rAF desde empezar()
  return {
    /** Un rAF a la hora t. → ms botados por el tope. `congelado`: pausa o sin motor. */
    marca(t, { congelado = false } = {}) {
      const d = antes === null ? 0 : Math.max(0, t - antes);
      antes = t; llego = true;
      if (congelado) { acum = 0; return 0; }
      const suma = acum + iman(d);
      acum = Math.min(suma, tope);
      return suma - acum;
    },
    empezar() { hechos = 0; llego = false; },
    /** ¿toca correr un cuadro ahora? (consume un paso; con tope por rAF) */
    tomar() {
      if (acum < paso) return false;
      if (hechos >= max) { if (!seguir || !llego) return false; botado += Math.max(0, acum - paso); acum = Math.min(acum, paso); hechos = 0; llego = false; }
      acum -= paso; hechos++; return true;
    },
    /** ¿viene otro cuadro en este mismo rAF? (el que corre ahora no se dibuja: nadie lo vería) */
    otro() { return acum >= paso && hechos < max; },
    /** tras correr: el atraso que sobra de un paso se bota. → ms botados desde la vez anterior */
    soltar() { const sobra = Math.max(0, acum - paso); acum -= sobra; const b = botado + sobra; botado = 0; return b; },
    vaciar() { acum = 0; },
    arrancar(t) { antes = t; acum = 0; },
    get acum() { return acum; },
  };
}

// El juego avisa guardados vacíos (archivo recién creado o a medias): al servidor no se mandan (respondería 400)
export const soloConDatos = (alGuardar) => (alGuardar ? (bytes) => { if (bytes?.length) return alGuardar(bytes); } : null);

/**
 * senal: AbortSignal de la pantalla: al salir (también a media carga) se cortan el trabajador y el audio.
 * opciones: { canvas, guardado: Uint8Array|null, mii: Uint8Array, alGuardar(bytes), alEvento(ev), asientos: [{ humano }], simulador, semilla (la del il.start en línea) }
 * → { isla, simulado }   isla.cuadro() puede devolver una promesa (el juego corre en un trabajador)
 */
export async function crearMotor({ canvas, guardado, mii, alGuardar, alEvento, asientos, simulador = false, semilla = 1, arranque = null, graficos = null, senal = null, enLinea = false }) {
  const base = enLinea ? baseEnLinea() : quiereNuevo() && await hayWasm(BASE_54) ? BASE_54 : BASE, v54 = base === BASE_54;
  if (!simulador && !quiereSimulador() && ((v54 && !enLinea) || await hayWasm(base))) {
    if (await faltaSimd(base)) throw Object.assign(new Error('Isla Aventura necesita iOS 16.4 o un navegador más nuevo'), { navegadorViejo: true });
    const corte = new AbortController(), sonido = contextoAudio();
    corte.signal.addEventListener('abort', () => sonido?.close?.().catch(() => {}));   // cada partida abre su contexto y Safari permite pocos a la vez
    if (senal?.aborted) corte.abort(); else senal?.addEventListener('abort', () => corte.abort());
    try {
      const { crearIsla } = await import('../recomp/isla.js');
      const archivos = { [NAND_MII]: mii, ...(guardado ? { [NAND_GUARDADO]: guardado } : {}) };
      const isla = await crearIsla({ base, ...(v54 ? { env: { WP_GX_REMOTO: '1' } } : {}), disco: DISCO, idioma: 'es', canvas, sonido, graficos, senal: corte.signal, archivos, alGuardar: soloConDatos(alGuardar), alEvento, ...(arranque ? { arranque } : {}) });
      return { isla, simulado: false };
    } catch (e) { corte.abort(); console.warn('isla: el wasm no arrancó', e); throw new Error(`El juego no pudo arrancar en este navegador: ${e?.message ?? e}`); }   // nunca pantalla negra ni un simulador por sorpresa: la pantalla muestra el motivo
  }
  if (!simulador && !quiereSimulador()) throw Object.assign(new Error('El juego todavía no está en el sitio'), { sinJuego: true });
  return { isla: crearIslaSimulada({ canvas, humanos: asientos.map((a) => a.humano), alEvento, semilla }), simulado: true };
}
