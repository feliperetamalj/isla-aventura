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
  : { campos: ['antialias', 'efectos', 'sombras', 'fps'], nota: 'En Isla Aventura, la resolución cambia al empezar la próxima partida. El suavizado, los efectos, las sombras y el límite de fps todavía no se pueden cambiar.' });

export function graficosIsla(g = valores(), prueba = modoPrueba()) {
  if (prueba && g.porOmision) return { escala: 1, muestras: 0, cada: 1 };
  return { escala: g.resolucion, muestras: g.antialias ? 4 : 0, cada: topeFps(g) === 30 ? 2 : 1 };
}
