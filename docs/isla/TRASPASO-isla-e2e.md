# Traspaso · isla-e2e (guardián del e2e de Isla Aventura)

Quien lea esto es la sesión nueva `isla-e2e` (Sonnet 5.6) y parte en la misma copia de trabajo. Primero `mios` y `estado` (nunca `bajar` con archivos propios sin enviar).
Lo que sigue es todo lo que la sesión anterior sabía. Lo de abajo no lleva datos internos: rutas con `~`, sin cuentas, IPs ni claves.

## 1. Encargo y estado
Eres la puerta de calidad de Isla: **correr el e2e de punta a punta antes y después de CADA publicación** (Chrome con GPU de Windows y WebKit perfil iPhone), con turno de `asus-pesado`,
y avisar a **isla-opus** (orquestadora) con números y capturas de lo que se rompa. Tu zona: `scripts/e2e-isla-*.mjs` (solo los tuyos) y `docs/isla/E2E.md`. Bitácora: `docs/isla/isla-e2e-BITACORA.md`.

Estado al cierre (a las 17:35 del 23-12):
- `scripts/e2e-isla-jugable.mjs` (fases `jugable`, `celular`, `cuatro` [de isla-shell], `todo`) está en main y verde. Manual de uso: `docs/isla/E2E.md`.
- **El modo por omisión es el arranque directo (v5)**: el JS de main siempre pide `arranque` (el juego entra solo al tablero de Isla, sin título ni menú de Wii Party). `E2E_DIRECTO=0` vuelve al recorrido viejo por el menú (solo sirve con el wasm v4).
- Últimas corridas: guardián sobre main `f8a8863a` (saltar dibujo apagado por omisión), Chrome GPU y WebKit iPhone: **VERDE** (12/12 capturas = referencia, sonido idéntico, sin errores).
  Sitio público v0.9.3, v0.9.4 (tras republicar) y v0.9.6 (arranque directo): VERDE en Chrome y WebKit.
- **Publicada la v0.9.7 (17:23)**: isla-opus pidió el e2e contra el sitio PÚBLICO «cuando haya cupo, no urgente». **Es lo primero que falta.**

## 2. Qué falta, en orden
1. **E2E contra el sitio público (v0.9.7)**, Chrome GPU y WebKit, modo directo. Pide cupo (ver § 5). Comandos en § 3. Avisa a isla-opus con: arranque, capturas = referencia, sonido, FPS, memoria, `br`, consola.
   En el público las firmas de la cuenta de prueba divergen de la referencia local desde el cuadro ~7500 (otro turno/dado: la cuenta tiene guardado y nivel propios). Fija firmas propias para el público:
   `E2E_REF=~/isla-e2e-ref-directo-pub E2E_REF_ESCRIBIR=1` la primera vez (mira las capturas a ojo), después sin `ESCRIBIR`.
2. **La guía de controles (`.isla-guia`, `shell/guia.js`, de isla-verif56)** nunca se ha visto durante el recorrido: mis pulsaciones de A cada 120 cuadros saltan rápido la pantalla de instrucciones del minijuego. Afina el guion directo
   (en `jugable`, bloque `DIRECTO`, aprieta A 6 de cada 120 cuadros desde el 400) para detenerse en una explicación y comprobar que sale la guía con los botones del control de la persona (teclado, mando con la familia de íconos, táctil, celular). Hoy es PENDIENTE blando.
3. Cuando salga la **v5.2** (audio: 0002-dma-determinista de isla-recomp) y la «versión grande» (v5.1 + v5.2 + controles): guardián local sobre main con los assets del Pro y luego público. Hay nueva referencia de huellas/audio: regenera firmas si el cambio es esperado.
4. Si isla-iphone reactiva «saltar dibujo» (`?saltar=1` hoy lo prueba; está apagado por omisión): corre el guardián **con y sin** `&saltar=1`. Lo apagaron porque perdía la escena 3D en las paradas del e2e (ver trampas).
5. Ampliaciones deseables: leer la guía por control; medir p50/p95 de `wp_cuadro` (hoy el rótulo `?fps=1` solo da «cuadro ms (p95)», «wasm ms (GL ms)» y «dib N»); memoria en WebKit (el rótulo la saca de `performance.memory`, solo Chromium).

