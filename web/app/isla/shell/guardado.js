// Isla Aventura · el guardado de la cuenta en el servidor (server/isla/guardado.js: GET/POST /api/isla/guardado con revisión). Sin DOM: guardado.test.js.
// Reglas (isla-astra 12:26): un GET fallido NO es una cuenta nueva (se reintenta y, si sigue fallando, es un error: nunca se parte de cero con una cuenta
// que sí tiene guardado); se parte de cero solo con respuesta correcta, sin datos y rev 0; ante un 409 (otra pantalla guardó antes) esta pantalla DEJA de
// enviar: no adopta la revisión nueva a ciegas, porque lo que tiene el juego en memoria no incluye lo que se guardó allá.
const aBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const aBase64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };

export function crearGuardado({ api, aviso = () => {}, esperar = (ms) => new Promise((r) => setTimeout(r, ms)), pausas = [400, 1500] }) {
  let rev = 0, congelado = false, cola = Promise.resolve();

  /** → los bytes del guardado de la cuenta, o null SOLO si la cuenta de verdad no tiene (rev 0). Lanza si no se pudo saber. */
  async function cargar() {
    let causa;
    for (let i = 0; i <= pausas.length; i++) {
      try {
        const j = await api.islaGuardado();
        if (!j || !Number.isInteger(j.rev)) throw new Error('respuesta sin revisión');
        if (j.datos) { rev = j.rev; return aBytes(j.datos); }
        if (j.rev !== 0) throw new Error('el servidor tiene un guardado pero no lo entregó');
        rev = 0;
        return null;
      } catch (e) { causa = e; if (i < pausas.length) await esperar(pausas[i]); }
    }
    throw Object.assign(new Error('No se pudo leer tu guardado de Isla Aventura. Revisa tu conexión y vuelve a intentarlo.'), { causa });
  }

  /** Un punto de guardado del juego: se manda en orden; tras un 409 ya no se manda nada desde esta pantalla. */
  function guardar(bytes) {
    cola = cola.then(async () => {
      if (congelado) return;
      try { rev = (await api.guardarIsla(rev, aBase64(bytes))).rev; }
      catch (e) {
        if (e?.status === 409) { congelado = true; aviso('desfasado'); }
        else if (e?.status === 422) console.warn('isla: el servidor no aceptó ese guardado (versión o suma inválida); se conserva el anterior');   // el juego guarda archivos a medias
        else aviso('error');
      }
    });
    return cola;
  }

  return { cargar, guardar, espera: () => cola, get congelado() { return congelado; }, get rev() { return rev; } };
}
