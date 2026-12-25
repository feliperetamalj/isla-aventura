// Isla Aventura · el guardado de la cuenta en el servidor (server/isla/guardado.js: GET/POST /api/isla/guardado con revisión). Sin DOM: guardado.test.js.
// Reglas (isla-astra 12:26): un GET fallido NO es una cuenta nueva (se reintenta y, si sigue fallando, es un error: nunca se parte de cero con una cuenta
// que sí tiene guardado); se parte de cero solo con respuesta correcta, sin datos y rev 0; ante un 409 (otra pantalla guardó antes) esta pantalla DEJA de
// enviar: no adopta la revisión nueva a ciegas, porque lo que tiene el juego en memoria no incluye lo que se guardó allá.
const aBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const aBase64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };

const dormir = (ms) => new Promise((r) => setTimeout(r, ms)), PAUSAS_ENVIO = [1000, 4000, 15000];
const pasajero = (e) => !e?.status || e.status >= 500 || e.status === 429;   // sin respuesta clara: red cortada, 5xx

/** El resultado de una partida local → perfil, con los mismos reintentos. Repetirlo no cuenta dos veces: el servidor lo guarda por id y cuenta. */
export async function enviarResultado(api, resultado, { esperar = dormir, pausas = PAUSAS_ENVIO } = {}) {
  for (let i = 0; ; i++) {
    try { await api.islaPartida(resultado); return true; } catch (e) { if (!pasajero(e) || i >= pausas.length) return false; }
    await esperar(pausas[i]);
  }
}

export function crearGuardado({ api, aviso = () => {}, esperar = dormir, pausas = [400, 1500], pausasEnvio = PAUSAS_ENVIO }) {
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

  // envíos que fallaron sin respuesta clara (pasajero): quizá el servidor sí los guardó y solo se perdió la respuesta
  let dudosos = [];

  async function enviar(datos) {
    for (let i = 0; !congelado; i++) {
      try { rev = (await api.guardarIsla(rev, datos)).rev; dudosos = []; return; }
      catch (error) {
        let e = error;
        if (e?.status === 409 && dudosos.length) {   // ¿lo que hay en el servidor es un envío nuestro?
          try {
            const j = await api.islaGuardado(), mio = dudosos.includes(j?.datos);
            if (mio) { rev = j.rev; dudosos = []; if (j.datos === datos) return; continue; }
          } catch (otro) { e = otro; }
        }
        if (e?.status === 409) { congelado = true; aviso('desfasado'); return; }
        if (e?.status === 422) { console.warn('isla: el servidor no aceptó ese guardado (versión o suma inválida); se conserva el anterior'); return; }   // el juego guarda archivos a medias
        if (!pasajero(e) || i >= pausasEnvio.length) { if (pasajero(e)) dudosos.push(datos); aviso('error'); return; }
        dudosos.push(datos);
        await esperar(pausasEnvio[i]);
      }
    }
  }

  /** Un punto de guardado del juego: se manda en orden, con reintentos si se corta la red; tras un 409 ya no se manda nada desde esta pantalla. */
  function guardar(bytes) {
    const datos = aBase64(bytes);
    cola = cola.then(() => enviar(datos));
    return cola;
  }

  return { cargar, guardar, espera: () => cola, get congelado() { return congelado; }, get rev() { return rev; } };
}
