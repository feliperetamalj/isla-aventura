// Isla Aventura en línea: entrar y la sala (docs/isla/EN-LINEA.md), con el molde de Tanques BR (tanques/shell/brSala.js) y los paneles
// comunes de shell/online.js: crear (pública, amigos, privada), entrar con código, salas abiertas y volver a la partida en curso; la sala con
// una caja por asiento (Mii, listo, ping), «Tu control», invitar amigos y «Estoy listo» / «Comenzar». Los asientos libres los juega la CPU
// del juego. Una sala es de Isla Aventura o de Minijuegos (`modo`): en ésta el anfitrión elige el minijuego y cada partida es solo ése. Al il.start abre islaPlay con los asientos de la partida y { enLinea: { start, yo, reanudar } } (net/enlinea.js).
import { h, stagger } from '../../shell/dom.js';
import { I } from '../../shell/icons.js';
import { topbar, toast } from '../../shell/chrome.js';
import { controlSala } from '../../shell/controlSala.js';
import { miiFace } from '../../shell/miiface.js';
import { pingChip } from '../../shell/pingChip.js';
import { getPairing } from '../../shell/pairing.js';
import { controlEn, fuentesDe } from '../../fifa/shell/puestos.js';
import { invitable, presenceText } from '../../shell/friends.js';
import { panelCrear, panelCodigo, panelSalas, VIS } from '../../shell/online.js';
import { NIVELES, NIVEL_BASE } from '../shell/arranque.js';
import { minijuegos, selectorMinijuego, TIPOS } from '../shell/selector-minijuego.js';
import { LISTOS } from '../input/tabla.js';
import { motorEnLinea } from './version.js';

const N = 4;
const nombre = (p) => p?.name || p?.username || '—';
const foto = (mg) => h('img.il-foto', { src: `/assets/isla/previas/mg${mg}.webp`, alt: '', decoding: 'async', onerror: (e) => e.target.remove() });
const CSS = `
.il-minis.page{grid-template-columns:minmax(0,1fr);gap:var(--s3);padding-bottom:calc(var(--safe-b) + 64px)}
.il-minis>.panel{min-width:0;padding:var(--s4)}
.il-minis .il-ficha{display:flex;gap:var(--s3);align-items:center}
.il-minis .il-foto{width:clamp(72px,26%,150px);aspect-ratio:16/9;object-fit:fill;border-radius:var(--r-s);box-shadow:var(--sh-1)}
.il-minis .il-ficha>div{min-width:0;flex:1;display:grid;gap:var(--s2)}
.il-minis .il-ficha p{font-weight:800;color:var(--sky-700);margin:0;overflow-wrap:anywhere}
.il-minis .meta,.il-minis .empty-seat{color:var(--ink-2)}
.il-minis [data-isla-puestos]{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--s2)}
.il-minis [data-isla-accion]{width:min(100%,360px)}
.il-minis .btn--sky{background:var(--sky-700);color:var(--paper)}
.il-minis button:focus-visible,.il-minis select:focus-visible{outline:3px solid var(--sky-700);outline-offset:3px}
.il-minis .lobby-seat{padding:var(--s3) var(--s1);gap:var(--s1);border-radius:var(--r-m)}
.il-minis .lobby-seat .status-chip{height:auto;min-height:26px;white-space:normal;overflow-wrap:anywhere}
.il-minis .status-chip.ok{color:color-mix(in srgb,var(--ink) 60%,var(--ok))}
.il-minis .status-chip.wait::before{animation:none}
.il-minis .lobby-seat>div{max-width:100%}
.il-minis .lobby-seat.ready{background:var(--ok-bg)}
.il-minis .lobby-seat.empty-seat{align-content:center}
.il-minis .segmented button{padding-inline:3px;overflow-wrap:anywhere}
.il-minis select{min-width:0;max-width:100%}
.il-minis .il-volver:empty{display:none}
@media(min-width:700px){.il-minis [data-isla-puestos][data-cupos="4"]{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media(min-width:900px){
  .il-minis.page{width:min(100%,1080px);grid-template-columns:minmax(0,3fr) minmax(0,2fr);align-items:start}
  .il-minis>.il-ancho,.il-minis>.il-volver{grid-column:1/-1}
}
@media(max-width:480px){
  .il-minis>.panel{padding:var(--s3)}.il-minis .il-ficha{gap:var(--s2)}
  .il-minis .add-friend{flex-wrap:wrap}.il-minis .add-friend input{min-width:120px}
  .il-minis .btn{min-width:44px;padding-inline:var(--s3)}
  .il-minis .lobby-code{gap:var(--s2)}.il-minis .lobby-code .code{font-size:1.5rem}
}
`;

