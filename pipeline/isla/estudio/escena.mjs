// Diagnóstico de SUPE01 en un límite de cuadro. Ver MAPA §4 y §6.1.
// leer(dirección, bytes) devuelve el entero big endian, como M._wp_leer.
function enRam(p, n) {
  return (p >= 0x80000000 && p + n <= 0x81800000) ||
         (p >= 0x90000000 && p + n <= 0x94000000);
}

function roles(tipo, grupos) {
  const cuantos = (g) => grupos.filter((x) => x === g).length;
  if ((tipo === 0 || tipo === 5) && [0, 1, 2, 3].every((g) => cuantos(g) === 1))
    return grupos.map(() => 0);
  if (tipo === 2 && cuantos(0) === 1 && cuantos(1) === 3)
    return grupos.map((g) => g === 0 ? 0 : 2);
  if (tipo === 3 && cuantos(0) === 1 && cuantos(1) === 1 && grupos.filter((g) => g < 0).length === 2)
    return grupos.map((g) => g < 0 ? null : 0);
  return null;
}

export function leerEscena(leer) {
  const u32 = (p) => leer(p, 4) >>> 0;
  const nodo = u32(0x802f5d9c);
  if (!enRam(nodo, 16)) return null;
  const objeto = u32(nodo);
  if (!enRam(objeto, 16)) return null;
  const rel = u32(objeto + 12);
  if (!enRam(rel, 8)) return null;
  let p = u32(0x800030c8);
  for (let i = 1; p !== rel; i++) {
    if (i >= 64 || !enRam(p, 8)) return null;
    p = u32(p + 4);
  }

  const marca = leer(nodo + 4, 1);
  const largo = marca & 128;
  const n = largo ? u32(nodo + 8) : marca;
  const inicio = largo ? u32(nodo + 12) : nodo + 5;
  if (!n || n > (largo ? 31 : 11) || !enRam(inicio, n)) return null;
  let escena = '';
  for (let i = 0; i < n; i++) escena += String.fromCharCode(leer(inicio + i, 1));
  if (!/^[a-z0-9_]+$/i.test(escena)) return null;

  const activo = /^mg(\d{3})$/.exec(escena);
  if (!activo && escena !== 'inst') return { escena };
  const mg = u32(0x80235d8c);
  if (mg < 100 || mg > 999 || (activo && +activo[1] !== mg)) return null;
  const tipo = u32(0x80235d90);
  const grupos = [0, 1, 2, 3].map((i) => u32(0x80231984 + i * 0x30) | 0);
  return { escena, mg, tipo, roles: roles(tipo, grupos) };
}

