// Una sola vista de video para la tarjeta elegida. Los nombres, imágenes y clips requieren sesión.
import { h, reducedMotion } from '../../shell/dom.js';
import { I } from '../../shell/icons.js';
import { topbar, sheet } from '../../shell/chrome.js';
import { sound } from '../../shell/sound.js';
import { musicaIsla } from './musica.js';
import { crearTabla, LISTOS } from '../input/tabla.js';
import { filasDe, poseDe, pistaDe, NOMBRE_CONTROL } from './guia.js';
import { repartoLocal } from './asientos.js';
import { abrirRanking } from './ranking.js';
import { TIPOS as nombres } from './selector-minijuego.js';

export const TIPOS = Object.entries(nombres).map(([tipo, titulo]) => ({ tipo, titulo }));
const BASE = '/assets/isla/previas/';
const CLAVE = 'wsr.isla.mg';
const POR_PAGINA = 6;
const icono = (svg) => h('span', { svg, 'aria-hidden': 'true' });
const foto = (mg) => h('img', { src: BASE + 'mg' + mg + '.webp', alt: '', decoding: 'async', onerror: (e) => e.target.remove() });

export function listaPorTipo(datos) {
  const out = Object.fromEntries(TIPOS.map((t) => [t.tipo, []]));
  for (const [mg, m] of Object.entries(datos ?? {})) {
    if (!m?.nombre || !Object.hasOwn(out, m.tipo) || !/^\d{3}$/.test(mg)) continue;
    out[m.tipo].push({ mg: Number(mg), nombre: m.nombre, pose: m.roles?.[0]?.pose ?? null });
  }
  return out;
}

export function controlesDe(tabla, mg, tipo, control) {
  return (tipo === '1c3' ? [0, 2] : [0]).flatMap((rol) => {
    const r = tabla.minijuego(mg, rol);
    if (!r) return [];
    return [{ titulo: tipo === '1c3' ? (rol ? 'Equipo de tres' : 'En solitario') : '', pose: poseDe(r, control),
      filas: filasDe(r, control), pista: pistaDe(r, control) }];
  });
}

function guia(tabla, { mg, nombre }, tipo) {
  return sheet((cerrar) => {
    const detalles = h('div.im-guia', { 'aria-live': 'polite' });
    const control = h('select.input', { 'aria-label': 'Tipo de control', onchange: actualizar },
      Object.entries(NOMBRE_CONTROL).map(([value, texto]) => h('option', { value }, texto)));
    control.value = matchMedia('(pointer:coarse)').matches ? 'tactil' : 'teclado';
    function actualizar() {
      detalles.replaceChildren(...controlesDe(tabla, mg, tipo, control.value).map(({ titulo, pose, filas, pista }) =>
        h('section', titulo && h('h3', titulo), pose && h('p', pose),
          h('dl', filas.map(({ que, como }) => [h('dt', que), h('dd', como.map((c) => h('kbd', c.t)))])), pista && h('p', pista))));
    }
    actualizar();
    return [h('h2.panel-title', nombre), control, detalles, h('button.btn', { type: 'button', onclick: () => cerrar() }, 'Cerrar')];
  }, { label: 'Controles de ' + nombre });
}

