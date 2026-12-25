// Movimientos sintéticos del Wii Remote de Isla Aventura para teclado, mouse, mando y pantalla táctil: arma, cuadro a cuadro, la FILA que
// vuelve registro WPAD golf/sim/wsr/wpad.js (acelerómetro en g y giro en °/s en los ejes del paquete DSU de Dolphin, [ax, ay, az, cabeceo, guiñada,
// alabeo]; mismo formato que basquet/input/gesto.js). Los 57 minijuegos piden tres cosas con el cuerpo (tabla.js, mov): agitar, inclinar
// (de lado: izquierda/derecha y adelante/atrás) y girar la muñeca; el juego las lee del acelerómetro del KPAD.
// Marco del Wii Remote (lo que queda arriba lee +: x costado izquierdo, y cola, z cara; o sea −x, −y, z del celular) → fila DSU: [x, −z, −y] (wpad.js accImu). Reposo = la cara
// hacia arriba y la punta a la tele (raw 0, 0, 1 g = DSU 0, −1, 0), que es también el Wii Remote sostenido de lado, estilo NES.
// [?] Los ángulos de pantalla completa y la frecuencia de la sacudida son de la web, no del juego: isla-dolphin los contrasta con un mando
// real en Dolphin (BANCO-VERDAD); el juego solo ve la gravedad y los picos del acelerómetro.
export const REPOSO = Object.freeze([0, -1, 0]);
export const INCLINACION_MAX = 45 * Math.PI / 180;   // −1…1 en inclinar() = ±45°
export const SACUDIDA = Object.freeze({ amplitud: 2.5, medio: 4 });   // g de pico sobre la gravedad; medio ciclo en cuadros (7,5 Hz, como la sacudida de Básquet)
export const CUADROS_PULSO = 8;   // un golpe suelto = un ciclo completo

const raw = (rx, ry, rz) => [rx, -rz, -ry];   // marco del mando → fila DSU

export function crearGesto() {
  let pulso = 0, fase = 0;
  return {
    // inclinar = [x, y] en −1…1: x = hacia la derecha del jugador (en un mando de lado, el extremo de la punta sube); y = hacia adelante (la tele)
    // girar = −1…1: giro de la muñeca sobre el eje largo, a la derecha > 0 (±60°). tope: hasta qué ángulo (rad) lee el minijuego, si pasa de esos (tabla.js). agitar = sostenido (sacude hasta soltar) o pulso() (un ciclo).
    cuadro({ inclinar = [0, 0], girar = 0, agitar = false, pose = 'vertical', tope = null } = {}) {
      const max = tope ?? INCLINACION_MAX, a = inclinar[0] * max, b = inclinar[1] * max, g = girar * (tope ?? Math.PI / 3);
      let rx, ry, rz;
      // en vertical, inclinar hacia el lado es girar la muñeca (palanca táctil y A/D); si ya viene girar, manda girar
      // de lado (punta a la izquierda): derecha = y −, adelante = x +, como lo manda un celular inclinado igual y como lo lee el juego (visto en mg433)
      if (pose === 'lado') { ry = -Math.sin(a); rx = Math.sin(b); } else { rx = Math.sin(girar ? g : a); ry = Math.sin(b); }
      rz = Math.sqrt(Math.max(0, 1 - rx * rx - ry * ry));
      const sacude = agitar || pulso > 0;
      if (sacude) {
        const pasos = 2 * SACUDIDA.medio, s = Math.floor((fase++ % pasos) / SACUDIDA.medio) ? -1 : 1;
        rz += s * SACUDIDA.amplitud;
        if (pulso > 0) pulso--;
      } else fase = 0;
      return { acc: raw(rx, ry, rz), raw: [rx, ry, rz], giro: [0, 0, 0] };   // acc = fila DSU (wpad.js); raw = el acelerómetro del Wii Remote en g
    },
    pulso() { pulso = CUADROS_PULSO; fase = 0; },
    get agitando() { return pulso > 0; },
    soltar() { pulso = 0; fase = 0; },
  };
}
