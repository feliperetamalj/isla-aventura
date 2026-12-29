// Isla Aventura · pantalla del juego (docs/isla/RECOMP.md § Interfaz). Recibe los 4 asientos de preparar.js, arma lo que el motor pide (el
// guardado de la cuenta, la base de Mii con las personas sentadas, los controles) y corre el motor a 60 cuadros por segundo. El motor sale de
// shell/motor.js: el wasm del juego cuando está en el sitio y, mientras no, un simulador de pruebas con la misma interfaz («En construcción»).
// Toda entrada va por UNA muestra por asiento y por cuadro (isla/input/entrada.js paquete → isla.entrada), nunca por el lector del runtime.
import { h } from '../../shell/dom.js';
import { sound } from '../../shell/sound.js';
import { pantallaCarga } from '../../shell/carga.js';
import { menuPausa, textoSalir } from '../../shell/pausaOpciones.js';
import { confirmSheet } from '../../shell/chrome.js';
import { registrarLocal } from '../../shell/jugadoresLocales.js';
import { getPairing } from '../../shell/pairing.js';
import { marcar } from '../../shell/medidor.js';
import { crearEntradaIsla, punteroDe } from '../input/entrada.js';
import { cargarTabla } from '../input/tabla.js';
import { montarTactil } from '../input/tactil.js';
import { montarIndicacion } from '../input/indicacion.js';
import { fisico } from '../input/mando.js';
import { montarGuia } from './guia.js';
import { montarCalibracion } from './calibrar.js';
import { baseMiis } from './miis.js';
import { ordenDeJuego, rolesPorAsiento } from './asientos.js';
import { arranqueDe, nivelMaximo, NIVEL_BASE } from './arranque.js';
import { guardarMarcas } from './marcas.js';
import { crearGuardado, enviarResultado } from './guardado.js';
import { crearMotor, factorDeDibujo, resDeLaUrl, imanDeRitmo, crearReloj } from './motor.js';
import { graficosIsla, limitesIsla } from './graficos-isla.js';
import { configFsr, factorDinamico, onGraficos, limitar, pixelRatio } from '../../engine/graficos.js';
import { enlaceCodigo } from './menu.js';
import { panelConstruccion } from './construccion.js';
import { avanceDeCarga } from '../../kart/shell/partida.js';
import { montarPingSala } from '../../net/pingHud.js';


