// Pantalla táctil de Isla Aventura: una palanca a la izquierda y, a la derecha, solo los botones que ESE minijuego usa (isla/input/tabla.js);
// con el dedo libre se apunta (IR sintetizado). Todo entra por el asiento de isla/input/entrada.js, así que llega al juego como un Wii Remote.
//   const t = montarTactil({ host: contenedor, entrada, asiento: entrada.asiento(1) })   // t.destroy()
// La palanca es lo que el minijuego pide con el cuerpo: cruceta (direcciones de pantalla; de lado se giran solas), inclinar el mando (analógica)
// o girar la muñeca. Botones: A, B, 1, 2 y «Agitar» (sostenido = sacudida seguida). Sin minijuego (tablero y menús): cruceta, A y B y el dedo apunta.
import { crearBotonTactil } from '../../touch/botones.js';
import { vibrar } from '../../touch/haptica.js';
import { punteroDe } from './entrada.js';

export const UMBRAL = 0.45;   // la palanca como cruceta: más que esto en un eje = esa flecha
const NOMBRE_BOTON = Object.freeze({ A: 'A', B: 'B', 1: 'ONE', 2: 'TWO' });

// Qué se muestra para un minijuego ({ pose, botones, mov } de tabla.js o null)
export function controlesDe(min) {
  if (!min) return { palanca: 'cruz', botones: ['A', 'B'], agitar: false, apuntar: true };
  const palanca = min.botones.includes('cruz') ? 'cruz' : min.mov.includes('inclinar') ? 'inclinar' : min.mov.includes('girar') ? 'girar' : null;
  return { palanca, botones: min.botones.filter((b) => b !== 'cruz'), agitar: min.mov.includes('agitar'), apuntar: min.pose === 'apuntar' };
}
// Desplazamiento del dedo desde el centro (px) → −1…1, recortado al radio
export function vectorDe(dx, dy, radio) {
  const m = Math.hypot(dx, dy), k = m > radio ? radio / m : 1;
  return [(dx * k) / radio, (dy * k) / radio];
}
export function flechasDe(x, y, umbral = UMBRAL) {
  const f = new Set();
  if (y < -umbral) f.add('arriba'); else if (y > umbral) f.add('abajo');
  if (x < -umbral) f.add('izq'); else if (x > umbral) f.add('der');
  return f;
}

const CSS = `
.isla-tactil{position:absolute;inset:0;pointer-events:none;z-index:20;--cristal:rgba(255,255,255,.26);--borde:rgba(255,255,255,.6);touch-action:none;user-select:none;-webkit-user-select:none}
.isla-tactil [hidden]{display:none!important}
.isla-tactil .it-palanca,.isla-tactil .it-boton{pointer-events:auto;position:absolute;display:grid;place-items:center;color:#fff;font:800 1.5rem/1 system-ui,sans-serif;text-shadow:0 1px 2px rgba(0,0,0,.35);
  background:var(--cristal);box-shadow:inset 0 0 0 2px var(--borde),0 8px 22px rgba(0,0,0,.25);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);touch-action:none;border:0;cursor:pointer}
.isla-tactil .it-palanca{left:max(24px,env(safe-area-inset-left));bottom:max(24px,env(safe-area-inset-bottom));width:150px;height:150px;border-radius:50%}
.isla-tactil .it-palanca i{width:62px;height:62px;border-radius:50%;background:rgba(255,255,255,.55);box-shadow:0 3px 10px rgba(0,0,0,.3);transform:translate(var(--x,0),var(--y,0));transition:transform 120ms cubic-bezier(.2,.9,.3,1.2)}
.isla-tactil .it-palanca.activa i{transition:none}
.isla-tactil .it-boton{width:84px;height:84px;border-radius:50%;transition:transform 140ms cubic-bezier(.2,.9,.3,1.2),background 80ms}
.isla-tactil .it-boton.is-down{transform:scale(.93);background:rgba(255,255,255,.5);transition-duration:40ms}
.isla-tactil .it-agitar{width:auto;min-width:112px;padding:0 18px;border-radius:42px;font-size:1.05rem}
.isla-tactil .it-cursor{position:absolute;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 2px rgba(0,0,0,.35);pointer-events:none}
@media (prefers-reduced-motion:reduce){.isla-tactil *{transition-duration:1ms!important}}`;

