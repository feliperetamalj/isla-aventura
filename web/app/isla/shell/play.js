// Isla Aventura · pantalla del juego. Mientras la VM de Wii Party no corre en el navegador (H2–H4 de docs/isla/ROADMAP.md) muestra
// «En construcción», lo que viene y quién se sentó (params.asientos de preparar.js). Cuando exista el juego, esta pantalla monta la VM
// con esos mismos asientos y esto se reemplaza.
import { h } from '../../shell/dom.js';
import { topbar } from '../../shell/chrome.js';
import { sound } from '../../shell/sound.js';
import { miiFace } from '../../shell/miiface.js';
import { enlaceCodigo } from './menu.js';

const CONTROL = { celular: 'Celular', wiimote: 'Wii Remote', gamepad: 'Mando', teclado: 'Teclado y mouse', tactil: 'Pantalla táctil' };
// Lo que trae cada etapa (docs/isla/PLAN.md § 10), sin fechas
const VIENE = [
  ['El tablero y la ruleta', 'Los dados, las casillas, el volcán y los minijuegos de cada ronda, como en el juego original.'],
  ['Los minijuegos de Isla Aventura', 'Los de 4 jugadores, los de 1 contra 1 y los de 1 contra 3.'],
  ['Todos los controles', 'Celular de lado, Wii Remote, Joy-Con, mandos de PlayStation y Xbox, teclado y mouse o la pantalla táctil.'],
  ['En línea', 'Hasta cuatro jugadores, cada uno desde su casa.'],
];

const CSS = `
.ic{width:min(720px,100%);margin:0 auto;display:grid;gap:var(--s4);padding-bottom:var(--s4)}
.ic-bloque{display:grid;gap:var(--s3);padding:var(--s5)}
.ic-bloque h2{font-size:1.2rem;letter-spacing:-.01em}
.ic-viene{display:grid;gap:var(--s3);margin:0;padding:0;list-style:none}
.ic-viene h3{font-size:1rem}
.ic-viene p,.ic-nota{margin:0;font-size:.9rem;font-weight:600;line-height:1.45;color:var(--ink-2)}
.ic-asientos{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:var(--s3);margin:0;padding:0;list-style:none}
.ic-asiento{display:grid;grid-template-columns:auto 1fr;gap:2px var(--s2);align-items:center;padding:var(--s2) var(--s3);border-radius:var(--r-s);background:var(--paper-2);box-shadow:inset 0 0 0 2px var(--line-2);min-width:0}
.ic-asiento .mii-face{grid-row:span 2}
.ic-asiento b,.ic-asiento small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ic-asiento small{font-weight:700;color:var(--ink-2)}
.ic-cpu{display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:#e9f0f5;color:var(--ink-2);font-size:.7rem;font-weight:800;grid-row:span 2}
.ic-asiento[data-cpu]{box-shadow:inset 0 0 0 2px var(--line)}
.ic-volver{justify-self:center}
`;

export function renderIslaPlay(app, { asientos = [] } = {}) {
  sound.bgm('menu');
  if (!document.getElementById('isla-construccion-css')) document.head.append(h('style', { id: 'isla-construccion-css' }, CSS));
  const sentados = asientos.length ? h('ul.ic-asientos', { 'aria-label': 'Los asientos', 'data-isla-asientos': '' }, asientos.map((a, i) => h('li.ic-asiento', { 'data-asiento': i + 1, ...(a.humano ? {} : { 'data-cpu': '' }) },
    a.humano ? miiFace(a.mii ?? null, { name: a.nombre, size: 40 }) : h('span.ic-cpu', { 'aria-hidden': 'true' }, 'CPU'),
    h('b', `J${i + 1} · ${a.humano ? a.nombre : 'CPU del juego'}`), h('small', a.humano ? CONTROL[a.control] ?? 'Control' : 'Sin control')))) : null;
  const el = h('main.screen.wii-bg', { 'data-isla': 'construccion' }, topbar(app, { title: 'Isla Aventura' }),
    h('div.ic',
      h('section.panel.ic-bloque', h('h2', 'En construcción'),
        h('p.ic-nota', 'Isla Aventura todavía no se puede jugar. Estamos armando el juego completo, con sus reglas, sus minijuegos y su música, tal como es en la Wii.'),
        sentados),
      h('section.panel.ic-bloque', h('h2', 'Lo que viene'),
        h('ul.ic-viene', VIENE.map(([t, d]) => h('li', h('h3', t), h('p', d))))),
      h('button.btn.btn--light.ic-volver', { type: 'button', 'data-isla-volver': '', onclick: () => app.back() }, '← Volver a los asientos'),
      enlaceCodigo()));
  return { el, focus: () => el.querySelector('[data-isla-volver]')?.focus({ preventScroll: true }) };
}
