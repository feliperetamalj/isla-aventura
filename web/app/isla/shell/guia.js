// Isla Aventura · guía de controles sobre la pantalla de instrucciones de un minijuego: qué pide y con qué se hace en el control de cada persona.
// Sale de la misma tabla que la entrada (input/tabla.js + input/mando.js + TECLAS): aquí no hay nada escrito por minijuego (la pista va en la tabla). Íconos y textos propios.
//   const g = montarGuia({ host, entrada, jugadores: [{ n: 1, control: 'gamepad', familia: () => 'playstation' }] }); g.destroy()
import { B, nombreBoton } from '../../shell/mando.js';
import { stickAgita, sticksIguales, giraAparte } from '../../shell/mando/isla.js';
import { TECLAS, agitaCon } from '../input/entrada.js';
import { mapeoMando } from '../input/mando.js';

const BOTONES = ['A', 'B', '1', '2'];
const QUE = Object.freeze({ agitar: '¡Agita!', apuntar: 'Apuntar', cruz: 'Cruceta', A: 'A', B: 'B', 1: '1', 2: '2', inclinar: 'Inclinar', girar: 'Girar' });
export const NOMBRE_CONTROL = Object.freeze({ tactil: 'Pantalla', gamepad: 'Mando', teclado: 'Teclado', celular: 'Celular', wiimote: 'Wii Remote' });
const POSE = Object.freeze({ vertical: 'En vertical', lado: 'De lado', apuntar: 'Apuntando a la pantalla' });

// Familia de íconos según el mando que dio el navegador (Nintendo: letras por posición, la de abajo es B)
export const iconos = (id = '', familia) => (/057e|nintendo|switch|pro controller|classic/i.test(id) ? 'nintendo' : familia === 'playstation' || familia === 'xbox' ? familia : 'generico');
const CARAS = { playstation: ['✕', '○', '□', '△'], xbox: ['A', 'B', 'X', 'Y'], nintendo: ['B', 'A', 'Y', 'X'], generico: ['abajo', 'derecha', 'izquierda', 'arriba'] };
const ATRAS_NINTENDO = { [B.L1]: 'L', [B.R1]: 'R', [B.L2]: 'ZL', [B.R2]: 'ZR' };
// ficha de un botón del mando: { t: texto, cara: familia, pos: 0 abajo | 1 derecha | 2 izquierda | 3 arriba }
export const fichaMando = (familia, i) => (i < 4 ? { t: CARAS[familia][i], cara: familia, pos: i }
  : { t: (familia === 'nintendo' && ATRAS_NINTENDO[i]) || nombreBoton(familia === 'playstation' ? 'playstation' : 'xbox', i), tecla: true });

const tecla = (tipo, valor) => Object.keys(TECLAS).find((c) => TECLAS[c][0] === tipo && (valor == null || TECLAS[c][1] === valor));
const NOMBRE_TECLA = { Enter: 'Enter', ShiftLeft: 'Shift', KeyZ: 'Z', KeyX: 'X', KeyA: 'A', KeyD: 'D', KeyW: 'W', KeyS: 'S', KeyQ: 'Q', KeyE: 'E', Space: 'Espacio' };
const t = (texto) => ({ t: texto });
const k = (tipo, valor) => ({ t: NOMBRE_TECLA[tecla(tipo, valor)], tecla: true });

function como(que, min, control, familia) {
  const esBoton = BOTONES.includes(que);
  if (control === 'teclado') {
    if (que === 'agitar') return [k('agitar'), ...(min.botones.includes('A') ? [] : [k('boton', 'A')])];
    if (que === 'apuntar') return [t('Mouse')];
    if (que === 'cruz') return [t('Flechas')];
    if (que === 'inclinar') return ['izq', 'der', 'adelante', 'atras'].map((d) => k('inclinar', d));
    if (que === 'girar') return [k('girar', -1), k('girar', 1)];
    return [k('boton', { 1: 'ONE', 2: 'TWO' }[que] ?? que), ...(que === 'A' && min.pose === 'apuntar' ? [t('Clic')] : [])];
  }
  if (control === 'gamepad') {
    const stick = sticksIguales(min) ? 'Cualquier stick' : 'Stick derecho';
    if (esBoton) return mapeoMando(min)[que].map((i) => fichaMando(familia, i));
    if (que === 'agitar') return [...(agitaCon(min, 'A') ? [fichaMando(familia, B.SUR)] : []), ...mapeoMando(min).agitar.map((i) => fichaMando(familia, i)), ...(stickAgita(min) ? [t(stick)] : [])];
    if (que === 'cruz') return [t('Cruceta'), t('Stick izquierdo')];
    return [t(que === 'girar' && giraAparte(min) ? 'Stick izquierdo' : stick)];
  }
  if (control === 'tactil') {
    if (esBoton) return [{ t: que, redondo: true }];
    return [t({ agitar: 'Botón ¡Agita!', apuntar: 'Arrastra el dedo', cruz: 'Palanca', inclinar: 'Palanca', girar: 'Palanca' }[que])];
  }
  // celular como Wii Remote y Wii Remote real: el mismo gesto de la consola
  const cual = control === 'celular' ? 'el celular' : 'el Wii Remote';
  if (esBoton) return [{ t: que, redondo: true }];
  return [t({ agitar: `Agita ${cual}`, apuntar: `Apunta con ${cual}`, cruz: 'Cruceta', inclinar: `Inclina ${cual}`, girar: `Gira ${cual}` }[que])];
}

