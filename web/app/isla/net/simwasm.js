// Wii Party real (el módulo wasm de wiiparty-recomp, ya iniciado en recomp/trabajador.js) detrás de la interfaz del simulador de la red
// (net/simfalso.js): cuadro(entradas[4], rehecho), huella(), guardar()/restaurar()/olvidarAntes(), exportar()/importar(), cpu(s), falta(),
// fin(). Es la versión del navegador de pipeline/isla/recomp/estado/simwasm.mjs (isla-vm), que la probó en Node con el juego real: misma
// lógica de relevo por la CPU (MAPA § 7.1) y del punto con su cuadro. Corre DENTRO del trabajador (llamadas síncronas a M._wp_*).
//   const sim = simWasm(M, { audio })   audio() vacía el anillo del DSP; sim.sonido() devuelve lo de los cuadros no rehechos
import { leerEscena, enInstrucciones } from '../recomp/escena.js';

const MUESTRA = 15, N = 4;
// byte de control del asiento i (0 humano, 1 consola); cuenta de humanos (u8, se calcula si aún vale 0); bit 2 de u16be(VETO): pausa o diálogo
const CONTROL = 0x8023198c, PASO = 0x30, CUENTA = 0x8024238c, VETO = 0x802f5e74;
// el asiento que tomó la CPU sigue con el mando «presente y quieto» (con null el Wii Remote emulado se desconecta y no vuelve bien con rewind)
const QUIETO = Uint8Array.from({ length: MUESTRA }, (_, i) => (i === MUESTRA - 1 ? 0x80 : 0));
// fin de la partida (MAPA § 4, § 5.1 y «Ejemplo de lectura durante los resultados», isla-re-astra): escena activa N = ptr(0x802f5d9c)
// con nombre «mr001», su BSS = ptr(ptr(N)+0x10), S = ptr(BSS+0x14), T = ptr(S+0x1c8); en el estado 22 de T, B = ptr(T+0x1d4) con la
// marca de fin B+0xe8 y G = ptr(B+0x98): ganador en B+0x11c y distancias en G+0x1f4. Modo de juego (0 = Isla Aventura) en 0x80231d6c
const ESCENA = 0x802f5d9c, MODO = 0x80231d6c, JUEGO_LIBRE = 0x12;
const VER_RESULTADO = 300;   // cuadros que un minijuego suelto muestra sus resultados antes de darse por terminado
const enMemoria = (p) => (p >= 0x80000000 && p < 0x81800000) || (p >= 0x90000000 && p < 0x94000000);

// → { orden, puesto, distancia } (asientos 0…3; puesto desde 1, empates compartidos) o null si el juego no está en los resultados
export function clasificarIsla(leer) {
  const u32 = (p) => leer(p, 4) >>> 0;
  const ptr = (p) => { if (!enMemoria(p)) return 0; const v = u32(p); return enMemoria(v) ? v : 0; };
  if (u32(MODO) !== 0) return null;
  if (leerEscena(leer)?.escena !== 'mr001') return null;
  const O = ptr(ptr(ESCENA)), BSS = O && ptr(O + 0x10), S = BSS && ptr(BSS + 0x14), T = S && ptr(S + 0x1c8);
  if (!T || u32(T + 0x1bc) !== 22) return null;
  const B = ptr(T + 0x1d4), G = B && ptr(B + 0x98);
  if (!G || leer(B + 0xe8, 1) !== 1) return null;
  const lista = ptr(G + 0x1c0), ficha = ptr(B + 0x11c);
  if (!lista || !ficha || u32(G + 0x1c4) !== 4) return null;
  const asientos = [0, 1, 2, 3];
  const ganador = asientos.find((i) => u32(lista + i * 4) === ficha);
  if (ganador === undefined || u32(ficha + 0x2dc) !== ganador || leer(ficha + 0x326, 1) !== 1) return null;
  const distancia = asientos.map((i) => u32(G + 0x1f4 + i * 4) | 0);
  const resto = asientos.filter((i) => i !== ganador).sort((i, j) => distancia[i] - distancia[j] || i - j);
  return { orden: [ganador, ...resto], puesto: asientos.map((i) => (i === ganador ? 1 : 2 + resto.filter((j) => distancia[j] < distancia[i]).length)), distancia };
}

// un minijuego suelto (Juego libre) en sus resultados → { puesto } (por asiento, desde 1, empates compartidos; null = miraba el duelo) o null.
// Ficha de cada jugador: grupo +0x04 (negativo = mira) y puesto +0x28 (0 = primero), ya escritos al llegar a esa escena
export function clasificarMinijuego(leer) {
  if (leer(MODO, 4) >>> 0 !== JUEGO_LIBRE || leerEscena(leer)?.escena !== 'inst' || enInstrucciones(leer) !== false) return null;
  const F = 0x80231980;
  return { puesto: [0, 1, 2, 3].map((i) => ((leer(F + PASO * i + 4, 4) | 0) < 0 ? null : (leer(F + PASO * i + 0x28, 4) >>> 0) + 1)) };
}

