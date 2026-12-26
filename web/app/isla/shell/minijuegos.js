// Isla Aventura · modo MINIJUEGOS (Felipe 25-12 19:39; docs/isla/MINIJUEGOS-PLAN.md): como el Juego libre del original, con el UI del sitio. Se elige el tipo
// (todos contra todos, 1 contra 3, 1 contra 1; el 2 contra 2 no está en Isla) y el minijuego, y se pasa a la preparación de siempre (islaPrep) con { mg, tipo },
// que entra directo a ese minijuego. Molde: atletismo/shell/elegir.js. Nombres y tipos: /assets/isla/input/minijuegos.json (derivado del disco, no vive en git).
import { h, stagger } from '../../shell/dom.js';
import { I } from '../../shell/icons.js';
import { topbar, toast } from '../../shell/chrome.js';
import { sound } from '../../shell/sound.js';
import { LISTOS } from '../input/tabla.js';

export const TIPOS = Object.freeze([
  { tipo: '4', titulo: 'Todos contra todos', desc: 'Los cuatro juegan a la vez.' },
  { tipo: '1c3', titulo: '1 contra 3', desc: 'Uno solo contra un equipo de tres.' },
  { tipo: '1c1', titulo: '1 contra 1', desc: 'Un duelo de dos; los otros miran.' },
]);
const POSE = { vertical: 'De pie', lado: 'De lado', apuntar: 'Apuntando' };

/** De la tabla del disco a la lista por tipo: { '4': [{ mg, nombre, pose }], … }, en orden de número. Las entradas sin nombre o de otro tipo no salen. */
export function listaPorTipo(datos) {
  const out = Object.fromEntries(TIPOS.map((t) => [t.tipo, []]));
  for (const [mg, m] of Object.entries(datos ?? {})) {
    if (!m?.nombre || !out[m.tipo]) continue;
    out[m.tipo].push({ mg: Number(mg), nombre: m.nombre, pose: m.roles?.[0]?.pose ?? null });
  }
  for (const l of Object.values(out)) l.sort((a, b) => a.mg - b.mg);
  return out;
}

const CLAVE = 'wsr.isla.mg';
const ultimo = () => Number(sessionStorage.getItem(CLAVE)) || null;

export function renderIslaMinijuegos(app) {
  sound.bgm('menu');
  const cuerpo = h('div', { 'data-isla-minijuegos': 'cargando' }, h('p.mode-desc', 'Cargando la lista…'));
  const tarjeta = (t, m) => h('button.tile.mode-card', { type: 'button', 'data-mg': String(m.mg), 'aria-disabled': LISTOS.has(m.mg) ? null : 'true', onclick: () => {
    if (!LISTOS.has(m.mg)) return toast('Todavía no está listo. Pronto.');
    sound.play('decide'); sessionStorage.setItem(CLAVE, String(m.mg)); app.go('islaPrep', { mg: m.mg, tipo: t.tipo });
  } },
    h('span.mode-ico.ico-sun', { svg: I.play }),
    h('span', h('h3', m.nombre), m.pose ? h('p', POSE[m.pose] ?? '') : null, LISTOS.has(m.mg) ? null : h('span.badge.badge--muted', 'Pronto')));
  fetch('/assets/isla/input/minijuegos.json', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((datos) => {
      const lista = listaPorTipo(datos);
      cuerpo.replaceChildren(...TIPOS.filter((t) => lista[t.tipo].length).map((t) => h('section', { 'aria-label': t.titulo, 'data-tipo': t.tipo },
        h('h2.menu-sub', t.titulo), h('p.mode-desc', t.desc), stagger(h('div.modes', lista[t.tipo].map((m) => tarjeta(t, m)))))));
      cuerpo.dataset.islaMinijuegos = 'lista';
      (cuerpo.querySelector(`[data-mg="${ultimo()}"]`) ?? cuerpo.querySelector('[data-mg]'))?.focus({ preventScroll: true });
    })
    .catch(() => { cuerpo.dataset.islaMinijuegos = 'error'; cuerpo.replaceChildren(h('p.mode-desc', 'No pude bajar la lista de minijuegos. Revisa tu conexión y vuelve a entrar.')); toast('No pude bajar la lista de minijuegos'); });
  const el = h('main.screen.wii-bg', { 'data-isla': 'minijuegos' }, topbar(app, { title: 'Isla Aventura · Minijuegos', iconSvg: I.play }),
    h('p.mode-desc', 'Elige un minijuego y juégalo directo, sin tablero. De 1 a 4 en esta pantalla; los asientos libres los juega la CPU.'), cuerpo);
  return { el, focus: () => cuerpo.querySelector('[data-mg]')?.focus({ preventScroll: true }) };
}