// Filas de la guía para un minijuego ({ pose, botones, mov } de tabla.js) y un control
export function filasDe(min, control, familia = 'generico') {
  const pide = [...(min.mov.includes('agitar') ? ['agitar'] : []), ...(min.pose === 'apuntar' ? ['apuntar'] : []), ...(min.botones.includes('cruz') ? ['cruz'] : []),
    ...BOTONES.filter((b) => min.botones.includes(b)), ...['inclinar', 'girar'].filter((m) => min.mov.includes(m))];
  return pide.map((que) => ({ que: QUE[que], como: como(que, min, control, familia) }));
}
// Pista de cómo se sostiene: solo importa con un Wii Remote o el celular en la mano
export const poseDe = (min, control) => (control === 'celular' || control === 'wiimote' ? POSE[min.pose] : null);
// La pista de la tabla habla de nuestros controles; con un Wii Remote o el celular en la mano el gesto es el de la consola
export const pistaDe = (min, control) => (control === 'celular' || control === 'wiimote' ? null : min.pista ?? null);

const CSS = `
.isla-guia{position:absolute;left:56px;right:56px;top:max(8px,env(safe-area-inset-top));z-index:7;display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start;justify-content:center;
  pointer-events:none;font:700 clamp(.68rem,1.7vmin,.95rem)/1.25 system-ui,sans-serif;color:#12384f}
.isla-guia[hidden]{display:none}
/* apaisado: la pantalla de instrucciones ocupa el centro; las tarjetas van a los márgenes, bajo el título */
@media (orientation:landscape){.isla-guia{left:8px;right:8px;top:22%;display:grid;grid-template-columns:auto auto;justify-content:space-between;justify-items:start;align-content:start}
  .isla-guia section:nth-of-type(even){justify-self:end}.isla-guia button{grid-column:1}}
.isla-guia section{flex:0 0 auto;max-width:100%;padding:6px 10px 8px;border-radius:14px;background:rgba(255,255,255,.93);box-shadow:0 6px 18px rgba(0,0,0,.28);border-top:4px solid var(--jugador)}
.isla-guia h2{margin:0 0 4px;font-size:1em;font-weight:800;white-space:nowrap}
.isla-guia h2 small{display:block;font-size:.85em;font-weight:700;color:#4d6b7f}
.isla-guia p{margin:5px 0 0;max-width:13em}
.isla-guia dl{display:grid;grid-template-columns:auto auto;gap:3px 10px;margin:0;align-items:center}
.isla-guia dt{color:#4d6b7f;white-space:nowrap}
.isla-guia dd{margin:0;display:flex;flex-wrap:wrap;gap:3px;align-items:center}
.isla-guia kbd{display:inline-grid;place-items:center;min-width:1.7em;height:1.7em;padding:0 .45em;border-radius:.45em;background:#eef4f8;box-shadow:inset 0 -2px 0 #b9cbd8,0 0 0 1px #b9cbd8;font:inherit;white-space:nowrap}
.isla-guia dd span{white-space:nowrap}.isla-guia dd span+span::before{content:'o '}
.isla-guia kbd[data-redondo],.isla-guia kbd[data-cara]{border-radius:999px;padding:0}
.isla-guia kbd[data-cara]{width:1.7em;background:#27343d;color:#fff;box-shadow:none}
.isla-guia kbd[data-cara=xbox][data-pos="0"]{color:#7ee07e}.isla-guia kbd[data-cara=xbox][data-pos="1"]{color:#ff8a80}
.isla-guia kbd[data-cara=xbox][data-pos="2"]{color:#82c4ff}.isla-guia kbd[data-cara=xbox][data-pos="3"]{color:#ffd95c}
.isla-guia kbd[data-cara=playstation][data-pos="0"]{color:#9ec5ff}.isla-guia kbd[data-cara=playstation][data-pos="1"]{color:#ff9a9a}
.isla-guia kbd[data-cara=playstation][data-pos="2"]{color:#f0b0e0}.isla-guia kbd[data-cara=playstation][data-pos="3"]{color:#8fe3c0}
.isla-guia kbd[data-cara=generico]{position:relative;font-size:0;background:#eef4f8;box-shadow:0 0 0 1px #b9cbd8;width:22px;height:22px;min-width:22px}
.isla-guia kbd[data-cara=generico]::before{content:'';position:absolute;left:8px;top:8px;width:6px;height:6px;border-radius:50%;background:#b9cbd8;box-shadow:0 -7px #b9cbd8,0 7px #b9cbd8,-7px 0 #b9cbd8,7px 0 #b9cbd8}
.isla-guia kbd[data-cara=generico]::after{content:'';position:absolute;left:8px;top:8px;width:6px;height:6px;border-radius:50%;background:#12384f;translate:0 7px}
.isla-guia kbd[data-cara=generico][data-pos="1"]::after{translate:7px 0}.isla-guia kbd[data-cara=generico][data-pos="2"]::after{translate:-7px 0}.isla-guia kbd[data-cara=generico][data-pos="3"]::after{translate:0 -7px}
.isla-guia button{pointer-events:auto;min-width:36px;min-height:36px;border:0;border-radius:999px;background:rgba(255,255,255,.93);color:#12384f;font:inherit;font-weight:800;box-shadow:0 4px 12px rgba(0,0,0,.25);cursor:pointer}
.isla-guia[data-cerrada] section{display:none}
.isla-guia[data-cerrada] button{padding:0 14px}`;
const COLOR = ['#1e90ff', '#ff5a4d', '#2eb85c', '#f5b800'];   // J1…J4

