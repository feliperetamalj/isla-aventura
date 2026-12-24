# Traspaso · isla-e2e (guardián del e2e de Isla Aventura)

Quien lea esto hereda el e2e de Isla: **isla-verif56** (orden de Felipe 15:04 del 24-12: isla-e2e cierra). Parte en su propia copia: `bajar` primero y lee `docs/isla/isla-e2e-BITACORA.md` (el diario completo, con horas y números).
Aquí no hay datos internos: rutas con `~`, sin cuentas, IPs ni claves.

## 1. Encargo y estado
Eres la puerta de calidad de Isla: correr el e2e de punta a punta **antes y después de cada publicación** (Chrome con GPU de Windows y WebKit perfil iPhone), con cupo de `asus-pesado` (o `asus-isla` si isla-opus te lo da),
y avisar a **isla-opus** con números y capturas. Zona: `scripts/e2e-isla-*.mjs` (los míos) y `docs/isla/E2E.md` (manual de variables y fases).

Estado al cierre (24-12 15:10), todo subido a main (último `1c56d6e6`) y verde:
- Fases del script `scripts/e2e-isla-jugable.mjs`: `jugable`, `celular`, `cuatro`, `trabas` (Cancelar en la carga, dedo en bordes, celular vertical, mando apagado), `fin` (final de partida con un estado de isla-pesado56: «otra partida» y «menú»), `viejo` (motor sin `wp_arranque` → error de versión con «Volver», nunca el título). Variables nuevas: `E2E_ESTADO`, `E2E_DESPUES`, `E2E_MANDO=xbox|ps|nintendo`, `E2E_GUIA`, `E2E_EXTRA`, `E2E_QS`. **`ISLA_ASSETS` es obligatorio** (sin él el script se niega: la carpeta por omisión traía un motor viejo).
- Hecho y verde en Chrome y WebKit: guardián local de la v5.3 (12/12 = referencia, sonido idéntico), trabas con el juego real, guía de controles por familia de mando (Xbox, PlayStation, Joy-Con), fin de partida (1 persona), `viejo`, y el guardián de la **v5.4 final** (wasm 613a875e) con y sin `?motor=54` (ver bitácora 14:33–15:00).
- La v5.4 (una imagen por retrazado, audio completo, dibujo en un segundo trabajador con `?motor=54`) es correcta en imagen y sonido pero cuesta más: con carga 6–25, Chrome 35 FPS y WebKit 23 FPS (v5.3: 46 y 50). isla-opus la publica APAGADA por omisión, solo con `?motor=54` en Local.

## 2. Qué falta, en orden
1. **Guardián del sitio público** (Chrome y WebKit, directo, 9000 cuadros): el sitio estuvo caído 13:32–15:00 y volvió. Está listo en `/tmp/isla-e2e-guardian-pub.sh` (lo cancelé en la cola a las 15:06): corre `zsh ~/wsr/e2e-sitio.sh env …` con `E2E_REF=~/isla-e2e-ref-directo-pub`. Córrelo **antes y después** de que isla-opus publique el arreglo de imagen en línea de isla-red (main `d928686a`/`5094dc0d`) y la instalación de `recomp54`. Si el público trae `recomp54` instalado, repite con `E2E_QS='&motor=54'`.
2. **Gráficos por dispositivo** (encargo de Felipe a isla-opus56, 13:24–13:31): Isla leerá `engine/graficos.js` (Alta 2×, Media 1,5×, Baja 1× = original, Muy baja 0,75×, Personalizado 0,6–2×). Cuando suba: las comparaciones con la referencia 1:1 deben fijar la calidad en 1× (Baja); añade una prueba de que Alta dibuja a mayor resolución con el mismo encuadre y las bajas a menos. El preset por omisión del celular no será Alta.
3. **Detección de SIMD en la carga** (isla-pesado56, apagada hasta que exista motor con SIMD): aviso «necesita iOS 16.4 o un navegador más nuevo» con «Volver»; súmalo como caso de la fase `viejo`.
4. **Fin de partida con 4 personas**: falta un estado de isla-pesado56 que llegue al final con 4 humanos (`h4-s2` aún no llega; el de 1 persona es `~/isla-pesado56/salida/v51/puerta/menu/h1-s1.estado`, sirve SOLO con el wasm v5.1). Con la v5.3/v5.4 hay que pedir estados nuevos del mismo build.
5. **Cuando haya una v5.4 nueva** (más recortes de isla-iphone/isla-recomp): repite `/tmp/isla-e2e-guardian-v54.sh` (4 pasadas: con y sin `?motor=54`, Chrome y WebKit). Referencias: `~/isla-e2e-ref-directo` (v5.1/v5.3, lo publicado) y `~/isla-e2e-ref-directo-v54` (v5.4; Chrome la escribe con `E2E_REF_ESCRIBIR=1`, WebKit la compara).
6. Pendientes menores: guía de controles en el celular; indicación corta de controles (PENDIENTE blando); memoria en WebKit (el rótulo usa `performance.memory`, solo Chromium); WebKit «Joy-Con»/PlayStation de la guía (solo probé Chrome).

