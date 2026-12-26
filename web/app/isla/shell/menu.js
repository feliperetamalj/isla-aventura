// Menú de Isla Aventura (Wii Party, docs/isla/PLAN.md § 6): UI del sitio sin contenido del disco, mismo patrón que Básquetbol
// (tile.mode-card). Rutas (main.js): isla (este menú), islaPrep (preparación de 1–4), islaPlay (el juego), islaOnline (la sala en línea,
// net/sala.js) y el ranking de las partidas en línea.
import { h, stagger } from '../../shell/dom.js';
import { I } from '../../shell/icons.js';
import { topbar } from '../../shell/chrome.js';
import { sound } from '../../shell/sound.js';
import { abrirRanking } from './ranking.js';

// El código de Isla Aventura es libre (GPL-3.0): se copia solo desde este sitio a ese repositorio
export const CODIGO_FUENTE = 'https://github.com/feliperetamalj/isla-aventura';
export const enlaceCodigo = () => h('p.mode-desc', { style: { fontSize: '.85rem', margin: 'var(--s4) auto 0' } },
  h('a', { href: CODIGO_FUENTE, target: '_blank', rel: 'noopener', 'data-isla-codigo': '' }, 'Código fuente'), ' · GPL-3.0');

export function renderIslaMenu(app) {
  sound.bgm('menu');
  const mode = (id, { icon, color, title, desc, badge, onClick }) =>
    h('button.tile.mode-card', { type: 'button', onclick: onClick, 'data-mode': id },
      h('span.mode-ico.' + color, { svg: icon }),
      h('span', h('h3', title), h('p', desc), badge ? h('span.badge', badge) : null));
  const el = h('main.screen.wii-bg',
    topbar(app, { title: 'Isla Aventura' }),
    h('p.mode-desc', { 'data-isla': 'menu' }, 'Isla Aventura de Wii Party (en pruebas). Una carrera de dados hasta la cima de la isla, con un minijuego en cada ronda. Puede fallar.'),
    stagger(h('div.modes',
      mode('local', { icon: I.users, color: 'ico-sky', title: 'Isla Aventura', desc: 'De 1 a 4 en la misma pantalla. Cada uno con su control; los asientos libres los juega la CPU del juego.', onClick: () => app.go('islaPrep') }),
      // En línea (docs/isla/EN-LINEA.md): en pruebas, se dice qué puede fallar
      mode('online', { icon: I.globe, color: 'ico-leaf', title: 'En línea', badge: 'En pruebas', desc: 'Una partida de hasta cuatro, cada uno desde su casa. Con mala conexión puede ir a saltos.', onClick: () => app.go('islaOnline') }),
      mode('ranking', { icon: I.trophy, color: 'ico-sun', title: 'Ranking', desc: 'Quién ganó más partidas en línea.', onClick: () => abrirRanking(app) }))),
    enlaceCodigo());
  // modo Minijuegos (docs/isla/MINIJUEGOS-PLAN.md): oculto tras ?minijuegos=1, y solo si el motor del sitio ya tiene la entrada directa
  if (new URLSearchParams(location.search).get('minijuegos') === '1') import('./motor.js').then((m) => m.hayEntradaDirecta()).then((hay) => {
    if (hay) el.querySelector('[data-mode="ranking"]').before(mode('minijuegos', { icon: I.play, color: 'ico-sun', title: 'Minijuegos', badge: 'En pruebas', desc: 'Elige un minijuego y juégalo directo, sin tablero.', onClick: () => app.go('islaMinijuegos') }));
  });
  return { el, focus: () => el.querySelector('[data-mode="local"]')?.focus({ preventScroll: true }) };
}
