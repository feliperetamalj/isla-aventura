// Isla Aventura · ranking en línea (server/isla/estadisticas.js): quién ganó más partidas en línea. Solo cuentan las partidas con resultado por
// consenso de las pantallas; las locales se ven en el perfil. Sin puntos ni niveles inventados: ganadas y partidas. Se abre como una hoja
// desde el menú de Isla (shell/menu.js): no necesita ruta propia.
import { h } from '../../shell/dom.js';
import { sheet } from '../../shell/chrome.js';
import { miiFace } from '../../shell/miiface.js';

const fila = (f) => h('li.row', { 'data-puesto': f.puesto, style: f.me ? { boxShadow: 'inset 0 0 0 3px var(--sky-400)' } : null },
  h('span', { style: { width: '2.2em', fontWeight: 800, textAlign: 'center' } }, `${f.puesto}.º`), miiFace(f.mii ?? null, { name: f.name, size: 40 }),
  h('div.grow', h('div.name', f.name), h('div.meta', `${f.partidas} ${f.partidas === 1 ? 'partida' : 'partidas'} en línea`)),
  h('b', `${f.victorias} ${f.victorias === 1 ? 'ganada' : 'ganadas'}`));

export function abrirRanking(app) {
  return sheet((close) => {
    const lista = h('ol.list', { 'data-isla-ranking': '', style: { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '8px', maxHeight: '55vh', overflow: 'auto' } });
    const nota = h('p', { style: { textAlign: 'center', color: 'var(--ink-2)', fontWeight: 600, margin: 0 } }, 'Cargando…');
    app.api.islaRanking(20).then(({ top, yo }) => {
      lista.replaceChildren(...top.map(fila));
      nota.textContent = top.length ? (yo && !top.some((f) => f.me) ? `Tu lugar: ${yo.puesto}.º con ${yo.victorias} ganadas.` : '') : 'Todavía no hay partidas en línea con resultado. ¡Sé el primero!';
      nota.hidden = !nota.textContent;
    }).catch(() => { nota.textContent = 'No se pudo cargar el ranking.'; });
    return [h('h2.panel-title', 'Ranking · Isla Aventura'), nota, lista, h('div.sheet-actions', h('button.btn', { type: 'button', onclick: () => close() }, 'Cerrar'))];
  }, { label: 'Ranking de Isla Aventura' });
}