// jugadores: [{ n (asiento 1–4), control, mandoId?() y familia?() si es un mando }]
export function montarGuia({ host, entrada, jugadores, doc = globalThis.document }) {
  if (!doc.getElementById('isla-guia-css')) { const st = doc.createElement('style'); st.id = 'isla-guia-css'; st.textContent = CSS; doc.head.append(st); }
  const el = (tag, texto) => { const n = doc.createElement(tag); if (texto != null) n.textContent = texto; return n; };
  const raiz = el('div'); raiz.className = 'isla-guia'; raiz.hidden = true; raiz.setAttribute('aria-label', 'Controles de este minijuego');
  const cerrar = el('button', '×'); cerrar.type = 'button';
  let cerrada = false, antes = '';
  const rotular = () => { cerrar.textContent = cerrada ? 'Controles' : '×'; cerrar.setAttribute('aria-label', cerrada ? 'Ver los controles' : 'Ocultar los controles'); raiz.toggleAttribute('data-cerrada', cerrada); };
  // el toque no debe llegar al juego (puntero del dedo o del mouse)
  cerrar.addEventListener('pointerdown', (e) => e.stopPropagation());
  cerrar.addEventListener('click', () => { cerrada = !cerrada; rotular(); });
  rotular();
  host.append(raiz);
  const ficha = (f) => {
    const n = el(f.tecla || f.cara || f.redondo ? 'kbd' : 'span', f.t);   // caja solo para botones y teclas
    if (f.cara) { n.dataset.cara = f.cara; n.dataset.pos = f.pos; n.setAttribute('aria-label', `Botón ${f.t}`); }
    if (f.redondo) n.dataset.redondo = '';
    return n;
  };
  const pintar = () => {
    const tarjetas = jugadores.flatMap((j) => {
      const min = entrada.asiento(j.n).minijuego;
      if (!min?.menu) return [];
      const familia = j.control === 'gamepad' ? iconos(j.mandoId?.() ?? '', j.familia?.()) : null;
      return [{ n: j.n, mg: min.mg, control: NOMBRE_CONTROL[j.control], pose: poseDe(min, j.control), filas: filasDe(min, j.control, familia ?? undefined), pista: pistaDe(min, j.control) }];
    });
    const clave = JSON.stringify(tarjetas);
    if (clave === antes) return;
    antes = clave;
    raiz.hidden = !tarjetas.length;
    raiz.replaceChildren(...tarjetas.map((c) => {
      const s = el('section'); s.style.setProperty('--jugador', COLOR[c.n - 1]); s.dataset.jugador = c.n;
      const h2 = el('h2', `${jugadores.length > 1 ? `J${c.n} · ` : ''}${c.control}`);
      if (c.pose) h2.append(el('small', c.pose));
      const dl = el('dl');
      for (const f of c.filas) { const dd = el('dd'); dd.append(...f.como.map(ficha)); dl.append(el('dt', f.que), dd); }
      s.append(h2, dl);
      if (c.pista) s.append(el('p', c.pista));
      return s;
    }), cerrar);
  };
  const off = entrada.alCambiar(pintar);
  pintar();
  return { raiz, pintar, destroy() { off(); raiz.remove(); } };
}