// texturas que el juego copió de la pantalla una sola vez (caras de los Mii, fondos): están solo en la GPU, así que el estado exportado no
// las trae y quien lo carga las vería mal (motor: wp/gx_render.h § export_copies). Van detrás del estado: sus bytes, su largo y la marca
const COPIAS = 0x49504f43;   // «COPI»
export function leerCopias(M) {
  const n = M._wp_copias_exportar?.();
  if (!n) return null;
  const p = M._wp_copias_exportadas();
  return M.HEAPU8.slice(p, p + n);
}

// delante del estado: f, pendientes, tomados y el resultado ya visto (JSON): si el estado 22 terminó antes de la foto, quien la carga igual vota
function cabecera({ f, pendientes, tomados, resultado }) {
  const res = new TextEncoder().encode(resultado ? JSON.stringify(resultado) : ''), out = new Uint8Array(16 + res.length), v = new DataView(out.buffer);
  v.setUint32(0, f, true); v.setUint32(4, pendientes, true); v.setUint32(8, tomados, true); v.setUint32(12, res.length, true);
  out.set(res, 16);
  return out;
}

// alDia(): con el dibujo en otro trabajador, si no va atrás (rollback.js avanzar)
// copias(): las texturas de quien dibuja (Uint8Array, promesa si dibuja otro trabajador, o null si aquí no se pueden leer)
export function simWasm(M, { audio = () => [], copias: leer = () => leerCopias(M), alDia = () => true } = {}) {
  const faltan = ['_wp_entrada', '_wp_leer', '_wp_escribir8', '_wp_guardar', '_wp_restaurar', '_wp_olvidar_antes', '_wp_exportar', '_wp_exportado', '_wp_importar'].filter((fn) => !M[fn]);
  if (faltan.length) throw new Error(`Este build del juego todavía no juega en línea (le falta ${faltan.join(', ')})`);
  // por asiento 40 bytes: la muestra desde el 1 y así las muestras extra de acelerómetro (i16) quedan en el 16, alineadas
  const ent = M._malloc(40 * N);
  const poner = (s, b) => {
    const p = ent + 40 * s + 1;
    if (b) M.HEAPU8.set(b, p);
    M._wp_entrada(s, b ? p : 0);
    M._wp_entrada_acel?.(s, p + MUESTRA, b ? (b.length - MUESTRA) / 6 : 0);   // en cada cuadro, también con 0
  };
  let f = 0, pendientes = 0, tomados = 0, pcm = [], resultado = null;
  // copias de la pantalla a una textura en los últimos 8 cuadros sin dibujar: las que se repiten (3 de 8: la escena las hace seguido) las
  // vuelve a hacer el próximo cuadro dibujado; una de más es de una sola vez (un fondo) y hay que rehacer ese cuadro (rollback.js redibujar)
  const copias = [];
  let perdio = false;
  // arranque directo (ESTADO-WASM § 4): 0 sin pedido, 1 esperando, 2 hecho, 3–5 siguió el título. Quien lo pidió no suena hasta el tablero
  const arranque = () => M._wp_arranque_estado?.() ?? 0;
  let tapado = arranque() === 1;
  // relevo pendiente en un corte seguro: una escritura por asiento (por wr8: entra al registro de páginas del rollback)
  function relevar() {
    if (!pendientes || M._wp_leer(VETO, 2) & 2) return;
    if (M._wp_leer(CUENTA, 1) === 0) {
      let humanos = 0;
      for (let i = 0; i < N; i++) if (M._wp_leer(CONTROL + PASO * i, 1) === 0) humanos++;
      M._wp_escribir8(CUENTA, humanos);
    }
    for (let i = 0; i < N; i++) if (pendientes & (1 << i) && M._wp_leer(CONTROL + PASO * i, 1) === 0) M._wp_escribir8(CONTROL + PASO * i, 1);
    pendientes = 0;
  }
  return {
    // rehecho: ya sonó (no se repite el audio); dibuja: solo el último cuadro de cada paso de la red
    cuadro(entradas, rehecho = false, dibuja = !rehecho) {
      M._wp_dibujar?.(dibuja ? 1 : 0);
      relevar();
      for (let s = 0; s < N; s++) poner(s, entradas[s] ?? (tomados & (1 << s) ? QUIETO : null));
      const antes = dibuja ? 0 : M._wp_copias_saltadas?.() ?? 0;
      M._wp_cuadro();
      f++;
      perdio = false;
      if (!dibuja && M._wp_copias_saltadas) {
        const n = M._wp_copias_saltadas() - antes;
        perdio = n > (copias.slice().sort((a, b) => b - a)[2] ?? 0);
        copias.push(n); if (copias.length > 8) copias.shift();
      }
      // el resultado queda pegado al estado (va en guardar/restaurar): el estado 22 puede durar menos que el paso entre huellas
      if (!resultado) {
        const leer = (d, n) => M._wp_leer(d, n), suelto = clasificarMinijuego(leer);
        resultado = suelto ? { ...suelto, desde: f } : clasificarIsla(leer);
      }
      const trozos = audio();
      // el estado 2 llega antes de que el tablero (o las instrucciones de un minijuego suelto) esté enlazado: se espera la escena (con 3–5 se deja de tapar)
      if (tapado) { const a = arranque(); tapado = a === 1 || (a === 2 && !/^(mr001|inst)$/.test(leerEscena((d, n) => M._wp_leer(d, n))?.escena)); }
      if (!rehecho && !tapado) pcm.push(...trozos);   // lo de un cuadro rehecho ya sonó (o no tiene que sonar)
    },
    tapado: () => tapado,
    perdio: () => perdio,   // el último cuadro corrió sin dibujar y se perdió una copia de una sola vez
    alDia,
    sonido() { const p = pcm; pcm = []; return p; },
    arranque,
    tasa: () => M._wp_audio_tasa(),
    huella: () => (M._wp_huella(0) ^ Math.imul(M._wp_huella(1), 0x9e3779b1)) >>> 0,
    // un punto del registro de páginas; restaurar borra los posteriores (state::rewind); olvidarAntes libera los viejos (rollback.js podar)
    guardar: () => ({ id: M._wp_guardar(), f, pendientes, tomados, resultado }),
    restaurar(p) { M._wp_restaurar(p.id); f = p.f; pendientes = p.pendientes; tomados = p.tomados; resultado = p.resultado; },
    olvidarAntes(p) { M._wp_olvidar_antes(p.id); },
    exportar() {
      const cab = cabecera({ f, pendientes, tomados, resultado }), tam = M._wp_exportar(), ptr = M._wp_exportado(), out = new Uint8Array(cab.length + tam);
      out.set(cab);
      out.set(M.HEAPU8.subarray(ptr, ptr + tam), cab.length);
      return out;
    },
    // lo mismo desde un punto, sin volver a él y por partes (motor v5.14): cada una cuesta ~2 ms y entre medio se sigue jugando. punto() = el de ese
    // cuadro (rehacerlo le cambia la ficha), o undefined si ya no está: termina en false y lo juntado no sirve
    partes: M._wp_exportar_punto && function* partes(punto) {
      const tomar = (n) => M.HEAPU8.slice(M._wp_exportado(), M._wp_exportado() + n);
      let p = punto();
      yield cabecera(p);
      if (!(p = punto())) return false;
      yield tomar(M._wp_exportar_punto(p.id));
      for (let desde = 0, n; (p = punto()); desde += n) {
        if (!(n = M._wp_exportar_memoria(p.id, desde))) return true;
        yield tomar(n);
      }
      return false;
    },
    // para subirlo: lo exportado y las texturas de esta pantalla (se leen en esta misma llamada, antes de seguir jugando). Por partes: juntarlas
    // sería otra copia de 90 MB en el teléfono
    async conCopias(b) {
      const c = await leer();
      if (!c?.length) return b;
      const cola = new DataView(new ArrayBuffer(8));
      cola.setUint32(0, c.length, true); cola.setUint32(4, COPIAS, true);
      return [b, c, new Uint8Array(cola.buffer)];
    },
    importar(todo) {
      const cola = new DataView(todo.buffer, todo.byteOffset, todo.byteLength), fin = todo.length - 8;
      const deCopias = fin > 16 && cola.getUint32(fin + 4, true) === COPIAS ? cola.getUint32(fin, true) : 0;
      const b = deCopias ? todo.subarray(0, fin - deCopias) : todo;
      const v = new DataView(b.buffer, b.byteOffset, b.byteLength), largo = v.getUint32(12, true), cab = 16 + largo;
      f = v.getUint32(0, true); pendientes = v.getUint32(4, true); tomados = v.getUint32(8, true);
      resultado = largo ? JSON.parse(new TextDecoder().decode(b.subarray(16, cab))) : null;
      const pasar = (datos, fn) => { const ptr = M._malloc(datos.length); M.HEAPU8.set(datos, ptr); M[fn](ptr, datos.length); M._free(ptr); };
      pasar(b.subarray(cab), '_wp_importar');
      // La foto de otra pantalla ya pasó la carga. Solo f=0 reconstruye el arranque desde el principio.
      if (f > 0) tapado = false;
      if (deCopias && M._wp_copias_importar) pasar(todo.subarray(fin - deCopias, fin), '_wp_copias_importar');
    },
    cpu(s) { pendientes |= 1 << s; tomados |= 1 << s; },
    falta: () => null,   // el disco se lee con XHR síncrono en el trabajador: una pantalla lenta se atrasa y se pone al día
    fin: () => (resultado?.desde && f < resultado.desde + VER_RESULTADO ? null : resultado),
    // por turnos (la red pide lockstep): todo lo que no es un minijuego
    tablero: () => !/^mg/.test(leerEscena((d, n) => M._wp_leer(d, n))?.escena ?? ''),
    get cuadroActual() { return f; },
  };
}
