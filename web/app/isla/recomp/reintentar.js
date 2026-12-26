// SPDX-License-Identifier: GPL-3.0-or-later
// Isla Aventura (GPL-3.0) · reintentos del XHR síncrono de los archivos perezosos (disco y REL). LazyUint8Array de Emscripten aborta al
// primer fallo, y un solo NetworkError al pedir un trozo mataba la partida (isla-e2e 23-12 05:56). Solo cambia cuándo llegan los bytes,
// no cuáles: las huellas no cambian. Un trozo que llega incompleto, o el archivo entero en su lugar, también se reintenta: con datos malos el
// juego seguiría sin avisar y en línea las pantallas se separarían. Uso en el trabajador: globalThis.XMLHttpRequest = conReintentos(XMLHttpRequest).
export const ESPERAS = [100, 300, 800, 2000];   // ms antes de cada reintento (4 reintentos)

// espera síncrona: el trabajador ya está bloqueado en la lectura del juego
function dormirOcupado(ms) {
  const fin = performance.now() + ms;
  while (performance.now() < fin);
}

// red caída, tiempo agotado, demasiadas peticiones o error del servidor; un 401/404 no mejora reintentando
const reintentable = (s) => s === 0 || s === 408 || s === 429 || s >= 500;

// lo que llegó de más o de menos para el rango pedido; null si está bien
function rangoMalo({ status, response }, cabeceras) {
  const r = /^bytes=(\d+)-(\d+)$/.exec(cabeceras.find(([k]) => k.toLowerCase() === 'range')?.[1] ?? '');
  if (!r || !(status >= 200 && status < 300)) return null;
  const largo = r[2] - r[1] + 1, llego = response?.byteLength ?? 0;
  return llego === largo ? null : `llegaron ${llego} bytes de ${largo} (estado ${status})`;
}

export function conReintentos(Base, { esperas = ESPERAS, dormir = dormirOcupado } = {}) {
  return class XHRConReintentos extends Base {
    open(metodo, url, asinc = true, ...resto) {
      this._pedido = asinc === false ? { metodo, url, cabeceras: [] } : null;
      return super.open(metodo, url, asinc, ...resto);
    }
    setRequestHeader(k, v) {
      this._pedido?.cabeceras.push([k, v]);
      return super.setRequestHeader(k, v);
    }
    send(cuerpo) {
      const p = this._pedido;
      if (!p) return super.send(cuerpo);
      for (let i = 0; ; i++) {
        let error = null;
        try { super.send(cuerpo); } catch (e) { error = e; }
        const estado = error ? 0 : this.status;
        if (!reintentable(estado) && !(error = rangoMalo(this, p.cabeceras))) return;
        if (i === esperas.length) {
          throw new Error(`No se pudo leer ${p.url} (${p.metodo}) tras ${i + 1} intentos: ${error ?? `estado ${estado}`}`);
        }
        dormir(esperas[i]);
        // open() borra las cabeceras (Range); responseType y overrideMimeType se conservan
        super.open(p.metodo, p.url, false);
        for (const [k, v] of p.cabeceras) super.setRequestHeader(k, v);
      }
    }
  };
}