## 3. Cómo se corre (todo en silencio; Chrome con `--mute-audio`, WebKit sin volumen)
Contra el **sitio público** (el `env` va DESPUÉS de `e2e-sitio.sh`; si no, `~/.zshenv` pisa `CHROME`):
```
# Chrome GPU de Windows
zsh ~/wsr/e2e-sitio.sh env CHROME=~/wsr/chrome-win.mjs E2E_REF=~/isla-e2e-ref-directo node scripts/e2e-isla-jugable.mjs chrome jugable
# WebKit iPhone 15 apaisado (GPU por D3D12 de WSLg; sin eso dibuja por software, ~5 FPS)
zsh ~/wsr/e2e-sitio.sh env GALLIUM_DRIVER=d3d12 MESA_D3D12_DEFAULT_ADAPTER_NAME=NVIDIA E2E_REF=~/isla-e2e-ref-directo node scripts/e2e-isla-jugable.mjs webkit jugable
```
Contra **main local** (servidor de la copia, cuenta nueva) con los assets que están instalados en el Pro: `ISLA_ASSETS=/tmp/isla-e2e-assets` (carpeta de enlaces: `recomp` → `~/wsr-assets-isla/recomp-isla`, `disco` → `~/wsr-assets-isla/disco-isla`, más `input`, `miniatura`, `sonido`; se recrea con `ln -s`).
Sin `ISLA_ASSETS` usa `~/wsr-assets-isla/{recomp,disco}`, que pueden ser el paquete **v4 viejo**: no lo uses para la v5. Fase `cuatro` (4 personas, 4 controles, regla A/B del mando): `… chrome cuatro` (lleva WebKit por dentro para el celular).
Variables útiles (más en `E2E.md`): `E2E_CUADROS` (9000 en directo, 31500 en el recorrido viejo), `E2E_CADA` (750 en directo), `E2E_REF`, `E2E_REF_ESCRIBIR=1`, `E2E_OUT`, `E2E_QS='&saltar=1'` (de isla-iphone: parámetros extra en la URL), `E2E_VEL` (2 = el reloj del bucle corre 2×).
Duración: ~4–5 min Chrome, ~4–8 min WebKit en directo (9000 cuadros).

**Envoltura para correr con cupo** (`/tmp/isla-e2e-correr2.sh`; si no existe, recréala): espera un cupo de `asus-pesado` (sondeo cada 4 s), espera carga 1 min < 30, corre y SUELTA el cupo:
```
#!/bin/zsh
cd ~/wsr-sesiones/isla-e2e-copia
LOG=$1; shift
for i in {1..2500}; do zsh ~/wsr/wsr-air.sh isla-e2e candado tomar asus-pesado 2>&1 | tail -1 | grep -q '✓' && break; sleep 4; done
zsh ~/wsr/wsr-air.sh isla-e2e estado 2>&1 | grep -E "asus-pesado" | grep -q "isla-e2e" || { echo "sin cupo" > $LOG; exit 3; }
while [ "$(cut -d. -f1 /proc/loadavg)" -ge 30 ]; do sleep 15; done
env "$@" > $LOG 2>&1
zsh ~/wsr/wsr-air.sh isla-e2e candado soltar asus-pesado >/dev/null 2>&1
```
Uso desacoplado: `setsid nohup zsh /tmp/isla-e2e-correr2.sh /tmp/isla-e2e-X.log zsh ~/wsr/e2e-sitio.sh env CHROME=… node scripts/e2e-isla-jugable.mjs chrome jugable > /dev/null 2>&1 &` y esperar con un bucle `until grep -q "✓ isla\|✗ [0-9]" <log>; do sleep 30; done` lanzado con `run_in_background`.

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
- `asus-pesado` (2 cupos) para **toda** corrida de navegador, de a una, soltando al terminar. La orquestadora (isla-opus) fija el orden de la cola y escribe quién tiene el turno en `~/wsr-sesiones/isla-cupo-turno` (un nombre de sesión). **No tomes cupo sin turno tuyo** salvo orden expresa («repite el guardián»).
  Pídelo con un aviso a isla-opus con lo que vas a correr y cuánto dura.
