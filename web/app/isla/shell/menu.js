// Menú de Isla Aventura (Wii Party, docs/isla/PLAN.md § 6): UI del sitio sin contenido del disco, mismo patrón que Básquetbol
// (tile.mode-card, insignia «Pronto» en lo que aún no existe). Rutas (main.js): isla (este menú), islaPrep (preparación de 1–4),
// islaPlay (el juego; por ahora «En construcción»). «En línea» llega en H5.
import { h, stagger } from '../../shell/dom.js';
import { I } from '../../shell/icons.js';
import { topbar, toast } from '../../shell/chrome.js';
import { sound } from '../../shell/sound.js';
import { abrirRanking } from './ranking.js';

const pronto = () => toast('Todavía no está listo. Pronto.');
// El código de Isla Aventura es libre (GPL-3.0): se copia solo desde este sitio a ese repositorio
export const CODIGO_FUENTE = 'https://github.com/feliperetamalj/isla-aventura';
export const enlaceCodigo = () => h('p.mode-desc', { style: { fontSize: '.85rem', margin: 'var(--s4) auto 0' } },
  h('a', { href: CODIGO_FUENTE, target: '_blank', rel: 'noopener', 'data-isla-codigo': '' }, 'Código fuente'), ' · GPL-3.0');

export function renderIslaMenu(app) {
  sound.bgm('menu');
  const enLinea = (new URLSearchParams(location.search).get('isla') ?? '').split(',').includes('enlinea');   // ?isla=enlinea o ?isla=simulador,enlinea
  const mode = (id, { icon, color, title, desc, badge, onClick, disabled = false }) =>
    h('button.tile.mode-card', { type: 'button', onclick: disabled ? pronto : onClick, 'aria-disabled': disabled ? 'true' : null, 'data-mode': id },
      h('span.mode-ico.' + color, { svg: icon }),
      h('span', h('h3', title), h('p', desc), badge ? h('span.badge' + (disabled ? '.badge--muted' : ''), badge) : null));
  const el = h('main.screen.wii-bg',
    topbar(app, { title: 'Isla Aventura' }),
    h('p.mode-desc', { 'data-isla': 'menu' }, 'Wii Party en pruebas: al jugar arranca el juego completo, con su título y su menú principal. Isla Aventura es una carrera de dados hasta la cima de la isla, con un minijuego en cada ronda. El en línea y la revisión minijuego por minijuego van primero con Isla Aventura; puede fallar.'),
    stagger(h('div.modes',
      mode('local', { icon: I.users, color: 'ico-sky', title: 'Local', desc: 'Entras al juego completo de Wii Party. De 1 a 4 en la misma pantalla, cada uno con su control; los asientos libres los juega la CPU del juego.', onClick: () => app.go('islaPrep') }),
      // En línea: detrás de ?isla=enlinea hasta que el juego real lo juegue (docs/isla/EN-LINEA.md)
      mode('online', { icon: I.globe, color: 'ico-leaf', title: 'En línea', desc: 'Una partida de hasta cuatro, cada uno desde su casa.', ...(enLinea ? { onClick: () => app.go('islaOnline') } : { badge: 'Pronto', disabled: true }) }),
      // Ranking de las partidas en línea: junto con el en línea (sin partidas en línea no hay nada que ordenar)
      ...(enLinea ? [mode('ranking', { icon: I.trophy, color: 'ico-sun', title: 'Ranking', desc: 'Quién ganó más partidas en línea.', onClick: () => abrirRanking(app) })] : []))),
    enlaceCodigo());
  return { el, focus: () => el.querySelector('[data-mode="local"]')?.focus({ preventScroll: true }) };
}