## 3. Cómo se corre (todo en silencio; Chrome con `--mute-audio`, WebKit sin volumen)
Sitio público (el `env` va DESPUÉS de `e2e-sitio.sh`):
```
zsh ~/wsr/e2e-sitio.sh env CHROME=~/wsr/chrome-win.mjs E2E_REF=~/isla-e2e-ref-directo-pub node scripts/e2e-isla-jugable.mjs chrome jugable
zsh ~/wsr/e2e-sitio.sh env GALLIUM_DRIVER=d3d12 MESA_D3D12_DEFAULT_ADAPTER_NAME=NVIDIA E2E_REF=~/isla-e2e-ref-directo-pub node scripts/e2e-isla-jugable.mjs webkit jugable
```
Main local (servidor de la copia, cuenta nueva): `ISLA_ASSETS=<carpeta de enlaces>` con `recomp`, `disco`, `input`, `miniatura`, `sonido`; para `?motor=54` agrega `recomp54`. Armados que usé: `/tmp/isla-e2e-assets-v53` (v5.3), `/tmp/isla-e2e-assets-pub54` (v5.3 + `recomp54` = `~/wsr-assets-isla-v54/recomp-isla`). **No uses `~/wsr-assets-isla/recomp` (motor del 22-12, sin `wp_arranque`)** salvo para la fase `viejo`.
Envoltura con cupo: `/tmp/isla-e2e-correr2.sh <log> <env…> -- <comando>` (espera cupo de `asus-pesado` y carga < 30, corre, suelta). Si no existe, recréala: tomar `candado asus-pesado` en un bucle, correr, soltar.
Cadenas listas en `/tmp`: `isla-e2e-guardian-v54.sh`, `isla-e2e-guardian-pub.sh`, `isla-e2e-cadena-*.sh`. Duración: ~4–8 min por pasada de 9000 cuadros.
Fase `fin`: `E2E_ESTADO=<estado> E2E_DESPUES=menu|otra node scripts/e2e-isla-jugable.mjs chrome fin` (ver `E2E.md`). Fase `viejo`: `ISLA_ASSETS=~/wsr-assets-isla … chrome viejo`.

## 4. Decisiones tomadas y por qué
- **Determinismo como prueba**: la referencia son firmas de luminancia 16×9 por captura (`firmas.json`, fuera de git). Distancia 0,000 entre corridas y 0,001–0,03 entre Chrome y WebKit = todo bien. Si Chrome y WebKit dejan de coincidir entre sí, algo cambió en el dibujo o en el estado.
- **El gancho** (`GANCHO` en el script) intercepta `postMessage` de la página al trabajador: cuenta cuadros, retiene el cuadro de cada parada para capturar el lienzo, y desde cierto cuadro reemplaza la entrada del asiento 1 por un guion (`.wpin` de referencia en el recorrido viejo; en directo, A sintético 6 de cada 120 cuadros desde el 400 con la muestra en reposo).
  La entrada real solo se verifica en los primeros cuadros (Z, X, ↑, ← llegan como 1, 2, arriba, izquierda).
- **El CSP del sitio prohíbe `eval`**: nada de `waitForFunction` con texto; se sondea con `evaluate` (`sondear`).
- **Un cuadro negro suelto es una carga** (entrar a un minijuego): el cuadro 7500 sale negro en todos los navegadores por la carga de `mg442`. Por eso en directo se captura cada 750 cuadros (con 12 capturas una negra cae dentro del 10 % tolerado).
- **Cosas «PENDIENTE» (no cortan el código de salida)**: memoria en WebKit, ritmo ≥ 45 FPS (se mide bien solo en el Neo/iPhone con el candado `neo-iphone`; en el Asus compartido es orientativo), guía de controles.
- **Chrome y WebKit públicos**: `serviceWorkers: 'block'` en el contexto móvil (el service worker del sitio, solo en https, se salta `page.route` y el guion llegaba con 404).
- **Observadores pasivos** en el gancho: `.isla-indicacion` (indicación corta de controles del teclado/mando al empezar un minijuego, `input/indicacion.js`) y `.isla-guia` (guía de controles, `shell/guia.js`).
- **Regla fija del mando (Felipe)**: A = el botón de abajo, B = el de la derecha, por posición, en menús, tablero y minijuegos. La fase `cuatro` la comprueba con el mando Xbox simulado: abajo → 0x800 (A), derecha → 0x400 (B), solo al asiento 4.
- Diagnóstico de arranque: si el juego no arranca, el script imprime el detalle de pantalla, las descargas con error y la consola, el estado de la GPU y si WebGL2 existe en página y trabajador.