export function renderIslaPlay(app, params = {}) {
  const asientos = params.asientos ?? [];
  // sin asientos (se recargó la página sobre esta pantalla): a prepararlos otra vez
  if (!asientos.length) { queueMicrotask(() => app.go('islaPrep', {}, { replace: true })); return { el: h('main.screen.wii-bg') }; }
  const P = getPairing(app);
  const entrada = crearEntradaIsla({ asientos: 4 });
  const offs = [], salida = new AbortController();
  let isla = null, simulado = true, pausa = null, destroyed = false, raf = 0, cuadro = 0, listo = false;

  // modo Minijuegos (params.mg): se entra directo a ese minijuego y al salir se vuelve a elegir otro
  const enLinea = params.enLinea ?? null;
  const volver = () => (!params.mg ? app.go('isla') : enLinea ? app.go('islaOnline', { modo: 'minijuegos' }) : app.backTo('islaMinijuegos'));
  const nuevoLienzo = () => h('canvas', { 'data-isla-canvas': '', width: 1280, height: 720, style: { position: 'absolute', display: 'block', touchAction: 'none', background: '#000' } });
  let canvas = nuevoLienzo();
  const loading = pantallaCarga({ juego: 'isla', titulo: 'Preparando Isla Aventura…', texto: params.mg ? 'Entras directo al minijuego.' : 'Tira los dados y llega a la cima de la isla.' });
  loading.querySelectorAll('.carga-dato').forEach((d) => { d.style.whiteSpace = 'normal'; d.nextElementSibling.style.flex = 'none'; });   // el aviso de la primera vez no cabe en una línea; el % no se parte
  if (!params.enLinea?.reanudar) loading.progreso(0, 'Cargando…');   // la barra la mueve el motor ('progreso'), no lo que recuerda de la última vez; al reincorporarse no lo manda
  // la carga puede tardar (o no terminar con mala red): siempre hay cómo salir
  loading.append(h('button.btn.btn--small.btn--light', { type: 'button', 'data-isla-cancelar': '', style: { position: 'absolute', zIndex: 1, left: 'max(10px, env(safe-area-inset-left))', top: 'max(10px, env(safe-area-inset-top))' }, onclick: volver }, 'Cancelar'));
  let tapada = true;   // la pantalla de carga o la del error cubre el juego
  const chip = h('span.badge', { 'data-isla-simulado': '', hidden: true, style: { position: 'absolute', left: '10px', top: '10px', zIndex: 6 } }, 'En construcción · simulador de pruebas');
  // Aviso honesto mientras el juego esté en pruebas (encargo de isla-opus 20:48): qué falta
  const aviso = h('div', { 'data-isla-aviso': '', hidden: true, role: 'note', style: { position: 'absolute', left: '50%', top: '10px', transform: 'translateX(-50%)', zIndex: 7, maxWidth: 'min(560px, 90%)',
    background: 'rgba(255,255,255,.94)', color: '#12384f', borderRadius: '14px', padding: '8px 14px', fontWeight: 700, fontSize: '.85rem', textAlign: 'center', boxShadow: '0 4px 14px rgba(0,0,0,.25)', pointerEvents: 'none' } },
    'En pruebas: puede fallar. Todavía falta: revisar todos los minijuegos y afinar el rendimiento en celulares.');
  const fps = new URLSearchParams(location.search).get('fps') === '1' ? h('span', { 'data-isla-fps': '', style: { position: 'absolute', right: '58px', top: '46px', zIndex: 6, font: '700 11px/1.35 monospace', color: '#fff', background: 'rgba(0,0,0,.6)', padding: '2px 6px', borderRadius: '6px', whiteSpace: 'pre', pointerEvents: 'none' } }, '— FPS') : null;
  const cargando = h('span.badge.badge--muted', { 'data-isla-cargando': '', hidden: true, style: { position: 'absolute', left: '10px', bottom: '10px', zIndex: 6 } }, 'Cargando…');
  // en línea: avisos de la red (net/red.js → alEvento tipo 'red') y el final de la partida
  // irse de la sala lo dice la página y no el trabajador: cargando todavía no hay red, y al salir el trabajador ya está cortado. Una sola vez:
  // un il.leave tardío sacaría a la persona de la sala siguiente
  let seFue = false, terminada = false, fuera = false, enElMenu = false;
  const irse = () => { if (enLinea && !seFue) { seFue = true; app.ws.send({ t: 'il.leave' }); } };
  const red = h('span.badge.badge--muted', { 'data-isla-red': '', hidden: true, role: 'status', style: { position: 'absolute', left: '10px', bottom: '48px', zIndex: 6 } });
  const AVISO_RED = { corte: 'Sin conexión: la partida espera…', espera: 'Esperando a un jugador…', vuelve: 'Un jugador volvió', sale: 'Un jugador se fue: la CPU toma su asiento', desvio: 'Resincronizando…',
    carga: 'Cargando…', 'espera-carga': 'Esperando a que todos carguen…', pausa: 'Partida en pausa', voto: 'Votación de pausa', sigue: '' };
  let ocultaRed = 0;
  const avisoRed = (a) => { const t = AVISO_RED[a.tipo]; clearTimeout(ocultaRed); red.hidden = !t; red.textContent = t ?? ''; if (t && a.tipo !== 'pausa') ocultaRed = setTimeout(() => { red.hidden = true; }, a.tipo === 'corte' || a.tipo === 'espera' ? 60000 : 4000); };
  const girar = h('div.placeholder', { 'data-isla-girar': '', hidden: true, style: { position: 'absolute', inset: '0', zIndex: 8, background: 'rgba(0,0,0,.8)', color: '#fff', textAlign: 'center', fontWeight: 800 } },
    h('p', 'Gira el celular para jugar'));
  const btnPausa = h('button.btn.btn--small.btn--light', { type: 'button', 'data-isla-pausa': '', 'aria-label': 'Pausa', title: 'Pausa (Esc o P)', hidden: true,
    style: { position: 'absolute', top: '10px', right: '10px', zIndex: 6, minWidth: '40px', opacity: '0.85' }, onpointerdown: (e) => e.stopPropagation(), onclick: () => alternarPausa() }, 'II');
  // .play (como los demás juegos): la esquina «Conectar» del sitio se esconde, que en el celular tapaba «Comenzar» y el botón A. El engranaje queda solo en la pausa
  const sinEngranaje = h('style', 'html:has([data-isla="juego"]):not(:has([data-isla="juego"] [data-pausa-menu])) :is(.ajustes-btn,.ajustes-panel){display:none}'
    // iPhone apaisado con las barras de Safari (~325–345 px de alto): el ícono va al lado para que quepa el consejo
    + '@media (orientation:landscape) and (max-height:430px){[data-isla="juego"]>.carga{padding-block:12px calc(12px + var(--safe-b))}[data-isla="juego"] .carga-tarjeta{grid-template-columns:96px 1fr;gap:var(--s2) var(--s4);padding:var(--s4)}'
    + '[data-isla="juego"] .carga-ico{width:96px;grid-row:span 2;align-self:center}[data-isla="juego"] .carga-tarjeta:not(:has(.carga-ico))>*{grid-column:1/-1}}');
  const el = h('main.screen.play', { 'data-isla': 'juego', 'aria-label': 'Isla Aventura', style: { overflow: 'hidden' } }, sinEngranaje, canvas, chip, aviso, cargando, red, btnPausa, girar, fps, loading);
  sound.stopBgm(0.6);

  // el juego dibuja en 16:9: el lienzo va centrado en la mayor caja de esa forma
  const caja = () => {
    const r = el.getBoundingClientRect();
    let w = r.width, alto = r.width * 9 / 16;
    if (alto > r.height) { alto = r.height; w = alto * 16 / 9; }
    Object.assign(canvas.style, { left: `${(r.width - w) / 2}px`, top: `${(r.height - alto) / 2}px`, width: `${w}px`, height: `${alto}px` });
    girar.hidden = !(matchMedia('(pointer: coarse)').matches && r.height > r.width);
    // el motor dibuja en un búfer del tamaño de la caja en píxeles reales (factorDeDibujo: 2× con tope de 1920 de ancho, 1280 en pantallas táctiles; ?res=N lo fuerza); el simulador no tiene tamano()
    if (isla?.tamano && w > 0) { const k = factorDeDibujo({ dpr: devicePixelRatio, ancho: w, tactil: matchMedia('(pointer: coarse)').matches, res: resDeLaUrl() }); factorUsado = pixelRatio(k); isla.tamano(Math.round(w * factorUsado), Math.round(alto * factorUsado), configFsr())?.catch?.(() => {}); }
  };
  const ro = new ResizeObserver(caja); ro.observe(el);
  // la calidad gráfica del aparato (Ajustes y pausa), también con la partida andando
  const dibujoIsla = () => {
    const g = graficosIsla();
    return { ...g, escala: g.escala * configFsr().factor * factorDinamico() };
  };
  let cada = dibujoIsla().cada;   // cuadros del juego por imagen nueva: 2 con el tope de 30 fps
  offs.push(onGraficos(() => { caja(); const g = dibujoIsla(); cada = g.cada; isla?.graficos?.(g)?.catch?.(() => {}); }), () => limitar(null));
  try { screen.orientation?.lock?.('landscape')?.catch(() => {}); } catch { /* iPhone Safari no deja: queda el aviso de girar */ }

  // ---- guardado por cuenta: se lee al empezar y vuelve al servidor en cada punto de guardado del juego
  // (guardado.js: un GET fallido nunca es una cuenta nueva; tras un 409 esta pantalla deja de enviar para no pisar lo que guardó la otra)
  const cuenta = crearGuardado({ api: app.api, aviso: (t) => app.toast?.(t === 'desfasado' ? 'Otra pantalla guardó antes: esta partida ya no guarda, para no pisar ese guardado.' : 'No se pudo guardar la partida.', { timeout: 6000 }) });
  const alGuardar = cuenta.guardar;

  // ---- celular: le decimos cómo se sostiene el mando en el minijuego (remote.ui) y se lo repetimos si se reconecta
  // (en línea vale también el que se conecta con la partida andando: al recargar, el mando aparece recién al apretar un botón)
  const tardio = (a) => !!enLinea && !!a.control;   // el asiento propio en línea: el único que lleva control
  const celulares = asientos.filter((a) => a.humano && (a.control === 'celular' || tardio(a)));
  const enviarUi = () => { for (const a of celulares) if (P.slots[a.slot]?.state === 'connected' && (a.control === 'celular' || P.slots[a.slot].link !== 'wiimote')) P.send(a.slot, { t: 'remote.ui', screen: 'game', data: entrada.ui(asientos.indexOf(a) + 1) }); };
  offs.push(entrada.alCambiar(enviarUi), app.ws.on('pair.joined', (m) => celulares.some((a) => a.slot === m.slot) && enviarUi()));

  // se fue un control (celular bloqueado, mando sin pila): se suelta lo que tenía apretado y la partida local espera en pausa
  offs.push(app.ws.on('pair.left', (m) => {
    const i = asientos.findIndex((a) => a.humano && a.slot === m.slot && (/^(celular|wiimote|gamepad)$/.test(a.control) || tardio(a)));
    if (i < 0 || !listo) return;
    entrada.asiento(i + 1).soltar();
    const t = `Se desconectó el control del Jugador ${i + 1}. ${asientos[i].control === 'celular' ? 'Vuelve a abrir la página en el celular: se reconecta solo.' : 'Enciéndelo con cualquier botón: se reconecta solo.'}`;
    app.toast?.(t, { timeout: 6000 });
    if (!enLinea && !tapada) abrirMenu(t);
  }));

  // ---- los controles de cada persona entran por su asiento (1–4); los puestos del shell llegan en `slot`. Se conectan cuando el motor está listo
  // (con «En construcción» no hay nada que controlar: ni la palanca táctil ni el teclado)
  function conectarControles() {
    const teclas = [];
    // al empezar cada minijuego, una indicación corta de qué tecla o botón hace lo que pide (la pantalla táctil ya muestra los suyos)
    const conIndicacion = asientos.flatMap((a, i) => (a.humano && (a.control === 'teclado' || (a.control === 'gamepad' && app.mandos)) ? [{ n: i + 1, control: a.control, boton: (b) => app.mandos?.botonDe?.(a.slot, fisico(app.mandos.familiaDe?.(a.slot), b)) ?? `Botón ${b}` }] : []));
    if (conIndicacion.length) { const ind = montarIndicacion({ host: el, entrada, jugadores: conIndicacion }); offs.push(() => ind.destroy()); }
    // en la pantalla de instrucciones de cada minijuego: con qué se hace lo que pide, en el control de cada persona (en línea, solo quien está en esta pantalla)
    const guia = montarGuia({ host: el, entrada, jugadores: asientos.flatMap((a, i) => (a.humano && a.control ? [{ n: i + 1, control: a.control,
      mandoId: () => app.mandos?.gamepadDe?.(a.slot)?.id, familia: () => app.mandos?.familiaDe?.(a.slot) }] : [])) });
    offs.push(() => guia.destroy());
    const calibrar = montarCalibracion({ host: el });
    offs.push(() => calibrar.destroy());
    asientos.forEach((a, i) => {
      if (!a.humano) return;
      const as = entrada.asiento(i + 1);
      // + y HOME son del sitio (onRemote): el + que cierra el menú no debe abrir además la pausa propia del juego
      if (a.control === 'celular' || a.control === 'wiimote' || tardio(a)) offs.push(app.ws.on('rm', (m) => { if (m.slot === a.slot && !pausa && !recienCerrada && !(m.k === 'btn' && /^(PLUS|HOME)$/.test(m.b))) as.rm(m); }));
      if ((a.control === 'gamepad' || tardio(a)) && app.mandos) import('../../shell/mando/isla.js').then((M) => { if (!destroyed) offs.push(M.engancharMando(app.mandos, as, { slot: () => a.slot, activo: () => !pausa })); });
      if (a.control === 'teclado') teclas.push(as);
      else if (a.control === 'tactil') { btnPausa.style.right = 'auto'; btnPausa.style.left = 'calc(50% + 6px)'; const t = montarTactil({ host: el, entrada, asiento: as, area: () => canvas.getBoundingClientRect() }); offs.push(() => t.destroy?.()); }
    });
    // teclado y mouse: del asiento que lo activó. Esc y P pausan desde onKey (el keydown global de main.js haría app.back())
    const tecla = (e, abajo) => { if (pausa || /^(Escape|p|P)$/.test(e.key)) return; for (const as of teclas) if (as.tecla(e.code, abajo)) e.preventDefault(); };
    const kd = (e) => tecla(e, true), ku = (e) => tecla(e, false);
    if (teclas.length) {
      const suelta = () => { for (const as of teclas) as.soltar(); };   // al cambiar de ventana el keyup no llega: la tecla quedaba apretada
      addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('blur', suelta);
      offs.push(() => { removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('blur', suelta); });
      const mover = (e) => { const r = canvas.getBoundingClientRect(); for (const as of teclas) as.puntero(...punteroDe(e.clientX, e.clientY, r)); };
      canvas.addEventListener('pointermove', mover);
      canvas.addEventListener('pointerleave', () => { for (const as of teclas) as.puntero(null); });
      canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') for (const as of teclas) as.mouse(e.button, true); });
      canvas.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') for (const as of teclas) as.mouse(e.button, false); });
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    }

  }

  // ---- pausa del sitio (+, HOME, Esc o P); el juego no avanza mientras el menú está abierto
  let recienCerrada = false;   // el botón que cierra el menú (A en «Continuar», B) llega después a los controles en el mismo mensaje: no es del juego
  const cerrarMenu = () => { pausa?.destroy(); pausa = null; recienCerrada = true; setTimeout(() => { recienCerrada = false; }); if (enLinea) isla?.pausa?.(false); };
  // «Salir» como en la Wii (menú HOME): sin forzar un guardado, con el mismo aviso. Con el simulador de pruebas no hay nada que perder.
  async function salir() {
    if (!simulado || enLinea) {
      const si = await confirmSheet({ title: 'Salir de Isla Aventura', danger: true, yes: 'Salir', no: 'Volver al juego',
        text: enLinea ? 'La CPU del juego tomará tu asiento. Se perderá todo lo que no se haya guardado.' : 'Se perderá todo lo que no se haya guardado.' });
      if (!si) return;
    }
    irse();   // antes de que islaOnline pregunte por la partida en curso
    if (enLinea && !params.mg) app.go('islaOnline'); else volver();
  }
  // fin de la partida LOCAL: el juego dice quién terminó 1.º, 2.º… (puestos[i] = asiento que terminó i-ésimo). La cuenta de J1 manda su resultado al servidor
  // (perfil); los invitados lo guardan en este navegador (shell/jugadoresLocales.js). Una vez por partida: el id es de esta pantalla.
  const idNuevo = () => `local:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}`;
  let idPartida = idNuevo(), contado = false;
  // el juego numera sus jugadores por canal: las personas primero (sin huecos), luego las CPU (asientos.js ordenDeJuego); sus resultados vienen en ese orden
  // (en línea la red cuenta por asiento de la sala, no por canal: ahí no se compacta)
  const orden = enLinea ? [0, 1, 2, 3] : ordenDeJuego(asientos);
  // una partida nueva en la misma pantalla (el juego reinicia desde los resultados: mismo REL) vuelve a contar; el motor lo avisa con {tipo:'nueva'}, y salir de los resultados a un minijuego o al tablero también
  const partidaNueva = () => { if (contado) { contado = false; idPartida = idNuevo(); } };
  // `fin` del motor: { puesto: [por asiento, desde 1, con empates] } (el juego) o { puestos: [asiento que terminó i-ésimo] } (simulador)
  function resultadoLocal(ev) {
    // El juego libre informa cada resultado una vez. Su clasificación no pertenece al tablero.
    if (params.mg || ev.mg) {
      if (!enLinea && ev.mg === params.mg) guardarMarcas(app.user?.username, ev.mg, orden.map((i) => asientos[i]), ev.puesto);
      return;
    }
    const q = Array.isArray(ev.puesto) && ev.puesto.length === 4 && ev.puesto.every((n) => Number.isInteger(n) && n >= 1 && n <= 4) ? ev.puesto : null;
    const o = !q && Array.isArray(ev.puestos) && ev.puestos.length === 4 && ev.puestos.every((s) => Number.isInteger(s) && s >= 0 && s <= 3) ? ev.puestos : null;
    if (contado || !(q || o)) return;
    const puestoDe = q ? (asiento) => q[orden.indexOf(asiento)] : (asiento) => o.indexOf(orden.indexOf(asiento)) + 1 || null;
    if (![0, 1, 2, 3].some((s) => puestoDe(s) === 1)) return;
    contado = true;
    const personas = asientos.filter((a) => a.humano).length;
    const j1 = asientos[0], p1 = puestoDe(0);
    if (j1?.humano && p1 && app.user) enviarResultado(app.api, { id: idPartida, puesto: p1, jugadores: personas });
    registrarLocal(app, 'isla', asientos.flatMap((a, s) => (a.humano && s > 0 && puestoDe(s) ? [{ slot: a.slot, resultado: puestoDe(s) === 1 ? 'victoria' : 'derrota' }] : [])));
  }
  // de un minijuego se vuelve a la misma sala, para elegir otro; quien quedó fuera ya no está en ella
  function volverASala() {
    if (params.mg && !fuera) { seFue = true; app.go('islaSala', { join: enLinea.code, modo: 'minijuegos' }); return; }
    irse(); if (params.mg) volver(); else app.go('islaOnline');
  }
  // fin de la partida en línea: resultado del servidor y salir
  function finEnLinea(m) {
    if (pausa) cerrarMenu();
    terminada = true; alVencer = null; fuera = m?.motivo === 'fuera';
    if (params.mg && enElMenu && !fuera) { volverASala(); return; }   // ya salieron de los resultados: detrás solo queda negro
    pausa = menuPausa({ titulo: 'Fin de la partida', app, nota: m?.motivo === 'abandono' ? 'La partida terminó porque se fueron los demás.' : m?.motivo === 'fuera' ? 'Quedaste fuera: estuviste mucho rato sin conexión.' : 'La partida terminó.', items: [{ texto: 'Volver a la sala', onclick: volverASala, data: 'data-isla-salir' }] });
    el.append(pausa.el);
  }
  function abrirMenu(nota = null) {
    if (pausa) return;
    entrada.soltarTodo();
    if (enLinea) isla?.pausa?.(true);
    pausa = menuPausa({ titulo: 'Pausa', app, nota: nota ?? (enLinea ? 'La partida solo espera si pausa el anfitrión o la mayoría.' : simulado ? 'Simulador de pruebas: el juego todavía no corre aquí.' : 'En pruebas: puede fallar.'), items: [{ texto: 'Continuar', onclick: cerrarMenu, data: 'data-isla-continuar' },
      { texto: textoSalir(app), onclick: salir, data: 'data-isla-salir' }] });
    el.append(pausa.el);
  }
  function alternarPausa() { if (listo && !tapada && !terminada) (pausa ? cerrarMenu : abrirMenu)(); }

  // ---- el bucle: 60 cuadros por segundo con paso fijo; si el juego espera un archivo no avanza el reloj
  const alEvento = (ev) => {
    if (ev.tipo === 'nueva') partidaNueva();
    // cambió la escena (recomp/eventos.js): los controles de cada asiento pasan solos al esquema del minijuego (rol por asiento) o al del tablero
    else if (ev.tipo === 'escena') {
      const escena = ev.escena ?? String(ev.rel ?? '').replace(/\.rel$/, '');   // el simulador manda { rel: 'mg4NN.rel' }
      enElMenu = escena === 'menu';
      const llegada = escena === (params.mg ? 'inst' : 'mr001');   // un minijuego suelto empieza en sus instrucciones
      if (llegada) entroAlJuego = true;
      // terminó la partida (o se salió por la pausa del juego) y el juego volvió al menú de Wii Party: aquí solo hay Isla (MAPA § 6.2, SceneStack_Pop tras el
      // diálogo final), o se eligió salir en los resultados de un minijuego suelto. El guardado ya se escribió antes de ese diálogo. En línea la sala cierra antes, en los resultados.
      else if (escena === 'menu' && entroAlJuego && !enLinea) { volver(); return; }
      if (hechoArranque && llegada) { hechoArranque = false; alVencer = null; clearTimeout(esperaArranque); esperaArranque = setTimeout(quitarCarga, 600); }   // el primer dibujo del tablero o de las instrucciones
      if (escena !== 'mr001') partidaNueva();
      entrada.fijarMinijuego(ev.mg ?? (+/^mg(\d{3})$/.exec(escena)?.[1] || null), rolesPorAsiento(ev.roles, orden) ?? 0, escena === 'inst');
    }
    else if (ev.tipo === 'progreso') loading.progreso(...avanceDeCarga(ev));
    else if (ev.tipo === 'cargando') cargando.hidden = !(ev.pendientes > 0);
    else if (ev.tipo === 'error') fallo(new Error(ev.error ?? 'error del motor'));
    else if (ev.tipo === 'arranque') alArranque(ev.estado);
    else if (ev.tipo === 'red') avisoRed(ev.aviso);
    else if (ev.tipo === 'fin' && ev.enLinea) finEnLinea(ev.enLinea);
    else if (ev.tipo === 'fin') resultadoLocal(ev);
  };
  // Saltar dibujo (isla-iphone 23-12, audio cortado en el iPhone): si el juego va atrasado, los cuadros de recuperación de un rAF corren SIN dibujar y
  // solo se dibuja el último; el juego y su sonido siguen a 60 cuadros/s aunque la pantalla muestre menos (sin dibujar un cuadro cuesta ~2–3 ms en el
  // A18). Huellas iguales: wp_dibujar no toca la memoria del juego. En línea no: la red decide los cuadros.
  // Un cuadro saltado que copia el EFB a una textura (fondos, render a textura) se rehace dibujando en el trabajador (isla.cuadro({saltar})): no se pierde la escena.
  const SALTAR = ['1', 'exacto'].includes(new URLSearchParams(location.search).get('saltar'));   // apagado por omisión hasta pasar el e2e con paradas: ?saltar=1 (piso) o ?saltar=exacto
  const MODO_SALTAR = new URLSearchParams(location.search).get('saltar') === 'exacto' ? 'exacto' : 'piso';   // ?saltar=exacto: rehace con cualquier copia
  // en línea un paso por refresco (la red decide si hace más de un cuadro: dos pasos dibujarían dos veces y se vería uno); el refresco que llegó durante un paso lento se atiende apenas termina
  const reloj = crearReloj({ iman: imanDeRitmo, max: enLinea ? 1 : SALTAR ? 4 : 2, seguir: enLinea });
  let ultimoFps = performance.now(), ocupado = false, factorUsado = 0;
  const ms = [];   // ?fps=1: milisegundos que tarda el motor en cada cuadro
  const R = { ticks: 0, ocupados: 0, recup: 0, perdido: 0, saltados: 0 };   // ?fps=1: rAF por segundo, rAF con un cuadro aún en vuelo, rAF que corrieron >1 cuadro, ms botados por el tope de 250
  // ?fps=1: el letrero (docs/isla/RENDIMIENTO.md § iPhone). Promedios por cuadro del juego; «msj» = ida y vuelta al trabajador menos su trabajo
  const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : '—');
  function letrero(ahora) {
    const o = ms.sort((a, b) => a - b), n = o.length, seg = (ahora - ultimoFps) / 1000, d = isla?.diag?.() ?? null;
    const lineas = [`${Math.round(n / seg)} FPS${R.saltados ? ` (dib ${Math.round((n - R.saltados) / seg)})` : ''} · cuadro ${f1(o[n >> 1])} ms (p95 ${f1(o[Math.floor(n * 0.95)])}) · rAF ${Math.round(R.ticks / seg)} Hz`,
      `rAF/cuadro ${f1(R.ticks / n)} · recup ${R.recup} · en vuelo ${R.ocupados} · botado ${Math.round(R.perdido)} ms · sin dibujar ${d ? `${d.saltados} (+${d.rehechos} rehechos)` : R.saltados}`];
    if (d) {
      lineas.push(`wasm ${f1(d.wasm / n)} (GL ${f1(d.glMs / n)}) · msj ${f1((d.ida - d.trabajo) / d.resp)} · audio ${f1(d.audio / n)} ms ${Math.round(d.audioFr / seg / 100) / 10}k/s${d.cortes != null ? ` (cortes ${d.cortes}, total ${d.huecos}, cola ${d.cola}/${d.objetivo} ms, atraso ${d.atraso})` : ''}${d.dibujo === 'pagina' ? ` · planB ${f1(d.planB / n)}` : ''}`,
        d.dibujo === 'pagina' ? `planB ${Math.round(d.planBCmds / n)} cmd/cuadro` : d.dibujoKB ? `2.º trabajador: dibujo ${f1(d.dibujoMs / n)} ms · ${Math.round(d.dibujoKB / n)} KB/cuadro` :
          `GL/cuadro ${Math.round(d.gl / n)} llam · ${Math.round(d.dibujos / n)} dib · ${f1(d.bytes / n / 1048576)} MB · sombr ${d.sombr}`,
        `motor: corre ${f1(d.corre / n)} por cuadro (${f1(d.correMs / d.corre)} ms c/u)${enLinea ? ` · red: nuevos ${Math.round(d.nuevos / seg)}/s · puntos ${f1(d.puntosMs / n)} · volver ${f1(d.vuelveMs / n)} · copias ${d.copia} ${Math.round(d.copiaMs)} ms · trabajo ${f1(d.trabajo / n)}` : ''}`,
        `sinc ${Math.round(d.sinc / n)}/cuadro ${f1(d.sincMs / n)} ms: ${Object.entries(d.sincNombres ?? {}).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([k, v]) => `${k} ${f1(v / n)}`).join(', ')}`,
        `disco ${Math.round(d.disco / seg)}/s ${Math.round(d.discoKB / seg)} KB/s ${Math.round(d.discoMs)} ms${d.precarga ? ` +${d.precarga} prec` : ''} · ${d.dibujo ?? 'sin imagen'}${d.motivo ? ` (${d.motivo})` : ''}`,
        `${d.ancho}×${d.alto} (×${f1(factorUsado)}, dpr ${f1(devicePixelRatio)})${performance.memory ? ` · JS ${Math.round(performance.memory.usedJSHeapSize / 1048576)} MB` : ''}${d.gpu ? ` · ${d.gpu.slice(0, 32)}` : ''}`);
    }
    fps.textContent = lineas.join('\n');
    ms.length = 0; ultimoFps = ahora; Object.assign(R, { ticks: 0, ocupados: 0, recup: 0, perdido: 0, saltados: 0 });
  }
  // el motor del juego corre en un trabajador: cuadro() devuelve una promesa. Un solo cuadro en vuelo; el tiempo que pasa se acumula y se recupera de a pasos fijos
  // en pausa o con «Gira el celular» encima no se avanza; en línea el tiempo es el del servidor: el menú no detiene la partida
  const detenido = () => (!!pausa || !girar.hidden) && !enLinea;
  // hasta el tablero nadie ve ni oye el juego: en local esos cuadros corren seguidos, sin esperar la hora (en línea los marca la red)
  const deLargo = () => tapada && !enLinea && !entroAlJuego;
  let tAntes = null;
  const tick = async (t) => {
    raf = requestAnimationFrame(tick);
    const congelado = detenido();
    const dt = Math.min(250, t - (tAntes ?? t)); tAntes = t;
    if (alVencer && !congelado && (plazo -= dt) <= 0) { const f = alVencer; alVencer = null; f(); }
    const botado = reloj.marca(t, { congelado: congelado || !isla });
    if (fps) { R.ticks++; R.perdido += botado; if (ocupado) R.ocupados++; }
    if (congelado || !isla || ocupado) return;
    ocupado = true;
    reloj.empezar();
    let corridos = 0;
    try {
      while (isla && !detenido() && !destroyed && (deLargo() || reloj.tomar())) {
        if (fps && ++corridos === 2) R.recup++;
        const ahora = performance.now();   // la hora de ESTE cuadro (la `t` del rAF puede ser vieja tras esperar cuadros anteriores)
        for (let c = 0; c < 4; c++) {   // canal c del juego ← asiento orden[c]
          const n = asientos[orden[c]]?.humano ? orden[c] + 1 : 0;
          // el tercero son las muestras de 200 Hz del acelerómetro (celular y Wii Remote): con ellas el juego cuenta las sacudidas reales
          isla.entrada(c, n ? entrada.paquete(n, cuadro, ahora) : null, n ? entrada.acel(n, cuadro, ahora) : null);
        }
        const t0 = ahora;
        const dibujar = enLinea || !SALTAR || !reloj.otro();
        if (fps && !dibujar) R.saltados++;
        if (await isla.cuadro(enLinea ? undefined : dibujar ? { dibujar: true } : { saltar: MODO_SALTAR }) === false) { cargando.hidden = false; reloj.vaciar(); break; }
        cargando.hidden = true;
        canvas.dataset.cuadro = ++cuadro;   // lo miran las pruebas: el bucle corre y se detiene con la pausa
        if (dibujar && cuadro % cada === 0) marcar(performance.now() - t0);   // medidor de FPS compartido (Pausa → Gráficos → Avanzado); ?fps=1 es el desglose de Isla
        if (fps) { ms.push(performance.now() - t0); const ahora = performance.now(); if (ahora - ultimoFps > 1000) letrero(ahora); }
      }
      const sobra = reloj.soltar();   // el atraso que no se alcanzó a correr se bota (el juego va más lento, no persigue)
      if (fps) R.perdido += sobra;
    } catch (e) { fallo(e); } finally { ocupado = false; }
  };

  // el motor falló (al arrancar o en pleno juego): se detiene todo y la pantalla dice por qué; nunca pantalla negra
  // lo que ve el jugador: la primera línea del error, corta (la pila completa va en «Detalles técnicos»)
  const motivo = (err) => String(err?.message ?? err ?? 'Error desconocido').split('\n')[0].replace(/(^|: )(\w*Error: )+/, '$1').slice(0, 180);
  // arranque directo (arranque.js): el juego entra solo a Isla y la pantalla de carga tapa el aviso, el título y el menú de Wii Party hasta el estado 2
  // (1 esperando, 2 hecho, 3–5 siguió el título normal: se avisa y se vuelve). Una build sin soporte falla al iniciar (trabajador.js).
  // El estado 2 llega unos 55 cuadros ANTES de que el tablero esté enlazado (isla-astra): se destapa con la escena del tablero (mr001; las instrucciones en un minijuego suelto) y su primer dibujo. Con 3–5 o sin respuesta NO se destapa el menú normal de Wii Party (solo Isla): se dice qué pasó y se vuelve a la preparación.
  let esperaArranque = null, hechoArranque = false, entroAlJuego = false;
  // plazos del arranque en tiempo de juego corrido: con el celular bloqueado o en otra app el juego no avanza y el plazo tampoco
  let plazo = 0, alVencer = null;
  const esperar = (ms, f) => { plazo = ms; alVencer = f; };
  const quitarCarga = () => { clearTimeout(esperaArranque); esperaArranque = null; alVencer = null; tapada = false; loading.remove(); };
  function alArranque(estado) {
    if (destroyed || !alVencer && !esperaArranque && !loading.isConnected) return;
    // El estado 2 llega ~55 cuadros de juego antes del tablero: a 9–16 cuadros/s (celular lento) un plazo fijo destapaba la pantalla antes de tiempo (isla-astra 14:09). Se destapa
    // con la escena mr001; el plazo (40 s) es solo un seguro: si el juego no llega al tablero, error con Volver (nunca el menú de Wii Party).
    if (estado === 2) { hechoArranque = true; clearTimeout(esperaArranque); if (entroAlJuego) { alVencer = null; esperaArranque = setTimeout(quitarCarga, 600); } else esperar(40000, () => alArranque(6)); }
    else if (estado === 6) fallo(new Error(`Isla Aventura no llegó al ${params.mg ? 'minijuego' : 'tablero'} a tiempo.`));
    else if (estado >= 3) fallo(new Error(`No se pudo entrar directo a Isla Aventura (estado ${estado}).`));
  }
  let arrancado = 0;
  function fallo(err) {
    if (destroyed || loading.querySelector('[data-isla-error]')) return;   // el primer error es la causa; los que siguen son su eco
    clearTimeout(esperaArranque); esperaArranque = null; alVencer = null; tapada = true;
    cancelAnimationFrame(raf); raf = 0; listo = false; btnPausa.hidden = true;
    pausa?.destroy(); pausa = null; entrada.soltarTodo();
    try { isla?.cerrar(); } catch { /* ya cerrado */ }
    isla = null; irse();
    if (!loading.isConnected) el.append(loading);
    loading.style.overflowY = 'auto';   // apaisado no cabe entero: se desliza
    const viejo = err?.navegadorViejo;   // no es una falla: sin detalles técnicos ni simulador, solo qué hacer
    loading.replaceChildren(h('div.panel', { 'data-isla-error': '' }, h('h2', viejo ? motivo(err) : 'No se pudo abrir Isla Aventura'), h('p.mode-desc', viejo ? 'Actualiza el teléfono o el navegador y vuelve a entrar.' : motivo(err)), viejo ? null : h('details', { style: { margin: '0 0 var(--s3)', fontSize: '.75rem', textAlign: 'left', maxHeight: '30vh', maxWidth: '100%', overflow: 'auto' } }, h('summary', 'Detalles técnicos'), h('pre', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: 0 } }, [err, err?.stack].filter(Boolean).join('\n'))),
      h('div', { style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 'var(--s3)' } }, h('button.btn', { type: 'button', onclick: volver }, 'Volver'),
        enLinea || viejo ? null : h('button.btn.btn--light', { type: 'button', 'data-isla-simulador': '', onclick: () => { loading.replaceChildren(); arrancar(true); } }, 'Probar el simulador')), enlaceCodigo()));
  }
  const arrancar = async (simulador = false) => {
    try {
      if (arrancado++) { const n = nuevoLienzo(); canvas.replaceWith(n); canvas = n; }   // un lienzo ya transferido al trabajador no sirve para otro motor
      cargarTabla().then((t) => !destroyed && entrada.usarTabla(t)).catch(() => {});   // la tabla de controles baja del Pro con la sesión; sin ella, como el tablero
      const guardado = enLinea ? null : await cuenta.cargar();   // si no se puede leer, lanza: error con Volver (no se juega con una cuenta «nueva»)   // en línea todas las pantallas parten del mismo perfil canónico: sin el guardado de cada cuenta (desincronizaría)
      const miis = baseMiis(asientos);
      // En línea (isla-astra 13:16): las cuatro pantallas piden lo MISMO (personas primero y los mismos Mii por il.start, nivel común, máximo base, alta sobre la NAND
      // canónica vacía de la sala: sin guardado de cuenta). En un minijuego puede no haber instantánea al volver. Si toca repetir desde el cuadro cero, hace falta el mismo arranque.
      const arranque = enLinea?.reanudar && !params.mg ? null : arranqueDe({ asientos, slots: miis.slots, nivel: enLinea ? enLinea.start?.nivel : params.nivel, maximo: enLinea ? NIVEL_BASE : nivelMaximo(guardado), nueva: enLinea ? true : guardado === null,
        mg: params.mg, solo: enLinea ? (enLinea.start?.seed ?? 0) % (enLinea.start?.humanos || 1) : 0 });   // local: guardado null = la cuenta se leyó bien y no tiene guardado (guardado.js): única alta válida
      const motor = await crearMotor({ canvas, guardado, mii: miis.bytes, arranque, graficos: dibujoIsla(), senal: salida.signal, alGuardar: enLinea ? null : alGuardar, alEvento, asientos: orden.map((i) => asientos[i]), simulador, semilla: enLinea?.start?.seed ?? 1, enLinea: !!enLinea });
      if (enLinea) motor.isla = await (await import('../net/enlinea.js')).islaEnLinea({ isla: motor.isla, ws: app.ws, start: enLinea.start, yo: enLinea.yo, reanudar: enLinea.reanudar, alEvento });
      if (destroyed || loading.querySelector('[data-isla-error]')) { motor.isla.cerrar(); return; }   // falló mientras cargaba (p. ej. sin WebGL2): el error se queda, no se destapa un juego sin imagen
      ({ isla, simulado } = motor);
      chip.hidden = !simulado;
      aviso.hidden = simulado;   // el simulador ya dice «En construcción»; el juego de verdad dice qué le falta
      if (!simulado) setTimeout(() => { aviso.hidden = true; }, 12000);
      btnPausa.hidden = false; listo = true;
      if (enLinea) offs.push(montarPingSala({ ws: app.ws, t: 'il', asientos: enLinea.start.asientos, contenedor: el,
        posicion: { top: 'calc(max(10px, env(safe-area-inset-top)) + 5px)', right: 'calc(max(10px, env(safe-area-inset-right)) + 54px)' } }).destroy);
      conectarControles();
      if (!simulado) limitar(limitesIsla(isla.calidadCompleta));
      caja(); enviarUi();
      if (arranque && motor.isla.arranque && !enLinea?.reanudar) esperar(60000, () => alArranque(5));   // el juego no contestó: se avisa y se vuelve (nunca el menú de Wii Party)
      else quitarCarga();
      isla.diag?.(); ultimoFps = performance.now(); reloj.arrancar(ultimoFps); raf = requestAnimationFrame(tick);
    } catch (err) {
      if (!destroyed && err?.sinJuego) { loading.replaceChildren(h('div', { style: { position: 'absolute', inset: '0', overflow: 'auto', background: 'var(--sky-50, #f3fbff)' } }, panelConstruccion(app, asientos))); return; }
      fallo(err);
    }
  };
  arrancar();

  return {
    el, remoteScreen: 'game', remoteData: entrada.ui(),
    // cargando o con el error a la vista, Esc y B vuelven; con el error, A elige (navegación del shell)
    onKey: (e) => { if (tapada || !/^(Escape|p|P)$/.test(e.key)) return false; if (!e.repeat) alternarPausa(); return true; },
    // + y HOME del celular o del Wii Remote pausan; con el menú abierto, A y la cruceta eligen (navegación del shell) y B o + vuelven
    onRemote: (m) => {
      if (tapada && !terminada) return !!loading.querySelector('[data-isla-cancelar]') && m.b !== 'B';   // cargando, solo B sale: una A de más no debe cancelar
      if (pausa) { if (m.b === 'B' || m.b === 'PLUS') { if (!terminada) cerrarMenu(); return true; } return false; }
      if (m.b === 'PLUS' || m.b === 'HOME') alternarPausa();
      return true;
    },
    destroy() {
      destroyed = true; irse(); salida.abort(); clearTimeout(esperaArranque); cancelAnimationFrame(raf); ro.disconnect();
      for (const off of offs) off?.();
      entrada.soltarTodo(); isla?.cerrar(); pausa?.destroy();
      try { screen.orientation?.unlock?.(); } catch { /* sin bloqueo */ }
    },
  };
}
