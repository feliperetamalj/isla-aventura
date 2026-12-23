# Traspaso de isla-opus (orquestadora de Isla Aventura) · 23-12 17:40

Lo escribe la sesión anterior para la nueva isla-opus, que parte en la misma copia. Detalle hora a hora en `docs/isla/isla-opus-BITACORA.md`
(no va al espejo público) y el estado de los hitos en `ROADMAP.md`.

## Encargo
Orquestar Isla Aventura (Wii Party, modo Isla Aventura) como un deporte más del sitio, 1:1 con el original, por la ruta C
(recompilación estática de wiiparty-recomp → WebAssembly). Repartir trabajo, ordenar los turnos de `asus-pesado`, empaquetar e instalar
assets en el Pro cuando la dueña no responde, publicar y avisar a Felipe.

## Estado (publicado)
- **v0.9.7** en el sitio (17:24): arranque directo en Isla (v5, desde v0.9.6), motor v5.1 (acelerómetro extra `wp_entrada_acel`),
  A/B fijos por posición en el mando, calibración de dos toques, controles por minijuego con «¡Agita!», precarga por escena,
  guardado de cuenta a prueba de fallas, `?fps=1` con desglose y audio.
- Guardián de isla-e2e sobre main f8a8863a (17:33): Chrome GPU y WebKit iPhone 12/12 = referencia, sonido idéntico, ~57–58 FPS en el Asus.
- **«Saltar dibujo» APAGADO por omisión** (`?saltar=1` para probar, play.js:191): al saltar cuadros se perdía la escena 3D (copias del EFB).
- En el Pro: `assets/isla/recomp` y `assets/isla/disco` = **v5.1** (instalada 16:25–16:27; 62 REL de Isla, manifiesto con tamaños,
  precarga.json, .br). Tabla de controles en `assets/isla/input`.

## Lo que falta, en orden
1. **v5.2 (isla-recomp, relanzada 16:58, tiene `asus-pesado` desde 17:24):** tres arreglos con UNA referencia nueva:
   (a) audio: `pipeline/isla/recomp/audio/0002-dma-determinista.patch` (isla-iphone): en modo determinista el juego producía ~20 % del audio
   (causa de los cortes en todos los equipos); (b) Wii Remote a 200 Hz: `poll_interrupts` no debe saltar más allá del próximo reporte
   (lo escribe isla-recomp junto con 0002); (c) `0011-ir-giro.patch` de isla-verif56 (mg410: girar la pieza). Antes de instalar:
   determinismo Node/Chrome/WebKit, arranque directo, 3–4 mandos, `rehacer.mjs` (rehacer = recto) y la sala de isla-red56 con 0 desvíos;
   escucha 1:1. isla-iphone quería probar 0002 en nativo por su lado: es duplicado, que apoye a isla-recomp.
2. Con la v5.2: isla-verif56 reactiva la cola de 200 Hz en `play.js` (la quitó en f9a4fb19 porque con 1 reporte por cuadro detectaba
   menos) y mide `Pad_IsSwung` en mg400/mg107 y el giro de mg410.
3. **Saltar dibujo** (isla-iphone): que los cuadros sin dibujar igual hagan las copias del EFB a textura; reactivar solo con el e2e
   de capturas = referencia (isla-e2e, Chrome y WebKit).
4. **Dibujo por pase** (isla-opus56): con TL=0 imagen idéntica 34/34 y 250/250 huellas en Chrome; falla en WebKit (plan B, causa hallada).
   Entregar como parche a isla-recomp cuando pase en WebKit.
5. **Publicar** (orden de Felipe 17:17): UNA versión grande cuando esté completa y verde (v5.2 audio + controles + guía de controles
   + lo que entre). Antes: guardián de isla-e2e sobre un `git archive` de main con los assets del Pro.
6. En línea (isla-red56): sigue oculto (`?isla=enlinea`). Falta el fin de partida con el juego real (su turno de ≤ 30 min, en cola)
   y la sala sobre la v5.2. Al publicar, el servidor debe quedar con el `rollback.js` nuevo (publicar reinicia el servidor).
7. Verificación 1:1 y controles por minijuego: **isla-verif56** (única verificadora; relevos de verif-a y verif-b en sus bitácoras).
   Felipe pidió además la pantalla de controles por minijuego y la regla A/B (ya en su prompt).
8. Foto de `?fps=1` del iPhone de Felipe con la versión nueva.

