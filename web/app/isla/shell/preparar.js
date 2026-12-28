// Isla Aventura · preparación de la partida local (1 a 4 personas), con el molde de Tanques BR y Fútbol (tanques/shell/brLocal.js,
// fifa/shell/preparar.js): cuatro asientos, cada uno con su persona (cuenta o Mii invitado), su control (QR del celular, Wii Remote, Joy-Con,
// mando PS/Xbox, teclado y mouse, pantalla táctil) y «Cambiar de puesto». Un asiento sin control es la CPU del propio juego, con el nivel que se
// elige aquí (arranque directo: el menú del juego no se ve). Sale a `islaPlay` con { asientos: [{ humano, control, mii, nombre, slot } × 4], nivel } (asientos.js, arranque.js).
import { h } from '../../shell/dom.js';
import { I } from '../../shell/icons.js';
import { topbar, toast } from '../../shell/chrome.js';
import { sound } from '../../shell/sound.js';
import { filaJugador, navegarHoja } from '../../shell/slotsLocales.js';
import { jugadorLocal } from '../../shell/jugadoresLocales.js';
import { etiquetaJugador } from '../../shell/opciones.js';
import { getPairing } from '../../shell/pairing.js';
import { mandoPuesto, identificarAlApretar, vibrarPuesto } from '../../fifa/shell/mandoPuesto.js';
import { controlEn, fuentesDe, normalizarAsientos, intercambiar } from '../../fifa/shell/puestos.js';
import { ASIENTOS, armarAsientos, validarAsientos, resumenAsientos, repartoLocal } from './asientos.js';
import { TIPOS } from './selector-minijuego.js';
import { NIVELES, NIVEL_POR_OMISION, NIVEL_BASE, nivelMaximo } from './arranque.js';
import { montarCalibracion } from './calibrar.js';

const CLAVE = 'wsr.isla.prep';
const leer = () => { try { return JSON.parse(sessionStorage.getItem(CLAVE)) ?? {}; } catch { return {}; } };

