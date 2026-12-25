# Traspaso · isla-red (en línea de Isla)

Cierro el 25-12 por la reducción de sesiones (Felipe, 14:30). El en línea queda con isla-opus; la sala con el motor v5.9 la corre isla-iphone. Detalle y números: `isla-red-BITACORA.md`. Cómo funciona: `EN-LINEA.md`.

## 1. Estado
- **En main y publicado (v0.9.62):** la partida va al ritmo de la pantalla más lenta que llegue a 30 cuadros/s; las que van bajo eso piden el estado, como antes. También la hora del servidor manda sobre el reloj de cada pantalla (v0.9.53) y los toques cortos ya no se pierden.
- **Se sube con este traspaso, falta publicarlo (isla-opus):** de lado, inclinar con teclado, mando o pantalla táctil iba al revés en los dos ejes (`input/gesto.js`). Afecta a 102, 104, 109, 302, 404, 407, 422, 433 y 445. El signo lo decidió el juego en mg433 y mg445, con imagen; esas corridas no se repitieron con el arreglo puesto. 260 de 260 sobre main.
- **Sala de 3 contra el sitio (v0.9.62):** 4 minijuegos completos en las tres pantallas, 0 desvíos y 0 retrocesos (detalle en § 2).
- **Sala de 2 contra el sitio, jugando:** verde en la v0.9.53 (3 minijuegos, 0 desvíos, 0 retrocesos). No se repitió con el ritmo.

## 2. Qué falta, en orden
1. **Sala de 3 contra el sitio, falta un minijuego de puntero.** La del 25-12 14:28 sobre la v0.9.62 jugó 25 min: mg405, mg406, mg411 y mg436 terminaron y volvieron al tablero en las tres, con 0 desvíos y 0 retrocesos. El guion la da por roja porque además pide un minijuego de puntero y no salió ninguno (el quinto, mg301, quedó a medias). Para repetirla, otra semilla o más tiempo.
   Fue a 22 cuadros/s con las tres pantallas en el mismo equipo, todas bajo el tope de 30: ahí el ritmo casi no actúa, así que esta sala no lo prueba.
2. **Sala de 2 con el motor v5.9 nuevo** (isla-iphone). Con el paquete anterior: 25 min, 5 minijuegos, 0 desvíos y 0 retrocesos; roja solo por tiempo (22 cuadros/s con el equipo cargado).
3. **Sala de 4.** En el Asus se puede hoy, con servidor propio. Contra el sitio falta la **cuarta cuenta de prueba**: hay tres, y la cuarta la pidió isla-opus.
4. `E2E_MANDO=1` y el modo simulador de `scripts/e2e-isla-red-sala.mjs`: no los repetí después de los últimos cambios.
5. Sin probar: un iPhone de verdad en línea, un mando real en línea, Safari con el segundo hilo en línea.

## 3. Cómo se corre una sala (en el Asus)
`~/isla-red56/guiones/sala.sh` baja main, espera carga < 16 y un cupo, corre una sala y suelta el cupo. Toma `asus-isla` solo si `isla-cupo-turno` nombra a tu sesión; si no, `asus-pesado`. `SECO=1` arma todo y revisa el guion sin tomar cupo ni abrir navegadores (así lo probé; una sala entera con este lanzador nuevo no la he corrido, sí con el anterior, `asus-sala.sh`, del que sale).

```
export SESION=isla-iphone; G=~/isla-red56/guiones/sala.sh
# contra el sitio, 3 pantallas, 25 min, semilla 1
nohup setsid bash $G vivo vivo3 1500 3 1 > /tmp/vivo3.log 2>&1 </dev/null &
# en el Asus, 4 pantallas, con el juego del sitio
nohup setsid bash $G propio cuatro 1500 4 1 E2E_SITIO=recomp > /tmp/cuatro.log 2>&1 </dev/null &
# en el Asus, 2 pantallas, con un motor sin instalar: primero jugando, después recarga y relevo por la CPU
nohup setsid bash $G propio v59j 1500 2 1 E2E_ASSETS=$HOME/isla-red56/assets-v59 > /tmp/v59j.log 2>&1 </dev/null &
E2E_JUEGA= nohup setsid bash $G propio v59 1500 2 1 E2E_ASSETS=$HOME/isla-red56/assets-v59 > /tmp/v59.log 2>&1 </dev/null &
```

