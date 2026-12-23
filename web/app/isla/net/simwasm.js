// Wii Party real (el módulo wasm de wiiparty-recomp, ya iniciado en recomp/trabajador.js) detrás de la interfaz del simulador de la red
// (net/simfalso.js): cuadro(entradas[4], rehecho), huella(), guardar()/restaurar()/olvidarAntes(), exportar()/importar(), cpu(s), falta(),
// fin(). Es la versión del navegador de pipeline/isla/recomp/estado/simwasm.mjs (isla-vm), que la probó en Node con el juego real: misma
// lógica de relevo por la CPU (MAPA § 7.1) y del punto con su cuadro. Corre DENTRO del trabajador (llamadas síncronas a M._wp_*).
//   const sim = simWasm(M, { audio })   audio() vacía el anillo del DSP; sim.sonido() devuelve lo de los cuadros no rehechos
const MUESTRA = 15, N = 4;
// byte de control del asiento i (0 humano, 1 consola); cuenta de humanos (u8, se calcula si aún vale 0); bit 2 de u16be(VETO): pausa o diálogo
const CONTROL = 0x8023198c, PASO = 0x30, CUENTA = 0x8024238c, VETO = 0x802f5e74;
// el asiento que tomó la CPU sigue con el mando «presente y quieto» (con null el Wii Remote emulado se desconecta y no vuelve bien con rewind)
const QUIETO = Uint8Array.from({ length: MUESTRA }, (_, i) => (i === MUESTRA - 1 ? 0x80 : 0));

export function simWasm(M, { audio = () => [] } = {}) {
  const faltan = ['_wp_entrada', '_wp_leer', '_wp_escribir8', '_wp_guardar', '_wp_restaurar', '_wp_olvidar_antes', '_wp_exportar', '_wp_exportado', '_wp_importar'].filter((fn) => !M[fn]);
  if (faltan.length) throw new Error(`Este build del juego todavía no juega en línea (le falta ${faltan.join(', ')})`);
  const ent = M._malloc(MUESTRA * N);
  const poner = (s, b) => { if (b) { M.HEAPU8.set(b, ent + MUESTRA * s); M._wp_entrada(s, ent + MUESTRA * s); } else M._wp_entrada(s, 0); };
  let f = 0, pendientes = 0, tomados = 0, pcm = [];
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
    cuadro(entradas, rehecho = false) {
      M._wp_dibujar?.(rehecho ? 0 : 1);
      relevar();
      for (let s = 0; s < N; s++) poner(s, entradas[s] ?? (tomados & (1 << s) ? QUIETO : null));
      M._wp_cuadro();
      f++;
      const trozos = audio();
      if (!rehecho) pcm.push(...trozos);   // lo de un cuadro rehecho ya sonó (o no tiene que sonar)
    },
    sonido() { const p = pcm; pcm = []; return p; },
    tasa: () => M._wp_audio_tasa(),
    huella: () => (M._wp_huella(0) ^ Math.imul(M._wp_huella(1), 0x9e3779b1)) >>> 0,
    // un punto del registro de páginas; restaurar borra los posteriores (state::rewind); olvidarAntes libera los viejos (rollback.js podar)
    guardar: () => ({ id: M._wp_guardar(), f, pendientes, tomados }),
    restaurar(p) { M._wp_restaurar(p.id); f = p.f; pendientes = p.pendientes; tomados = p.tomados; },
    olvidarAntes(p) { M._wp_olvidar_antes(p.id); },
    exportar() {
      const tam = M._wp_exportar(), ptr = M._wp_exportado();
      const out = new Uint8Array(tam + 12), v = new DataView(out.buffer);
      v.setUint32(0, f, true); v.setUint32(4, pendientes, true); v.setUint32(8, tomados, true);
      out.set(M.HEAPU8.subarray(ptr, ptr + tam), 12);
      return out;
    },
    importar(b) {
      const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
      f = v.getUint32(0, true); pendientes = v.getUint32(4, true); tomados = v.getUint32(8, true);
      const tam = b.length - 12, ptr = M._malloc(tam);
      M.HEAPU8.set(b.subarray(12), ptr); M._wp_importar(ptr, tam); M._free(ptr);
    },
    cpu(s) { pendientes |= 1 << s; tomados |= 1 << s; },
    falta: () => null,   // el disco se lee con XHR síncrono en el trabajador: una pantalla lenta se atrasa y se pone al día
    fin: () => null,     // fin de partida del juego real: pendiente (MAPA, isla-re-astra: diálogo final y ganador en estado 22)
    get cuadroActual() { return f; },
  };
}
