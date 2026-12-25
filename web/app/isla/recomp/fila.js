// SPDX-License-Identifier: GPL-3.0-or-later
// Isla Aventura (GPL-3.0) · fila del trabajador: quien toca el juego (mensajes, el temporizador de la red, lo bajado) entra de a uno.
// wp_cuadro lee el disco con XHR síncrono y WebKit hace sonar los temporizadores durante esa espera: el de la red corría otro cuadro encima
// del que estaba a medias, y al volver el longjmp de este iba al punto del otro (se escapaba de wp_cuadro; partida negra; Air, 24-12).
// Lo que llega con alguien adentro corre después, en orden y de a uno por tarea.
export function crearFila({ despues = (fn) => setTimeout(fn) } = {}) {
  const espera = [];
  let dentro = false, citada = false;
  const correr = (fn) => {
    dentro = true;
    try { return fn(); } finally { dentro = false; citar(); }
  };
  const citar = () => { if (!citada && espera.length) { citada = true; despues(vaciar); } };
  function vaciar() {
    citada = false;
    if (!dentro && espera.length) correr(espera.shift());   // si suena con alguien adentro, se vuelve a citar cuando salga
  }
  return {
    entrar(fn) {
      if (!dentro && !espera.length) return correr(fn);
      espera.push(fn);
      if (!dentro) citar();
    },
  };
}
