// SPDX-License-Identifier: GPL-3.0-or-later
// Isla Aventura (GPL-3.0) · caché acotada para los archivos perezosos de Emscripten: createLazyFile guarda cada trozo leído para
// siempre y en una partida larga crece con cada minijuego. Presupuesto global de bytes con desalojo del trozo usado hace más tiempo;
// get() se llama por byte, así que el orden solo se actualiza al cambiar de trozo. (isla-rend, docs/isla/RENDIMIENTO.md § Memoria)
// Uso en el trabajador: const acotar = crearCacheAcotada(); … acotar(M.FS.createLazyFile(…).contents)
export function crearCacheAcotada(presupuesto = 32 << 20) {
  const orden = new Map();   // clave → [arreglo perezoso, número de trozo, bytes]; el primero es el más viejo
  let total = 0, ultimaClave = -1, ultimoTrozo = null, siguiente = 0;
  return function acotar(perezosoArr) {
    const id = siguiente++;
    // el getter lo pone Emscripten recién al leer el largo (cacheLength): se envuelve al ponerlo
    perezosoArr.setDataGetter = function (original) {
      this.getter = (n) => {
        const clave = id * 1e6 + n;
        if (clave === ultimaClave) return ultimoTrozo;   // el mismo trozo que la lectura anterior (nunca se desaloja el último)
        const nuevo = this.chunks[n] === undefined;
        const trozo = original(n);
        orden.delete(clave);
        orden.set(clave, [this, n, trozo.length]);
        if (nuevo) total += trozo.length;
        ultimaClave = clave;
        ultimoTrozo = trozo;
        for (const [k, [arr, m, bytes]] of orden) {
          if (total <= presupuesto || k === clave) break;
          delete arr.chunks[m];
          orden.delete(k);
          total -= bytes;
        }
        return trozo;
      };
    };
    return perezosoArr;
  };
}
