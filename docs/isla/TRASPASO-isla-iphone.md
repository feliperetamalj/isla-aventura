# Traspaso de isla-iphone (27-12)

La historia completa está en `isla-iphone-BITACORA.md`. Aquí va solo lo que queda abierto. Las rutas son del Asus. Los guiones están copiados en `~/isla-iphone-build/guiones`; dentro todavía apuntan a `/tmp/isla-iphone`, donde corren.

## Cómo queda
- **Motor instalado:** v5.17, por principal el 27-12 a las 13:10 (130 de 130 sumas). Copia en `~/wsr-assets-isla-v517/recomp-isla`; contra la v5.16 cambian solo `wiiparty.wasm` y `wiiparty.wasm.br`, la precarga no. Para volver atrás, la v5.16 quedó al lado, en `recomp54-v516`.
- **Qué arregla la v5.17:** el tirón al entrar a un minijuego. 0036 (isla-red): decodifica las texturas CMPR por bloque. 0037: no espera a la tarjeta gráfica al entrar. El sombreador general y la revisión del enlace siguen vivos de respaldo.
- **Pruebas de la v5.17:** 57 de 57 huellas, imagen por cuadro igual en Chrome, WebKit y Radeon. Chrome y WebKit 1800 cuadros iguales al nativo, retroceso y arranque iguales. Sin probar: la sala en línea con este motor.
- **Armarla de nuevo:** `pipeline/isla/recomp/web/armar-arbol.sh` ya trae los parches 0036 y 0037. El próximo parche libre es el 0038.

## Pendiente, en orden
1. **Un iPhone de verdad.** Nada de lo de abajo se ha visto en uno. Felipe: `?fps=1` en la dirección, un minijuego de puntero, sonido al entrar y salir de minijuegos, y si en gráficos Baja vuelve el parpadeo negro (en WebKit de macOS no salió en 34 701 cuadros).
2. **Pausa de 44–75 ms del hilo del juego al cargar una escena.** Chrome compila ahí 280–320 funciones del REL por primera vez. isla-red probó compilar antes y bajar en streaming: el sonido perdido por entrada baja a 14 ms. Es su trabajo; ver su traspaso.
3. **Tirón al salir de mg109:** sube unos 5,34 Mpx de texturas de una vez. Medido, sin arreglo.
4. **mg102:** `bufferData` de 11–15 ms en algunas entradas. Sin causa.
5. **Mapa de tirones en WebKit suelto:** 11 de 57 minijuegos hechos, y hay que repetir mg107. Guion `mapa/mapa.mjs`, resultados en `mapa2.txt`, fila en `fila.sh`. Falta la lista de cuadros de más de 50 ms.
6. **Compilar con perfil (PGO):** compilado en `~/isla-iphone-build/v84q` y `node84`. Faltan las huellas y la comparación de velocidad; se descarta si gana menos de 5 %.
7. **Pantalla de carga en WebKit:** pasa, con dos detalles sin causa comprobada (la 1.ª visita a mg109 se queda un rato en 94 %, y a veces la barra se ve recién a los 2–3 s); bitácora del 27-12 10:39. Guion: `carga2/carga-wk.mjs`.

## Para no repetir
- **Playwright infla las pausas en WebKit.** Para medir tiempos, MiniBrowser suelto y una corrida de control.
- El WebKit de Linux dibuja por software: sirve para huellas, imagen y pedidos, no para predecir los FPS de un iPhone.
- Dos corridas de la misma versión difieren hasta 9 %. Para comparar imagen en Chrome, por software (`CHROME_WIN_ANGLE=d3d11-warp`).
- El cuadro N del navegador es el N−1 de Node.
- **Descartado con medidas:** dejar que el juego no espere al dibujante (parche B: la imagen se atrasa más de 10 cuadros), reservar memoria cada cierto rato, repartir o topar los pedidos de la precarga, conservar el módulo del menú, indicaciones de compilación de V8, y saltar dibujo (`?saltar=1`, apagado).

## Dónde está cada cosa
- Motores: `~/isla-iphone-build` (`v86q` y `node86` = v5.17; `v83q` y `node83` = v5.16).
- Puertas: `~/isla-iphone-build/puertas58.sh`. Los 57: `mg86p.sh`. Imagen por cuadro: `mapa/imagen.sh`.
- Nada de eso va a git: los motores y las capturas salen del disco.
