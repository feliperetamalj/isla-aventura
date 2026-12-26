// Isla Aventura · elegir un minijuego por su nombre, agrupados por tipo: lo usan la sala en línea (net/sala.js) y el ranking (ranking.js).
// Los nombres salen de la tabla de controles (input/tabla.js), que baja con la sesión: aquí no va ninguno escrito.
import { h } from '../../shell/dom.js';
import { cargarTabla, LISTOS } from '../input/tabla.js';

export const TIPOS = Object.freeze({ 4: 'Todos contra todos', '1c3': '1 contra 3', '1c1': '1 contra 1' });

/** [{ n, nombre, tipo }] → [{ tipo, titulo, minijuegos }] en el orden de TIPOS y por nombre; los tipos sin minijuegos no salen */
export const porTipo = (lista) => ['4', '1c3', '1c1'].map((tipo) => ({ tipo, titulo: TIPOS[tipo],
  minijuegos: lista.filter((m) => m.tipo === tipo).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) })).filter((g) => g.minijuegos.length);

let pedida = null;
/** Los minijuegos que hay; si no se pudo bajar, la próxima vez se vuelve a pedir */
export const minijuegos = () => (pedida ??= cargarTabla().then((t) => t.lista).catch((e) => { pedida = null; throw e; }));

/** Lista desplegable: `antes` = opciones propias [[valor, texto], …] que van primero. alElegir(valor en texto) */
export function selectorMinijuego({ lista, antes = [], etiqueta = 'Minijuego', alElegir, attrs = {} }) {
  const el = h('select.input', { 'aria-label': etiqueta, onchange: () => alElegir(el.value), ...attrs },
    antes.map(([value, texto]) => h('option', { value }, texto)),
    porTipo(lista).map((g) => h('optgroup', { label: g.titulo, 'data-tipo': g.tipo }, g.minijuegos.map((m) => h('option', { value: m.n, disabled: !LISTOS.has(m.n) }, LISTOS.has(m.n) ? m.nombre : `${m.nombre} · Pronto`)))));
  return el;
}