// asientos de la pantalla del juego (formato de shell/asientos.js) a partir de il.start: todos tienen los mismos Mii en el mismo orden (la
// base de Mii del juego sale igual en cada pantalla); solo el propio lleva control
export function asientosDe(start, yo, control) {
  return start.asientos.map((a, s) => (a.cpu ? { humano: false, control: null, mii: null, nombre: null, slot: s + 1 }
    : { humano: true, control: s === yo ? control : null, mii: a.mii ?? null, nombre: nombre(a), slot: 1, tipo: 'cuenta', username: a.username }));
}

// el control de esta persona (puesto 1 del shell). Un mando PS/Xbox y un Wii Remote ocupan el puesto igual que un celular (connected), pero el
// mando entra al juego por otro camino (shell/play.js conectarControles): hay que decir cuál es
export function controlPropio(app, tactil = matchMedia('(pointer: coarse)').matches) {
  const c = controlEn(1, fuentesDe(app));
  return c === 'nunchuk' ? 'wiimote' : c ?? (getPairing(app).connected(1) ? 'celular' : tactil ? 'tactil' : 'teclado');
}

// motor = el de esta pantalla. Al empezar ya es el de la sala (il.join lo exige); al volver tras recargar puede haberse instalado otro, que no lee
// el estado de la partida: el asiento queda para la CPU en vez de esperar la gracia. Sin «:» no se supo cuál es y se intenta igual
function jugar(app, start, motor, reanudar = false) {
  if (reanudar && motor?.includes(':') && (start.motor ?? null) !== motor) {
    app.ws.send({ t: 'il.leave' });
    toast('El juego se actualizó y ya no puedes volver a esa partida. La CPU juega por ti.', { timeout: 8000 });
    app.go('islaOnline', start.mg ? { modo: 'minijuegos' } : {}, { replace: true });
    return;
  }
  const yo = start.asientos.findIndex((a) => a.username === app.user.username);
  app.go('islaPlay', { asientos: asientosDe(start, yo, controlPropio(app)), enLinea: { start, yo, code: start.code, reanudar }, ...(start.mg ? { mg: start.mg } : {}) }, { replace: true });
}

// Las salas de Isla no tienen fila ni espectadores. Mostramos solo las que aceptan otra persona.
function salasMinijuegos({ cargar, abrir }) {
  const lista = h('ul.list', { 'aria-live': 'polite' });
  let revision = 0, anterior;
  async function actualizar() {
    const turno = ++revision, salas = (await cargar()).filter((s) => s.canPlay);
    const juegos = salas.length ? await minijuegos().catch(() => []) : [];
    const firma = JSON.stringify([salas, juegos.length]);
    if (turno !== revision || firma === anterior) return;
    anterior = firma;
    const foco = lista.contains(document.activeElement) && document.activeElement.dataset.unirse;
    lista.replaceChildren(...salas.map((s) => {
      const juego = juegos.find((m) => m.n === s.mg);
      return h('li.row', miiFace(s.host.mii, { name: nombre(s.host), size: 44 }),
        h('div.grow', h('div.name', nombre(s.host)), h('div.meta', `${juego?.nombre ?? (s.mg ? 'Minijuego ' + s.mg : 'Por elegir')} · ${s.players}/${s.maxJugadores}`)),
        h('button.btn.btn--small', { type: 'button', 'data-unirse': s.code, 'aria-label': 'Unirme a la sala de ' + nombre(s.host), onclick: () => abrir(s) }, 'Unirme'));
    }));
    if (!salas.length) lista.append(h('li.meta', 'No hay salas con cupos. Puedes crear una o entrar con un código.'));
    if (foco) ([...lista.querySelectorAll('button')].find((b) => b.dataset.unirse === foco) ?? refrescar).focus({ preventScroll: true });
  }
  const refrescar = h('button.btn.btn--ghost.btn--small', { type: 'button', onclick: actualizar, 'aria-label': 'Actualizar salas' }, h('span.glyph', { svg: I.refresh }));
  const el = h('section.panel.il-ancho', h('h2.section-title', 'Salas abiertas', refrescar), lista);
  actualizar();
  const timer = setInterval(actualizar, 5000);
  return { el, destroy() { revision++; clearInterval(timer); } };
}