const CSS = `
.im{width:min(1160px,100%);margin:auto;display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:clamp(16px,3vw,40px);align-items:center;--acento:var(--sky-700);--suave:var(--sky-100)}
.im[data-grupo="1c3"]{--acento:#884005;--suave:var(--sun-soft)}
.im[data-grupo="1c1"]{--acento:#136537;--suave:var(--ok-bg)}
.im button{min-height:44px;min-width:44px;touch-action:manipulation;cursor:pointer}
.im button:focus-visible{outline:3px solid var(--ink);outline-offset:4px}
.im svg{display:block;width:22px;height:22px}
.im-catalogo,.im-ficha{min-width:0;display:grid;gap:var(--s4)}
.im-tipos,.im-pag,.im-acciones,.im-enlaces{display:flex;align-items:center;gap:var(--s2)}
.im-tipos{border-radius:var(--r-m);padding:4px;background:var(--paper);box-shadow:var(--sh-1);gap:2px}
.im-tipos button,.im-enlaces button,.im-carta{font:inherit;font-weight:800;border:0;background:transparent;color:var(--ink)}
.im-tipos button{flex:1;font-size:clamp(.82rem,1.36vw,1rem);padding:4px;border-radius:var(--r-s);line-height:1.2;transition:background var(--t-fast)}
.im-tipos button:first-child{flex:1.55}
.im-tipos [aria-selected=true],.im-acciones .im-local{background:var(--acento);color:var(--paper)}
.im-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--s3);grid-template-rows:repeat(2,1fr)}
.im-carta{position:relative;display:grid;align-content:start;padding:5px;border-radius:var(--r-s);background:var(--paper);box-shadow:var(--sh-1);transition:transform var(--t-med) var(--spring-soft)}
.im-carta[aria-pressed=true]{box-shadow:0 0 0 3px var(--acento),var(--sh-2);background:var(--suave);color:var(--acento);transform:translateY(-2px)}
.im-carta:active{transform:scale(.97)}
.im-carta[aria-pressed=true]::after{content:'✓';position:absolute;right:0;top:0;display:grid;place-items:center;width:26px;height:26px;background:var(--acento);color:var(--paper);border-radius:0 var(--r-xs) 0 var(--r-xs)}
.im-carta b{display:grid;place-items:center;min-height:2.5em;margin:5px 0 1px;font-size:clamp(.78rem,1.2vw,1rem);line-height:1.2;overflow-wrap:anywhere}
.im-foto,.im-video{position:relative;display:grid;place-items:center;overflow:hidden;border-radius:var(--r-xs);aspect-ratio:16/9;width:100%;background:linear-gradient(145deg,var(--suave),var(--paper));color:var(--acento)}
.im-foto img,.im-video img,.im-video video{position:absolute;inset:0;width:100%;height:100%;object-fit:fill}
.im-pag{justify-content:center;gap:var(--s4);font-weight:800}
.im-pag output{font-size:.94rem;min-width:6.8em;text-align:center}
.im-pag .icon-btn{width:44px;height:44px;color:var(--acento)}
.im-ficha.panel{padding:clamp(12px,1.7vw,22px);gap:var(--s3);box-shadow:var(--sh-2)}
.im-ficha h2{font-size:clamp(1.25rem,2.15vw,1.75rem);line-height:1.2;letter-spacing:-.025em;margin:2px 0 0}
.im-ficha small{overflow-wrap:anywhere;color:var(--acento);font-size:.9rem;font-weight:800}
.im-video{border-radius:var(--r-s)}
.im-video button{position:absolute;bottom:6px;right:6px;border:2px solid var(--paper);background:var(--ink);color:var(--paper);border-radius:50%;display:grid;place-items:center}
.im-video button:focus-visible{outline-color:var(--paper);outline-offset:-5px}
.im-enlaces{justify-content:space-between;border-block:1px solid var(--line)}
.im-enlaces button{color:var(--acento);display:flex;align-items:center;justify-content:center;gap:6px;padding:4px;font-size:.92rem}
.im-enlaces button:last-child svg{color:#965300}
.im-acciones .btn{flex:1;padding:0 8px;gap:6px;font-size:1rem}
.im-acciones .im-local{box-shadow:inset 0 -3px 0 rgba(0,0,0,.18),var(--sh-1)}
.im-guia dl{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:8px}
.im-guia dd{display:flex;gap:6px;flex-wrap:wrap;justify-content:end;margin:0}
.im-guia kbd{border-radius:8px;padding:3px 8px;font:inherit;font-weight:800;background:var(--sky-100);color:var(--sky-700)}
.im-guia h3,.im-guia p{margin:4px 0}
@media(max-width:900px){.im{gap:var(--s3)}.im-grid{gap:var(--s2)}.im-carta{padding:3px}.im-enlaces button{font-size:.82rem}.im-catalogo{gap:var(--s3)}}
@media(max-width:719px) and (orientation:portrait),(max-width:610px){
  .im{grid-template-columns:minmax(0,1fr);max-width:490px;gap:var(--s2)}
  .im-catalogo,.im-ficha.panel{gap:var(--s2)}.im-carta b{font-size:clamp(.72rem,3.2vw,.9rem)}
  .im-tipos button{font-size:.8rem}.im-pag{gap:var(--s2)}.im-carta[aria-pressed=true]::after{width:21px;height:21px}
  .im-ficha h2{font-size:1.15rem}.im-ficha small{font-size:.8rem}.im-acciones .btn{font-size:.92rem}
  .im-ficha.panel{padding:10px}.im-enlaces button{padding:2px}.im-video{max-height:23dvh;justify-self:center;width:auto;max-width:100%;height:clamp(112px,22dvh,240px)}
}
@media(max-height:520px) and (min-width:611px){
  .screen[data-isla=minijuegos]{padding-bottom:calc(10px + var(--safe-b))}
  .im{max-width:940px;grid-template-columns:1.15fr 1fr}.im-catalogo,.im-ficha.panel{gap:6px}.im-ficha.panel{padding:8px}
  .im-ficha h2{font-size:1.05rem}.im-ficha small,.im-tipos button,.im-carta b{font-size:.76rem}
  .im-carta b{margin:2px 0}.im-carta{padding:2px}.im-foto{aspect-ratio:auto;height:clamp(42px,14dvh,74px)}
  .im-video{justify-self:center;height:clamp(88px,30dvh,150px);width:auto;max-width:100%}
  .im-acciones .btn{--b-h:44px;font-size:.9rem}.im-enlaces button{font-size:.8rem}
}
@media(max-height:520px),(max-width:719px){.screen[data-isla=minijuegos]{padding-top:calc(var(--safe-t) + 6px)}.screen[data-isla=minijuegos] .topbar{margin-bottom:8px}}
@media(prefers-reduced-motion:reduce){.im button{transition:none;transform:none!important}}
`;

