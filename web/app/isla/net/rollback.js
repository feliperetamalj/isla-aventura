// Rollback de Isla Aventura en línea, lado pantalla, sin red ni DOM (docs/isla/EN-LINEA.md). Como tanques/net/br/rollback.js, sobre el
// simulador (el wasm de wiiparty-recomp o net/simfalso.js: cuadro(entradas[4], rehecho), huella(), guardar()/restaurar(), exportar(), cpu(s)).
// Registro de un asiento = [f, hex] (el paquete de 15 bytes de frame_input.h en hexadecimal, más 0…4 muestras extra de acelerómetro de
// 3 × i16 LE al agitar: wp_entrada_acel) o [f, 'cpu'] (desde f la CPU del juego toma el
// asiento); vale desde f hasta el siguiente registro del asiento. Lo ajeno sin registro nuevo repite el último (predicción). Si llega un
// registro a un cuadro ya simulado, vuelve a la instantánea anterior y rehace hasta el presente.
import { TAMANO } from '../input/muestra.js';

export const N = 4;
// paquete quieto: sin botones ni puntero, presente (bandera 0x80)
export const NEUTRO = '00'.repeat(TAMANO - 1) + '80';
export const ACEL_MAX = 4;   // muestras extra por cuadro (6 bytes cada una) detrás de la muestra
export const hexValido = (h) => {
  if (typeof h !== 'string') return false;
  const n = (h.length - 2 * TAMANO) / 12;
  return Number.isInteger(n) && n >= 0 && n <= ACEL_MAX && /^[0-9a-f]+$/.test(h);
};
// sin botones ni movimiento (el Wii Remote emulado pone su reposo, wiimote.cpp), el puntero donde estaba: asiento cortado o pantalla quieta
export const quieto = (h) => '00000000' + h.slice(8, 16) + '0'.repeat(12) + (parseInt(h.slice(28, 30), 16) & ~2).toString(16).padStart(2, '0');
// a la resolución que el juego distingue (sin cambiar lo que ve): el Wii Remote emulado convierte el puntero en puntos de la cámara IR con
// round(512 − x·225,5) / round(486 + y·225,5) y el acelerómetro en cuentas round(512 + a·104) de 0 a 1023 (wiimote.cpp). Menos cambios
// que viajan y que predecir. Modifica b (15 bytes de muestra.js) y lo devuelve
const lround = (v) => Math.sign(v) * Math.round(Math.abs(v));   // std::lround: los empates se alejan del cero
const fijo = (v, escala) => Math.max(-32768, Math.min(32767, Math.floor(v * escala + 0.5)));   // como muestra.js (to_fixed)
export function cuantizar(b) {
  const d = new DataView(b.buffer, b.byteOffset, TAMANO), f = Math.fround;
  const x = lround(f(512 - f(f(d.getInt16(4, true) / 16384) * 225.5))), y = lround(f(f(384 + f(f(d.getInt16(6, true) / 16384) * 225.5)) + 102));
  d.setInt16(4, fijo((512 - x) / 225.5, 16384), true);
  d.setInt16(6, fijo((y - 486) / 225.5, 16384), true);
  for (const o of [8, 10, 12]) d.setInt16(o, fijo((Math.max(0, Math.min(1023, lround(512 + (d.getInt16(o, true) / 4096) * 104))) - 512) / 104, 4096), true);
  return b;
}
const bytes = (h) => { const b = new Uint8Array(h.length / 2); for (let i = 0; i < b.length; i++) b[i] = parseInt(h.substr(2 * i, 2), 16); return b; };