const CSS = `
.ip{width:min(1240px,100%);margin:0 auto;display:grid;gap:var(--s5);align-items:start;padding-bottom:var(--s4)}
.ip-principal,.ip-lado{display:grid;gap:var(--s4);min-width:0}
@media (min-width:1080px){.ip{grid-template-columns:minmax(0,1fr) minmax(300px,360px)}.ip-lado{position:sticky;top:var(--s4)}}
@media (max-width:1079px){.ip{width:min(760px,100%)}.ip-lado{display:contents}}
.ip-bloque{display:grid;gap:var(--s3);padding:var(--s5);min-width:0}
.ip-bloque h2{font-size:1.2rem;letter-spacing:-.01em}
.ip-nota{margin:0;font-size:.85rem;font-weight:600;line-height:1.45;color:var(--ink-2)}
.ip-jugadores{display:grid;gap:var(--s4);grid-template-columns:repeat(auto-fill,minmax(min(100%,330px),1fr))}
.ip-tarjeta{display:grid;align-content:start;gap:var(--s4);padding:var(--s5);padding-top:calc(var(--s5) + 4px);min-width:0;overflow:hidden}
.ip-tarjeta::before{content:'';position:absolute;inset:0 0 auto;height:6px;background:var(--fp-eq,var(--line))}
.ip-tarjeta-cabeza{display:flex;align-items:center;gap:var(--s2)}
.ip-tarjeta-cabeza h3{font-size:1.05rem}
.ip-estado{margin-left:auto;font-size:.8rem;font-weight:800;color:var(--ink-2)}
.ip-tarjeta[data-asiento=persona] .ip-estado{color:var(--sky-700)}
.ip-tarjeta[data-eligiendo]{box-shadow:inset 0 0 0 3px var(--fp-eq,var(--sky-400)),var(--sh-2)}
.ip-cpu{margin:0}
.ip-cambiar{justify-self:center}
.ip-accion{display:grid;gap:var(--s3);padding:var(--s4) var(--s5);min-width:0}
.ip-nivel{display:grid;gap:var(--s3);padding:var(--s4) var(--s5);min-width:0}
.ip-nivel h3{font-size:1rem}
.ip-niveles{display:flex;flex-wrap:wrap;gap:var(--s2)}
.ip-niveles .btn[aria-pressed=true]{box-shadow:inset 0 0 0 3px var(--sky-400)}
.ip-niveles .btn:disabled{opacity:.45}
.ip-resumen{margin:0;font-size:.85rem;font-weight:700;color:var(--ink-2);text-align:center;text-wrap:balance}
.ip-jugar{width:100%;min-height:56px;font-size:1.15rem}
.ip-jugar svg{width:22px;height:22px;margin-right:6px}
@media (max-width:1079px){
  .ip-accion{position:sticky;z-index:5;bottom:calc(var(--s3) + var(--safe-b) + 44px + var(--s3));grid-template-columns:minmax(0,1fr) auto;align-items:center;
    background:rgba(255,255,255,.82);-webkit-backdrop-filter:blur(18px) saturate(170%);backdrop-filter:blur(18px) saturate(170%);box-shadow:inset 0 0 0 1px rgba(255,255,255,.6),inset 0 0 0 2px var(--line-2),var(--sh-3)}
  .ip-resumen{text-align:left}
  .ip-jugar{width:auto;min-width:min(200px,40vw)}
}
@media (max-width:1079px) and (prefers-reduced-transparency:reduce){.ip-accion{background:#fff;-webkit-backdrop-filter:none;backdrop-filter:none}}
@media (max-width:1079px) and (max-height:500px){.ip-accion{bottom:calc(var(--s3) + var(--safe-b));margin-right:clamp(0px,calc(100vw - 600px),180px)}}
@media (max-width:560px),(max-height:500px){.ip-accion{grid-template-columns:1fr;padding:var(--s3)}.ip-resumen{display:none}.ip-jugar{width:100%;min-height:52px}}
@media (max-height:500px){.ip-principal>.ip-bloque{display:none}}   /* celular acostado: la explicación ya está en cada tarjeta */
@media (max-width:560px){.ip-bloque,.ip-tarjeta{padding:var(--s4)}.ip-tarjeta{padding-top:calc(var(--s4) + 4px)}}
.ip-minis .ip-ficha{display:flex;align-items:center;gap:var(--s4);padding:var(--s3);background:linear-gradient(120deg,var(--sky-100),var(--paper))}
.ip-ficha img{width:clamp(84px,18vw,156px);aspect-ratio:16/9;object-fit:fill;border-radius:var(--r-s);box-shadow:var(--sh-1)}
.ip-ficha strong{font-size:.88rem;color:var(--sky-700)}
.ip-ficha h2{margin:.12em 0;line-height:1.2;overflow-wrap:anywhere}
.ip-minis .ip-tarjeta{gap:var(--s3);padding:var(--s4);padding-top:var(--s5)}
.ip-minis .ip-tarjeta-cabeza{flex-wrap:wrap}
.ip-minis .ip-estado{padding:4px 10px;background:var(--paper-2);border-radius:var(--r-pill)}
.ip-minis [data-asiento=persona] .ip-estado{background:var(--sky-100)}
.ip-minis .ip-niveles .btn[aria-pressed=true]{background:var(--sky-700);color:var(--paper);box-shadow:var(--sh-1)}
.ip-minis :focus-visible{outline:3px solid var(--sky-700);outline-offset:3px;scroll-margin-block:16px 170px}
.ip-minis button{min-height:44px;min-width:44px}
.ip-control summary{display:flex;align-items:center;justify-content:center;gap:var(--s2);cursor:pointer;list-style:none;min-height:46px;
  color:var(--sky-700);background:var(--sky-50);border:2px solid var(--sky-200);border-radius:var(--r-s);font-weight:800;text-align:center}
.ip-control summary::-webkit-details-marker{display:none}
.ip-control summary svg{display:block;width:20px;height:20px}
.ip-control[open] summary{margin-bottom:var(--s3)}
.ip-control[open] summary span:last-child{transform:rotate(90deg)}
.ip-minis .ip-jugar{min-height:52px}
@media(max-width:560px){.ip-minis .ip-ficha{gap:var(--s2)}.ip-ficha h2{font-size:1.05rem}.ip-minis .ip-resumen{display:block;text-align:center}}
@media(max-height:500px){.ip-minis .ip-ficha{padding:var(--s2)}.ip-ficha img{width:84px}}
`;
const REPARTO = { '1c3': 'La primera persona juega en solitario. Usen «Cambiar de puesto» para elegir quién.', '1c1': 'Juegan hasta dos personas. Si juegas a solas, te enfrentas a la CPU.', 4: 'Juegan hasta cuatro personas. La CPU ocupa los puestos libres.' };
const CONTROL = { teclado: 'Teclado y mouse', tactil: 'Pantalla táctil', wiimote: 'Wii Remote', gamepad: 'Mando', celular: 'Celular' };
const TONOS = ['#0a6fa8', '#c8432f', '#1f7a3a', '#9a5b00'];   // los de J1–J4 de shell/opciones.js COLOR_JUGADOR

