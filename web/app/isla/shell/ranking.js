// Isla Aventura · ranking en línea (server/isla/estadisticas.js): quién ganó más partidas en línea. Solo cuentan las partidas con resultado por
// consenso de las pantallas; las locales se ven en el perfil. Sin puntos ni niveles inventados: ganadas y partidas. Tres tablas: Isla Aventura,
// todos los minijuegos sueltos y cada minijuego. Se abre como una hoja desde el menú de Isla (shell/menu.js): no necesita ruta propia.
import { h } from '../../shell/dom.js';
import { sheet } from '../../shell/chrome.js';
import { miiFace } from '../../shell/miiface.js';
import { minijuegos, selectorMinijuego } from './selector-minijuego.js';

const fila = (f) => h('li.row', { 'data-puesto': f.puesto, style: f.me ? { boxShadow: 'inset 0 0 0 3px var(--sky-400)' } : null },
  h('span', { style: { width: '2.2em', fontWeight: 800, textAlign: 'center' } }, `${f.puesto}.º`), miiFace(f.mii ?? null, { name: f.name, size: 40 }),
  h('div.grow', h('div.name', f.name), h('div.meta', `${f.partidas} ${f.partidas === 1 ? 'partida' : 'partidas'} en línea`)),
  h('b', `${f.victorias} ${f.victorias === 1 ? 'ganada' : 'ganadas'}`));

// que = '' Isla Aventura, 'todos' los minijuegos juntos, o el número de uno
export function abrirRanking(app, que = '') {
  return sheet((close) => {
    const lista = h('ol.list', { 'data-isla-ranking': '', style: { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '8px', maxHeight: '55vh', overflow: 'auto' } });
    const nota = h('p', { style: { textAlign: 'center', color: 'var(--ink-2)', fontWeight: 600, margin: 0 } }, 'Cargando…');
    let solicitud = 0;
    function cargar(cual) {
      const esta = ++solicitud;
      lista.replaceChildren();
      nota.hidden = false;
      nota.textContent = 'Cargando…';
      app.api.islaRanking(20, cual).then(({ top, yo }) => {
        if (esta !== solicitud) return;
        lista.replaceChildren(...top.map(fila));
        nota.textContent = top.length ? (yo && !top.some((f) => f.me) ? `Tu lugar: ${yo.puesto}.º con ${yo.victorias} ganadas.` : '') : 'Todavía no hay partidas en línea con resultado. ¡Sé el primero!';
        nota.hidden = !nota.textContent;
      }).catch(() => { if (esta === solicitud) nota.textContent = 'No se pudo cargar el ranking.'; });
    }
    // sin la tabla de nombres quedan las dos generales
    const cuales = h('div');
    const elegir = (nombres) => {
      const s = selectorMinijuego({ lista: nombres, antes: [['', 'Isla Aventura'], ['todos', 'Todos los minijuegos']], etiqueta: 'Ranking de', alElegir: (v) => { que = v; cargar(v); }, attrs: { 'data-isla-ranking-de': '' } });
      s.value = String(que);
      cuales.replaceChildren(s);
    };
    elegir([]);
    minijuegos().then(elegir).catch(() => {});
    cargar(que);
    return [h('h2.panel-title', 'Ranking en línea'), cuales, nota, lista, h('div.sheet-actions', h('button.btn', { type: 'button', onclick: () => close() }, 'Cerrar'))];
  }, { label: 'Ranking de Isla Aventura' });
}
