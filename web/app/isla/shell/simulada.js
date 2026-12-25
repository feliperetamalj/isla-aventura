// Isla Aventura · motor SIMULADO para la pantalla del juego mientras el wasm de wiiparty-recomp no está en el sitio. Tiene la interfaz de
// crearIsla (docs/isla/RECOMP.md § Interfaz: entrada, cuadro, huella, guardar/restaurar, estado/cargarEstado, cerrar) y por dentro corre el
// simulador falso de la red (net/simfalso.js: tablero por turnos y minijuegos de mentira). Dibuja en 2D un panel de pruebas; el juego de verdad
// dibuja con WebGL2 (isla-gx), así que cuando llega el wasm este archivo deja de usarse (shell/motor.js).
import { crearSimFalso } from '../net/simfalso.js';
import { TAMANO } from '../input/muestra.js';

const FASES = ['Tablero', 'Minijuego', 'Fin de la partida'];
const COLORES = ['#3b9be8', '#e8604a', '#35b45c', '#e8a21a'];
// índices del estado exportado por simfalso.js: [cuadro, azar, fase, turno, espera, ronda, minijuego, …pos[4], pts[4]]
const FASE = 2, RONDA = 5, MINI = 6, POS = 7, PTS = 11;

/** humanos[i] = el asiento i tiene una persona; el resto lo juega el simulador (la CPU). */
export function crearIslaSimulada({ canvas = null, humanos = [true, false, false, false], alEvento = () => {}, semilla = 1 } = {}) {
  const sim = crearSimFalso({ semilla, humanos: 4 });
  humanos.forEach((h, s) => { if (!h) sim.cpu(s); });
  const entradas = [null, null, null, null];
  const g = canvas?.getContext('2d') ?? null;
  let fase = -1, cerrado = false;

  function dibujar() {
    if (!g) return;
    const { width: w, height: h } = canvas, e = new Int32Array(sim.exportar().buffer.slice(0));
    const f = g.createLinearGradient(0, 0, 0, h);
    f.addColorStop(0, '#8fd6f7'); f.addColorStop(1, '#e2f5fd');
    g.fillStyle = f; g.fillRect(0, 0, w, h);
    g.fillStyle = '#12384f'; g.textBaseline = 'top';
    g.font = `800 ${h * 0.06}px "M PLUS Rounded 1c", system-ui, sans-serif`;
    g.fillText('Isla Aventura · simulador de pruebas', w * 0.04, h * 0.05);
    g.font = `600 ${h * 0.036}px "M PLUS Rounded 1c", system-ui, sans-serif`;
    g.fillText(`${FASES[e[FASE]]} · ronda ${e[RONDA]}${e[FASE] === 1 ? ` · minijuego ${400 + e[MINI]}` : ''}`, w * 0.04, h * 0.14);
    for (let s = 0; s < 4; s++) {
      const y = h * (0.26 + s * 0.16), x = w * 0.04, b = entradas[s];
      g.fillStyle = COLORES[s]; g.beginPath(); g.roundRect(x, y, w * 0.92, h * 0.13, h * 0.03); g.fill();
      g.fillStyle = '#fff'; g.font = `800 ${h * 0.045}px "M PLUS Rounded 1c", system-ui, sans-serif`;
      g.fillText(`J${s + 1} ${humanos[s] ? '' : '· CPU'}`, x + w * 0.02, y + h * 0.03);
      g.font = `600 ${h * 0.034}px "M PLUS Rounded 1c", system-ui, sans-serif`;
      g.fillText(`casilla ${e[POS + s]} · puntos ${e[PTS + s]}${b ? ` · botones ${(b[0] | (b[1] << 8)).toString(16).padStart(4, '0')}` : ''}`, x + w * 0.2, y + h * 0.04);
      if (b && b[14] & 1) {   // puntero válido: un punto en la caja del jugador
        const px = ((b[4] | (b[5] << 8)) << 16 >> 16) / 16384, py = ((b[6] | (b[7] << 8)) << 16 >> 16) / 16384;
        g.fillStyle = '#fff'; g.beginPath(); g.arc(x + w * 0.9 + px * w * 0.03, y + h * 0.065 + py * h * 0.05, h * 0.012, 0, 7); g.fill();
      }
    }
  }

  return {
    simulado: true,
    sim, dibujar,   // el en línea (net/enlinea.js) corre la red sobre `sim` y pide dibujar una vez por cuadro
    entrada(asiento, muestra) { entradas[asiento] = muestra && muestra.length === TAMANO ? muestra : null; },
    cuadro() {
      if (cerrado) return false;
      const f = sim.falta();
      if (f) { alEvento({ tipo: 'cargando', pendientes: 1, archivo: f }); }
      sim.cuadro(entradas);
      const e = new Int32Array(sim.exportar().buffer.slice(0));
      if (e[FASE] !== fase) {
        fase = e[FASE];
        alEvento(fase === 2 ? { tipo: 'fin' } : { tipo: 'escena', rel: fase === 1 ? `mg${400 + e[MINI]}.rel` : 'mr001.rel' });
      }
      dibujar();
      return true;
    },
    huella: () => sim.huella().toString(16).padStart(16, '0'),
    guardar: () => sim.guardar(),
    restaurar: (s) => sim.restaurar(s),
    olvidarAntes() {},
    estado: () => sim.exportar(),
    cargarEstado: (b) => sim.importar(b),
    cerrar() { cerrado = true; },
  };
}
