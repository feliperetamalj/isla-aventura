// Entrada de Isla Aventura: por asiento (1–4), todos los controles del sitio terminan en REPORTES CRUDOS DE WII REMOTE (0x40 bytes por muestra, el
// registro WPAD de golf/sim/wsr/wpad.js que la VM deja en el anillo de KPAD), 3|3|4 por cuadro (200 Hz sobre 60 Hz). La capa no sabe nada de los
// minijuegos: botones, acelerómetro, IR y (de relleno) MotionPlus; el juego los interpreta. Sin Nunchuk.
//   const e = crearEntradaIsla({ asientos: 4 })
//   e.asiento(1).rm(msg)            ← celular por QR, Wii Remote real (WebHID) y Joy-Con: los mensajes `rm` (smp, pose, btn) tal cual llegan
//   e.asiento(1).tecla(code, abajo) / .puntero(x, y) / .mando(estado) / .toque(…)   ← teclado y mouse, mandos, pantalla táctil (ver abajo)
//   e.fijarPose('lado'|'vertical'|'apuntar')   ← la pantalla dice cómo se sostiene el Wii Remote en el minijuego actual (remote.ui hold)
//   const regs = e.reportes(asiento, cuadro)   ← [Uint8Array(0x40) × 3|4]; la VM (docs/isla/VM.md) los entrega a KPAD. Mismo cuadro = mismo resultado.
// Fuente del movimiento: si el celular/Wii Remote/Joy-Con mandó muestras hace menos de VIGENCIA_MS, manda su acelerómetro (cola FIFO de
// basquet/input/entrada.js: ninguna muestra se bota ni repite); si no, el gesto sintético (input/gesto.js). Los botones de todas las fuentes se
// suman (O). El IR se sintetiza del puntero (input/ir.js) con el último que movió alguien: celular (pose.p), mouse, stick, dedo.
// Cruceta: el celular de lado dibuja la cruceta como el Wii Remote físico girado (web/remote) y manda los bits tal cual; el teclado, el mando y el
// dedo hablan en direcciones de pantalla y aquí se pasan a los bits del Wii Remote sostenido de lado cuando el minijuego es de lado (CRUZ_LADO).
import { crearCelular } from '../../golf/input/celular.js';
import { MUESTRAS_POR_CUADRO, REPOSO as REPOSO_DSU } from '../../golf/input/mando.js';
import { registroWpad, BOTON, IR_NINGUNO } from '../../golf/sim/wsr/wpad.js';
import { crearGesto, INCLINACION_MAX } from './gesto.js';
import { irDePuntero, conIr } from './ir.js';
import { empaquetar, colaAcel } from './muestra.js';

export const VIGENCIA_MS = 500;           // el celular manda mientras haya enviado muestras hace menos de esto
export const COLA = 6, COLA_MAX = 60;      // colchón (muestras de 5 ms) antes de sacar, y tope para botar aunque se mueva (basquet/input/entrada.js)
const COLA_TOPE = 400, QUIETO = 1.5;
const CUADROS_PULSO_BOTON = 4;             // un toque de tecla suelto dura al menos 4 cuadros (el juego lee el flanco)
// Lo que se aprieta y se suelta entre dos lecturas queda apretado estas lecturas: con el juego a 9 cuadros por segundo pasan 110 ms entre una y
// otra y un toque corto se perdía entero. 2, como cada cambio en la cola de los botones táctiles (touch/botones.js)
const CUADROS_SIN_LEER = 2;
// Agitar sin sensores (teclado, mando, pantalla táctil, botón libre): en la ruta C va como el bit de gesto del propio motor (wiiparty-recomp
// engine/include/wp/input.h kMotionShake; wiimote.cpp update_motion lo vuelve una sacudida de 6 Hz a 200 Hz sobre el acelerómetro, la misma que
// usa su teclado, con la que se jugaron los minijuegos). Viaja en la muestra: en línea es entrada como cualquier botón. Un toque = un ciclo (10 cuadros).
export const SACUDIDA_BIT = 0x10000;
export const CUADROS_SACUDIDA = 10;
// nombre del celular (data-b de web/remote) → bit del Wii Remote (BOTON de wpad.js)
export const BIT = Object.freeze({ A: BOTON.A, B: BOTON.B, ONE: BOTON.uno, TWO: BOTON.dos, PLUS: BOTON.mas, MINUS: BOTON.menos, HOME: BOTON.home,
  UP: BOTON.arriba, DOWN: BOTON.abajo, LEFT: BOTON.izquierda, RIGHT: BOTON.derecha });
