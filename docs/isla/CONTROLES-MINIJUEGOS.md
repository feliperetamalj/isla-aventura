# Controles de Isla Aventura en el sitio

Una sola tabla en el código: `web/app/isla/input/mando.js` (mando), `entrada.js` (teclado y asiento), `tactil.js` (pantalla). La guía que se ve antes de cada minijuego (`shell/guia.js`) sale de las mismas.

## Mando: fijo en todos los menús y minijuegos (por posición)

| Wii Remote | Posición | PlayStation | Xbox | Nintendo | Genérico |
|---|---|---|---|---|---|
| A | botón de abajo | ✕ | A | B | abajo |
| B | botón de la derecha | ○ (también L2/R2) | B (también LT/RT) | A (también ZL/ZR) | derecha |

## Mando: ajustable por minijuego

| Wii Remote / gesto | Por defecto |
|---|---|
| 1 | botón de la izquierda (□ · X · Y de Nintendo) |
| 2 | botón de arriba (△ · Y · X de Nintendo) |
| Solo 1 o solo 2 | los dos botones (izquierda y arriba) |
| Cruceta | cruceta o stick izquierdo |
| Agitar | R1 / RB / R (y los botones que el minijuego no usa) |
| Apuntar, inclinar, girar | stick derecho (sin cruceta, sirve cualquiera de los dos) |
| Apuntar y girar a la vez | apuntar con el derecho, girar con el izquierdo |

Girar apuntando (un minijuego, mg410) necesita que el Wii Remote emulado incline los puntos IR: parche
`pipeline/isla/recomp/parches/0011-ir-giro.patch`, pendiente de entrar en un build. Sin él no gira con ningún control.