function montarVista(marco) {
  const reducir = matchMedia('(prefers-reduced-motion: reduce)');
  let pausa = reducedMotion() || navigator.connection?.saveData, visible = false, video, demora;
  const boton = h('button', { type: 'button', onclick: () => { pausa = !pausa; actualizar(); } });
  function pintar() {
    const texto = pausa ? 'Reproducir vista previa' : 'Pausar vista previa';
    boton.setAttribute('aria-label', texto);
    boton.title = texto;
    boton.replaceChildren(pausa ? icono(I.play) : h('b', { 'aria-hidden': 'true' }, 'Ⅱ'));
  }
  function actualizar() {
    clearTimeout(demora);
    pintar();
    if (!video) return;
    if (!visible || document.hidden || pausa) { video.pause(); return; }
    const actual = video;
    demora = setTimeout(() => {
      if (!actual.src) actual.src = actual.dataset.url;
      actual.play().catch(() => {
        if (actual === video && visible && !document.hidden && !actual.error) { pausa = true; pintar(); }
      });
    }, 160);
  }
  const observar = new IntersectionObserver(([e]) => { visible = e.isIntersecting; actualizar(); });
  observar.observe(marco);
  const reducirAhora = () => { if (reducir.matches) { pausa = true; actualizar(); } };
  reducir.addEventListener('change', reducirAhora);
  document.addEventListener('visibilitychange', actualizar);
  function soltar() {
    clearTimeout(demora);
    if (!video) return;
    const anterior = video;
    video = null;
    anterior.pause();
    anterior.removeAttribute('src');
    anterior.load();
  }
  return {
    ver(mg) {
      soltar();
      const clip = h('video', { muted: true, loop: true, playsInline: true, preload: 'none', 'aria-hidden': 'true',
        'data-url': BASE + 'mg' + mg + '.mp4', poster: BASE + 'mg' + mg + '.webp',
        onerror: () => {
          if (video === clip) { clip.hidden = true; boton.hidden = true; }
        } });
      clip.defaultMuted = true;
      video = clip;
      boton.hidden = false;
      marco.replaceChildren(icono(I.play), foto(mg), clip, boton);
      actualizar();
    },
    destroy() {
      observar.disconnect();
      document.removeEventListener('visibilitychange', actualizar);
      reducir.removeEventListener('change', reducirAhora);
      soltar();
    },
  };
}