- De a una: todas usan `~/isla-red56/main-sala`.
- `E2E_ASSETS` es una carpeta con `isla/recomp54` (el `recomp-isla` del paquete: la página carga ese nombre), `isla/disco` (su `disco-isla`) e `isla/input` (la de los assets instalados). `assets-v59` son enlaces duros al paquete **anterior**: con el nuevo hay que rehacerla (`cp -al`) y revisar las sumas.
- Las cuentas de prueba las pone el lanzador del sitio; las claves no se imprimen ni se copian.
- Pantallas: 1 Chrome con teclado y mouse, 2 WebKit iPhone con dedo, 3 Chrome con un celular emparejado, 4 otro WebKit. WebKit va con un tope de 4 GB.
- Al terminar: `rc N` en el registro de arriba y todo lo demás en `~/isla-red56/salas/<nombre>/salida.log`. Una divergencia aparece como `il.desvio`. `python3 -I ~/isla-red56/guiones/lagrel.py <salida.log>` da la distancia entre pantallas (lee las dos primeras) y `saltos.py`, las puestas al día.
- El reloj del Asus corre 8 % rápido. Con servidor propio, el lanzador le da la hora verdadera (`guiones/lento.mjs`); sin eso la prueba no se parece al sitio.

## 4. Guardado y sin subir
- **Parche del reloj del servidor:** `~/isla-red56/reloj-servidor.patch` (`server/isla/salas.js` cuenta la partida con un reloj que no salta). Orden de isla-opus (08:03): no se sube salvo que se vea saltar la hora en el servidor del sitio. Es anterior al ritmo: habría que rehacerlo sobre el `salas.js` actual.
- **Sala virtual con el juego real:** `~/isla-red56/ritmo/real.sh <copia|antes> <semilla> <segundos> <ms por cuadro de la pantalla 1>`. Servidor y red de verdad con reloj virtual, en Node: sirve para medir cambios de red sin navegadores. Toma el código de mi copia de trabajo; cambia `C=` por la tuya.
- **Banco de la inclinación:** `~/isla-red56/pose/` (`inclina2.py` escribe la aceleración y los botones en un guion de entrada; se corre con `pipeline/isla/verif/gl.sh`).
- **Partidas naturales de la v5.4:** detenidas; `~/isla-red56/natural/cola54.sh` las retoma. Hoy valen poco: el motor ya es otro.

## 5. Abierto, sin causa
- Un `Aborted()` en la segunda corrida de una comparación con las partidas naturales.
- Capturas negras en mg411: probablemente fundidos, no lo comprobé.
- Dibujar cuesta hasta 2 cuadros por paso en un teléfono lento.

## 6. Lo aprendido que no se debe repetir
- Una pantalla que no llega al ritmo de las demás entra en un ciclo: pide el estado, le llega viejo y vuelve a pedir. Bajo 30 cuadros/s sigue pasando; el arreglo de fondo es velocidad del motor, no red.
- Un freno gradual no debe borrar la calibración, y tiene que descontarse a la vez en el servidor y en las pantallas (bitácora, 25-12 10:50).
- WebKit corre temporizadores dentro de un pedido síncrono: un cuadro puede empezar encima de otro. Todo pasa por `fila.js`.
- Un mando ocupa el puesto igual que un celular: para distinguirlos se usa `controlEn`, no `connected`.
- Los costos se miden alternando las dos versiones, con al menos 3 pares: la carga del equipo cambia más que lo que se quiere medir.