// Wii Remote sostenido de lado, estilo NES (punta a la izquierda, cruceta bajo el pulgar izquierdo, 1 y 2 bajo el derecho): la flecha ARRIBA de
// la pantalla es el DERECHA del mando, ABAJO es IZQUIERDA, IZQUIERDA es ARRIBA y DERECHA es ABAJO. [Inferido de la forma del mando; isla-dolphin
// lo confirma pulsando cada flecha en un minijuego de lado del banco]
export const CRUZ_LADO = Object.freeze({ arriba: 'RIGHT', abajo: 'LEFT', izq: 'UP', der: 'DOWN' });
export const CRUZ_VERTICAL = Object.freeze({ arriba: 'UP', abajo: 'DOWN', izq: 'LEFT', der: 'RIGHT' });
const DE_PANTALLA = Object.freeze({ UP: 'arriba', DOWN: 'abajo', LEFT: 'izq', RIGHT: 'der' });
export const POSES = Object.freeze(['vertical', 'lado', 'apuntar']);
// Teclado y mouse (shell/controles/isla.js lo muestra; un teclado = un asiento). Las flechas son la cruceta (direcciones de pantalla), Enter y el
// clic izquierdo A, Shift y el clic derecho B, Z y X los botones 1 y 2, M el − (mapa del tablero), Espacio agita (sostenido) y A/D W/S inclinan y Q/E giran la muñeca
export const TECLAS = Object.freeze({
  ArrowUp: ['cruz', 'arriba'], ArrowDown: ['cruz', 'abajo'], ArrowLeft: ['cruz', 'izq'], ArrowRight: ['cruz', 'der'],
  Enter: ['boton', 'A'], ShiftLeft: ['boton', 'B'], ShiftRight: ['boton', 'B'], KeyZ: ['boton', 'ONE'], KeyX: ['boton', 'TWO'], KeyM: ['boton', 'MINUS'],
  Space: ['agitar'], KeyA: ['inclinar', 'izq'], KeyD: ['inclinar', 'der'], KeyW: ['inclinar', 'adelante'], KeyS: ['inclinar', 'atras'], KeyQ: ['girar', -1], KeyE: ['girar', 1],
});
export const MOUSE = Object.freeze({ 0: 'A', 2: 'B' });   // botón del mouse → botón del Wii Remote; el movimiento es el puntero
export const PASO_DIGITAL = 6 * Math.PI / 180;   // tecla o cruceta: cuánto se inclina o gira por cuadro (360°/s, el ritmo del teclado del port, wiimote.cpp kTiltSpeed)
const INCLINAR = { izq: [-1, 0], der: [1, 0], adelante: [0, 1], atras: [0, -1] };
// Posición del mouse o del dedo sobre el área del juego → puntero −1…1 (x → derecha, y → abajo; ±1 = borde de la pantalla)
export const punteroDe = (x, y, r) => [Math.max(-2, Math.min(2, ((x - r.left) / r.width) * 2 - 1)), Math.max(-2, Math.min(2, ((y - r.top) / r.height) * 2 - 1))];
const SIN_REPOSO = Object.freeze({ acc: REPOSO_DSU.slice(0, 3), giro: REPOSO_DSU.slice(3, 6) });
const REPOSO_G = Object.freeze([0, 0, 1]);   // el Wii Remote quieto, la cara arriba

// Botones que en este minijuego no hacen nada y por eso también agitan (minijuegos de agitar: un solo botón basta). Conservan su bit.
const AGITA_LIBRE = Object.freeze({ A: 'A', B: 'B', ONE: '1', TWO: '2' });
export const agitaCon = (min, nombre) => !!min?.mov.includes('agitar') && !!AGITA_LIBRE[nombre] && !min.botones.includes(AGITA_LIBRE[nombre]);

