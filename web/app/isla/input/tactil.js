// Pantalla táctil de Isla Aventura: una palanca a la izquierda y, a la derecha, solo los botones que ESE minijuego usa (isla/input/tabla.js);
// con el dedo libre se apunta (IR sintetizado). Todo entra por el asiento de isla/input/entrada.js, así que llega al juego como un Wii Remote.
//   const t = montarTactil({ host: contenedor, entrada, asiento: entrada.asiento(1) })   // t.destroy()
// La palanca es lo que el minijuego pide con el cuerpo: cruceta (direcciones de pantalla; de lado se giran solas), inclinar el mando (analógica)
// o girar la muñeca. Botones: A, B, 1, 2 y «¡Agita!» (cada toque = una sacudida completa, sostenido = sacudida seguida). En los minijuegos de agitar
// sin otros botones, «¡Agita!» es grande y tocar o deslizar el dedo en cualquier parte también agita. Sin minijuego (tablero, instrucciones y
// menús): cruceta, A, B y − (en el tablero abre y cierra el mapa, y salta la presentación) y el dedo apunta. El esquema cambia solo con cada minijuego (entrada.alCambiar), con una transición corta.
import { crearBotonTactil } from '../../touch/botones.js';
import { vibrar } from '../../touch/haptica.js';
import { punteroDe } from './entrada.js';

export const UMBRAL = 0.45;   // la palanca como cruceta: más que esto en un eje = esa flecha
export const DESLIZAR_PX = 48;   // en los de agitar, cada tanto de dedo deslizado = una sacudida
const SIEMPRE = Object.freeze(['A', 'B', '−']);   // en Wii Party siempre están A y B, y el − (mapa del tablero) chiquito arriba al centro junto a la pausa
const NOMBRE_BOTON = Object.freeze({ A: 'A', B: 'B', 1: 'ONE', 2: 'TWO', '−': 'MINUS' });

