// Menú de Isla Aventura (Wii Party, docs/isla/PLAN.md § 6): UI del sitio sin contenido del disco, mismo patrón que Básquetbol
// (tile.mode-card, insignia «Pronto» en lo que aún no existe). Rutas (main.js): isla (este menú), islaPrep (preparación de 1–4),
// islaPlay (el juego; por ahora «En construcción»). «En línea» llega en H5.
import { h, stagger } from '../../shell/dom.js';
import { I } from '../../shell/icons.js';
import { topbar, toast } from '../../shell/chrome.js';
import { sound } from '../../shell/sound.js';

const pronto = () => toast('Todavía no está listo. Pronto.');

export function renderIslaMenu(app) {
  sound.bgm('menu');
  const mode = (id, { icon, color, title, desc, badge, onClick, disabled = false }) =>
    h('button.tile.mode-card', { type: 'button', onclick: disabled ? pronto : onClick, 'aria-disabled': disabled ? 'true' : null, 'data-mode': id },
      h('span.mode-ico.' + color, { svg: icon }),
      h('span', h('h3', title), h('p', desc), badge ? h('span.badge' + (disabled ? '.badge--muted' : ''), badge) : null));
  const el = h('main.screen.wii-bg',
    topbar(app, { title: 'Isla Aventura' }),
    h('p.mode-desc', { 'data-isla': 'menu' }, 'Isla Aventura de Wii Party (en pruebas). Una carrera de dados hasta la cima de la isla, con un minijuego en cada ronda. Todavía se está construyendo.'),
    stagger(h('div.modes',
      mode('local', { icon: I.users, color: 'ico-sky', title: 'Isla Aventura', desc: 'De 1 a 4 en la misma pantalla. Cada uno con su control; los asientos libres los juega la CPU del juego.', onClick: () => app.go('islaPrep') }),
      mode('online', { icon: I.globe, color: 'ico-leaf', title: 'En línea', desc: 'Una partida de hasta cuatro, cada uno desde su casa.', badge: 'Pronto', disabled: true }))));
  return { el, focus: () => el.querySelector('[data-mode="local"]')?.focus({ preventScroll: true }) };
}
