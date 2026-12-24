# Isla Aventura · Revisión 1:1 contra Dolphin (24-12)

Revisora: **isla-rev55** (Sonnet 5.5). Orquestadora: isla-opus. No toco código: cada diferencia va con evidencia al dueño.
Formato de línea: `[Igual|Distinto|Falta] qué · evidencia · dueño sugerido · prioridad (P1 alta … P3 baja)`.
Última actualización: 24-12 17:30 (arranque; aún sin tomas nuevas).

## 0. Estado de partida (lo que ya hay, para no repetirlo)
- El sitio ejecuta el **juego real recompilado** (ruta C, `wiiparty-recomp` en WebAssembly): lo que se compara es *wasm = nativo = Dolphin*, no una reimplementación. Por eso las reglas, los puntajes y las físicas salen del propio código del juego; lo que puede diferir es **entrada** (gestos del sitio → mando), **imagen** (renderizador WebGL2 propio) y **audio** (DSP recompilado + mezclador del sitio).
- [Igual] Huellas de estado nativo = wasm en ~50 minijuegos de la tabla (isla-verif-a/b, 23-12) · VERIFICACION.md · cerrado.
- [Igual] Mezclador del sitio = referencia C++ del `Mixer` bit a bit (32→48, 48→48, 32→44,1 kHz) · SONIDO.md §4 · cerrado.
- [Igual] DSP recompilado = `DumpAudio` de Dolphin en 16–24 s de música del título (medido por el upstream) · SONIDO.md §4 · solo el título.
- [Falta] La columna **Sonido** de VERIFICACION.md está en «—» en las ~80 filas: ningún minijuego ni escena del tablero tiene audio comparado contra Dolphin · P1 · isla-audio / isla-recomp.
- [Falta] **Imagen = Dolphin** solo comparada en menú (2,26/255), tablero ronda 1 (7,27/255), mg406 (2,20/255) y mg421; el resto «—» · P2 · isla-gx.
- [Distinto, ya conocido] mg410 (Mii rompecabezas): en nativo y en wasm no llega a resultados en 42 670 cuadros con 1 humano + 3 CPU · VERIFICACION.md · isla-verif55 · P2.
- [Distinto, ya conocido] En línea: «Desconexión y relevo por CPU» marcado **Falla** (sacudida persistente tras el corte en Node) · VERIFICACION.md · isla-red · P2.

## 1. Banco: recetas para llegar a la misma escena en Dolphin y en el sitio

### 1.1 Dolphin (Asus, perfil `C:\Users\freta\wsr-isla-dolphin\user`, banco de isla-dolphin)
Estados listos en `~/wsr-verdad/isla/estados/` (ver BANCO-VERDAD.md §4): `titulo`, `menu-principal-1`, `isla-num-jugadores`, `isla-4mii-jugar`, `isla-intro-tablero`, `tablero-ronda1[-4cpu|-1h3cpu]`, `tablero-r2-sorteo-mg418`, `mg400/401/406/408/421/428-{reglas,inicio}`, `partida-t*` (ronda 9), `ruleta-final`, `fin-ganador`, `fin-mensajes`.
Todos parten **detenidos en el punto guardado** y la emulación es determinista por ciclos (≈ ±4 cuadros de desvío del generador en la carga de minijuegos).

| Qué comparo | Receta Dolphin | Receta sitio | Notas |
|---|---|---|---|
| **Audio** | `STATE=<.sav> SIN_GDB=1 zsh run.sh` + `-C Dolphin.DSP.DumpAudio=True -C Dolphin.DSP.DumpAudioSilent=True` (el binario 2609b trae ambas claves). El WAV sale en `…\user\Dump\Audio\dspdump.wav` (32 kHz estéreo). **[Por comprobar]** que el volcado funcione con `No Audio Output` | nativo `WP_DUMP_AUDIO=a.wav` con el mismo `.wpin`; wasm: `wp_audio_leer` por cuadro → `b.wav`; `node pipeline/isla/recomp/audio/comparar-wav.mjs a.wav b.wav --resumen`. Navegador: `scripts/e2e-isla-salida.mjs` (worklet de captura, sin parlantes) | Alinear por la primera muestra no nula (silencio de arranque distinto) y comparar: nivel RMS por ventana de 100 ms, tiempos de inicio de música/jingles, cortes y bucles. 22 de los 1979 sonidos usan 3D |
| **Imagen** | `VOLCADO=C:\…\ ` (PNG por cuadro, XFB crudo 640×480) o FIFO (`grabar-escena.sh`) | banco WebGL2 (GX.md) o captura Playwright Chrome GPU / WebKit iPhone con `?fps=1` | Mismo cuadro = mismo `SceneStack_Update` (0x80028d90), no el nº de cuadro |
| **Reglas / puntajes** | `traza` de la sonda (`isla.py`), `turno.py`, `partida.py` | huellas `*.mjs` de `pipeline/isla/verif` | Casi todo ya está cerrado por huellas |
| **Controles** | mandos DSU virtuales (`wiimando.py`, `press/ir/acc/gyro`) | `scripts/verif-isla-controles.mjs`, `e2e-isla-mandos.mjs`; tabla CONTROLES-MINIJUEGOS.md | Revisar el **gesto del sitio → pose del mando**, no la regla |

