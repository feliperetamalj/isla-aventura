// Wii Party real (wasm de wiiparty-recomp con una sola pila, docs/isla/ESTADO-WASM.md) detrás de la interfaz del simulador de la red
// (web/app/isla/net/simfalso.js): cuadro(entradas[4], rehecho), huella(), guardar()/restaurar(), exportar()/importar(), cpu(s), falta(),
// fin(), cuadroActual. Solo Node (pruebas de red con el juego real); en el navegador el juego vive en un trabajador (recomp/isla.js).
//   const sim = await crearSimWasm({ js, disco, nand, preludio, cuadrosPreludio })
//     preludio: bytes de un .wpin (formato de frame_input) que se reproduce antes del cuadro 0 de la red, igual en todas las pantallas
//     (título → menús → tablero); el cuadro 0 de la red es el siguiente
//   El build se enlaza con -sENVIRONMENT=node -sNODERAWFS=1 y exporta wp_entrada, wp_leer, wp_escribir8, wp_exportar, wp_exportado,
//   wp_importar, _malloc y HEAPU8 (pre-node.js pasa las WP_* de process.env: WP_DETERMINISTIC=1 y WP_DETERMINISTIC_TURBO=1).
import path from 'node:path';

const MUESTRA = 15, N = 4;
// relevo por la CPU (MAPA § 7.1): byte de control del asiento i en 0x8023198c + 0x30·i (0 humano, 1 consola); la cuenta de humanos en
// 0x8024238c (u8) se calcula como 0x8000dd70 si aún vale 0; con el bit 2 de u16be(0x802f5e74) (pausa o diálogo) se aplaza
const CONTROL = 0x8023198c, PASO = 0x30, CUENTA = 0x8024238c, VETO = 0x802f5e74;
// un asiento que tomó la CPU sigue con el mando «presente y quieto»: con null el Wii Remote emulado se desconecta y esa desconexión no
// vuelve bien con rewind (diverge con puntos cada 5 cuadros; ESTADO-WASM § 2b)
const QUIETO = Uint8Array.from({ length: MUESTRA }, (_, i) => (i === MUESTRA - 1 ? 0x80 : 0));

// cuadros de un .wpin: [[muestra|null ×4] por cuadro] (cabecera de 8 B; por cuadro u32 LE número, u8 máscara, 15 B por canal, u32 suma)
export function leerWpin(b, maximo = Infinity) {
  const cuadros = [];
  for (let o = 8; o + 5 <= b.length && cuadros.length < maximo;) {
    const mascara = b[o + 4]; o += 5;
    const fila = [];
    for (let i = 0; i < N; i++) if (mascara & (1 << i)) { fila.push(b.subarray(o, o + MUESTRA)); o += MUESTRA; } else fila.push(null);
    o += 4;
    cuadros.push(fila);
  }
  return cuadros;
}