// RELEVO-RE. La BSS y los objetos pueden cambiar de dirección en cada enlace.
export function leerArranque(leer) {
  const escena = leerEscena(leer)?.escena;
  if (escena !== 'boot' && escena !== 'menu') return null;
  const u32 = p => leer(p, 4) >>> 0;
  const rel = u32(u32(u32(0x802f5d9c)) + 12);
  if (!enRam(rel, 20) || u32(rel) !== (escena === 'boot' ? 1 : 3)) return null;
  const tabla = u32(rel + 16);
  if (!enRam(tabla, 0x38)) return null;
  const seccion = i => (u32(tabla + 8 * i) & ~1) >>> 0;
  const datos = seccion(5), bss = seccion(6);
  if (escena === 'boot') {
    const codigo = seccion(1);
    if (!enRam(codigo, 4) || !enRam(datos, 0x98) || !enRam(bss, 4)) return null;
    const tarea = u32(bss);
    if (!enRam(tarea, 0x1c0) || u32(tarea) !== datos + 0x88 ||
        u32(datos + 0x94) !== codigo) return null;
    const marca = tarea + 0x1b8, pulsado = leer(marca, 1);
    return pulsado <= 1 ? { escena, marca, pulsado } : null;
  }
  if (!enRam(datos, 0x6d94) || !enRam(bss, 12)) return null;
  const tarea = u32(bss + 8);
  if (!enRam(tarea, 0x1c0) || u32(tarea) !== datos + 0x68) return null;
  const gestor = u32(tarea + 0x1bc);
  if (!enRam(gestor, 0x220) || u32(gestor) !== datos + 0x128) return null;
  const pantalla = u32(gestor + 0x1f0), objeto = u32(gestor + 0x1f4);
  if (!enRam(objeto, 0x398)) return null;
  const virtual = u32(objeto);
  if (virtual < datos || virtual + 0x330 > datos + u32(tabla + 44)) return null;
  if (pantalla === 1 && virtual !== datos + 0x22f8) return null;
  if (pantalla === 2 && virtual !== datos + 0x1d08) return null;
  const estado = { escena, pantalla, fase: u32(objeto + 0x37c), eleccion: u32(objeto + 0x33c) | 0 };
  if (pantalla === 1 && estado.fase === 2) {
    if (!enRam(objeto, 0x3a0) || !enRam(bss, 0x443e)) return null;
    const cuenta = u32(objeto + 0x398);
    if (!enRam(cuenta, 12)) return null;
    const error = u32(cuenta + 4), alta = u32(cuenta + 8);
    if (error && alta) return null;
    const aviso = error || alta;
    if (aviso) {
      // El aviso de alta también se construye si falla la escritura. Solo observar.
      if (!enRam(aviso, error ? 0x398 : 0x3a0) ||
          u32(aviso) !== datos + (error ? 0x3060 : 0x2798)) return null;
      estado.aviso = {
        tipo: error ? 'error' : 'alta',
        fase: u32(aviso + 0x37c),
        eleccion: u32(aviso + 0x33c) | 0,
        resultadoNand: u32(bss + 0x4434) | 0,
      };
      if (alta) {
        estado.aviso.escritura = leer(bss + 0x4430, 1);
        estado.aviso.direccionEleccion = alta + 0x33c;
      }
    }
  }
  if (pantalla === 7) {
    if (!enRam(objeto, 0x3d0) || virtual !== datos + 0x6d90) return null;
    estado.mascara = leer(objeto + 0x39c, 1);
    estado.consecutivos = u32(objeto + 0x3a0);
  }
  return estado;
}

// MAPA §6.2. Tras los resultados, estado 2 y ronda 0 identifican otra introducción.
// Ni la presencia del diálogo ni un byte de retorno aislado acreditan una escritura.
export function leerCierre(leer) {
  const u32 = p => leer(p, 4) >>> 0;
  if (u32(0x80231d6c) !== 0 || leerEscena(leer)?.escena !== 'mr001') return null;
  const objeto = u32(u32(0x802f5d9c)), rel = u32(objeto + 12);
  if (!enRam(rel, 20) || u32(rel) !== 4) return null;
  const tabla = u32(rel + 16);
  if (!enRam(tabla, 0x38)) return null;
  const seccion = i => (u32(tabla + 8 * i) & ~1) >>> 0;
  const codigo = seccion(1), datos = seccion(5), bss = seccion(6);
  if (!enRam(bss, 0x4581) || !enRam(datos, 0x13364) || !enRam(codigo, 0xa1c54)) return null;
  const escena = u32(bss + 0x14);
  if (!enRam(escena, 0x1cc) || u32(escena) !== datos + 0x68) return null;
  const tarea = u32(escena + 0x1c8);
  if (!enRam(tarea, 0x89b) || u32(tarea) !== datos + 0x170) return null;

  const avisos = u32(escena + 0x1bc);
  const q = enRam(avisos, 12) ? u32(avisos + 8) : 0;
  const dialogo = enRam(q, 0x3a0) && u32(q) === datos + 0x13358 &&
    u32(datos + 0x13360) === codigo + 0xa1c50;
  return {
    estado: u32(tarea + 0x1bc),
    ronda: u32(tarea + 0x1ec),
    salida: leer(tarea + 0x89a, 1),
    banderas: u32(0x802f5d4c) & 5,
    escribiendo: leer(0x802f5e8a, 1),
    retorno: leer(bss + 0x4580, 1),
    dialogo: dialogo ? { estado: u32(q + 0x39c), opcion: leer(q + 0x380, 4) | 0 } : null,
  };
}
