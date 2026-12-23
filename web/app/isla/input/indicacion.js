// Isla Aventura · indicación corta de los controles del sitio al empezar cada minijuego (teclado y mando: los que no se ven en pantalla).
// El juego ya explica sus controles con el Wii Remote en las instrucciones; esto solo dice qué tecla o botón hace eso aquí.
//   const ind = montarIndicacion({ host, entrada, jugadores: [{ n: 1, control: 'teclado' }, { n: 3, control: 'gamepad', boton: (i) => 'RB' }] })
//   ind.destroy()
import { B } from '../../shell/mando.js';
import { stickAgita } from '../../shell/mando/isla.js';
import { mapeoMando } from './mando.js';

export const SEGUNDOS = 6;
const NOMBRE_TECLA = Object.freeze({ A: 'Enter', B: 'Shift', 1: 'Z', 2: 'X' });

// Partes del texto para un minijuego ({ pose, botones, mov } de tabla.js) y un control; [] en el tablero o con un control que se ve solo
export function partesDe(min, control, boton = (i) => `Botón ${i}`) {
  if (!min) return [];
  const p = [];
  if (control === 'teclado') {
    if (min.mov.includes('agitar')) p.push(`¡Agita! Espacio${min.botones.includes('A') ? '' : ' o Enter'}`);   // los botones libres también agitan (entrada.js agitaCon)
    if (min.pose === 'apuntar') p.push('Apunta con el mouse');
    if (min.botones.includes('cruz')) p.push('Flechas: cruceta');
    for (const b of ['A', 'B', '1', '2']) if (min.botones.includes(b)) p.push(`${b}: ${NOMBRE_TECLA[b]}${b === 'A' && min.pose === 'apuntar' ? ' o clic' : ''}`);
    if (min.mov.includes('inclinar')) p.push('Inclina: A D W S');
    if (min.mov.includes('girar')) p.push('Gira: Q E');
  } else if (control === 'gamepad') {
    if (min.mov.includes('agitar')) p.push(`¡Agita! ${[...(min.botones.includes('A') ? [] : [boton(B.SUR)]), ...mapeoMando(min).agitar.map((i) => boton(i)), ...(stickAgita(min) ? ['stick derecho'] : [])].join(', ').replace(/, ([^,]+)$/, ' o $1')}`);
    if (min.pose === 'apuntar') p.push('Apunta con el stick derecho');
    if (min.botones.includes('cruz')) p.push('Cruceta o stick izquierdo');
    for (const b of ['A', 'B', '1', '2']) if (min.botones.includes(b)) p.push(`${b}: ${boton(mapeoMando(min)[b][0])}`);
    if (min.mov.includes('inclinar')) p.push('Inclina: stick derecho');
    if (min.mov.includes('girar')) p.push('Gira: stick derecho');
  }
  return p;
}

const CSS = `
.isla-indicacion{position:absolute;left:50%;bottom:max(14px,env(safe-area-inset-bottom));z-index:21;display:grid;gap:6px;justify-items:center;pointer-events:none;
  translate:-50% 0;transition:opacity 260ms ease,translate 260ms cubic-bezier(.2,.9,.3,1)}
.isla-indicacion[data-oculta]{opacity:0;translate:-50% 12px}
.isla-indicacion p{margin:0;padding:7px 14px;border-radius:999px;color:#fff;font:700 .9rem/1.2 system-ui,sans-serif;letter-spacing:.01em;white-space:nowrap;
  background:rgba(18,56,79,.62);box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.45),0 6px 18px rgba(0,0,0,.25);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
.isla-indicacion b{font-weight:800;color:#bfeaff}
@media (prefers-reduced-motion:reduce){.isla-indicacion{transition-duration:1ms}}`;

// jugadores: [{ n (asiento 1–4), control: 'teclado'|'gamepad', boton(i) → nombre del botón del mando de esa persona }]
export function montarIndicacion({ host, entrada, jugadores, doc = globalThis.document, segundos = SEGUNDOS }) {
  if (!doc.getElementById('isla-indicacion-css')) { const st = doc.createElement('style'); st.id = 'isla-indicacion-css'; st.textContent = CSS; doc.head.append(st); }
  const raiz = doc.createElement('div');
  raiz.className = 'isla-indicacion'; raiz.setAttribute('role', 'status'); raiz.dataset.oculta = '';
  host.append(raiz);
  let reloj = 0, antes = '';
  const pintar = () => {
    // en la pantalla de instrucciones ya está la guía (shell/guia.js): la indicación es para cuando se juega
    const lineas = jugadores.map((j) => { const m = entrada.asiento(j.n).minijuego; return { j, partes: partesDe(m?.menu ? null : m, j.control, j.boton) }; }).filter((x) => x.partes.length);
    const clave = JSON.stringify(lineas.map((x) => [x.j.n, x.partes]));
    if (clave === antes) return;
    antes = clave;
    clearTimeout(reloj);
    if (!lineas.length) { raiz.dataset.oculta = ''; return; }
    raiz.replaceChildren(...lineas.map(({ j, partes }) => {
      const p = doc.createElement('p');
      if (jugadores.length > 1) { const b = doc.createElement('b'); b.textContent = `J${j.n} · `; p.append(b); }
      p.append(partes.join(' · '));
      return p;
    }));
    delete raiz.dataset.oculta;
    reloj = setTimeout(() => { raiz.dataset.oculta = ''; }, segundos * 1000);
  };
  const off = entrada.alCambiar(pintar);
  pintar();
  return { raiz, destroy() { off(); clearTimeout(reloj); raiz.remove(); } };
}