**Qué versión del sitio comparo (isla-opus 17:26):** la v5.4 con sonido completo está en el sitio **solo con `?motor=54` en Local** (v0.9.33; motor en `assets/isla/recomp54`; paquete local `~/wsr-assets-isla-v54/recomp-isla`). Sin el parámetro y en línea sigue la v5.3 (~20 % del audio, cámara lenta en varios minijuegos): **no comparo audio contra la v5.3**. Referencia de audio del nativo: `~/isla-recomp-build/referencias/audio-v54n-nativo.wav` (747,5 s, 32 kHz estéreo, primera señal a 2,29 s; verificada por isla-audio-astra).
**Comparador:** `pipeline/isla/verif/audio-cmp.py A.wav B.wav [--seg 60]` (A = Dolphin, B = sitio/nativo): desfase por envolvente, RMS, diferencia de nivel por ventana de 100 ms (media/p05/p95), correlación de envolventes, ventanas donde solo uno suena (cortes) y diferencia por 6 bandas. Probado contra sí mismo (0 dB, correlación 1,0).
**Cupo:** hasta 17:50 el Asus está en ventana de medida (nada pesado); después `asus-pesado` (asus-isla queda para el camino crítico de la v5.5).

### 1.2 Escenas de la muestra representativa (orden de revisión)
1. **Sonido del menú y del tablero** (música del menú, tablero ronda 1, tirada de dados, jingle de «Ronda 1»).
2. **Cuatro minijuegos que ya tienen estado + FIFO + PNG**: mg421 (botones, vertical), mg408 (apuntar), mg428 (de lado, 2 manos), mg406 (esquí).
3. **Sonido, menús de Isla, resultados** (`fin-ganador`/`fin-mensajes`, ruleta final).
4. En línea (después, cuando haya v5.4 publicada con sonido).

## 2. Hallazgos por sección
*(vacío: se llena con las tomas)*

### 2.1 Sonido y música
- [Falta] Primera toma audio Dolphin vs sitio en menú (cuadros 285–1800) y mg421 (28700–29950) · P1 · isla-rev55. Bloqueo 24-12 17:30–18:05: Asus con carga 25–35 y cupos `asus-pesado`/`asus-isla` ocupados; el script `/tmp/rev55-toma3.sh` las hace solo cuando la carga baje de 16.
- [Hecho, banco] **Audio de Dolphin funciona** (24-12 20:00, gracias a basquet-rev55): los WAV de `DumpAudio` quedaban en 0 bytes porque el perfil de Isla deja `[General] GDBPort = 2230` en `Dolphin.ini` y con el stub activo Dolphin **espera a un depurador y no emula** (aunque `run.sh` reciba `SIN_GDB=1`: `config.py` lo escribe igual; `SIN_GDB=1` solo omite el `-C GDBPort`). `pipeline/isla/dolphin/audio-dolphin.sh` ahora borra esa línea del ini antes de lanzar; `toma-audio.sh <estado.sav> <segundos> <salida.wav>` detiene por menú (`detener.ps1`) y copia el WAV (en `…\wsr-isla-dolphin\audio\Audio\<disco>_<fecha>_dspdump.wav`). Aviso para isla-dolphin/isla-opus: cualquier corrida del banco con `SIN_GDB=1` quedaba sin emular (CPU ~6 %).
- [Observado] Dolphin `mg421-inicio.sav`, 28,2 s (`~/wsr-verdad/isla/rev55/dolphin-mg421.wav`, 32 kHz estéreo): pico 0,896, 0 muestras al tope; música/escena 21 s a −18,7…−24,5 dBFS (media ≈ −20,4), luego el audio cae a silencio (−70…−120 dBFS: fin de la ronda o parada de la emulación al detener). Referencia del nativo v5.4 en la misma escena: media ≈ −19,0 dBFS en el tramo parecido (corr. de envolventes 0,52, no es la misma partida) → niveles del mismo orden. **Sin WAV del sitio todavía**: no hay veredicto Igual/Distinto · P1 · isla-rev55 + isla-audio-astra.
- [Observado, Dolphin 24-12 20:08] Menú principal (`menu-principal-1.sav`, 25,8 s, `dolphin-menu.wav`): pico 0,675, 0 al tope, música estable a −19…−22 dBFS (media ≈ −20,2), luego silencio al detener. Tablero ronda 1 (`tablero-ronda1.sav`, 15,2 s, `dolphin-tablero1.wav`): pico 0,925, 0 al tope, −15…−19 dBFS (media ≈ −17,6; más fuerte que el menú) y silencio desde 14 s. Son las referencias de Dolphin para comparar con el sitio v5.4 (pendiente WAV del sitio de isla-audio-astra) · P1.
- [Observado, solo nativo v5.4, sin Dolphin] Referencia `audio-v54n-nativo.wav` (747,6 s, 32 kHz): pico 0,91 (0 muestras al tope), sin recortes, continua −0,002 en ambos canales, silencio solo los primeros 2,2 s, correlación L/R 0,78, RMS entre −19 y −25 dBFS. A partir de ~450 s el RMS queda clavado en −24,8 dBFS con el mismo máximo (−15,1) durante >5 min: pasaje repetitivo (bucle estable); hay que confirmar con Dolphin que esa parte también es un bucle. 154 saltos >0,5 entre muestras consecutivas (11 >0,8): candidatos a «clics»; comparar contra Dolphin antes de llamarlos defecto · P2 · isla-audio-astra.

### 2.2 Imagen (escena, HUD, menús)
### 2.3 Reglas y sensaciones
### 2.4 Controles
### 2.5 En línea

## 3. Pendiente / bloqueos
- La v5.4 con sonido completo aún no está publicada (isla-audio-astra, isla-recomp trabajan en v5.5/audio/0009). Hasta entonces solo preparo el banco y reviso lo ya publicado.
- Asus con carga 12–25 y `asus-pesado` ocupado por isla-verif55 (hasta ~17:30); pido cupo `asus-isla` solo cuando la carga baje de 16.
- Panel lento (~95 s por orden): agrupo órdenes.
