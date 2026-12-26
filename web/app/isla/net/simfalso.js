// Simulador FALSO de Isla Aventura para probar la red sin el wasm (docs/isla/EN-LINEA.md § Contrato). Misma interfaz que el adaptador del
// wasm de wiiparty-recomp: cuadro(entradas[4], rehecho), huella(), guardar()/restaurar(), exportar()/importar(), cpu(asiento), falta(), fin().
// Solo enteros de 32 bits (Math.imul, >>> 0): misma huella en Node, Chrome y WebKit. Imita lo que le importa a la red: un tablero por turnos
// (el jugador del turno lanza el dado con A), minijuegos donde todos mueven a la vez (botones + puntero + acelerómetro), CPU que juega con el
// azar del estado, un archivo que hay que «cargar» antes de cada minijuego y un final con resultado.
import { TAMANO } from '../input/muestra.js';

const N = 4, TURNOS = 8, MINI_CUADROS = 600;
// estado: [cuadro, azar, fase (0 tablero, 1 minijuego, 2 fin), turno, espera, ronda, minijuego, …pos[4], pts[4], cpu[4], x[4], y[4]]
const CUADRO = 0, AZAR = 1, FASE = 2, TURNO = 3, ESPERA = 4, RONDA = 5, MINI = 6, POS = 7, PTS = POS + N, CPU = PTS + N, X = CPU + N, Y = X + N, LARGO = Y + N;
const azar = (e) => { e[AZAR] = (Math.imul(e[AZAR], 1103515245) + 12345) | 0; return (e[AZAR] >>> 16) & 0x7fff; };
const i16 = (b, o) => ((b[o] | (b[o + 1] << 8)) << 16) >> 16;

// humanos: asientos con persona (los demás son CPU desde el comienzo); tengo(archivo) dice si el archivo ya está en esta pantalla
export function crearSimFalso({ semilla = 1, humanos = N, rondas = TURNOS, tengo = () => true } = {}) {
  let e = new Int32Array(LARGO);
  e[AZAR] = semilla | 0;
  for (let s = humanos; s < N; s++) e[CPU + s] = 1;
  const archivo = () => (e[FASE] === 0 && e[ESPERA] === 1 ? `mg${400 + e[MINI]}.rel` : null);

  function cuadro(entradas) {
    e[CUADRO]++;
    if (e[FASE] === 2) return;
    const bot = (s) => (e[CPU + s] ? (azar(e) & 3) === 0 : !!entradas[s] && (entradas[s][1] & 0x08) !== 0);   // A = 0x0800 (botones en LE)
    if (e[FASE] === 0) {
      // tablero: espera 1 = el dado ya cayó y toca cargar el minijuego (falta() lo pide); el jugador del turno lanza con A
      if (e[ESPERA] === 1) { e[FASE] = 1; e[ESPERA] = MINI_CUADROS; for (let s = 0; s < N; s++) { e[X + s] = 0; e[Y + s] = 0; } return; }
      const t = e[TURNO] % N;
      if (bot(t)) {
        e[POS + t] += 1 + (azar(e) % 6);
        e[TURNO]++;
        if (e[TURNO] % N === 0) { e[RONDA]++; e[MINI] = azar(e) % 57; e[ESPERA] = 1; }
      }
      return;
    }
    // minijuego: todos a la vez; el puntero y el acelerómetro mueven, A suma
    for (let s = 0; s < N; s++) {
      const b = entradas[s];
      if (e[CPU + s] || !b) { e[X + s] += (azar(e) % 5) - 2; if ((azar(e) & 7) === 0) e[PTS + s]++; continue; }
      e[X + s] = (e[X + s] + (i16(b, 4) >> 10) + (i16(b, 8) >> 8)) | 0;
      e[Y + s] = (e[Y + s] + (i16(b, 6) >> 10) + (i16(b, 10) >> 8)) | 0;
      if (b[1] & 0x08) e[PTS + s]++;
      for (let o = TAMANO; o + 6 <= b.length; o += 6) e[X + s] = (e[X + s] + (i16(b, o) >> 8)) | 0;   // muestras extra al agitar
    }
    if (--e[ESPERA] === 0) {
      let g = 0;
      for (let s = 1; s < N; s++) if (e[PTS + s] + e[X + s] % 3 > e[PTS + g] + e[X + g] % 3) g = s;
      e[POS + g] += 3;
      e[FASE] = e[RONDA] >= rondas ? 2 : 0;
    }
  }

  return {
    // entradas[s]: Uint8Array(TAMANO) del asiento s (frame_input de wiiparty-recomp) o null (canal sin mando); rehecho: cuadro de un rollback
    cuadro(entradas, rehecho = false) { void rehecho; cuadro(entradas); },
    huella() { let h = 0x811c9dc5; for (let i = 0; i < LARGO; i++) { h = Math.imul(h ^ (e[i] & 0xffff), 16777619); h = Math.imul(h ^ (e[i] >>> 16), 16777619); } return h >>> 0; },
    guardar: () => e.slice(),
    restaurar(s) { e = s.slice(); },
    exportar: () => new Uint8Array(e.slice().buffer),
    *partes(punto) { for (let i = 0; i < LARGO; i += 8) { const p = punto(); if (!p) return false; yield new Uint8Array(p.slice(i, i + 8).buffer); } return true; },
    importar(b) { e = new Int32Array(b.slice().buffer, 0, LARGO); },
    cpu(s) { e[CPU + s] = 1; },
    falta() { const a = archivo(); return a && !tengo(a) ? a : null; },
    tablero: () => e[FASE] !== 1,
    fin: () => (e[FASE] === 2 ? { puestos: [0, 1, 2, 3].sort((a, b) => e[POS + b] - e[POS + a] || a - b), pos: Array.from(e.subarray(POS, POS + N)) } : null),
    get cuadroActual() { return e[CUADRO]; },
    TAMANO,
  };
}
