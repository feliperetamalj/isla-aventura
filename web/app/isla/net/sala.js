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
import { motorEnLinea } from './version.js';

const N = 4;
const nombre = (p) => p?.name || p?.username || '—';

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
    app.go('islaOnline', {}, { replace: true });
    return;
  }
  const yo = start.asientos.findIndex((a) => a.username === app.user.username);
  app.go('islaPlay', { asientos: asientosDe(start, yo, controlPropio(app)), enLinea: { start, yo, code: start.code, reanudar }, ...(start.mg ? { mg: start.mg } : {}) }, { replace: true });
}

export function renderIslaOnline(app, { modo = 'aventura' } = {}) {
  const sueltos = modo === 'minijuegos';
  const ws = app.ws;
  const volver = h('div'), motor = motorEnLinea();
  // partida en curso de esta cuenta (se recargó la página): volver antes de que venza la gracia del servidor (60 s)
  const cargar = () => new Promise((res) => {
    const t = setTimeout(() => { off(); res([]); }, 3000);
    const off = ws.on('il.salas', (m) => {
      clearTimeout(t); off();
      volver.replaceChildren(...(m.mia ? [h('section.panel', { style: { display: 'grid', gap: '10px', textAlign: 'center' } }, h('h2.section-title', 'Tienes una partida en curso'),
        h('button.btn.btn--sky', { type: 'button', 'data-isla-volver': m.mia.code, onclick: async () => jugar(app, m.mia, await motor, true) }, h('span.glyph', { svg: I.play }), 'Volver a la partida · ' + m.mia.code))] : []));
      res((m.salas ?? []).filter((r) => (r.modo ?? 'aventura') === modo));
    });
    try { ws.send({ t: 'il.list' }); } catch { /* sin conexión: se reintenta */ }
  });
  const crear = panelCrear((create) => app.go('islaSala', { create, modo }));
  crear.create.setAttribute('data-isla-crear', '');
  const codigo = panelCodigo((join) => app.go('islaSala', { join, modo }), { inputAttrs: { 'data-isla-codigo-in': '' } });
  codigo.el.querySelector('button').setAttribute('data-isla-unirse', '');
  const salas = panelSalas({ cargar, abrir: (r) => app.go('islaSala', { join: r.code, modo }) });
  salas.el.querySelector('ul').setAttribute('data-isla-salas', '');
  const el = h('main.screen.wii-bg', { 'data-isla-online': '' }, topbar(app, { title: sueltos ? 'Minijuegos en línea' : 'Isla Aventura en línea', iconSvg: I.globe }),
    h('p.mode-desc', sueltos ? 'Un minijuego a la vez, cada uno desde su casa. El anfitrión elige cuál en la sala.' : 'De 1 a 4 jugadores, cada uno desde su casa. La CPU del juego ocupa los asientos que sobran.'),
    stagger(h('div.page', volver, crear.el, codigo.el, salas.el)));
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
  const cajas = Array.from({ length: N }, (_, i) => h('div.lobby-seat', { 'data-puesto': i, style: { alignContent: 'start' } }));
  const puestos = h('div', { 'data-isla-puestos': '', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(168px,100%),1fr))', gap: 'var(--s3)' } }, cajas);
  const aviso = h('p.meta', { 'aria-live': 'polite', style: { textAlign: 'center', margin: 0 } }, 'Conectando…');
  const accion = h('button.btn.btn--sky', { type: 'button', disabled: true, 'data-isla-accion': '' }, 'Esperando…');
  // nivel de la CPU: lo elige el anfitrión, las demás lo ven; sin asientos libres no hay CPU
  const niveles = NIVELES.slice(0, NIVEL_BASE + 1).map((texto, n) => h('button.btn.btn--small', { type: 'button', 'data-isla-nivel': n,
    style: { minHeight: '44px' }, onclick: () => app.ws.send({ t: 'il.nivel', nivel: n }) }, texto));
  const quienElige = h('p.meta', { style: { textAlign: 'center', margin: 0 } });
  const panelNivel = h('section.panel', { hidden: true, style: { display: 'grid', gap: '12px' } }, h('h2.section-title', 'Nivel de la CPU'),
    h('div', { role: 'group', 'aria-label': 'Nivel de la CPU', style: { display: 'flex', gap: '8px', justifyContent: 'center', flexWrap: 'wrap' } }, niveles), quienElige);
  // sala de Minijuegos: elige el anfitrión y los demás ven cuál es. Los nombres bajan con la sesión: hasta entonces no se puede elegir
  let nombres = null, selector = null;
  const elegido = h('p', { 'data-isla-minijuego': '', 'aria-live': 'polite', style: { textAlign: 'center', fontWeight: 800, margin: 0 } });
  const cajaSelector = h('div');
  const panelMinijuego = h('section.panel', { hidden: true, style: { display: 'grid', gap: '12px' } }, h('h2.section-title', 'Minijuego'), elegido, cajaSelector);
  function traerNombres() {
    nombres = [];
    minijuegos().then((lista) => {
      nombres = lista;
      selector = selectorMinijuego({ lista, antes: [['', 'Elige un minijuego']], alElegir: (v) => v && app.ws.send({ t: 'il.mg', mg: +v }), attrs: { 'data-isla-elegir': '' } });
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
    elegido.textContent = m ? `${m.nombre} · ${TIPOS[m.tipo]}` : sala.mg ? `Minijuego ${sala.mg}` : host ? 'Todavía no eliges.' : 'El anfitrión está eligiendo.';
    cajaSelector.hidden = !host;
    if (!selector) return;
    selector.value = String(sala.mg ?? '');
    selector.querySelector('[data-tipo="1c1"]')?.toggleAttribute('disabled', sala.players.length > 2);   // el servidor tampoco lo deja empezar
  }
  const titulo = h('span', modo === 'minijuegos' ? 'Sala de Minijuegos' : 'Sala de Isla Aventura');
  const el = h('main.screen.wii-bg', { 'data-isla-sala': '' }, topbar(app, { title: titulo, iconSvg: I.globe }),
    stagger(h('div.page',
      h('section.panel', { style: { display: 'grid', gap: '12px' } }, h('div.lobby-code', etiqueta, codigo, copiar)),
      h('section.panel', { style: { display: 'grid', gap: '12px' } }, h('h2.section-title', 'Jugadores'), puestos, aviso,
        h('div', { style: { display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' } }, accion)),
      panelMinijuego,
      panelNivel,
      control.el,
      h('section.panel', { style: { display: 'grid', gap: '12px' } }, h('h2.section-title', 'Invitar amigos'), amigos))));
  function pintar() {
    if (!sala) return;
    const yo = sala.players.find((p) => p.username === app.user.username);
    const host = sala.host === app.user.username;
    cajas.forEach((caja, i) => {
      // il.state viene ordenado por asiento; al empezar, el servidor junta a las personas antes de la CPU
      const p = sala.players[i];
      const listoP = p && (p.ready || p.username === sala.host);
      caja.className = 'lobby-seat' + (!p ? ' empty-seat' : listoP ? ' ready' : '');
      caja.replaceChildren(...(!p ? [h('span.glyph', { svg: I.users, style: { width: '40px', height: '40px', opacity: .5 } }), h('strong', 'CPU'), h('span.meta', 'Asiento libre')]
        : [miiFace(p.mii, { name: nombre(p), size: 64 }), h('strong', nombre(p)),
          h('span.meta', [p.username === sala.host ? 'Anfitrión' : null, p.username === app.user.username ? 'Tú' : null].filter(Boolean).join(' · ') || ' '),
          h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' } },
            h(`span.status-chip.${listoP ? 'ok' : 'wait'}`, listoP ? '¡Listo!' : 'Preparándose'),
            pingChip(pings.get(p.username), { 'data-isla-ping': p.username }))]));
    });
    if (presentes.size !== sala.players.length || sala.players.some((p) => !presentes.has(p.username))) {
      presentes = new Set(sala.players.map((p) => p.username));
      pintarAmigos();
    }
    const faltan = sala.players.filter((p) => p.username !== sala.host && !p.ready).length;
    const libres = N - sala.players.length;
    panelNivel.hidden = !libres;
    pintarMinijuego(host);
    const sinElegir = sala.modo === 'minijuegos' && !sala.mg;
    niveles.forEach((b, n) => { b.setAttribute('aria-pressed', String(n === sala.nivel)); b.classList.toggle('btn--sky', n === sala.nivel); b.classList.toggle('btn--light', n !== sala.nivel); b.disabled = !host; });
    quienElige.textContent = host ? 'Vale para los asientos que juegue la CPU.' : 'Lo elige el anfitrión.';
    etiqueta.textContent = 'Código de la sala · ' + VIS[sala.visibility].label;
    codigo.textContent = sala.code;
    copiar.disabled = false;
    aviso.textContent = sinElegir ? (host ? 'Elige un minijuego para comenzar.' : 'Falta que el anfitrión elija el minijuego.') : faltan ? 'Falta confirmar · ' + faltan : libres ? `La CPU del juego juega ${libres === 1 ? 'el asiento libre' : `los ${libres} asientos libres`}` : '¡Los cuatro están listos!';
    accion.textContent = host ? 'Comenzar' : yo?.ready ? 'No estoy listo' : 'Estoy listo';
    accion.disabled = !yo || (host && (faltan > 0 || sinElegir));
    accion.onclick = () => (host ? comenzar() : listo(!yo.ready));
  }
  return { el, actualizar(s) { sala = s; pintar(); }, pings(lista) { pings.clear(); for (const x of lista) pings.set(x.username, x.ms); pintar(); }, destroy() {
    consulta++;
    clearTimeout(pendiente);
    offs.forEach((off) => off());
    control.destroy();
  } };
}

export function renderIslaSala(app, { create, join, modo = 'aventura' }) {
  const ws = app.ws;
  const vista = vistaSala(app, { modo, listo: (ready) => ws.send({ t: 'il.ready', ready }), comenzar: () => ws.send({ t: 'il.start' }) });
  let codigo, jugando = false, motor = null, cerrada = false;
  ws.pingEvery?.(2000);
  const volver = () => app.go('islaOnline', { modo }, { replace: true });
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
    ws.on('_open', () => { if (codigo) ws.send({ t: 'il.join', code: codigo, motor }); }),
    ws.on('error', (m) => {
      if (m.message) toast(m.message, m.code === 'otro_motor' ? { timeout: 8000 } : {});   // son dos frases: no se alcanzan a leer en 3 s
      if (!codigo || ['sala_no_existe', 'sin_sala'].includes(m.code)) volver();
    }),
  ];
  motorEnLinea().then((m) => { motor = m; if (!cerrada) ws.send(create ? { t: 'il.create', visibility: create, motor, modo } : { t: 'il.join', code: join, motor }); });
  return { el: vista.el, destroy() {
    cerrada = true;
    offs.forEach((off) => off());
    vista.destroy();
    if (!jugando) ws.pingEvery?.(null);
    if (!jugando && codigo) ws.send({ t: 'il.leave' });
  } };
}