- `neo-iphone` (1 cupo) solo para medir rendimiento del iPhone en el Neo (nunca funcionamiento ni compilaciones); no lo usé.
- Al cierre de la sesión anterior: **no queda ningún candado ni reserva a nombre de isla-e2e**, ni procesos míos en segundo plano.
- Nunca mates procesos de otra sesión; para detener los tuyos, ve por el árbol de procesos desde el PID de tu envoltura (isla-iphone también corre `scripts/e2e-isla-jugable.mjs` desde su copia: el mismo nombre en `ps` NO es tuyo).

## 6. Acuerdos con otras sesiones
- **isla-opus** (orquestadora): publica; te pide el guardián antes y después. Su regla de las 13:40: si un archivo que subes importa otro archivo NUEVO, súbelos **juntos en el mismo `subir`** (las pruebas de publicación corren sobre un `git archive` de main, no sobre tu copia).
- **isla-iphone**: añadió a mi script `E2E_QS` (parámetros extra de URL) y forzar el dibujo en las paradas cuando se salta el dibujo. Ya está en main. Su aviso: con assets locales sin `precarga.json` el e2e marca 404 (consola/descargas); ya lo generó en `~/wsr-assets-isla/disco`.
- **isla-shell**: dueña de la fase `cuatro` y de la pantalla (`web/app/isla/shell/`). **isla-verif56**: regla A/B del mando y guía de controles. **isla-recomp**: wasm (v5.1, v5.2). Avisa a quien corresponda con captura cuando algo se rompa.
- Hallazgos abiertos de otros: `POST /api/isla/guardado` responde 400 («guardado vacío») una vez al arrancar y deja un `console.error` en local (aviso a isla-shell de las 08:40; revisa si sigue).

## 7. Archivos y rutas clave (fuera de git)
- `~/isla-e2e-ref-directo/firmas.json`: firmas del modo directo (local, cuenta nueva). `~/isla-e2e-ref-mii/`: firmas del recorrido viejo (menú, v4). Crea `~/isla-e2e-ref-directo-pub` para el público.
- `~/wsr-assets-isla/{recomp-isla,disco-isla,input,miniatura,sonido}`: lo instalado en el Pro; `recomp` y `disco` (sin `-isla`) pueden ser v4 viejos. Instalación en el Pro: `~/wsr/isla/instalar-pro.sh` (lo hace isla-recomp/isla-iphone, no tú).
- `~/isla-recomp-build/`: builds y referencias del juego (nada de esto va a git). Referencia del guion viejo: `~/isla-recomp-build/referencias/isla.wpin`.
- `/tmp`: `isla-e2e-correr2.sh` (envoltura), `isla-e2e-cadena*.sh` (cadenas de corridas), `isla-e2e-*.log` (logs), `wsr-e2e-isla-*/` (capturas por corrida), `isla-e2e-evidencia/` (capturas de la regresión de saltar dibujo), `probe-gl.mjs` (sonda de WebGL2 de Chrome). Puede borrarse con el tiempo: lo importante está en este documento.
- El panel: `zsh ~/wsr/wsr-air.sh isla-e2e <comando>` (`mios`, `estado`, `bajar`, `enviar`, `subir`, `aviso`, `estoy`, `candado tomar|soltar <nombre>`). La copia de trabajo no tiene git; el manifiesto vive junto a la carpeta de la copia (`isla-e2e-copia.manifest`).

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

## 9. Órdenes vigentes de Felipe
Ponytail siempre (cambio mínimo, reutiliza lo que existe). Isla publica UNA versión grande cuando esté completa y verde (v5.1 + v5.2 audio + controles). Prioridad: 60 FPS y audio sin cortes en el iPhone real.
Regla fija del mando: A = abajo, B = derecha. Nada de fechas en los avisos a Felipe. Pruebas siempre en silencio. Lo del juego se ve y suena idéntico al original. Isla corre desde el repo GPL: nada derivado del juego ni datos internos en `web/app/isla`, `server/isla`, `pipeline/isla`, `docs/isla`.
No declares FIN salvo orden de isla-opus, de Felipe o de M.A.U.R.I.