export function renderIslaOnline(app, { modo = 'aventura', mg, nombre: titulo } = {}) {
  const sueltos = modo === 'minijuegos';
  const ws = app.ws;
  const seleccionado = sueltos && LISTOS.has(mg);
  const volver = h('div.il-volver'), motor = motorEnLinea();
  let partida, espera;
  // partida en curso de esta cuenta (se recargó la página): volver antes de que venza la gracia del servidor (60 s)
  const cargar = () => new Promise((res) => {
    const t = setTimeout(() => { off(); res([]); }, 3000);
    const off = ws.on('il.salas', (m) => {
      clearTimeout(t); off();
      const cambio = partida?.code !== m.mia?.code || partida?.partida !== m.mia?.partida || espera !== m.espera;
      partida = m.mia;
      espera = m.espera;
      if (cambio) volver.replaceChildren(...(partida ? [h('section.panel', { style: { display: 'grid', gap: '10px', textAlign: 'center' } }, h('h2.section-title', 'Tienes una partida en curso'),
        h('button.btn.btn--sky', { type: 'button', 'data-isla-volver': partida.code, onclick: async () => jugar(app, partida, await motor, true) }, h('span.glyph', { svg: I.play }), 'Volver a la partida · ' + partida.code))]
        : espera && sueltos ? [h('button.btn.btn--block', { type: 'button', onclick: () => app.go('islaSala', { join: espera, modo }) }, 'Volver a mi sala · ' + espera)] : []));
      res((m.salas ?? []).filter((r) => (r.modo ?? 'aventura') === modo));
    });
    try { ws.send({ t: 'il.list' }); } catch { /* sin conexión: se reintenta */ }
  });
  const crear = panelCrear((create) => app.go('islaSala', { create, modo, ...(seleccionado ? { mg } : {}) }));
  if (seleccionado) crear.el.firstChild.after(h('div.il-ficha', foto(mg), h('div', h('p', titulo || 'Minijuego ' + mg), h('span.meta', mg < 200 ? '1 o 2 personas' : 'De 1 a 4 personas'))));
  crear.create.setAttribute('data-isla-crear', '');
  const codigo = panelCodigo((join) => app.go('islaSala', { join, modo }), { inputAttrs: { 'data-isla-codigo-in': '' } });
  codigo.el.querySelector('button').setAttribute('data-isla-unirse', '');
  const salas = (sueltos ? salasMinijuegos : panelSalas)({ cargar, abrir: (r) => app.go('islaSala', { join: r.code, modo }) });
  salas.el.querySelector('ul').setAttribute('data-isla-salas', '');
  const el = h('main.screen.wii-bg', { 'data-isla-online': '' }, topbar(app, { title: sueltos ? 'Minijuegos en línea' : 'Isla Aventura en línea', iconSvg: I.globe }),
    sueltos && h('style', CSS),
    h('p.mode-desc', sueltos ? 'Crea una sala o únete a otra. La CPU ocupa los puestos libres.' : 'De 1 a 4 jugadores, cada uno desde su casa. La CPU del juego ocupa los asientos que sobran.'),
    stagger(h('div.page', { class: sueltos ? 'il-minis' : '' }, volver, crear.el, codigo.el, salas.el)));
  return { el, destroy: salas.destroy, focus: () => crear.create.focus({ preventScroll: true }) };
}