// Qué se muestra para un minijuego ({ pose, botones, mov } de tabla.js o null)
export function controlesDe(min) {
  if (!min) return { palanca: 'cruz', botones: [...SIEMPRE], agitar: false, apuntar: true, soloAgitar: false };
  const palanca = min.botones.includes('cruz') ? 'cruz' : min.mov.includes('inclinar') ? 'inclinar' : min.mov.includes('girar') ? 'girar' : null;
  const botones = [...new Set([...SIEMPRE, ...min.botones.filter((b) => b !== 'cruz')])];
  const agitar = min.mov.includes('agitar');
  // en la pantalla de instrucciones se practica y además se maneja el menú: cruceta si el minijuego no usa la palanca
  if (min.menu) return { palanca: palanca ?? 'cruz', botones, agitar, apuntar: true, soloAgitar: false };
  return { palanca, botones, agitar, apuntar: min.pose === 'apuntar', soloAgitar: agitar && !palanca && !min.botones.length };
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
.isla-tactil .it-boton{border-radius:50%;transition:transform 140ms cubic-bezier(.2,.9,.3,1.2),background 80ms}
.isla-tactil .it-boton.is-down{transform:scale(.93);background:rgba(255,255,255,.5);transition-duration:40ms}
.isla-tactil .it-agitar{width:auto;min-width:112px;padding:0 18px;border-radius:42px;font-size:1.05rem}
.isla-tactil .it-menos{font-size:1.2rem}
.isla-tactil .it-menos::before{content:'';position:absolute;inset:-6px}
.isla-tactil .it-agitar.grande{width:168px;height:168px;min-width:0;padding:0;border-radius:50%;font-size:1.45rem;background:rgba(255,255,255,.34)}
.isla-tactil .it-agitar.grande::after{content:'';position:absolute;inset:-6px;border-radius:50%;box-shadow:0 0 0 3px rgba(255,255,255,.55);opacity:0;pointer-events:none}
.isla-tactil .it-agitar.grande.is-down::after{animation:it-onda 260ms ease-out}
.isla-tactil .it-entra{animation:it-aparece 220ms cubic-bezier(.2,.9,.3,1.2)}
@keyframes it-aparece{from{opacity:0;scale:.8}}
@keyframes it-onda{from{opacity:1;scale:1}to{opacity:0;scale:1.25}}
.isla-tactil .it-cursor{position:absolute;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 2px rgba(0,0,0,.35);pointer-events:none}
@media (prefers-reduced-motion:reduce){.isla-tactil *{transition-duration:1ms!important}}`;

// area() = el rectángulo donde se ve el juego: el lienzo 16:9 va centrado y en un celular apaisado es más angosto que `host`
export function montarTactil({ host, entrada, asiento, area = () => host.getBoundingClientRect(), doc = globalThis.document }) {
  if (!doc.getElementById('isla-tactil-css')) { const st = doc.createElement('style'); st.id = 'isla-tactil-css'; st.textContent = CSS; doc.head.append(st); }
  const el = (tag, cls, txt = '') => { const e = doc.createElement(tag); e.className = cls; if (txt) e.textContent = txt; return e; };
  const raiz = el('div', 'isla-tactil'), pal = el('div', 'it-palanca'), pomo = el('i', ''), cursor = el('div', 'it-cursor');
  pal.append(pomo); cursor.hidden = true; raiz.append(pal, cursor);
  // A y B siempre; botones en arco a la izquierda del pulgar derecho (nivel Fútbol: A el más grande abajo a la derecha, B a su izquierda, 2 y 1 encima).
  // Medidas en px para un lado corto de 390 y se encogen o crecen con el celular (px = tamaño de referencia, tope 0.8×–1.2×); el − va chiquito arriba al centro, junto a la pausa
  const esc = (n) => `clamp(${(n * 0.8).toFixed(0)}px,${(n / 3.9).toFixed(1)}vmin,${(n * 1.2).toFixed(0)}px)`;
  const SITIO = { A: { right: 24, bottom: 24, tam: 80 }, B: { right: 116, bottom: 36, tam: 66 }, 2: { right: 30, bottom: 118, tam: 60 }, 1: { right: 112, bottom: 124, tam: 60 }, '−': { tam: 36 } };
  const botones = {}, offs = [];
  for (const [txt, bit] of Object.entries(NOMBRE_BOTON)) {
    const b = el('button', txt === '−' ? 'it-boton it-menos' : 'it-boton', txt); b.type = 'button'; b.setAttribute('aria-label', txt === '−' ? 'Botón menos (mapa)' : `Botón ${txt}`);
    const t = SITIO[txt]; b.style.width = b.style.height = esc(t.tam);
    if (txt === '−') { b.style.left = `calc(50% - ${esc(36)} - 6px)`; b.style.top = 'calc(17px + env(safe-area-inset-top))'; }   // la pausa (44 px de alto, a 10 px) queda a su derecha: centro a centro
    const c = crearBotonTactil(b, { alCambiar: (abajo) => asiento.boton(bit, abajo), clase: 'is-down', alApretar: () => vibrar(10) });
    botones[txt] = b; raiz.append(b); offs.push(() => c.soltar());
  }
  const ag = el('button', 'it-boton it-agitar', '¡Agita!'); ag.type = 'button'; ag.setAttribute('aria-label', 'Agitar el Wii Remote');
  const cAg = crearBotonTactil(ag, { alCambiar: (abajo) => asiento.agitar(abajo), cuadros: 0, clase: 'is-down', alApretar: () => { asiento.sacudir(); vibrar(10); } });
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
  // en los minijuegos de solo agitar, tocar o deslizar en cualquier parte de la pantalla también agita (una sacudida por toque o por tramo)
  let soloAgitar = false, dedoAg = null, desdeAg = null;
  const agitaToque = (e) => { asiento.sacudir(); vibrar(8); desdeAg = [e.clientX, e.clientY]; };
  const mira = (e) => { const [x, y] = punteroDe(e.clientX, e.clientY, area()); asiento.puntero(x, y); const r = host.getBoundingClientRect(); cursor.hidden = false; cursor.style.left = `${e.clientX - r.left}px`; cursor.style.top = `${e.clientY - r.top}px`; };
  const abajoMira = (e) => {
    if (e.target.closest?.('.it-palanca,.it-boton')) return;
    if (soloAgitar) { if (e.target === host || e.target.tagName === 'CANVAS' || raiz.contains(e.target)) { dedoAg = e.pointerId; agitaToque(e); } return; }   // no los menús encima
    if (!apunta) return;
    dedoMira = e.pointerId; mira(e);
  };
  const moverMira = (e) => {
    if (e.pointerId === dedoMira) mira(e);
    else if (e.pointerId === dedoAg && desdeAg && Math.hypot(e.clientX - desdeAg[0], e.clientY - desdeAg[1]) > DESLIZAR_PX) agitaToque(e);
  };
  const soltarMira = (e) => { if (e.pointerId === dedoMira) dedoMira = null; if (e.pointerId === dedoAg) { dedoAg = null; desdeAg = null; } };
  host.addEventListener('pointerdown', abajoMira); host.addEventListener('pointermove', moverMira); host.addEventListener('pointerup', soltarMira); host.addEventListener('pointercancel', soltarMira);

  let antes = '';
  function pintar() {
    const min = asiento.minijuego, c = controlesDe(min), clave = JSON.stringify(c);
    if (clave === antes) return;
    antes = clave;
    soltarPalanca(); for (const f of offs) f();
    soloAgitar = c.soloAgitar; dedoAg = null;
    modo = c.palanca; pal.hidden = !modo;
    apunta = c.apuntar; if (!apunta) { cursor.hidden = true; asiento.puntero(null); }
    ag.hidden = !c.agitar;
    for (const [txt, b] of Object.entries(botones)) {
      const on = c.botones.includes(txt);
      b.hidden = !on;
      if (on && txt !== '−') { const s = SITIO[txt]; b.style.right = `calc(${esc(s.right)} + env(safe-area-inset-right))`; b.style.bottom = `calc(${esc(s.bottom)} + env(safe-area-inset-bottom))`; }
    }
    ag.classList.toggle('grande', c.soloAgitar);
    // solo agitar: el botón grande va a la izquierda (no hay palanca) y A y B quedan a la derecha; con otros botones, arriba de ellos (más alto si están 1 o 2)
    const alto = c.botones.some((b) => b === '1' || b === '2');
    ag.style.height = c.soloAgitar ? '' : esc(56);
    ag.style.right = c.soloAgitar ? '' : `calc(${esc(24)} + env(safe-area-inset-right))`;
    ag.style.left = c.soloAgitar ? `calc(${esc(48)} + env(safe-area-inset-left))` : '';
    ag.style.bottom = `calc(${esc(c.soloAgitar ? 40 : alto ? 196 : 118)} + env(safe-area-inset-bottom))`;
    // transición corta entre esquemas: lo que queda a la vista entra con un pequeño rebote
    for (const n of [pal, ag, ...Object.values(botones)]) { n.classList.remove('it-entra'); if (!n.hidden) { void n.offsetWidth; n.classList.add('it-entra'); } }
  }
  pintar();
  const off = entrada.alCambiar(pintar);
  host.append(raiz);
  return {
    raiz,
    destroy() { off(); soltarPalanca(); for (const f of offs) f(); host.removeEventListener('pointerdown', abajoMira); host.removeEventListener('pointermove', moverMira); host.removeEventListener('pointerup', soltarMira); host.removeEventListener('pointercancel', soltarMira); raiz.remove(); },
  };
}