export function renderIslaPreparar(app, params = {}) {
  const mg = Number.isInteger(params.mg) ? { mg: params.mg, tipo: params.tipo } : {};   // modo Minijuegos (minijuegos.js): entra directo a ese minijuego
  sound.bgm('menu');
  if (!document.getElementById('isla-prep-css')) document.head.append(h('style', { id: 'isla-prep-css' }, CSS));
  const tactil = matchMedia('(pointer: coarse)').matches;
  const P = getPairing(app);
  const enPuesto = (n) => controlEn(n, fuentesDe(app));
  const g = leer();
  let asientos = Array.isArray(g.asientos) ? g.asientos : null, teclado = Number.isInteger(g.teclado) ? g.teclado : null;
  let nivel = Number.isInteger(g.nivel) ? g.nivel : NIVEL_POR_OMISION, maximo = NIVEL_BASE;   // nivel de la CPU; maximo = hasta dónde la cuenta lo tiene desbloqueado
  let eligiendo = null, filas = [], mandos = [], tarjetas = [], cambios = [], estados = [], cpus = [];
  const sillas = () => normalizarAsientos(asientos, ASIENTOS);
  const guardar = () => { try { sessionStorage.setItem(CLAVE, JSON.stringify({ asientos: sillas(), teclado, nivel })); } catch { /* modo privado */ } };
  const u = () => app.user ?? {};
  const persona = (slot) => (slot === 1 ? { tipo: 'propio', nombre: u().name || u().username || 'Jugador 1', mii: u().mii ?? null, username: u().username ?? null } : jugadorLocal(app, slot));
  const armar = () => armarAsientos({ sillas: sillas(), enPuesto, teclado, tactil, persona, minijuego: !!mg.mg });

  // ---------- Una tarjeta por asiento: la persona y el control de su puesto
  const lista = h('div.ip-jugadores');
  function construir() {
    filas.forEach((f) => f.destroy());
    mandos.forEach((m) => m.destroy());
    const s = sillas();
    filas = s.map((slot) => filaJugador(app, slot, { deporte: 'isla' }));
    mandos = s.map((slot, i) => mandoPuesto(app, slot, { detectado: () => enPuesto(slot),
      control: () => (!enPuesto(slot) && armar()[i].control) || null,
      tecladoLibre: () => teclado == null || teclado === i + 1,
      alTeclado: (on) => {
        sound.play(on ? 'decide' : 'cursor'); teclado = on ? i + 1 : null; guardar(); pintar();
        if (mg.mg) (tarjetas[i].hidden ? boton : tarjetas[i].querySelector(on ? 'summary' : '[data-teclado]')).focus();
      },
      jugadorDe: (sl) => s.indexOf(sl) + 1 || sl,
      juego: null }));   // el celular monta el Wii Remote de siempre; el control propio de Isla es de isla-ctrl (remote.ui data.juego)
    estados = s.map(() => h('span.ip-estado', { 'aria-live': 'polite' }));
    cpus = s.map(() => h('p.ip-nota.ip-cpu', mg.mg ? 'Conecta un control para ocupar este puesto.' : 'Sin control: lo juega la CPU del juego. Conecta un control para sentarte aquí.'));
    cambios = s.map((_, i) => h('button.btn.btn--light.btn--small.ip-cambiar', { type: 'button', 'data-cambiar': String(i + 1), onclick: () => alCambiar(i + 1) }));
    tarjetas = s.map((slot, i) => {
      const mando = mandos[i].el;
      // El teclado queda a mano sin desplegar los cuatro QR de la pantalla.
      const tecladoOn = mg.mg ? mando.querySelector('[data-teclado]') : null;
      const control = mg.mg ? h('details.ip-control', h('summary', { tabindex: '0' },
        h('span', { svg: I.gamepad, 'aria-hidden': 'true' }), h('span.ip-control-nombre'), h('span', { svg: I.next, 'aria-hidden': 'true' })), mando) : mando;
      const t = h('section.panel.fp-tarjeta.ip-tarjeta', { 'data-jugador': i + 1, 'data-slot': slot, 'aria-label': `Jugador ${i + 1}` },
        h('div.ip-tarjeta-cabeza', etiquetaJugador(i + 1), h('h3', `Jugador ${i + 1}`), estados[i]), filas[i].el, cpus[i], tecladoOn, control, cambios[i]);
      t.style.setProperty('--fp-eq', TONOS[i]);
      return t;
    });
    lista.replaceChildren(...tarjetas);
  }
  // «Cambiar de puesto» en un jugador y después «Cambiar con el Jugador N» en otro: se intercambian persona y control
  function alCambiar(n) {
    if (eligiendo == null || eligiendo === n) { eligiendo = eligiendo === n ? null : n; sound.play('cursor'); return pintar(); }
    const a = eligiendo, r = intercambiar(sillas(), a, n, { n: ASIENTOS, teclado });
    eligiendo = null; asientos = r.asientos; teclado = r.teclado;
    guardar();
    sound.play('decide');
    construir();   // las tarjetas se arman de nuevo con la persona y el control de su puesto
    pintar();
    for (const k of [a, n]) { brillar(tarjetas[k - 1]); vibrarPuesto(app, sillas()[k - 1]); }
    tarjetas[n - 1]?.querySelector('[data-cambiar]')?.focus({ preventScroll: true });
  }
  function brillar(t) {
    if (!t) return;
    t.removeAttribute('data-ident'); void t.offsetWidth; t.setAttribute('data-ident', '');
    clearTimeout(t.__ident); t.__ident = setTimeout(() => t.removeAttribute('data-ident'), 900);
  }

  // «Nivel de habilidad de los rivales»: el juego lo pregunta en su menú, que el arranque directo se salta (arranque.js). Solo si queda alguna CPU.
  const botonesNivel = NIVELES.map((n, i) => h('button.btn.btn--light.btn--small', { type: 'button', 'data-nivel': String(i), onclick: () => { nivel = i; sound.play('decide'); guardar(); pintar(); } }, n));
  const nivelEl = h('div.panel.ip-nivel', { 'data-isla-nivel': '' }, h('h3', mg.mg ? 'Nivel de la CPU' : 'Nivel de los rivales'), h('div.ip-niveles', { role: 'group', 'aria-label': 'Nivel de habilidad de los rivales' }, ...botonesNivel));
  const resumen = h('p.ip-resumen', { 'aria-live': 'polite', 'data-isla-resumen': '' });
  function pintar() {
    // un control que llega al asiento del teclado lo desplaza (el teclado no se suma solo ni pisa a un control)
    if (teclado != null && enPuesto(sillas()[teclado - 1])) { teclado = null; guardar(); }
    const a = armar(), { activos } = repartoLocal(a, mg.tipo);
    a.forEach((x, i) => {
      const t = tarjetas[i];
      const canal = activos.indexOf(i);
      t.hidden = canal < 0 && !x.humano;
      t.dataset.asiento = canal < 0 ? 'espectador' : x.humano ? 'persona' : 'cpu';
      let estado = x.humano ? 'Una persona' : 'CPU del juego';
      if (mg.mg) {
        const etiqueta = t.querySelector('.ip-control-nombre'), nombre = CONTROL[x.control] ?? 'Conectar control';
        if (etiqueta.textContent !== nombre) etiqueta.textContent = nombre;
        estado = canal < 0 ? 'Mira el duelo' : x.humano ? 'Listo' : 'CPU';
        if (mg.tipo === '1c3') estado += canal === 0 ? ' · En solitario' : ' · Trío';
      }
      if (estados[i].textContent !== estado) estados[i].textContent = estado;
      filas[i].el.hidden = !x.humano;
      cpus[i].hidden = x.humano;
      cambios[i].hidden = false;
      const txt = eligiendo == null ? 'Cambiar de puesto' : eligiendo === i + 1 ? 'Cancelar el cambio' : `Cambiar con el Jugador ${eligiendo}`;
      if (cambios[i].textContent !== txt) cambios[i].textContent = txt;
      cambios[i].setAttribute('aria-pressed', String(eligiendo === i + 1));
      t.toggleAttribute('data-eligiendo', eligiendo === i + 1);
      mandos[i].pintar();
    });
    const texto = mg.mg && validarAsientos(a) ? 'Elige un control para empezar.' : resumenAsientos(activos.map((i) => a[i]));
    if (resumen.textContent !== texto) resumen.textContent = texto;
    nivelEl.hidden = activos.every((i) => a[i].humano);
    if (nivel > maximo) nivel = maximo;
    botonesNivel.forEach((b, i) => { b.disabled = i > maximo; b.setAttribute('aria-pressed', String(i === nivel)); b.title = i > maximo ? 'Se abre jugando' : ''; });
  }

  function jugar() {
    const { partida: a } = repartoLocal(armar(), mg.tipo), error = validarAsientos(a);
    if (error) {
      toast(error);
      return tarjetas[0]?.querySelector('[data-teclado]:not([hidden])')?.focus({ preventScroll: false });
    }
    sound.play('decide');
    app.go('islaPlay', { asientos: a, nivel, ...mg });
  }
  const boton = h('button.btn.ip-jugar', { type: 'button', 'data-isla-jugar': '', onclick: jugar }, h('span', { svg: I.play, 'aria-hidden': 'true' }), 'Jugar');

  const el = h('main.screen.wii-bg', { 'data-isla': 'preparar' }, topbar(app, { title: mg.mg ? 'Minijuegos · Local' : 'Isla Aventura · Local', iconSvg: I.users }),
    h('div.ip', { class: mg.mg ? 'ip-minis' : null },
      h('div.ip-principal',
        mg.mg ? h('section.panel.ip-bloque.ip-ficha',
          h('img', { src: `/assets/isla/previas/mg${mg.mg}.webp`, alt: '', onerror: (e) => e.target.remove() }),
          h('div', h('strong', TIPOS[mg.tipo]), h('h2', params.nombre || 'Minijuego'), h('p.ip-nota', { 'data-isla-reparto': '' }, REPARTO[mg.tipo]))) :
          h('section.panel.ip-bloque', { 'aria-label': 'Los asientos' }, h('h2', 'Los cuatro asientos'),
            h('p.ip-nota', 'Se juega de 1 a 4. Cada persona usa su control; los asientos sin control los juega la CPU del propio juego, con el nivel que elijas aquí.')),
        lista),
      h('aside.ip-lado', { 'aria-label': 'La partida y Jugar' }, nivelEl, h('div.panel.ip-accion', resumen, boton))));
  construir();
  pintar();
  const calibrar = montarCalibracion({ host: el });   // mando sin mapeo estándar: aquí se le pide abajo (A) y derecha (B)
  // los niveles Experto y Maestro se abren jugando (guardado de la cuenta)
  app.api?.islaGuardado?.().then((j) => { if (j?.datos) { maximo = nivelMaximo(Uint8Array.from(atob(j.datos), (c) => c.charCodeAt(0))); pintar(); } }).catch(() => {});
  // un control que se une o un Wii Remote no siempre avisa por pairing: se mira cada 250 ms; al apretar un botón, su tarjeta brilla
  const offP = P.on(pintar), reloj = setInterval(pintar, 250);
  const offIdent = identificarAlApretar(app, (slot) => { brillar(tarjetas[sillas().indexOf(slot)]); vibrarPuesto(app, slot); }, { pausa: 1200 });
  return {
    el,
    focus: () => (mg.mg && validarAsientos(armar()) ? lista.querySelector('[data-teclado]:not([hidden])') : boton)?.focus({ preventScroll: true }),
    onRemote: navegarHoja,
    destroy() { clearInterval(reloj); offP(); offIdent(); calibrar.destroy(); filas.forEach((f) => f.destroy()); mandos.forEach((m) => m.destroy()); },
  };
}