// Un asiento: las fuentes del jugador y su cola de reportes. sala = { pose, min } de ESTE asiento (en 1 contra 3 cada uno juega otra cosa)
export function crearAsiento(sala) {
  const cel = crearCelular({ ir: false }), gesto = crearGesto();
  const libres = new Map();   // botón → cuántas fuentes lo sostienen agitando (se suelta igual aunque cambie el minijuego)
  let pulsoAg = 0, agSinLeer = false;
  const agitaLibre = (nombre, abajo) => {
    const n = libres.get(nombre) ?? 0;
    if (abajo && agitaCon(sala.min, nombre)) { libres.set(nombre, n + 1); asiento.agitar(true); }
    else if (!abajo && n > 0) { libres.set(nombre, n - 1); asiento.agitar(false); }
  };
  const cola = [];   // muestras { w, a } y cambios de botón { boton, down } del celular, en orden de llegada
  const teclas = new Set(), cuentas = new Map(), pulsos = new Map(), cruces = new Map();   // botones de otras fuentes: nombre → cuántas fuentes lo sostienen
  let nCola = 0, llenando = true, ultima = null, ultimaMuestra = -Infinity, previa = null;
  let punt = null, inclinar = [0, 0], girar = 0, agitar = 0, meta = [0, 0, 0], rampa = [0, 0, 0];
  const sacar = () => {   // la muestra más vieja; los botones que había antes se aplican al pasar
    while (cola.length) { const m = cola.shift(); if (m.boton) { cel.boton(m.boton, m.down); flanco(m.boton, m.down); continue; } nCola--; return m; }
    return null;
  };
  const quieto = () => { const m = cola.find((x) => !x.boton); return !m || Math.hypot(m.w[0], m.w[1], m.w[2]) < QUIETO; };
  const sinLeer = new Set();   // apretados que el juego todavía no ha leído
  const flanco = (nombre, abajo) => { if (abajo) sinLeer.add(nombre); else if (sinLeer.delete(nombre)) pulsos.set(nombre, CUADROS_SIN_LEER); };
  const sostener = (nombre, abajo) => { cuentas.set(nombre, Math.max(0, (cuentas.get(nombre) ?? 0) + (abajo ? 1 : -1))); if (abajo || !cuentas.get(nombre)) flanco(nombre, abajo); };
  const asiento = {
    // Mensaje `rm` del celular, del Wii Remote real o del Joy-Con (web/app/game/input/remote.js documenta el formato)
    rm(msg, t = performance.now()) {
      if (msg?.k === 'smp' && Array.isArray(msg.s)) {
        for (const v of msg.s) if (Array.isArray(v) && v.length >= 6) { cola.push({ t: 0, w: [v[0], v[1], v[2]], a: [v[3], v[4], v[5]] }); nCola++; }
        while (nCola > COLA_TOPE) sacar();   // nadie la lee (pausa): solo lo último
        ultimaMuestra = t;
      } else if (msg?.k === 'btn' && BIT[msg.b]) {
        // el stick del Joy-Con hace de cruceta con el mando de pie; en un minijuego de lado es una dirección de pantalla (el Wii Remote real manda sus bits tal cual)
        const b = msg.disp === 'joycon' && sala.pose === 'lado' && DE_PANTALLA[msg.b] ? CRUZ_LADO[DE_PANTALLA[msg.b]] : msg.b;
        cola.push({ boton: b, down: !!msg.down });
        if (!msg.disp) agitaLibre(b, !!msg.down);   // el celular también agita con un botón libre; el Wii Remote real, no (1:1)
      }
      else if (msg?.k === 'pose' && Array.isArray(msg.p)) punt = [msg.p[0], msg.p[1]];
    },
    // Botón del Wii Remote por nombre (BIT) desde cualquier otra fuente; varias fuentes a la vez cuentan como una
    boton(nombre, abajo) {
      if (!BIT[nombre]) return;
      if (abajo && !cuentas.get(nombre) && pulsos.has(nombre)) pulsos.delete(nombre);
      sostener(nombre, abajo);
      agitaLibre(nombre, abajo);
    },
    toque(nombre) { if (BIT[nombre]) pulsos.set(nombre, CUADROS_PULSO_BOTON); },   // flanco: un toque corto
    // Flecha de PANTALLA ('arriba'|'abajo'|'izq'|'der'); en un minijuego de lado se vuelve el bit del mando girado. Soltar suelta el mismo bit.
    cruz(dir, abajo) {
      const nombre = abajo ? (sala.pose === 'lado' ? CRUZ_LADO : CRUZ_VERTICAL)[dir] : cruces.get(dir);
      if (!nombre) return;
      if (abajo === cruces.has(dir)) return;
      if (abajo) cruces.set(dir, nombre); else cruces.delete(dir);
      sostener(nombre, abajo);
    },
    puntero(x, y) { punt = x == null ? null : [x, y]; },
    // Tecla del juego (event.code): true si es nuestra (para preventDefault); ignora la repetición del teclado
    tecla(code, abajo) {
      const t = TECLAS[code];
      if (!t) return false;
      if (abajo === teclas.has(code)) return true;
      if (abajo) teclas.add(code); else teclas.delete(code);
      if (t[0] === 'cruz') asiento.cruz(t[1], abajo);
      else if (t[0] === 'boton') asiento.boton(t[1], abajo);
      else if (t[0] === 'agitar') asiento.agitar(abajo);
      else {   // inclinar y girar: lo que sostienen las teclas ahora
        const d = [...teclas].map((c) => TECLAS[c]).filter((x) => x[0] === 'inclinar').reduce((a, x) => [a[0] + INCLINAR[x[1]][0], a[1] + INCLINAR[x[1]][1]], [0, 0]);
        asiento.empujar(d[0], d[1], [...teclas].map((c) => TECLAS[c]).filter((x) => x[0] === 'girar').reduce((a, x) => a + x[1], 0));
      }
      return true;
    },
    // Botón del mouse (0 = A, 2 = B)
    mouse(boton, abajo) { if (MOUSE[boton]) asiento.boton(MOUSE[boton], abajo); },   // −1…1, +x derecha, +y abajo; ±1 = borde de la pantalla (null = fuera)
    inclinar(x, y) { inclinar = [x, y]; },   // −1…1
    girar(v) { girar = v; },
    empujar(x, y, giro) { meta = [x, y, giro]; },   // teclas o cruceta (−1, 0 o 1): crece de a poco mientras se mantiene y vuelve al soltar
    agitar(on) {   // soltado antes de que el juego lo lea: vale por un toque (un ciclo)
      agitar = Math.max(0, agitar + (on ? 1 : -1));
      if (on) agSinLeer = true; else if (agSinLeer && !agitar) { agSinLeer = false; asiento.sacudir(); }
    },
    sacudir() { pulsoAg = CUADROS_SACUDIDA; },   // un golpe suelto (un toque del botón «¡Agita!»)
    get agitando() { return agitar > 0 || pulsoAg > 0; },
    // suelta todo, también lo que sostenía el celular o el Wii Remote: si se levanta en la pausa o sin conexión, ese aviso no llega
    soltar() { cola.length = 0; nCola = 0; llenando = true; cel.botones(0); teclas.clear(); cuentas.clear(); pulsos.clear(); cruces.clear(); libres.clear(); inclinar = [0, 0]; girar = 0; agitar = 0; pulsoAg = 0; agSinLeer = false; sinLeer.clear(); meta = [0, 0, 0]; rampa = [0, 0, 0]; gesto.soltar(); },
    get puntoActual() { return punt; },
    get pose() { return sala.pose; },
    get minijuego() { return sala.min; },
    get celularVivo() { return performance.now() - ultimaMuestra < VIGENCIA_MS; },
    // ---- el cuadro: qué muestras del movimiento y qué botones ----
    // El movimiento sale del celular (cola FIFO, k muestras de 5 ms por cuadro) mientras mande; si no, del gesto sintético. Los botones, de todas las fuentes.
    // conGesto: la sacudida va en el acelerómetro sintético (ruta B); en la ruta C la hace el motor con SACUDIDA_BIT
    tomar(k, t, conGesto = true) {
      const sacude = asiento.agitando;
      agSinLeer = false;
      if (pulsoAg > 0) pulsoAg--;
      if (t - ultimaMuestra < VIGENCIA_MS) {
        while (nCola > k + COLA_MAX || (nCola > k + COLA + 2 && !cel.mascara && quieto())) sacar();
        if (llenando && nCola >= k + COLA) llenando = false;
        const usar = [];
        while (!llenando && usar.length < k && nCola) usar.push(sacar());
        if (!llenando && !nCola && usar.length < k) llenando = true;
        if (usar.length) ultima = usar.at(-1);
        while (usar.length < k && ultima) usar.push({ ...ultima, w: [0, 0, 0] });
        return { usar, fila: null, sacude };
      }
      while (cola.length) sacar();   // el celular dejó de mandar: se descarta lo viejo (los botones se aplican)
      nCola = 0; llenando = true; ultima = null;
      const tope = sala.min?.tope, tope1 = (v) => Math.max(-1, Math.min(1, v));
      rampa = rampa.map((v, i) => { const paso = PASO_DIGITAL / (tope ?? (i < 2 ? INCLINACION_MAX : Math.PI / 3)); return v + Math.max(-paso, Math.min(paso, meta[i] - v)); });
      return { usar: null, fila: gesto.cuadro({ pose: sala.pose, inclinar: [tope1(inclinar[0] + rampa[0]), tope1(inclinar[1] + rampa[1])], girar: tope1(girar + rampa[2]), agitar: conGesto && sacude, tope }), sacude };
    },
    mascara() {
      sinLeer.clear();
      let m = cel.mascara;
      for (const [n, c] of cuentas) if (c > 0) m |= BIT[n];
      for (const [n, c] of pulsos) { m |= BIT[n]; if (c <= 1) pulsos.delete(n); else pulsos.set(n, c - 1); }
      return m;
    },
    // Ruta B (VM PowerPC): los registros WPAD crudos del cuadro (3, 3, 4 de 0x40 bytes)
    registros(cuadro, t = performance.now()) {
      const k = MUESTRAS_POR_CUADRO[cuadro % 3];
      const { usar, fila } = asiento.tomar(k, t);
      let regs;
      if (usar) { cel.poner(usar); regs = cel.cuadro(Infinity, k); }
      else regs = Array.from({ length: k }, () => { const p = previa ?? SIN_REPOSO; previa = fila; return registroWpad({ acc: fila.acc, giro: fila.giro, botones: 0, ir: IR_NINGUNO }, p); });
      const mascara = asiento.mascara(), ir = punt ? irDePuntero(punt[0], punt[1]) : IR_NINGUNO;
      for (const r of regs) { conIr(r, ir); r[0] = mascara >> 8; r[1] = mascara & 0xff; }
      return regs;
    },
    // Ruta C (wiiparty-recomp): UNA muestra por retrace, la que el motor fija por canal (frame_input.h Sample): botones WPAD, puntero −1…1 (el motor arma el IR), y
    // el acelerómetro del Wii Remote en g. Con el celular o el Wii Remote real van además las muestras de 200 Hz del cuadro (acel): el juego detecta el agitado
    // en ellas (Pad_IsSwung), no en una sola por retrace. El botón «¡Agita!» no las manda: su sacudida la hace el motor (SACUDIDA_BIT).
    muestra(cuadro, t = performance.now()) {
      const { usar, fila, sacude } = asiento.tomar(MUESTRAS_POR_CUADRO[cuadro % 3], t, false);
      let accel = REPOSO_G, acel = null;
      if (usar?.length) {
        const g = usar.map((m) => [-m.a[0], -m.a[1], m.a[2]]);   // marco del celular → del Wii Remote (golf/input/celular.js dsuDeMuestra)
        const d = (a) => Math.abs(Math.hypot(...a) - 1);
        accel = g.reduce((x, y) => (d(y) > d(x) ? y : x));
        if (!sacude) acel = colaAcel(g);
      } else if (fila) accel = fila.raw;
      return { buttons: asiento.mascara() | (sacude ? SACUDIDA_BIT : 0), pointer_valid: !!punt, pointer_x: punt?.[0] ?? 0, pointer_y: punt?.[1] ?? 0, motion_valid: true, accel, ...(acel && { acel }) };
    },
  };
  return asiento;
}