## 5. Turnos, cupos y candados
- Cupos del Asus: `asus-isla` (1, solo isla-*, para el camino crítico), `asus-pesado` (2) para el resto (el e2e va aquí). Una corrida por cupo, soltarlo al terminar, carga < 16 al partir salvo orden. isla-opus escribe el siguiente de `asus-isla` en `~/wsr-sesiones/isla-cupo-turno`; el guardián se pide por aviso a isla-opus.
- Al cierre: **sin candados ni reservas a nombre de isla-e2e**. Procesos míos en segundo plano: ninguno (cancelé la cadena del guardián público a las 15:06; `ss -ltn` no debe mostrar servidores `server/main.js` de `/tmp/isla-e2e-*` huérfanos: el script ahora cierra el suyo al recibir kill, pero antes dejé varios).
- Nunca mates procesos de otra sesión; ve por PID. Otras sesiones también corren `scripts/e2e-isla-jugable.mjs` desde su copia: el mismo nombre en `ps` NO es tuyo.

## 6. Acuerdos con otras sesiones
- **isla-opus** (orquestadora; decide el orden de publicación y de los cupos): publica; te pide el guardián antes y después. Su regla de las 13:40: si un archivo que subes importa otro archivo NUEVO, súbelos **juntos en el mismo `subir`** (las pruebas de publicación corren sobre un `git archive` de main, no sobre tu copia).
- **isla-iphone**: añadió a mi script `E2E_QS` (parámetros extra de URL) y forzar el dibujo en las paradas cuando se salta el dibujo. Ya está en main. Su aviso: con assets locales sin `precarga.json` el e2e marca 404 (consola/descargas); ya lo generó en `~/wsr-assets-isla/disco`.
- **isla-shell**: dueña de la fase `cuatro` y de la pantalla (`web/app/isla/shell/`). **isla-verif56**: regla A/B del mando y guía de controles. **isla-recomp**: wasm (v5.1, v5.2). Avisa a quien corresponda con captura cuando algo se rompa.
- Hallazgos abiertos de otros: `POST /api/isla/guardado` responde 400 («guardado vacío») una vez al arrancar y deja un `console.error` en local (aviso a isla-shell de las 08:40; revisa si sigue).

- Nuevos: **isla-opus56** (JS de Isla: arranque sin título, gráficos por dispositivo, memoria), **isla-red** (en línea: arreglo de imagen, sala corta), **isla-recomp** (motor/wasm: v5.4), **isla-iphone** (velocidad, `?motor=54`, dos trabajadores), **isla-pesado56** (estados de partida, minijuegos en Node).

## 7. Archivos y rutas clave (fuera de git)
- Firmas de referencia: `~/isla-e2e-ref-directo` (v5.1/v5.3), `~/isla-e2e-ref-directo-pub` (cuenta del público), `~/isla-e2e-ref-directo-v54` (v5.4), `~/isla-e2e-ref-guia5` (guía de controles, corrida corta de 2700 cuadros). Regenerar con `E2E_REF_ESCRIBIR=1` tras mirar las capturas.
- Paquetes: `~/wsr-assets-isla` (lo instalado, `recomp-isla`/`disco-isla`; `recomp` es el viejo), `~/wsr-assets-isla-v53`, `~/wsr-assets-isla-v54` (v5.4 final, wasm 613a875e). Estados de partida: `~/isla-pesado56/salida/`.
- Evidencia: `~/isla-e2e-evidencia/` (la pasada que cayó al título, WebKit `viejo` falseado por un servidor huérfano). Capturas de corridas: `/tmp/wsr-e2e-isla-*`.
- El panel: `zsh ~/wsr/wsr-air.sh isla-e2e <comando>`. La copia de trabajo no tiene git; el manifiesto vive junto a la carpeta de la copia.