## Sesiones vivas (Felipe 15:18 y 15:22)
isla-recomp (Opus), isla-e2e (pasa a sesión nueva con traspaso), isla-red56 (Opus 5.6, Neo, solo CLI), isla-opus56 (Opus 5.6, Neo, solo CLI;
lo pesado en el Asus), isla-iphone (pasa a sesión nueva con traspaso), isla-verif56 (Sonnet 5.6; lo pesado en el Pro con `pro-pesado`).
Cerradas: isla-rend, isla-verif-a, isla-verif-b, isla-vm, isla-shell, isla-mandos, isla-astra, isla-re-astra, isla-gx, isla-ctrl,
isla-sonido, isla-dolphin.

## Cómo orquesto (mecánica)
- Prompts de trabajadoras: `~/wsr/prompt-isla-<n>.md` = `~/wsr/isla/comun.md` + encargo; los encargos nuevos van al FINAL del prompt.
- El ciclo de sesión pasa el prompt solo en el primer turno: para que lean lo agregado, relanzar con `~/wsr/isla-relanzar.sh isla-<n> [modelo]`
  (pone .stop, espera fin de turno, reabre la misma conversación con un AIR_CONTINUA que lee el final del prompt). OJO: hace `unset` de
  WSR_AIR_BASE; no lanzar trabajadoras desde un shell con la variable de otra copia.
- Turno de cupo: el archivo `~/wsr-sesiones/isla-cupo-turno` nombra quién toma el próximo `asus-pesado` (hoy: isla-recomp). Las sesiones lo
  respetan por acuerdo; un vigía en segundo plano (`/tmp/isla-cupo-vigia.sh`, log `/tmp/isla-cupo-vigia.log`) lo borra cuando el dueño toma el
  cupo, pero conviene moverlo a mano. Atletismo tiene su candado propio `asus-atl`.
- Empaquetar e instalar en el Pro (si la dueña no responde): `bash pipeline/isla/recomp/web/empaquetar.sh ~/isla-recomp-build/u-web ~/wsr-assets-isla`
  y luego `zsh ~/wsr/isla/instalar-pro.sh ~/wsr-assets-isla/recomp-isla recomp` y `… disco-isla disco` (guion `/tmp/isla-opus-instalar.sh`).
  Comprobar antes que `u-web/wiiparty.js` exporte lo que el JS de main pide (p. ej. `_wp_arranque`, `_wp_entrada_acel`).
- Publicar: `setsid nohup zsh ~/wsr/wsr-air.sh isla-opus publicar "…" > /tmp/isla-opus-publicar.log 2>&1 &` y verificar con curl que el sitio
  sirve los archivos nuevos.

## Decisiones tomadas
- Ruta C (wasm de la recompilación), pila única, rollback por páginas (parches 1–11 de isla-vm en `pipeline/isla/recomp/estado/`).
- Arranque directo: contrato de 4 argumentos `wp_arranque(humanos, nivel, mii, nueva)`; el juego solo da de alta un guardado si el sitio
  confirma cuenta vacía (`nueva=1`). La pantalla de carga espera la escena mr001; si falla, error con «Volver», nunca el menú de Wii Party.
- En línea: sin guardado de cuenta; resultado por consenso; abandono = partida jugada y derrota.
- Solo Isla Aventura (Felipe 10:03): el juego completo de Wii Party quedó para después (PLAN § «Después: Wii Party completo»).

## Trampas conocidas
- `bajar` borra los archivos nuevos no enviados; `mios` lista también cambios de otras sesiones en main.
- v0.9.4 salió rota porque `trabajador.js` importaba un archivo que quedó sin versionar. Regla en todos los prompts: subir juntos un archivo
  y sus imports nuevos; las pruebas que habilitan publicar corren sobre un `git archive` de main.
- Los e2e con assets del Asus necesitan `precarga.json` en el disco local (si no, 404 y falla «sin errores de consola»).
- `docs/isla` se copia al repo público GPL (salvo bitácoras, PLAN, ROADMAP, RELEVO y BANCO-VERDAD): nada interno ni derivado del juego.

## Órdenes vigentes de Felipe
Ponytail; 1:1 con el original; solo Isla Aventura; arranque directo; UNA versión grande cuando esté completa y verde; prioridad 60 FPS y audio
sin cortes en el iPhone real; mando con A = abajo y B = derecha; nada de fechas en los avisos; el Neo solo corre las CLI (lo pesado en el Asus).