export async function crearSimWasm({ js, disco, nand, preludio = null, cuadrosPreludio = 0, ventana = 240 }) {
  const crear = (await import(path.resolve(js))).default;
  const M = await crear({ print: () => {}, printErr: (t) => { if (t.startsWith('estado:')) console.log(`  [wasm] ${t}`); } });   // solo wp_estado_mapa
  if (M.ccall('wp_iniciar', 'number', ['string', 'string'], [disco, nand])) throw new Error('wp_iniciar');
  const ent = M._malloc(MUESTRA * N);
  const poner = (s, b) => { if (b) { M.HEAPU8.set(b, ent + MUESTRA * s); M._wp_entrada(s, ent + MUESTRA * s); } else M._wp_entrada(s, 0); };
  for (const fila of preludio ? leerWpin(preludio, cuadrosPreludio) : []) { for (let s = 0; s < N; s++) poner(s, fila[s]); M._wp_cuadro(); }
  let f = 0, pendientes = 0, tomados = 0;
  const puntos = [];   // [id, cuadro] de los puntos vivos del wasm

  // relevo pendiente en un corte seguro (una sola escritura por asiento, por wr8: entra al registro de páginas del rollback)
  function relevar() {
    if (!pendientes || (!process.env.RELEVO_DIRECTO && M._wp_leer(VETO, 2) & 2)) { if (pendientes && process.env.TRAZA_RELEVO) console.log(`  [relevo] cuadro ${f}: aplazado por veto`); return; }
    if (process.env.TRAZA_RELEVO) console.log(`  [relevo] cuadro ${f}: aplicado (máscara ${pendientes})`);
    if (M._wp_leer(CUENTA, 1) === 0) {
      let humanos = 0;
      for (let i = 0; i < N; i++) if (M._wp_leer(CONTROL + PASO * i, 1) === 0) humanos++;
      M._wp_escribir8(CUENTA, humanos);
    }
    for (let i = 0; i < N; i++) if (pendientes & (1 << i) && M._wp_leer(CONTROL + PASO * i, 1) === 0) M._wp_escribir8(CONTROL + PASO * i, 1);
    pendientes = 0;
  }
  return {
    // rehecho: cuadro de un rollback (sin dibujar cuando el build tenga dibujo: wp_dibujar de isla-gx)
    cuadro(entradas, rehecho = false) {
      M._wp_dibujar?.(rehecho ? 0 : 1);   // con el dibujo de isla-gx: los cuadros rehechos no se dibujan
      relevar();
      for (let s = 0; s < N; s++) poner(s, entradas[s] ?? (tomados & (1 << s) ? QUIETO : null));
      M._wp_cuadro();
      f++;
    },
    huella: () => (M._wp_huella(0) ^ Math.imul(M._wp_huella(1), 0x9e3779b1)) >>> 0,
    // un punto del registro de páginas por guardar(); restaurar borra los posteriores (state::rewind); olvidarAntes libera los viejos
    // rollback.js no suelta puntos: los más viejos que la ventana (`ventana` cuadros) se liberan aquí con wp_olvidar_antes
    guardar() {
      const id = M._wp_guardar();
      puntos.push([id, f]);
      let k = 0;
      while (k < puntos.length && puntos[k][1] < f - ventana) k++;
      if (k) { M._wp_olvidar_antes(puntos[k][0]); puntos.splice(0, k); }
      return { id, f, pendientes, tomados };
    },
    restaurar(p) {
      M._wp_restaurar(p.id); f = p.f; pendientes = p.pendientes; tomados = p.tomados;
      while (puntos.length && puntos.at(-1)[0] > p.id) puntos.pop();
    },
    // rollback.js (podar) suelta lo anterior al punto más viejo que conserva
    olvidarAntes(p) { M._wp_olvidar_antes(p.id); while (puntos.length && puntos[0][0] < p.id) puntos.shift(); },
    exportar() {
      const tam = M._wp_exportar(), ptr = M._wp_exportado();
      const out = new Uint8Array(tam + 12);
      const v = new DataView(out.buffer); v.setUint32(0, f, true); v.setUint32(4, pendientes, true); v.setUint32(8, tomados, true);
      out.set(M.HEAPU8.subarray(ptr, ptr + tam), 12);
      return out;
    },
    importar(b) {
      const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
      f = v.getUint32(0, true); pendientes = v.getUint32(4, true); tomados = v.getUint32(8, true);
      const tam = b.length - 12, ptr = M._malloc(tam);
      M.HEAPU8.set(b.subarray(12), ptr); M._wp_importar(ptr, tam); M._free(ptr);
      puntos.length = 0;
    },
    cpu(s) { pendientes |= 1 << s; tomados |= 1 << s; },
    falta: () => null,   // en Node todo el disco está a mano
    fin: () => null,     // el fin de partida del juego real: pendiente (MAPA, isla-re-astra)
    get cuadroActual() { return f; },
    TAMANO: MUESTRA,
    M,
  };
}
