// Isla Aventura · la calidad gráfica del aparato (engine/graficos.js, Felipe 24-12) para el dibujo del motor, igual que Atletismo:
//   escala   = resolución, tal cual: multiplica la del original (EFB 640×528 → Alta 2×, Media 1,5×, Baja 1×, Muy baja 0,75×; Personalizado 0,6×–2×)
//   muestras = suavizado: el EFB multimuestra (4) o no (0)
//   cada     = 2 si alguien eligió 30 fps: una imagen nueva cada dos cuadros del juego, que sigue a 60 (sonido y en línea); entre medio el motor
//              repite la anterior. Sin elegir nada va a 60 (engine/graficos.js topeFps)
// Rige desde el cuadro siguiente (en pausa, al continuar). Nada de esto toca la memoria del juego ni sus huellas.
// En modo prueba sin preset guardado (e2e, comparaciones con Dolphin) queda lo de antes: escala 1, sin límite y sin suavizado.
import { valores, modoPrueba, topeFps, SIN_TOPE } from '../../engine/graficos.js';

// Lo que el panel de Gráficos muestra apagado durante la partida (engine/graficos.js limitar), según lo que sepa hacer el motor
export const limitesIsla = (completa) => (completa
  ? { campos: ['efectos', 'sombras'], sinElegir: SIN_TOPE, nota: 'En Isla Aventura, los efectos y las sombras se ven siempre como en el juego original.' }
  : { campos: ['antialias', 'efectos', 'sombras', 'fps'], nota: 'En esta versión de Isla Aventura, la imagen de salida cambia ahora y la resolución interna del juego al iniciar otra partida. El suavizado, los efectos, las sombras y el límite de fps todavía no se pueden cambiar.' });

// Consultar una sola vez y soltar el contexto de prueba. El lienzo del juego se transfiere al trabajador.
let tarjeta;
function leerTarjeta() {
  if (tarjeta !== undefined) return tarjeta;
  tarjeta = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (gl) try {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) tarjeta = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '';
    } finally { gl.getExtension('WEBGL_lose_context')?.loseContext(); }
  } catch { /* el navegador puede ocultar la tarjeta */ }
  return tarjeta;
}

function integrada(nombre) {
  if (/\bIntel(?:\(R\))? (?:U?HD Graphics|Iris\b)/i.test(nombre)) return !/\bXe MAX\b/i.test(nombre);
  return /\bRadeon(?:\(TM\))? (?:Graphics|(?:RX )?Vega (?:[368]|10|11) Graphics|[678]80M|890M|760M)\b/i.test(nombre);
}

export function graficosIsla(g = valores(), prueba = modoPrueba(), leer = leerTarjeta) {
  if (prueba && g.porOmision) return { escala: 1, muestras: 0, cada: 1 };
  // Solo en computadores que parten en Alta. Se conserva el suavizado sin activar el tope de 30 de Baja.
  if (g.porOmision && g.preset === 'alta' && integrada(leer())) return { escala: 1, muestras: 4, cada: 1 };
  return { escala: g.resolucion, muestras: g.antialias ? 4 : 0, cada: topeFps(g) === 30 ? 2 : 1 };
}
