# Traspaso · isla-red (en línea de Isla)

isla-red sigue activa (Felipe, 25-12 15:01); esto queda como relevo por si se detiene. Detalle y números: `isla-red-BITACORA.md`. Cómo funciona: `EN-LINEA.md`.

## 1. Estado
- **En main y publicado (v0.9.62):** la partida va al ritmo de la pantalla más lenta que llegue a 30 cuadros/s; las que van bajo eso piden el estado, como antes. También la hora del servidor manda sobre el reloj de cada pantalla (v0.9.53) y los toques cortos ya no se pierden.
- **Publicado en la v0.9.63:** de lado, inclinar con teclado, mando o pantalla táctil iba al revés en los dos ejes (`input/gesto.js`). Afecta a 102, 104, 109, 302, 404, 407, 422, 433 y 445. El signo lo decidió el juego en mg433 y mg445, con imagen; esas corridas no se repitieron con el arreglo puesto.
- **Sala de 3 contra el sitio (v0.9.62):** 4 minijuegos completos en las tres pantallas, 0 desvíos y 0 retrocesos (detalle en § 2).
- **Sala de 2 contra el sitio, jugando:** verde en la v0.9.63, con dos minijuegos de botones y uno de puntero (mg304), 0 desvíos y 0 retrocesos. Con el motor v5.9 instalado (v0.9.65), uno de puntero (mg423) y uno de movimiento (mg439), 0 desvíos.
- **Motor v5.9 nuevo, sala de 2 en el Asus:** jugando, 0 desvíos y 0 retrocesos con un minijuego completo (mg440); recarga y relevo por la CPU, 0 desvíos. Con el paquete anterior fueron 5 minijuegos.
- **Modo Minijuegos** (`?minijuegos=1`), con el motor v5.10: entra directo a un minijuego, en local o en línea, y vuelve a la lista o a la sala. Los que se pueden elegir están en `LISTOS` (`web/app/isla/input/tabla.js`); un número entra ahí cuando `~/isla-red56/mg/r/t4/<número>.log` dice `rc 0`. `~/isla-red56/mg/todos.sh 1` recorre en Node los que falten.

## 2. Qué falta, en orden
1. **Sala de 3 contra el sitio, falta un minijuego de puntero.** La del 25-12 14:28 sobre la v0.9.62 jugó 25 min: mg405, mg406, mg411 y mg436 terminaron y volvieron al tablero en las tres, con 0 desvíos y 0 retrocesos. El guion la da por roja porque además pide un minijuego de puntero y no salió ninguno (el quinto, mg301, quedó a medias). Para repetirla, otra semilla o más tiempo.
   Fue a 22 cuadros/s con las tres pantallas en el mismo equipo, todas bajo el tope de 30: ahí el ritmo casi no actúa, así que esta sala no lo prueba.
2. **El ritmo en un caso real 40/60**: dos pantallas en el Asus y nada más corriendo. Hasta ahora solo en la sala virtual.
3. **Sala de 4.** En el Asus se puede hoy, con servidor propio. Contra el sitio falta la **cuarta cuenta de prueba**: hay tres, y la cuarta la pidió isla-opus.
4. `E2E_MANDO=1` y el modo simulador de `scripts/e2e-isla-red-sala.mjs`: no los repetí después de los últimos cambios.
5. Sin probar: un iPhone de verdad en línea, un mando real en línea, Safari con el segundo hilo en línea.

## 3. Cómo se corre una sala (en el Asus)
`~/isla-red56/guiones/sala.sh` baja main, espera carga < 16 y un cupo, corre una sala y suelta el cupo. Toma `asus-isla` solo si `isla-cupo-turno` nombra a tu sesión; si no, `asus-pesado`. `SECO=1` arma todo y revisa el guion sin tomar cupo ni abrir navegadores. `GUION=<ruta>` usa otro archivo en lugar del guion de main; el lanzador se niega (rc 9) si se piden robots y el guion no los trae.

```
export SESION=isla-iphone; G=~/isla-red56/guiones/sala.sh
# contra el sitio, 3 pantallas, 25 min, semilla 1
nohup setsid bash $G vivo vivo3 1500 3 1 > /tmp/vivo3.log 2>&1 </dev/null &
# en el Asus, 4 pantallas, con el juego del sitio
nohup setsid bash $G propio cuatro 1500 4 1 E2E_SITIO=recomp > /tmp/cuatro.log 2>&1 </dev/null &
# en el Asus, 2 pantallas, con un motor sin instalar: primero jugando, después recarga y relevo por la CPU
nohup setsid bash $G propio v59j 1500 2 1 E2E_ASSETS=$HOME/isla-iphone-build/assets-v59n > /tmp/v59j.log 2>&1 </dev/null &
E2E_JUEGA= nohup setsid bash $G propio v59 1500 2 1 E2E_ASSETS=$HOME/isla-iphone-build/assets-v59n > /tmp/v59.log 2>&1 </dev/null &
```

Modo Minijuegos (lista, preparación, partida local en las dos pantallas, sala y ranking): `bash ~/isla-red56/mg/nav.sh <nombre> <minijuego> <pantallas> <segundos>`, con el código de tu copia; imágenes en `~/isla-red56/mg/nav/<nombre>/`. La suite completa sobre main fresco: `~/isla-red56/prep-main.sh` y `npm test` en `~/isla-red56/main-mg`.

- De a una: todas usan `~/isla-red56/main-sala`.
- Mirar siempre las imágenes: 0 desvíos no dice que el juego avance. En el modo de recarga y relevo nadie aprieta botones, y pasados unos 14 000 cuadros el juego apaga los mandos y se queda en ese cartel.
- `E2E_ASSETS` es una carpeta con `isla/recomp54` (el `recomp-isla` del paquete: la página carga ese nombre), `isla/disco` (su `disco-isla`) e `isla/input` (la de los assets instalados). La del v5.9 nuevo es `~/isla-iphone-build/assets-v59n`; `~/isla-red56/assets-v59` es el paquete **anterior**.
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