function elegirModo(app) {
  const opcion = (modo, nombre, detalle, glifo, fotos, ir) => h('button.tile.im-modo', {
    type: 'button', ['data-isla-' + modo]: '', onclick: () => { sound.play('decide'); ir(); },
  },
  h('span.im-postales', { 'aria-hidden': 'true' }, fotos.map(foto)),
  h('span.im-pie', icono(glifo), h('span', h('strong', nombre), h('span', detalle)), icono(I.next)));
  const local = opcion('local', 'Local', 'De 1 a 4 en la misma pantalla.', I.users, [401, 403, 400], () => app.go('islaPrep', { modo: 'minijuegos' }));
  const online = opcion('en-linea', 'En línea', 'Crea una sala o únete a otra.', I.globe, [404, 405, 402], () => app.go('islaOnline', { modo: 'minijuegos' }));
  const el = h('main.screen.wii-bg', { 'data-isla': 'minijuegos' }, topbar(app, { title: 'Minijuegos', iconSvg: I.play }),
    h('style', `
.im-modos{width:min(900px,100%);margin:auto;display:grid;gap:clamp(20px,3vw,32px);grid-template-columns:repeat(2,minmax(0,1fr))}
.im-modos h2{grid-column:1/-1;text-align:center;font-size:clamp(1.25rem,3vw,2rem);letter-spacing:-.025em;text-wrap:balance}
.im-modo.tile{--tono:var(--sky-700);--cielo:#99dafa;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto 1fr;align-items:stretch;gap:0;border:4px solid var(--paper);padding:0;text-align:left;border-radius:var(--r-l);overflow:hidden}
.im-modo[data-isla-en-linea]{--tono:#11673d;--cielo:#92debd}
.im-modo:focus-visible{transform:none;outline:3px solid var(--tono);outline-offset:4px}
.im-postales{display:grid;place-items:center;isolation:isolate;overflow:hidden;width:100%;aspect-ratio:2.1;background:radial-gradient(ellipse at 50% 115%,var(--paper),transparent 83%),linear-gradient(160deg,var(--cielo),color-mix(in srgb,var(--cielo),var(--paper) 40%))}
.im-postales img{grid-area:1/1;width:54%;aspect-ratio:16/9;object-fit:fill;border:4px solid var(--paper);border-radius:var(--r-s);box-shadow:var(--sh-2)}
.im-postales img:first-child{transform:translate(-54%,12%) rotate(-12deg)}
.im-postales img:nth-child(2){transform:translate(54%,12%) rotate(12deg)}
.im-postales img:last-child{transform:translateY(-6%)}
.im-pie{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:var(--s3);padding:clamp(14px,2vw,24px);background:var(--paper);color:var(--tono)}
.im-pie>span:first-child{display:grid;place-items:center;width:clamp(44px,5vw,62px);aspect-ratio:1;border-radius:50%;background:var(--tono);color:var(--paper)}
.im-pie svg{width:24px;height:24px;display:block}
.im-pie strong{display:block;font-size:clamp(1.3rem,2.3vw,1.7rem);line-height:1.2;margin-bottom:4px}
.im-pie span span{color:var(--ink-2);font-weight:600;font-size:.98rem}
@media(max-width:680px) and (orientation:portrait),(max-width:520px){
 .im-modos{grid-template-columns:1fr;max-width:410px}.im-postales{aspect-ratio:2.65;max-height:19dvh}.im-postales img{width:48%}
 .im-pie{padding:12px;gap:10px}.im-pie span span{font-size:.9rem}
}
@media(max-height:500px) and (min-width:521px){
 .im-modos{max-width:720px;gap:18px}.im-postales{aspect-ratio:2.8;max-height:32dvh}.im-postales img{width:46%}
 .im-pie{gap:8px;padding:10px}.im-pie span span{font-size:.84rem}
}
@media(prefers-reduced-motion:reduce){.im-modo.tile{transition:none;transform:none}}
    `), h('div.im-modos', { 'data-isla-minijuegos': 'modo' }, h('h2', '¿Dónde quieres jugar?'), local, online));
  return { el, focus: () => local.focus({ preventScroll: true }) };
}

export function renderIslaMinijuegos(app, params = {}) {
  musicaIsla();
  if (!params.asientos) return elegirModo(app);
  const vista = selectorMinijuegos(app, params);
  return { ...vista, el: h('main.screen.wii-bg', { 'data-isla': 'minijuegos' },
    topbar(app, { title: 'Minijuegos · Local', iconSvg: I.users }), vista.el) };
}

export function detalleLocal(asientos, tipo) {
  const { activos } = repartoLocal(asientos, tipo);
  const personas = activos.filter((i) => asientos[i].humano);
  const nombre = (i) => asientos[i].nombre || 'J' + (i + 1);
  if (tipo === '1c3') return nombre(activos[0]) + ' juega en solitario';
  if (tipo === '1c1') return nombre(activos[0]) + ' contra ' + (personas.length === 2 ? nombre(activos[1]) : 'CPU');
  const n = personas.length;
  return (n === 1 ? '1 persona' : n + ' personas') + (n < 4 ? ' y ' + (4 - n) + ' CPU' : '');
}

