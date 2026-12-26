// Isla Aventura (GPL-3.0) · una persona simulada, con semilla, para probar sin navegador: solo usa lo que la PANTALLA TÁCTIL ofrece en ese momento
// (controlesDe: el control más pobre) por la capa de entrada del sitio. crearRobot(entrada, asiento 0–3, semilla, cuadro) → (cuadro, escena) => mueve.
import { controlesDe } from '../../../../web/app/isla/input/tactil.js';

function azar(s) { return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const BOTON = { A: 'A', B: 'B', 1: 'ONE', 2: 'TWO' }, CRUZ = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
// el icono «Apunta a tu Mii y oprime A» sale al centro o en la esquina del asiento
const SITIOS = [[0, -0.11], [-0.52, -0.35], [0.52, -0.35], [-0.52, 0.35], [0.52, 0.35]];
// instrucciones: el menú lo maneja UNA persona (en 1 contra 3, quien juega solo) y solo sale con A sobre «Comenzar», abajo a la derecha
// (fuera de «Comenzar» no baja tanto: a la izquierda está «Practicar», que se repite hasta que alguien oprime +)
const COMENZAR = [0.44, 0.72];
export function crearRobot(entrada, n, semilla, cuadro) {
  const as = entrada.asiento(n + 1), r = azar(semilla * 7919 + n * 104729 + cuadro), entre = (a, b) => a + Math.floor(r() * (b - a));
  const prox = {}, puestas = new Map();   // tecla sostenida → cuadro en que se suelta
  let meta = [0, 0], p = [0, 0];
  const cada = (k, f, a, b) => { if (prox[k] === undefined) prox[k] = f + entre(1, b); if (f < prox[k]) return false; prox[k] = f + entre(a, b); return true; };
  const sostener = (code, f, dura) => { if (!puestas.has(code)) { as.tecla(code, true); puestas.set(code, f + dura); } };
  return (f, escena) => {
    for (const [c, hasta] of puestas) if (f >= hasta || escena === 'resultados') { as.tecla(c, false); puestas.delete(c); }
    if (escena === 'resultados') return;   // ahí elige quien llama; aquí solo se suelta lo que quedó apretado del minijuego
    const min = as.minijuego, jugando = min && !min.menu;
    if (cada('meta', f, 30, 120)) meta = escena === 'inst' && r() < 0.5 ? COMENZAR : r() < 0.5 ? SITIOS[entre(0, 5)] : [r() * 1.6 - 0.8, (r() * 1.4 - 0.7) * (escena === 'inst' ? 0.6 : 1)];
    p = [p[0] + (meta[0] - p[0]) * 0.12, p[1] + (meta[1] - p[1]) * 0.12];
    const c = controlesDe(min);
    if (c.apuntar) as.puntero(p[0], p[1]); else as.puntero(null);
    if (!jugando) {   // tablero, instrucciones y resultados: A
      if (cada('A', f, escena === 'inst' ? 60 : 30, escena === 'inst' ? 180 : 100)) as.toque('A');
      return;
    }
    for (const b of c.botones) if (cada(b, f, 8, 45)) as.toque(BOTON[b]);
    // en el laberinto (mg415) va derecho por tramos largos, una flecha a la vez: a tirones cortos no sale nadie y el juego espera a que alguien salga
    const tramo = min.mg === 415;
    if (c.palanca === 'cruz' && !(tramo && CRUZ.some((k) => puestas.has(k))) && cada('cruz', f, 10, 50)) sostener(CRUZ[entre(0, 4)], f, tramo ? entre(30, 200) : entre(4, 40));
    if (c.agitar && cada('Space', f, 20, 80)) sostener('Space', f, entre(10, 60));
    if (c.palanca === 'inclinar' && cada('inc', f, 20, 70)) sostener(['KeyA', 'KeyD', 'KeyW', 'KeyS'][entre(0, 4)], f, entre(10, 60));
    if (c.palanca === 'girar' && cada('gir', f, 20, 70)) sostener(['KeyQ', 'KeyE'][entre(0, 2)], f, entre(10, 60));
  };
}
