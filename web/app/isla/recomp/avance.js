// Isla Aventura (GPL-3.0) · cuánto falta para destapar el juego, contado con lo que de verdad llega (trabajador.js → shell/play.js).
// Los bytes son los del archivo sin comprimir, tal como los entrega fetch, y los que salen de la caché también cuentan.
// f como en Karting (kart/shell/partida.js avanceDeCarga): 0,5–0,8 lo bajado y 0,8–1 lo preparado. Nunca retrocede.
export function crearAvance(avisar, { ahora = () => performance.now(), cada = 100 } = {}) {
  const archivos = new Map();   // clave → { total, van, fin }
  let bytes = 0, total = 0, midiendo = 0, f = 0.5, hecho = 0, paso = 'Preparando el juego (la primera vez tarda unos segundos)', ultimo = -Infinity, bajando = true;
  function decir(ya = false) {
    if (midiendo || !total) return;   // sin todos los tamaños el total mentiría
    const falta = bytes < total, t = ahora();
    if (!ya && falta === bajando && t - ultimo < cada) return;
    ultimo = t; bajando = falta;
    f = Math.max(f, falta ? 0.5 + 0.3 * bytes / total : 0.8 + 0.2 * hecho);
    avisar({ f, bytes, total, paso: falta ? 'Bajando Isla Aventura' : paso });
  }
  function medir(a, n) {
    n = Math.max(n, a.van); total += n - a.total; a.total = n;
    if (a.fin) { bytes += n - a.van; a.van = n; }
  }
  return {
    /** Un archivo que hay que bajar; `largo` puede ser la promesa de su tamaño (0 = no se sabe: vale lo que llegue). */
    pide(clave, largo) {
      if (archivos.has(clave)) return;
      const a = { total: 0, van: 0, fin: false };
      archivos.set(clave, a);
      if (typeof largo === 'number') { medir(a, largo); return; }
      midiendo++;
      largo.then((n) => { midiendo--; medir(a, n); decir(); });
    },
    llega(clave, n) {
      const a = archivos.get(clave);
      if (!a || a.fin) return;
      a.van += n; bytes += n;
      if (a.van > a.total) medir(a, a.van);
      decir();
    },
    /** Llegó entero o no se pudo: no se espera más. */
    termina(clave) {
      const a = archivos.get(clave);
      if (!a || a.fin) return;
      a.fin = true; medir(a, a.total);
      decir();
    },
    /** Lo que se hace con lo bajado: p de 0 a 1. */
    prepara(p, texto = paso) {
      const otro = texto !== paso;
      hecho = Math.max(hecho, Math.min(1, p)); paso = texto;
      decir(otro);
    },
  };
}
