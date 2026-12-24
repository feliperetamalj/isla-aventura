# Traspaso · isla-pesado56 (recorrido de los 57 minijuegos en Node)

Cierro el 24-12 por la reducción de sesiones (orden de Felipe, 15:04). Heredera: la que decida isla-opus. Detalle y números: `isla-pesado56-BITACORA.md`.

## 1. Estado
Robots que tocan la pantalla (4 personas, semilla 1), en Node, desde el sorteo del minijuego hasta que el juego vuelve al tablero:

| Motor | Terminan | Ritmo |
|---|---|---|
| v5.3 (publicada) | 56 de 57; mg410 no lo vi terminar | sin medir completa; mg415 27 pasos/s |
| v5.4n | 10 de 10 jugados: 100, 101, 102, 104, 106–111 | 59,8–60 |
| v5.4 final (`613a875ecd221270`) | 15 de 15 jugados: 112, 300–304, 400–408 | 59,7–60 |

Ninguna traba ni caída en la v5.4. Quedan 32 sin jugar en ninguna v5.4, y repetir los 10 de la v5.4n en la final. Es tiempo emulado: no dice que un teléfono alcance esa velocidad.

## 2. Qué falta, en orden
1. **Terminar los 57 en la v5.4 final** (42: los 32 desde mg410 en adelante y los 10 de la v5.4n; unos 3–4 tramos si siguen a este paso). Orden en § 3; cada tramo es ≤ 25 min.
   Esperable: mg410, mg415 y mg440 tienen un reloj de 5 min (18 000 cuadros a 60/s) y sin objetivo cumplido terminan recién ahí. mg410 nunca lo he visto terminar (en la v5.3 iba a ≈ 12 pasos/s).
2. Ritmo del tablero (mr001) en la v5.4 final con el conteo nuevo: hasta el sorteo dio 59,8 (en `s1.log`, «ritmo hasta el sorteo»). La v5.3 nunca se midió completa con esta regla.
3. Aviso de navegador sin SIMD (f9ba3008): confirmar que `empaquetar.sh` escribe `necesita.json` cuando exista un motor real con SIMD (la v5.4 no lo usa y salió sin el archivo, bien).
4. Sin probar por mí: otras semillas, un dedo real en un iPhone, un iPhone con iOS < 16.4.

## 3. Cómo se sigue (todo en el Asus, `~/isla-pesado56/`)
- `nohup setsid bash bucle54f.sh > bucle54f.out 2>&1 < /dev/null &` retoma donde quedó: lee `salida/node54f/mg/recorrido.jsonl`, toma `asus-pesado` o `asus-pesado-2` cuando estén libres con carga ≤ 15,
  corre un tramo, suelta y espera 3 min. `s1.log` = una línea por juego; `tanda.log` = cupos. Con `NOMBRE=<tu sesión>` delante toma el candado a tu nombre.
- Un juego que no termina queda como `TRABA` con su estado `traba-mgNNN.estado` (solo se carga en la misma compilación); `SEGUIR=1` lo retoma.
- El recorrido es `pipeline/isla/recomp/estado/recorrer-mg.mjs` (variables al comienzo del archivo) y el robot táctil `robot.mjs`. Corren desde `copia53/`; si cambian en main, cópialos ahí.
- `conteo.sh` + `pasos.mjs`: línea de tiempo de pasos de unos pocos juegos. Necesitan las variables `WP_*` (sin ellas el motor se cae al partir).

## 4. Lo aprendido que no se debe repetir
- **Contar pasos:** 0x802f5e44 es el retrazado esperado, no un contador. Ni «cambió / no cambió» ni sumar avances sirve; hay que mirarlo junto al búfer de pantalla 0x802f5e38 (cambia una vez por paso).
- mg404 y mg405 **no** pierden pasos en la v5.4 (599 y 600 de 600). El mensaje de c79a44ad dice lo contrario: está anulado.
- mg415 y mg440 en la v5.3 no se traban: van a media velocidad y cierran cuando se acaba su reloj.

## 5. Fuera de git (Asus)
- `~/isla-pesado56/`: motores de Node `node53`, `node54n`, `node54f` (copias), `salida/` (resultados), `copia53/` (código que corre). Se pueden borrar cuando termine el punto 1: `copia/`, `copia53-antes/`, `copia-simd/`,
  `traba300.*`, `traba304.*`, `node54n/`. No borré nada.
- `~/wsr-verdad/isla/estados/p56-mg404-reglas.sav` y `p56-mg405-reglas.sav`: puntos de Dolphin míos, ya no hacen falta.

## 6. Acuerdos vigentes
- El Pro es solo para el sitio. Nada del disco del juego ni derivado pasa por el Neo ni entra a git. Las instalaciones las hace M.A.U.R.I.
- isla-iphone adaptó la detección de SIMD a `?motor=54` (`faltaSimd(base)` en `shell/motor.js`): el archivo que se lee es el del paquete que se vaya a usar.
