# Traspaso de isla-x86-astra · 27-12

Las mediciones y sus límites están en la [bitácora](isla-x86-astra-BITACORA.md). Se usó Chrome de Windows con las dos GPU del mismo computador. Para repetir el recorrido local, usar `scripts/e2e-isla-jugable.mjs` a velocidad real con `?fps=1&medidor=1&prueba=0`, ventana de 1280 × 720 y DPR 1. Verificar en el navegador qué GPU se eligió y mantener el audio silenciado. Contar los refrescos con imagen nueva por separado de los pasos del juego.

## Cambios publicados

| Cambio | Resultado medido |
| --- | --- |
| `7683ba3d` · Calidad automática en gráficas integradas reconocidas | Escala 1× con cuatro muestras de suavizado. Se respeta la elección manual. |
| `a8fdba67` · Adelantar las instrucciones | El tablero inicia la carga al elegir el minijuego. |
| `4609abb9` · Variantes y regreso al menú | Cero lecturas síncronas en 57 recorridos de Chrome sin dibujo y en una partida de cuatro rondas. La lista se genera fuera del repositorio y se instala junto con su versión comprimida. |
| `dfcacd1f` · Separar la consulta de versión del GET del motor | En cuatro perfiles de Chrome la segunda visita pasó de 4,37 a 4,04 s de media. Ambos trabajadores volvieron a aprovechar el código compilado. |
| `df317f6c` · Ignorar el relleno al detectar la entrada a un módulo | En el 441 desaparecieron 36 solicitudes del paso 1650. La mediana de ese paso bajó de 42,66 a 21,62 ms. Coincidieron las 35 huellas de 64 bits en Node, Chrome y WebKit. |

## Qué queda por medir

- En la Radeon, al pasar del motor 5.14 al 5.15 el tablero visible subió de 45,98 a 55,30 FPS, el 441 de 57,46 a 58,41 y las posiciones de 41,39 a 49,09. Los p95 finales entre imágenes fueron 25,03, 25,03 y 41,60 ms. La mejora fue mayor en la integrada que en la RTX. Siguen pendientes los 60 FPS sostenidos, especialmente al entrar a posiciones. Bajar el suavizado no eliminó esa pausa.
- Falta aislar el efecto de `df317f6c` en los tiempos de entrada del 102 y del 109. Alternar antes, después, después y antes con el mismo motor y la misma lista. Registrar por paso las solicitudes iniciadas, el tiempo del trabajador y el intervalo entre imágenes. El cotejo de imágenes de la 5.17 en esos juegos cubre otra cuestión.
- Para validar un cambio de cadencia, medir también en un equipo con pantalla física de 60 Hz y en el iPhone. La simulación de 60 Hz en una pantalla de 120 Hz y WebKit en escritorio tienen límites. La prueba en el teléfono sigue a cargo de Felipe.

## Cierre de la pantalla de carga

Se dio el visto bueno a isla-red para subir la cuarta candidata y a isla-opus para coordinar la publicación. Las ocho visitas a tablero y al 109 sumaron exactamente los bytes descomprimidos del trabajador en ambas GPU. Ninguna segunda visita volvió a descargar cuerpos de Isla. No quedaron pedidos al retirar la carga ni aparecieron nuevos en los 3,4 s siguientes a su desaparición.

En la RTX el primer ensayo usó la tercera candidata. En la Radeon y en el control del tablero con la RTX se probó la cuarta, que mantiene el aviso de primera vez durante los primeros cuadros. En la RTX la segunda entrada al tablero tardó 3,92 s con la cuarta candidata frente a 4,48 y 3,82 s con el sitio de referencia. Las tres trazas recuperaron el código compilado en los dos trabajadores. Para investigar una espera, separar el final de los pedidos, el arranque del motor, los primeros 20 pasos y la retirada de la pantalla. Verificar las respuestas 304 en el servidor antes de atribuir tráfico a un rango servido desde caché.