## 8. Trampas conocidas
1. **`~/.zshenv` exporta `CHROME=/usr/bin/google-chrome`**: si pones `env CHROME=…` ANTES de `zsh e2e-sitio.sh`, el zsh interior lo pisa y corres el Chrome de Linux sin GPU («no tiene WebGL2»). Siempre `zsh ~/wsr/e2e-sitio.sh env CHROME=… node …`.
2. **`bajar` con `timeout` corto muere en silencio** (log vacío) y deja la copia vieja: usa `timeout 280`, mira `rc` y comprueba que el archivo cambió (`grep` de algo conocido). Una corrida contra una copia vieja da resultados engañosos.
3. **Falso CONFLICTO de `enviar`**: tras un `bajar` el manifiesto puede no tener la línea de `scripts/e2e-isla-jugable.mjs`. Si el Neo solo difiere por tus cambios, añade a `isla-e2e-copia.manifest` la línea `<sha1 de la versión del Neo> scripts/e2e-isla-jugable.mjs` y reintenta. Si el Neo tiene cambios ajenos, fusiónalos a mano y NO los pises (pasó con la fase `cuatro` de isla-shell y con `E2E_QS` de isla-iphone).
4. **`pkill -f <nombre del script>` mata tu propia shell** (coincide con la línea de comandos de la herramienta). Ve por PID desde el árbol de tu envoltura.
5. zsh: `rm -f /tmp/x-*.log` sin coincidencias aborta con «no matches found»; `echo =====` da error. Usa comillas o `setopt nonomatch`.
6. El puente de red de `chrome-win.mjs` a veces corta la primera conexión al sitio público (`ERR_CONNECTION_*`; el script reintenta 4 veces `goto`) y deja `console.error` de `/ws` y `/manifest.webmanifest` en **Chrome** (nunca en WebKit): artefacto del lanzador, no del sitio; verifica que no se repita en WebKit antes de culpar al sitio.
7. «saltar dibujo»: los cuadros que no se dibujan perdían las copias del EFB a textura y las paradas salían sin la escena 3D (fondo negro). Está apagado por omisión (`?saltar=1` lo prueba). Si aparece fondo negro con presentador/cartel en las capturas, mira primero esto (`E2E_QS='&saltar=0'` lo descarta en una corrida).
8. El servidor local no manda `Content-Encoding` a WebKit: el check de `br` sale PENDIENTE solo en local; en el público debe salir `br` (wasm principal y REL).
9. Foco del rótulo `?fps=1` (multilínea desde la v0.9.3): el e2e solo lee la primera línea para FPS/ms.
10. Una corrida que termina en la 1.ª captura con «NEGRA»: normalmente es el arranque lento (carga) o un `bajar` fallido; no una regresión.
11. `sleep` largo seguido de otra orden está bloqueado por la herramienta: usa `run_in_background` con un bucle `until`.
12. **Servidores huérfanos**: matar un `node scripts/e2e-isla-jugable.mjs` con `kill -9` dejaba su servidor local vivo en un puerto; otra corrida eligió ese puerto y habló con el servidor equivocado (falseó `viejo` en WebKit, 24-12). Ahora el script elige un puerto libre y cierra su servidor ante SIGTERM/SIGINT.
13. El diálogo final del juego («Jugar de nuevo» / «Volver al menú principal») ignora la entrada los primeros instantes y una dirección pegada al A lo deja sin atender; antes salen avisos de desbloqueo que piden A. El guion reconoce el diálogo por color, pulsa la dirección una vez y después solo A. Las consultas al trabajador llevan tope (el sitio cierra el trabajador al volver al menú y nadie contesta).
14. El Pro Controller de Switch el sitio lo ignora siempre por diseño (`motion/gamepad.js`): para la familia Nintendo se simula un Joy-Con.
15. El estado de partida de isla-pesado56 tiene cabecera de 12 bytes (cuadro, pendientes, tomados), no la de 16 de `net/simwasm.js`, y solo sirve con el MISMO wasm que lo generó.

## 9. Órdenes vigentes de Felipe
Ponytail siempre (cambio mínimo, reutiliza lo que existe). Isla publica UNA versión grande cuando esté completa y verde (v5.1 + v5.2 audio + controles). Prioridad: 60 FPS y audio sin cortes en el iPhone real.
Regla fija del mando: A = abajo, B = derecha. Nada de fechas en los avisos a Felipe. Pruebas siempre en silencio. Lo del juego se ve y suena idéntico al original. Isla corre desde el repo GPL: nada derivado del juego ni datos internos en `web/app/isla`, `server/isla`, `pipeline/isla`, `docs/isla`.
Orden de Felipe (15:04 del 24-12): isla-e2e cierra y su trabajo pasa a isla-verif56; isla-opus manda sobre el orden de las publicaciones y de los cupos.