// humanos = asientos 0…humanos−1 con persona (los demás: CPU del juego, canal sin mando). cadaHash debe ser múltiplo de cadaSnap: la
// instantánea que se sube al servidor es la del cuadro siguiente a una huella confirmada
export function crearRollbackIsla({ sim, humanos, cadaSnap = 5, maxAtras = 180, cadaHash = 30 }) {
  const regs = Array.from({ length: N }, (_, s) => (s < humanos ? [[-1, NEUTRO]] : [[-1, 'cpu']]));
  const snaps = new Map(), hashes = new Map(), fines = new Map(), cache = new Map();
  let f = 0, sucio = null, piso = 0, frente = 0, sujeto = Infinity;   // sujeto: el punto del que se está exportando no se poda
  // último cuadro dibujado. El dibujo de un cuadro del juego puede empezar en un cuadro de vídeo y terminar en el siguiente: el c sale entero
  // solo si el c−1 también se dibujó (si no, el cartel sobre fondo negro)
  let dibujado = -1;
  // mientras el juego carga tapado (sim.tapado: negro y sin sonido hasta que la escena está lista) nadie manda: todos los mandos quietos, así que
  // esos cuadros son iguales en todas las pantallas y no hay que esperar a nadie para correrlos. quietos = el primero que ya no (Infinity: no se sabe)
  let quietos = sim.tapado?.() ? Infinity : 0;
  const stats = { rollbacks: 0, cuadrosRehechos: 0, maxProfundidad: 0, fondos: 0 };

  function vigente(s, c) { const r = regs[s]; for (let i = r.length - 1; i >= 0; i--) if (r[i][0] <= c) return r[i]; return r[0]; }
  const paquete = (h) => { let b = cache.get(h); if (!b) { b = bytes(h); if (cache.size > 4096) cache.clear(); cache.set(h, b); } return b; };
  const ensuciar = (c) => { c = Math.max(c, piso, quietos); if (c < f) sucio = sucio === null ? c : Math.min(sucio, c); };
  // dibuja = los dos últimos cuadros de este paso (los anteriores, nuevos o rehechos, no se dibujan; los nuevos sí suenan)
  function simular(c, dibuja = false, rehecho = c < frente, mirar = true) {
    if (c % cadaSnap === 0) snaps.set(c, sim.guardar());
    const ents = [];
    for (let s = 0; s < N; s++) {
      const r = vigente(s, c);
      if (c < quietos && s < humanos) ents.push(paquete(NEUTRO));
      else if (r[1] === 'cpu') { if (r[0] >= 0 && Math.max(r[0], quietos) === c) sim.cpu(s); ents.push(null); } else ents.push(paquete(r[1]));
    }
    sim.cuadro(ents, rehecho, dibuja);
    if (quietos === Infinity && !sim.tapado()) quietos = c + 1;
    if (dibuja) dibujado = c;
    // con cada huella, el resultado de ese cuadro (se recalcula al rehacer): la red manda el de un cuadro avalado, nunca uno predicho
    if ((c + 1) % cadaHash === 0) { hashes.set(c, sim.huella()); fines.set(c, sim.fin?.() ?? null); }
    if (mirar && !dibuja && sim.perdio?.()) redibujar(c);
  }
  // el cuadro c corrió sin dibujar y el juego copió en él la pantalla a una textura de una sola vez (las caras de los Mii, un fondo): se vuelve
  // al punto anterior y se rehace dibujando c−1 y c, o la textura queda vacía. Como «saltar» en recomp/trabajador.js, con los puntos de la red
  function redibujar(c) {
    let base = -1;
    for (const k of snaps.keys()) if (k < c && k > base) base = k;
    if (base < 0) return;
    sim.restaurar(snaps.get(base));
    soltarDespues(base);
    for (let k = base; k < c; k++) simular(k, k === c - 1, true, false);
    simular(c, true, true);
    stats.fondos++;
  }
  // restaurar un punto invalida los posteriores (state::rewind del wasm): se sueltan y se rehacen al volver a simular
  const soltarDespues = (k) => { for (const x of snaps.keys()) if (x > k) snaps.delete(x); };
  // carga a medias en c: el estado actual es el de comienzo de c (el punto sirve para exportar el cuadro anterior)
  const quedarEn = (c) => { f = c; for (const k of hashes.keys()) if (k >= c) hashes.delete(k); snaps.set(c, sim.guardar()); return 'falta'; };
  function podar() {
    const limite = Math.min(sujeto, f - maxAtras - cadaSnap);
    for (const m of [snaps, hashes, fines]) for (const k of m.keys()) if (k < limite) m.delete(k);
    for (const r of regs) { let i = 0; while (i + 1 < r.length && r[i + 1][0] <= limite) i++; if (i) r.splice(0, i); }
    // el simulador libera lo anterior al punto más viejo que queda (wp_olvidar_antes del wasm: por ficha, nunca por resta de ids)
    if (sim.olvidarAntes && snaps.size) sim.olvidarAntes(snaps.get(Math.min(...snaps.keys())));
  }
  // vuelve a la instantánea ≤ sucio y rehace hasta f; 'viejo' si ya no hay (hay que pedir el estado al servidor)
  function corregir(nuevos) {
    if (sucio === null) return 0;
    let base = -1;
    for (const k of snaps.keys()) if (k <= sucio && k > base) base = k;
    if (base < 0) return 'viejo';
    const hasta = f;
    sucio = null;
    sim.restaurar(snaps.get(base));
    soltarDespues(base);
    for (let c = base; c < hasta; c++) {
      // al rehacer, el juego pidió un archivo que aún no está: se queda en c (lo de después ya no vale)
      if (c > base && sim.falta?.()) return quedarEn(c);
      // con un solo cuadro nuevo, el anterior tiene que quedar dibujado: ya lo está desde el paso pasado, salvo que algo se dibujara encima
      simular(c, nuevos === 1 && c === hasta - 1 && dibujado !== c);
    }
    stats.rollbacks++; stats.cuadrosRehechos += hasta - base; stats.maxProfundidad = Math.max(stats.maxProfundidad, hasta - base);
    return hasta - base;
  }

  return {
    sim, stats,
    get cuadro() { return f; },   // próximo cuadro a simular
    get quietos() { return quietos; },
    registro(s, rec) {
      const r = regs[s];
      let i = r.length;
      while (i > 0 && r[i - 1][0] > rec[0]) i--;
      r.splice(i, 0, rec);
      ensuciar(rec[0]);
    },
    // el servidor puso en el cuadro a el registro propio mandado para el cuadro original de (rec.o). Solo los propios llevan .o: los que
    // vinieron con una instantánea ya están en su cuadro final (buscar también por x[0] movía uno de esos si su cuadro final era `de`)
    mover(s, de, a) {
      const r = regs[s], i = r.findIndex((x) => x.o === de);
      if (i < 0) return false;
      const [rec] = r.splice(i, 1), nuevo = [a, rec[1]];
      nuevo.o = rec.o;
      this.registro(s, nuevo);
      ensuciar(de);
      return true;
    },
    // simula hasta `hasta` (exclusivo; tapado, a lo más hasta destaparse), corrigiendo antes; para antes de un cuadro si el simulador espera un archivo (devuelve 'falta')
    avanzar(hasta) {
      // alDia: el segundo trabajador no va atrás con el dibujo; si va, este paso no se dibuja. El que sigue, si trae un solo cuadro, necesita
      // también el anterior dibujado: se rehace
      const nuevos = hasta - f, ver = sim.alDia?.() ?? true, tapado = f < quietos;
      if (ver && nuevos === 1 && dibujado !== f - 1) ensuciar(f - 1);
      const r = corregir(ver ? nuevos : 0);
      if (r === 'viejo' || r === 'falta') return r;
      for (; f < hasta && !(tapado && f >= quietos); f++) { if (sim.falta?.()) { frente = Math.max(frente, f); return snaps.has(f) ? 'falta' : quedarEn(f); } simular(f, ver && f >= hasta - 2); }
      frente = Math.max(frente, f);
      podar();
      return r;
    },
    // corre los n cuadros que vienen sin dibujar ni sonar y vuelve: la primera vez que se corren cuestan mucho más (el navegador recién compila ese
    // código y llegan sus archivos). No cambia nada de lo que sigue
    calentar(n) {
      const p = sim.guardar();
      for (let c = f; c < f + n && !sim.falta?.(); c++) simular(c, false, true, false);
      sim.restaurar(p);
      soltarDespues(f); snaps.set(f, p);
    },
    huella: (c) => (sucio !== null && sucio <= c ? undefined : hashes.get(c)),
    fin: (c) => (sucio !== null && sucio <= c ? undefined : fines.get(c)),
    // estado exportado tras el cuadro c (ya confirmado); deja el simulador por rehacerse hasta el presente en el próximo avanzar()
    exportar(c) {
      const s = snaps.get(c + 1);
      if (!s || c + 1 > f) return null;
      sim.restaurar(s);
      soltarDespues(c + 1);
      const b = sim.exportar();
      sucio = sucio === null ? c + 1 : Math.min(sucio, c + 1);
      return b;
    },
    // lo mismo por partes, sin volver a c ni rehacer nada: se pide una entre cuadro y cuadro (sim.partes); null si el motor no sabe
    partes(c) {
      if (!sim.partes || !snaps.has(c + 1)) return null;
      sujeto = c + 1;
      return (function* () { try { return yield* sim.partes(() => snaps.get(c + 1)); } finally { sujeto = Infinity; } })();
    },
    // estado del servidor tras el cuadro c (il.snap; c = −1: el comienzo): regsServidor = [[asiento, rec], …] (vigentes en c y posteriores);
    // los propios posteriores al acuse (ack) siguen en camino y se conservan
    reiniciar(c, estado, regsServidor, yo = -1, ack = null) {
      sim.importar(estado);
      if (c >= 0) quietos = 0;   // los estados que se suben son de después de destaparse
      const propios = yo >= 0 ? regs[yo] : [];
      for (let k = 0; k < N; k++) regs[k] = [];
      for (const [k, rec] of regsServidor) regs[k]?.push(rec);
      if (yo >= 0) {
        const ultimo = regs[yo].length ? regs[yo][regs[yo].length - 1][0] : -1;
        for (const rec of propios) if (ack != null ? rec.o != null && rec.o > ack : rec[0] > ultimo && rec[0] > c) regs[yo].push(rec);
      }
      for (let k = 0; k < N; k++) { const r = regs[k]; r.sort((a, b) => a[0] - b[0]); if (!r.length || r[0][0] > c) r.unshift([-1, k < humanos ? NEUTRO : 'cpu']); }
      snaps.clear(); hashes.clear(); sucio = null; dibujado = -1;
      f = c + 1; frente = Math.max(frente, f); piso = f;
      snaps.set(f, sim.guardar());
    },
  };
}
