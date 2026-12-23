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