export function crearEntradaIsla({ asientos = 4, tabla = null } = {}) {
  const sala = { tabla };
  // por asiento: min = { mg, rol, cont, pose, botones, mov } del minijuego que juega (tabla.js), null en el tablero, los menús y si mira un duelo
  const salas = Array.from({ length: asientos }, () => ({ pose: 'vertical', min: null }));
  const oyentes = new Set();
  const avisar = () => { for (const f of oyentes) f(salas[0].min); };
  const lista = salas.map((s) => crearAsiento(s));
  const vistos = new Map();   // asiento → { cuadro, regs }: la VM puede pedir el mismo cuadro dos veces (rollback) y recibe lo mismo
  const cache = (n, cuadro, tipo, hacer) => { const k = `${n}:${tipo}`, v = vistos.get(k); if (v?.cuadro === cuadro) return v.valor; const valor = hacer(); vistos.set(k, { cuadro, valor }); return valor; };
  const muestraDe = (n, cuadro, t) => cache(n, cuadro, 'muestra', () => lista[n - 1].muestra(cuadro, t));
  return {
    asiento: (n) => lista[n - 1],
    get pose() { return salas[0].pose; },   // del asiento 1 (cada asiento tiene la suya: asiento(n).pose)
    fijarPose(p) { if (POSES.includes(p)) { for (const s of salas) s.pose = p; avisar(); } },
    // Minijuego en curso (n.º del disco) y rol de cada asiento (recomp/escena.js: un número para todos o [por asiento], null = mira): fija la pose y
    // lo que muestran el celular, la pantalla táctil, el mando y el teclado; fijarMinijuego(null) = tablero / menús. menu = la pantalla de
    // instrucciones de ese minijuego (se practica y además se maneja su menú: min.menu)
    fijarMinijuego(mg, rol = 0, menu = false) {
      let alguno = false;
      salas.forEach((s, i) => {
        const r = Array.isArray(rol) ? rol[i] : rol;
        const m = mg == null || r == null ? null : sala.tabla?.minijuego(mg, r);   // sin tabla o con un minijuego que no está: como el tablero (de pie, botones)
        s.min = m ? { mg, ...m, ...(menu && { menu }) } : null;
        s.pose = m ? m.pose : 'vertical';
        alguno ||= !!m;
      });
      avisar();
      return alguno || mg == null;
    },
    usarTabla(t) { sala.tabla = t; },
    get minijuego() { return salas[0].min; },
    alCambiar(f) { oyentes.add(f); return () => oyentes.delete(f); },
    // Lo que la pantalla le dice al celular del asiento n en remote.ui (web/remote: hold = cómo se sostiene)
    ui(n = 1) { return { juego: 'isla', hold: salas[n - 1].pose }; },
    reportes(n, cuadro, t) {
      return cache(n, cuadro, 'regs', () => lista[n - 1].registros(cuadro, t));
    },
    // Ruta C: la muestra del retrace (objeto de frame_input.h), su paquete de 15 bytes (buttons, pointer, accel, flags) y las muestras de 200 Hz (o null) por
    // asiento; mismo cuadro = mismo resultado
    muestra: muestraDe,
    paquete(n, cuadro, t) { return cache(n, cuadro, 'paquete', () => empaquetar(muestraDe(n, cuadro, t))); },
    acel(n, cuadro, t) { return muestraDe(n, cuadro, t).acel ?? null; },
    soltarTodo() { for (const a of lista) a.soltar(); },
  };
}
