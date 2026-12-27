# Traspaso · isla-red (en línea de Isla)

Cierre del 27-12, por orden de Felipe. Detalle y números: `isla-red-BITACORA.md`. Cómo funciona: `EN-LINEA.md`.

## 1. Estado (cierre, 27-12)
- **En línea:** la partida va al ritmo de la pantalla más lenta que llegue a 30 cuadros/s; el retardo se ajusta durante la carga; la carga tapada corre a toda velocidad con los mandos quietos. La marca de la sala (`net/version.js`, `REGLAS`) se sube solo si cambia qué entrada se aplica en cada cuadro.
- **Modo Minijuegos:** entra directo a cualquiera de los 57, en local o en línea, y vuelve a la lista o a la sala.
- **Pantalla de carga real:** la barra cuenta los MB de verdad y el juego se destapa con todo bajado y compilado (`recomp/avance.js`; bitácora, 27-12).
- **Sonido al entrar a un minijuego:** con el cambio local de `estirado.js` y el motor v5.17 se pierden unos 34 ms por entrada en Chrome con tarjeta real.

## 2. Qué falta, en orden
1. **Compilar antes el código del minijuego.** Baja el sonido perdido de 34 a 14 ms por entrada, pero las entradas con algún corte solo de 10 a 8 de 16. Condición de isla-opus para subirlo: que el número de cortes no empeore con 16 + 16 entradas sobre el motor v5.17; falta también en gráficas integradas. Está en `~/isla-red56/compilar-antes/` (`tibio.js`, `calentar.js` con su prueba y el `trabajador.js` de entonces). Ese `trabajador.js` es anterior a la carga real: hay que pasar los cambios a mano, no copiarlo encima. En la primera visita queda lo del motor principal, que esto no compila.
2. **Salas de 3 y de 4, a solas.** La de 3 del 27-12 dio 0 desvíos pero no sirve para los FPS (dos pestañas en el mismo Chrome). La de 4 no se ha corrido. Contra el sitio falta la cuarta cuenta de prueba.
3. **Colchón de sonido en línea.** En línea no hay aviso de `fundido`, así que el arreglo de la entrada a un minijuego no actúa. Hay un candidato sin medir en `~/isla-red56/coljuego/`; rearmarlo sobre main.
4. **Decisión pendiente: esperar a la pantalla lenta.** El servidor detiene la partida cuando una pantalla manda `il.falta` y la suelta con `il.listo`; hoy solo se usa si falta un archivo en pleno juego, no al cargar. La partida empieza 4 s después de `il.start` aunque una pantalla siga cargando, y esa se pone al día.
5. **Caché de los archivos del disco.** Propuesta en `~/isla-red56/disco-cache.patch`, sin respuesta. Hoy la 2.ª visita pregunta por ~300 archivos y todos contestan 304.
6. **Barra al reincorporarse a una sala:** sigue la de antes, por estimación.
7. **Un desvío sin explicación** en `~/isla-red56/salas/v512j` (motor v5.12). No borrar esa carpeta.
8. **Sin probar:** iPhone real en línea, mando real en línea (`E2E_MANDO=1`), Safari con el segundo hilo en línea, Bluetooth, el oído de una persona, `FIN_ESPERA_MS` en navegador, y 21 minijuegos que solo se han visto en Node. Falta la foto de `?fps=1` del celular de Felipe.
9. **Pantalla de carga: `mg109` en la RTX con el equipo solo.** La única corrida se hizo con otra prueba de navegador al lado y la 2.ª visita salió más lenta (9,3 → 19,7 s). El tablero a solas da lo mismo que antes del cambio.
10. **Pantalla de carga: sala de minijuego en línea.** La sala de tablero con la carga nueva dio 0 desvíos; falta una de minijuego suelto (`E2E_MINIJUEGO`) y mirar las imágenes en teléfono.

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
- `ENCIMA_APP=<carpeta con isla/ y engine/>` pone una versión sin subir sobre la de main, `PARCHE=<guion.py>` recibe el árbol ya armado y `COMPARTE=1` no espera a que el equipo quede solo (sirve para desvíos, no para tiempos). `CHROME=$HOME/wsr/chrome-win.mjs` usa el Chrome de Windows con la tarjeta real.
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
- Pantalla de carga en WebKit suelto con dibujo por software: la 1.ª visita a `mg109` se queda 16,9 s en 94 % (cuadros 304 a 306) y en 1 de 4 entradas la barra se vio recién a los 2,7 s. Falta mirarlo en un iPhone de verdad.

## 6. Lo aprendido que no se debe repetir
- Una pantalla que no llega al ritmo de las demás entra en un ciclo: pide el estado, le llega viejo y vuelve a pedir. Bajo 30 cuadros/s sigue pasando; el arreglo de fondo es velocidad del motor, no red.
- Un freno gradual no debe borrar la calibración, y tiene que descontarse a la vez en el servidor y en las pantallas (bitácora, 25-12 10:50).
- WebKit corre temporizadores dentro de un pedido síncrono: un cuadro puede empezar encima de otro. Todo pasa por `fila.js`.
- Un mando ocupa el puesto igual que un celular: para distinguirlos se usa `controlEn`, no `connected`.
- Los costos se miden alternando las dos versiones, con al menos 3 pares: la carga del equipo cambia más que lo que se quiere medir.