// La sala conserva su conexión, incluso mientras el anfitrión recorre las tarjetas.
export function selectorMinijuegos(app, { asientos, nivel, sala, confirmar }) {
  const cuerpo = h('div', { 'data-isla-minijuegos': 'cargando' });
  if (!document.getElementById('isla-catalogo-css')) document.head.append(h('style', { id: 'isla-catalogo-css' }, CSS));
  let actualizar = () => {};
  const abortar = new AbortController();
  let vista, demoraRaton;
  const foco = () => cuerpo.querySelector('[data-mg][aria-pressed=true], [data-reintentar]')?.focus({ preventScroll: true });

  function montar(datos) {
    const tabla = crearTabla(datos), lista = listaPorTipo(datos);
    const grupos = TIPOS.filter((t) => lista[t.tipo].length);
    if (!grupos.length) throw new Error('Catálogo vacío');
    let ultimo;
    try { ultimo = Number(sessionStorage.getItem(CLAVE)); } catch { /* almacenamiento desactivado */ }
    if (sala?.mg) ultimo = sala.mg;
    if (sala?.players.length > 2 && ultimo < 200) ultimo = null;
    let grupo = grupos.find((g) => lista[g.tipo].some((m) => m.mg === ultimo)) ?? grupos[0];
    let pagina = Math.floor(Math.max(0, lista[grupo.tipo].findIndex((m) => m.mg === ultimo)) / POR_PAGINA);
    let actual;
    const titulo = h('h2'), tipo = h('small'), video = h('div.im-video');
    vista = montarVista(video);
    const controles = h('button', { type: 'button', 'data-mando-x': 'Controles', onclick: () => guia(tabla, actual, grupo.tipo) }, icono(I.eye), 'Controles');
    const marcas = h('button', { type: 'button', 'data-mando-y': 'Récords', onclick: () => abrirRanking(app, actual.mg) }, icono(I.trophy), 'Récords por Mii');
    function lanzar() {
      sound.play('decide');
      try { sessionStorage.setItem(CLAVE, String(actual.mg)); } catch { /* almacenamiento desactivado */ }
      if (sala) return confirmar?.(actual.mg);
      const { partida } = repartoLocal(asientos, grupo.tipo);
      app.go('islaPlay', { asientos: partida, nivel, mg: actual.mg, tipo: grupo.tipo });
    }
    const jugadores = h('button.btn.btn--light', { type: 'button', onclick: () => app.back() },
      icono(sala ? I.back : I.users), sala ? 'Volver a la sala' : 'Jugadores');
    const mira = sala && !confirmar;
    const accion = h('button.btn.im-local', { type: 'button', 'data-isla-lanzar': '', onclick: lanzar },
      icono(sala ? I.check : I.play), sala ? 'Elegir' : 'Jugar');
    accion.hidden = !!mira;
    actualizar = () => {
      const cupo = grupo.tipo === '1c1' ? 2 : 4;
      const lleno = sala && sala.players.length > cupo;
      accion.disabled = !!mira || !LISTOS.has(actual.mg) || !!lleno;
      tipo.textContent = grupo.titulo + ' · ' + (sala ? (lleno ? 'Máximo 2 en la sala' : 'Sala ' + sala.code) : detalleLocal(asientos, grupo.tipo));
    };
    const ficha = h('section.panel.im-ficha', { 'aria-label': 'Minijuego seleccionado' },
      h('div', { 'aria-live': 'polite', 'aria-atomic': 'true' }, tipo, titulo), video,
      h('div.im-enlaces', controles, marcas), h('div.im-acciones', jugadores, accion));
    const rejilla = h('div.im-grid', { role: 'group', 'aria-label': 'Elige un minijuego', onkeydown: (e) => {
      const salto = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -3, ArrowDown: 3 }[e.key];
      if (!salto) return;
      e.preventDefault();
      const i = [...rejilla.children].indexOf(e.target) + salto;
      if (i >= 0 && i < rejilla.childElementCount) rejilla.children[i].focus();
      else if (i >= rejilla.childElementCount && pagina + 1 < paginas()) mover(1, true);
      else if (i < 0 && pagina > 0) mover(-1, true);
    } });
    const paginas = () => Math.ceil(lista[grupo.tipo].length / POR_PAGINA);
    const indicador = h('output', { 'aria-live': 'polite' });
    const flecha = (dir, texto, dibujo) => h('button.icon-btn', { type: 'button', 'aria-label': texto, onclick: () => mover(dir) }, icono(dibujo));
    const paginador = h('div.im-pag', flecha(-1, 'Página anterior', I.back), indicador, flecha(1, 'Página siguiente', I.next));
    const tabs = grupos.map((t) => h('button', { type: 'button', role: 'tab', 'data-tipo': t.tipo, 'aria-controls': 'im-lista',
      id: 'im-tab-' + t.tipo, onclick: () => {
        if (grupo === t) return;
        grupo = t; pagina = 0; pintar();
      } }, t.titulo));
    const tipos = h('div.im-tipos', { role: 'tablist', 'aria-label': 'Tipo de partida', onkeydown: (e) => {
      const n = tabs.length, i = tabs.indexOf(e.target);
      const j = { ArrowLeft: (i + n - 1) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1 }[e.key];
      if (j != null) { e.preventDefault(); tabs[j].click(); tabs[j].focus(); }
    } }, tabs);
    const panel = h('div.im-catalogo', { role: 'tabpanel', id: 'im-lista' }, rejilla, paginador);

    function elegir(m) {
      clearTimeout(demoraRaton);
      if (actual === m) return;
      actual = m;
      for (const b of rejilla.children) {
        const si = Number(b.dataset.mg) === m.mg;
        b.setAttribute('aria-pressed', String(si));
        b.tabIndex = si ? 0 : -1;
      }
      titulo.textContent = m.nombre;
      actualizar();
      vista.ver(m.mg);
    }
    function carta(m) {
      return h('button.im-carta', { type: 'button', 'data-mg': m.mg, 'aria-disabled': LISTOS.has(m.mg) ? null : 'true',
        onfocus: () => elegir(m), onpointermove: (e) => {
          // Abrir el catálogo bajo el cursor quieto no debe cambiar la selección anterior.
          if (e.pointerType !== 'mouse' || actual === m) return;
          clearTimeout(demoraRaton);
          demoraRaton = setTimeout(() => elegir(m), 180);
        }, onpointerleave: () => clearTimeout(demoraRaton),
        onclick: (e) => {
          elegir(m);
          if (e.detail === 0) (accion.disabled ? jugadores : accion).focus();
          else if (matchMedia('(max-width:719px)').matches) ficha.scrollIntoView({ block: 'nearest' });
        } }, h('span.im-foto', icono(I.play), foto(m.mg)), h('b', m.nombre, LISTOS.has(m.mg) ? '' : ' · Pronto'));
    }
    function mover(dir, enfocar = false) {
      pagina = (pagina + dir + paginas()) % paginas();
      pintar();
      if (enfocar) rejilla.children[dir > 0 ? 0 : rejilla.childElementCount - 1].focus();
    }
    function pintar(preferido) {
      cuerpo.dataset.grupo = grupo.tipo;
      tabs.forEach((t, i) => {
        const activo = grupo === grupos[i];
        t.setAttribute('aria-selected', String(activo)); t.tabIndex = activo ? 0 : -1;
        if (activo) panel.setAttribute('aria-labelledby', t.id);
      });
      const desde = pagina * POR_PAGINA, juegos = lista[grupo.tipo].slice(desde, desde + POR_PAGINA);
      rejilla.replaceChildren(...juegos.map(carta));
      indicador.textContent = 'Página ' + (pagina + 1) + ' de ' + paginas();
      paginador.hidden = paginas() === 1;
      actual = null;
      elegir(juegos.find((m) => m.mg === preferido) ?? juegos[0]);
    }
    cuerpo.className = 'im';
    cuerpo.replaceChildren(h('div.im-catalogo', tipos, panel), ficha);
    cuerpo.dataset.islaMinijuegos = 'lista';
    pintar(ultimo);
    if (document.activeElement === document.body || cuerpo.contains(document.activeElement)) foco();
  }

  async function cargar() {
    cuerpo.dataset.islaMinijuegos = 'cargando';
    cuerpo.replaceChildren(h('p.mode-desc', { role: 'status' }, 'Cargando minijuegos…'));
    try {
      const r = await fetch('/assets/isla/input/minijuegos.json', { signal: abortar.signal });
      if (!r.ok) throw new Error(String(r.status));
      const datos = await r.json();
      if (!abortar.signal.aborted) montar(datos);
    } catch {
      if (abortar.signal.aborted) return;
      vista?.destroy();
      cuerpo.dataset.islaMinijuegos = 'error';
      cuerpo.replaceChildren(h('p.mode-desc', { role: 'alert' }, 'No se pudo cargar la lista de minijuegos.'),
        h('button.btn', { type: 'button', 'data-reintentar': '', onclick: cargar }, 'Reintentar'));
      foco();
    }
  }
  cargar();
  return { el: cuerpo, focus: foco, actualizar(estado) { sala = estado; actualizar(); }, destroy() { clearTimeout(demoraRaton); abortar.abort(); vista?.destroy(); } };
}
