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
| Puntero en menús, tablero e instrucciones | stick derecho, además de lo que haga en el minijuego |
| Apuntar y girar a la vez | apuntar con el derecho, girar con el izquierdo |

Girar apuntando (un minijuego, mg410) necesita que el Wii Remote emulado incline los puntos IR: parche
`pipeline/isla/recomp/parches/0011-ir-giro.patch`, pendiente de entrar en un build. Sin él no gira con ningún control.

En vertical, inclinar hacia los lados (palanca táctil, A y D) gira la muñeca, igual que el stick del mando. El único minijuego de ese tipo (mg416, golf) lee el otro eje, confirmado en el juego real: inclinar hacia atrás (palanca o stick abajo, S) levanta el palo y «¡Agita!» golpea; hacia delante el golpe no cuenta. La guía lo dice en pantalla.

## Pantalla (iPhone apaisado, 844×390)

Revisadas las 14 combinaciones distintas de todos los roles: solo lo que pide el minijuego, botones de 84 px o más, sin choques ni nada fuera de la pantalla.
Palanca y botones pisan los bordes de la imagen (translúcidos). En los de apuntar se arrastra el dedo; en los de solo agitar, «¡Agita!» grande (también tocar o deslizar).
Falta probarlas jugando en un iPhone real.