function vistaSala(app, { modo, listo, comenzar }) {
  const control = controlSala(app, { chipAttrs: { 'data-isla-control': '' } });
  const amigos = h('ul.list');
  let disponibles = [], presentes = new Set(), pendiente, consulta = 0, sala = null;
  const pings = new Map();
  function pintarAmigos() {
    amigos.replaceChildren(...disponibles.filter((f) => !presentes.has(f.username)).map((f) => h('li.row',
      miiFace(f.mii, { name: nombre(f), size: 40, presence: f.online ? 'online' : null }),
      h('div.grow', h('div.name', nombre(f)), h('div.meta', presenceText(f))),
      h('div.actions', h('button.btn.btn--small.btn--light', { type: 'button', 'data-isla-invitar': f.username, onclick: () => app.ws.send({ t: 'il.invite', username: f.username }) }, 'Invitar')))));
    if (!amigos.childElementCount) amigos.append(h('li.meta', 'No hay amigos disponibles. Comparte el código de la sala.'));
  }
  async function cargarAmigos() {
    const id = ++consulta;
    try {
      const { friends } = await app.api.friends();
      if (id !== consulta) return;
      disponibles = friends.filter(invitable);
      pintarAmigos();
    } catch {
      if (id === consulta) amigos.replaceChildren(h('li.meta', 'No se pudo cargar la lista de amigos.'));
    }
  }
  const refrescar = () => { clearTimeout(pendiente); pendiente = setTimeout(cargarAmigos, 250); };
  const offs = ['presence', 'friend.accepted', 'friend.removed', '_open'].map((t) => app.ws.on(t, refrescar));
  cargarAmigos();
  const codigo = h('span.code', { 'data-isla-codigo': '' }, '····');
  const etiqueta = h('span.meta', 'Código de la sala');
  const copiar = h('button.btn.btn--light.btn--small', { type: 'button', disabled: true, onclick: async () => {
    try { await navigator.clipboard.writeText(codigo.textContent); toast('Código copiado. Mándaselo a tus amigos.'); }
    catch { toast(codigo.textContent); }
  } }, h('span.glyph', { svg: I.link }), 'Copiar código');
  const cajas = Array.from({ length: N }, (_, i) => h('div.lobby-seat', { 'data-puesto': i }));
  const puestos = h('div', { 'data-isla-puestos': '' }, cajas);
  const aviso = h('p.meta', { 'aria-live': 'polite', style: { textAlign: 'center', margin: 0 } }, 'Conectando…');
  const accion = h('button.btn.btn--sky', { type: 'button', disabled: true, 'data-isla-accion': '' }, 'Esperando…');
  // nivel de la CPU: lo elige el anfitrión, las demás lo ven; sin asientos libres no hay CPU
  const niveles = NIVELES.slice(0, NIVEL_BASE + 1).map((texto, n) => h('button.btn.btn--small', { type: 'button', 'data-isla-nivel': n,
    style: { minHeight: '44px' }, onclick: () => app.ws.send({ t: 'il.nivel', nivel: n }) }, texto));
  const quienElige = h('p.meta', { style: { textAlign: 'center', margin: 0 } });
  const panelNivel = h('section.panel.il-ancho', { hidden: true, style: { display: 'grid', gap: '12px' } }, h('h2.section-title', 'Nivel de la CPU'),
    h('div', { role: 'group', 'aria-label': 'Nivel de la CPU', style: { display: 'flex', gap: '8px', justifyContent: 'center', flexWrap: 'wrap' } }, niveles), quienElige);
  // sala de Minijuegos: elige el anfitrión y los demás ven cuál es. Los nombres bajan con la sesión: hasta entonces no se puede elegir
  let nombres = null, selector = null;
  const elegido = h('p', { 'data-isla-minijuego': '', 'aria-live': 'polite' });
  const cajaSelector = h('div', { style: { minWidth: 0 } });
  const panelMinijuego = h('section.panel.il-ficha', { hidden: true, 'aria-label': 'Minijuego' }, h('div', elegido, cajaSelector));
  function traerNombres() {
    nombres = [];
    minijuegos().then((lista) => {
      nombres = lista;
      selector = selectorMinijuego({ lista, antes: [['', 'Elige un minijuego']], alElegir: (v) => {
        if (v) app.ws.send({ t: 'il.mg', mg: +v });
        else selector.value = String(sala.mg ?? '');
      }, attrs: { 'data-isla-elegir': '' } });
      cajaSelector.replaceChildren(selector);
      pintar();
    }).catch(() => { cajaSelector.replaceChildren(h('button.btn.btn--light', { type: 'button', onclick: traerNombres }, 'Reintentar')); });
  }
  function pintarMinijuego(host) {
    panelMinijuego.hidden = sala.modo !== 'minijuegos';
    titulo.textContent = panelMinijuego.hidden ? 'Sala de Isla Aventura' : 'Sala de Minijuegos';   // con el código se entra sin saber cuál es
    if (panelMinijuego.hidden) return;
    if (!nombres) traerNombres();
    const m = nombres.find((x) => x.n === sala.mg);
    if (panelMinijuego.dataset.prevista !== String(sala.mg)) {
      panelMinijuego.dataset.prevista = String(sala.mg);
      panelMinijuego.querySelector('img')?.remove();
      if (sala.mg) panelMinijuego.prepend(foto(sala.mg));
    }
    const texto = m ? `${m.nombre} · ${TIPOS[m.tipo]}` : sala.mg ? `Minijuego ${sala.mg}` : host ? 'Todavía no eliges.' : 'El anfitrión está eligiendo.';
    if (elegido.textContent !== texto) elegido.textContent = texto;
    cajaSelector.hidden = !host;
    if (!selector) return;
    selector.value = String(sala.mg ?? '');
    // navMando recorre las opciones individuales, sin consultar el optgroup.
    for (const op of selector.querySelectorAll('[data-tipo="1c1"] option')) op.disabled = sala.players.length > 2 || !LISTOS.has(+op.value);
  }
  const titulo = h('span', modo === 'minijuegos' ? 'Sala de Minijuegos' : 'Sala de Isla Aventura');
  const pagina = stagger(h('div.page',
      panelMinijuego,
      h('section.panel', { style: { display: 'grid', gap: '12px' } }, h('div.lobby-code', etiqueta, codigo, copiar)),
      h('section.panel.il-ancho', { style: { display: 'grid', gap: '12px' } }, h('h2.section-title', 'Jugadores'), puestos, aviso,
        h('div', { style: { display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' } }, accion)),
      panelNivel,
      control.el,
      h('section.panel', { style: { display: 'grid', gap: '12px' } }, h('h2.section-title', 'Invitar amigos'), amigos)));
  const el = h('main.screen.wii-bg', { 'data-isla-sala': '' }, topbar(app, { title: titulo, iconSvg: I.globe }), h('style', CSS), pagina);
  function actualizarPing(caja, p) {
    const chip = pingChip(pings.get(p.username), { 'data-isla-ping': p.username });
    caja.querySelector('[data-isla-ping]')?.remove();
    if (chip) caja.lastElementChild.append(chip);
  }
  function pintar() {
    if (!sala) return;
    const sueltos = sala.modo === 'minijuegos', cupos = sala.maxJugadores ?? N;
    pagina.classList.toggle('il-minis', sueltos);
    if (puestos.childElementCount !== cupos) puestos.replaceChildren(...cajas.slice(0, cupos));
    puestos.dataset.cupos = String(cupos);
    puestos.style.cssText = sueltos ? '' : 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(168px,100%),1fr));gap:var(--s3)';
    const yo = sala.players.find((p) => p.username === app.user.username);
    const host = sala.host === app.user.username;
    cajas.forEach((caja, i) => {
      // il.state viene ordenado por asiento; al empezar, el servidor junta a las personas antes de la CPU
      if (i >= cupos) return;
      const p = sala.players[i];
      const listoP = p && !p.reconectando && (p.ready || p.username === sala.host);
      caja.style.alignContent = sueltos && !p ? '' : 'start';
      caja.className = 'lobby-seat' + (!p ? ' empty-seat' : listoP ? ' ready' : '');
      caja.replaceChildren(...(!p ? [h('span.glyph', { svg: I.users, style: { width: '40px', height: '40px', opacity: .5 } }), h('strong', 'CPU'), h('span.meta', 'Asiento libre')]
        : [miiFace(p.mii, { name: nombre(p), size: 64 }), h('strong', nombre(p)),
          h('span.meta', [p.username === sala.host ? 'Anfitrión' : null, p.username === app.user.username ? 'Tú' : null].filter(Boolean).join(' · ') || ' '),
          h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' } },
            h(`span.status-chip.${listoP ? 'ok' : 'wait'}`, p.reconectando ? 'Reconectando…' : listoP ? '¡Listo!' : 'Preparándose'))]));
      if (p) actualizarPing(caja, p);
    });
    if (presentes.size !== sala.players.length || sala.players.some((p) => !presentes.has(p.username))) {
      presentes = new Set(sala.players.map((p) => p.username));
      pintarAmigos();
    }
    const faltan = sala.players.filter((p) => p.reconectando || (p.username !== sala.host && !p.ready)).length;
    const libres = cupos - sala.players.length;
    amigos.parentElement.hidden = sueltos && !libres;
    panelNivel.hidden = !libres;
    pintarMinijuego(host);
    const sinElegir = sala.modo === 'minijuegos' && !sala.mg;
    niveles.forEach((b, n) => { b.setAttribute('aria-pressed', String(n === sala.nivel)); b.classList.toggle('btn--sky', n === sala.nivel); b.classList.toggle('btn--light', n !== sala.nivel); b.disabled = !host; });
    quienElige.textContent = host ? 'Vale para los asientos que juegue la CPU.' : 'Lo elige el anfitrión.';
    etiqueta.textContent = 'Código de la sala · ' + VIS[sala.visibility].label;
    codigo.textContent = sala.code;
    copiar.disabled = false;
    aviso.textContent = sinElegir ? (host ? 'Elige un minijuego para comenzar.' : 'Falta que el anfitrión elija el minijuego.') : faltan ? 'Falta confirmar · ' + faltan : libres ? `La CPU ocupa ${libres === 1 ? 'el puesto libre' : `los ${libres} puestos libres`}` : '¡Todos listos!';
    accion.textContent = host ? 'Comenzar' : yo?.ready ? 'No estoy listo' : 'Estoy listo';
    accion.disabled = !yo || (host && (faltan > 0 || sinElegir));
    accion.onclick = () => (host ? comenzar() : listo(!yo.ready, sala.mg));
  }
  return { el, actualizar(s) { sala = s; if (selector) selector.disabled = false; pintar(); }, corte() {
    aviso.textContent = 'Reconectando a la sala…';
    accion.disabled = true;
    if (selector) selector.disabled = true;
  }, pings(lista) {
    pings.clear();
    for (const x of lista) pings.set(x.username, x.ms);
    sala?.players.forEach((p, i) => actualizarPing(cajas[i], p));
  }, destroy() {
    consulta++;
    clearTimeout(pendiente);
    offs.forEach((off) => off());
    control.destroy();
  } };
}

export function renderIslaSala(app, { create, join, modo = 'aventura', mg }) {
  const ws = app.ws;
  const vista = vistaSala(app, { modo, listo: (ready, juego) => ws.send({ t: 'il.ready', ready, ...(modo === 'minijuegos' ? { mg: juego } : {}) }), comenzar: () => ws.send({ t: 'il.start' }) });
  let codigo, jugando = false, motor = null, cerrada = false, enviado = false;
  ws.pingEvery?.(2000);
  const volver = () => app.go('islaOnline', { modo }, { replace: true });
  // En un corte antes del primer il.state todavía no hay código. Repetir la solicitud solo con la conexión abierta evita crear dos salas.
  function entrar() {
    if (cerrada || jugando || !motor || (ws.state && ws.state !== 'open')) return;
    enviado = true;
    if (codigo || !create) ws.send({ t: 'il.join', code: codigo || join, motor });
    else ws.send({ t: 'il.create', visibility: create, motor, modo, ...(modo === 'minijuegos' && mg ? { mg } : {}) });
  }
  const offs = [
    ws.on('il.state', ({ sala }) => {
      if (jugando) return;
      if (sala.status === 'playing') { ws.send({ t: 'il.list' }); return; }
      codigo = sala.code;
      modo = sala.modo ?? 'aventura';
      vista.actualizar(sala);
    }),
    ws.on('_clock', ({ rtt }) => { if (Number.isFinite(rtt)) ws.send({ t: 'il.ping', rtt: Math.round(rtt) }); }),
    ws.on('il.pings', (m) => vista.pings(m.pings ?? [])),
    ws.on('il.salas', ({ mia }) => { if (mia && !jugando) { jugando = true; jugar(app, mia, motor, true); } }),
    ws.on('il.start', (m) => { jugando = true; jugar(app, { ...m, code: codigo }, motor); }),
    ws.on('il.invited', (m) => { if (m.username) toast(m.delivered ? 'Invitación enviada.' : 'Ese amigo está desconectado.'); }),
    ws.on('_close', () => { if (!jugando && modo === 'minijuegos') vista.corte(); }),
    ws.on('_open', entrar),
    ws.on('error', (m) => {
      if (jugando) return;
      if (!codigo) enviado = false;
      if (m.message) toast(m.message, m.code === 'otro_motor' ? { timeout: 8000 } : {});   // son dos frases: no se alcanzan a leer en 3 s
      if (!codigo || ['sala_no_existe', 'sin_sala', 'otro_motor', 'sala_llena', 'sala_jugando'].includes(m.code)) volver();
    }),
  ];
  motorEnLinea().then((m) => { motor = m; entrar(); });
  return { el: vista.el, destroy() {
    cerrada = true;
    offs.forEach((off) => off());
    vista.destroy();
    if (!jugando) ws.pingEvery?.(null);
    if (!jugando && (codigo || (enviado && modo === 'minijuegos'))) ws.send({ t: 'il.leave' });
  } };
}