export function montarTactil({ host, entrada, asiento, doc = globalThis.document }) {
  if (!doc.getElementById('isla-tactil-css')) { const st = doc.createElement('style'); st.id = 'isla-tactil-css'; st.textContent = CSS; doc.head.append(st); }
  const el = (tag, cls, txt = '') => { const e = doc.createElement(tag); e.className = cls; if (txt) e.textContent = txt; return e; };
  const raiz = el('div', 'isla-tactil'), pal = el('div', 'it-palanca'), pomo = el('i', ''), cursor = el('div', 'it-cursor');
  pal.append(pomo); cursor.hidden = true; raiz.append(pal, cursor);
  // botones en arco a la izquierda del pulgar derecho: A y 2 (los principales) abajo a la derecha, B y 1 (a su izquierda, como en el mando de lado) un poco más arriba;
  // ningún minijuego pide A con 1 o 2, así que comparten sitio
  const SITIO = [{ right: 34, bottom: 28 }, { right: 128, bottom: 70 }, { right: 34, bottom: 128 }, { right: 138, bottom: 168 }];
  const SLOT = { A: 0, 2: 0, B: 1, 1: 1 };
  const botones = {}, offs = [];
  for (const [txt, bit] of Object.entries(NOMBRE_BOTON)) {
    const b = el('button', 'it-boton', txt); b.type = 'button'; b.setAttribute('aria-label', `Botón ${txt}`);
    const c = crearBotonTactil(b, { alCambiar: (abajo) => asiento.boton(bit, abajo), clase: 'is-down', alApretar: () => vibrar(10) });
    botones[txt] = b; raiz.append(b); offs.push(() => c.soltar());
  }
  const ag = el('button', 'it-boton it-agitar', 'Agitar'); ag.type = 'button';
  const cAg = crearBotonTactil(ag, { alCambiar: (abajo) => asiento.agitar(abajo), cuadros: 0, clase: 'is-down', alApretar: () => vibrar(10) });
  raiz.append(ag); offs.push(() => cAg.soltar());

  let modo = null, flechas = new Set();
  const soltarPalanca = () => { for (const d of flechas) asiento.cruz(d, false); flechas = new Set(); asiento.inclinar(0, 0); asiento.girar(0); pal.classList.remove('activa'); pomo.style.setProperty('--x', '0px'); pomo.style.setProperty('--y', '0px'); };
  let dedoPalanca = null;
  const mover = (e) => {
    const r = pal.getBoundingClientRect(), radio = r.width / 2, [x, y] = vectorDe(e.clientX - (r.left + radio), e.clientY - (r.top + radio), radio);
    pomo.style.setProperty('--x', `${x * radio * 0.55}px`); pomo.style.setProperty('--y', `${y * radio * 0.55}px`);
    if (modo === 'cruz') {
      const ahora = flechasDe(x, y);
      for (const d of flechas) if (!ahora.has(d)) asiento.cruz(d, false);
      for (const d of ahora) if (!flechas.has(d)) { asiento.cruz(d, true); vibrar(8); }
      flechas = ahora;
    } else if (modo === 'inclinar') asiento.inclinar(x, -y);
    else if (modo === 'girar') asiento.girar(x);
  };
  pal.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); dedoPalanca = e.pointerId; pal.setPointerCapture?.(e.pointerId); pal.classList.add('activa'); mover(e); });
  pal.addEventListener('pointermove', (e) => { if (e.pointerId === dedoPalanca) mover(e); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) pal.addEventListener(t, (e) => { if (e.pointerId === dedoPalanca) { dedoPalanca = null; soltarPalanca(); } });

  // el dedo libre apunta (solo si el minijuego apunta, o en el tablero y los menús)
  let apunta = false, dedoMira = null;
  const mira = (e) => { const [x, y] = punteroDe(e.clientX, e.clientY, host.getBoundingClientRect()); asiento.puntero(x, y); const r = host.getBoundingClientRect(); cursor.hidden = false; cursor.style.left = `${e.clientX - r.left}px`; cursor.style.top = `${e.clientY - r.top}px`; };
  const abajoMira = (e) => { if (!apunta || e.target.closest?.('.it-palanca,.it-boton')) return; dedoMira = e.pointerId; mira(e); };
  const moverMira = (e) => { if (e.pointerId === dedoMira) mira(e); };
  const soltarMira = (e) => { if (e.pointerId === dedoMira) dedoMira = null; };
  host.addEventListener('pointerdown', abajoMira); host.addEventListener('pointermove', moverMira); host.addEventListener('pointerup', soltarMira); host.addEventListener('pointercancel', soltarMira);

  function pintar(min) {
    const c = controlesDe(min);
    soltarPalanca();
    modo = c.palanca; pal.hidden = !modo;
    apunta = c.apuntar; if (!apunta) { cursor.hidden = true; asiento.puntero(null); }
    ag.hidden = !c.agitar;
    for (const [txt, b] of Object.entries(botones)) {
      const on = c.botones.includes(txt);
      b.hidden = !on;
      if (on) { const s = SITIO[SLOT[txt]]; b.style.right = `calc(${s.right}px + env(safe-area-inset-right))`; b.style.bottom = `calc(${s.bottom}px + env(safe-area-inset-bottom))`; }
    }
    ag.style.right = 'calc(34px + env(safe-area-inset-right))'; ag.style.bottom = 'calc(28px + env(safe-area-inset-bottom))';
    if (c.agitar && c.botones.length) ag.style.bottom = `calc(${SITIO[2].bottom}px + env(safe-area-inset-bottom))`;   // Agitar + botón (301): arriba de ellos
  }
  pintar(entrada.minijuego);
  const off = entrada.alCambiar(pintar);
  host.append(raiz);
  return {
    raiz,
    destroy() { off(); soltarPalanca(); for (const f of offs) f(); host.removeEventListener('pointerdown', abajoMira); host.removeEventListener('pointermove', moverMira); host.removeEventListener('pointerup', soltarMira); host.removeEventListener('pointercancel', soltarMira); raiz.remove(); },
  };
}
