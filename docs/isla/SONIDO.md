# Isla Aventura · SONIDO (isla-sonido)

Sin datos del disco: solo nombres, ids y conteos. Herramientas: `pipeline/isla/audio/` (+ motor `pipeline/audio/`, port de
`nw4r::snd` de WSR). Bitácora: `isla-sonido-BITACORA.md`.

## 1. Qué hay en el disco [Observado, `pipeline/isla/audio/inventario.mjs`, 22-12]

`sound/wp_sound.brsar` (62 MB, RSAR v1.4, 1979 sonidos, 143 bancos, 871 archivos, 151 grupos) y `sound/McVoice.brsar` (715 KB,
RSAR v1.4, 81 sonidos wave: voz del presentador `WSD_VOICE_*`, 1 archivo, 2 grupos) + `sound/stream/*.brstm` (581 archivos; 575
son streams de `wp_sound`, **BRSTM externo** por `files[fileId].extPath`).

**Id de sonido = índice en la tabla de sonidos de la BRSAR** (el que recibe `StartSound`). Comprobado con código del juego en el
proyecto anterior: mg421 `FUN_8001a070(1, 0x779, 0)` = `STRM_WP_50_2` (id 1913) y `0x61c…0x61e` = `SEQ_SEMG421_01…03`; aquí la
tabla generada da 1913 = `STRM_WP_50_2` y 1564–1566 = `SEQ_SEMG421_01…03`. (`0x8001a070` = `Bgm_Play` y `0x80018e30` = `Se_Play` en
`nombres.tsv` de isla-re: envoltorios del juego sobre su propio gestor de sonido, objeto global `DAT_802f5d70`, con llamada virtual.)

| tipo | n | qué es | cómo se reproduce |
|---|---|---|---|
| `strm` | 575 | música `STRM_WP_*` (157, 92 min), voces `STRM_V_*` (274: Bingo 151, cartas 75+, telop, Wii) y 144 localizadas (`en/fr/du/ge/it/sp` × US/EU) | BRSTM (DSP-ADPCM) → m4a; loop por la cabecera HEAD |
| `seq` | 1061 | efectos y jingles secuenciados: `SEQ_SEMG<mg>_NN` (645; 81 minijuegos), `SEQ_SEBD<modo>_NN` (338; tablero y modos), `SEQ_SEKA*` (27), `SEQ_SECH*` (16), `SEQ_SEFT*` (11), `SEQ_SESY*` (11), `SEQ_BGM*` (1), `SEQ_SETEST*` (12, pruebas) | RSEQ (MML de nw4r) + RBNK (143 bancos, ondas en RWAR/grupo) → render offline a m4a |
| `wave` | 343 | `WSD_*` (RWSD): efectos con onda directa y voces cortas del presentador localizadas (`sp_US_WSD_V_*`) | RWSD → m4a |

Jugadores (`players`, límite de voces simultáneas): `PLAYER_SE_SYS` 16, `PLAYER_SE_GAME` 32, `PLAYER_SE_AMB` 4, `PLAYER_VOICE` 2,
`PLAYER_SE_SEQ_SESY002` 1, `PLAYER_BGM` 4. Reparto de sonidos: SE_GAME 1017, VOICE 754, BGM 160, AMB 34, SYS 13.
Los 1979 nombres son únicos. `userParam` es 0 en todos; 22 sonidos traen `Sound3DParam` con banderas ≠ 0.

Grupos (se cargan por escena con `LoadGroup`; ids de archivo únicos, así que la VM no necesita modelarlos): `GROUP_SYSTEM`,
`GROUP_SEBD<modo>` (000 001 011 031 041 052 062 083 602 603 701…751), `GROUP_SEMG<mg>` (uno por minijuego, 81 con sonido),
`GROUP_V_*` (voces del presentador por idioma), `GROUP_BGM_WP11/21_SPEAKER` (versión del altavoz del mando).

## 2. Conversión [Hecho, `build-audio.mjs`]

`node pipeline/isla/audio/build-audio.mjs [bgm|voice|sfx|tabla|merge|all] [regex]` →
`~/wsr-assets-isla/sonido/{bgm,voice,sfx}/<NOMBRE>.m4a` + `index.json` por carpeta (+ `SHA256SUMS`). **No va a git ni al Neo**;
isla-opus lo instala en el Pro bajo `assets/isla/sonido/`. Necesita ffmpeg (en el Asus: `~/wsr-herr/ffmpeg/ffmpeg`, estático 7.0.2).

- Música: estéreo 128 kb/s, 32 kHz, el volumen del BRSAR **no** va aplicado (`volume` en el índice, ya normalizado a 0–1);
  loop `loopStart/loopEnd` en segundos y en muestras (`loopStartSample`). Pares `_INTO` (sin loop) + `_MAIN` (con loop) y `_END`:
  [Inferido, a confirmar con la lista de `StartSound` de la VM] el juego pide cada parte por su id.
- Voces en stream: mono 64 kb/s. Solo `sp_US_*` (español de América) y las neutras; las demás lenguas figuran en la tabla con
  carpeta `null`.
- Efectos (seq y wave): render con el motor de nw4r (envolvente, LFO, portamento, SRC del DSP, paneo SQRT), el volumen del BRSAR
  **sí** va aplicado. Loop exacto a nivel de muestra cuando la secuencia se repite; ambientes infinitos sin período: loop de 8 s con
  fundido cruzado. Sonidos con `random` en la secuencia: 3 variantes `.vN.m4a`. `usesVariables`: la secuencia lee variables locales
  que fija el código del juego (`SetVariable`): el m4a es la versión con la variable en 0.
- Se omiten `SEQ_SETEST*` y `*_SPEAKER` (altavoz del Wii Remote, el sitio no lo usa).
- Tabla: `sonidos-datos.js` (fuera de git) → `SONIDOS[id] = [nombre, tipo, carpeta, archivo, volumen 0–127, prioridad, jugador,
  userParam, param3d]` y `SONIDOS_MCVOICE` (su propio espacio de ids: el juego tiene dos `SoundArchivePlayer`; en `snd.llamada` va como
  `archivo: 'mcvoice'`), `JUGADORES` (los 6 de `wp_sound` y, en el índice 6, `PLAYER_MCVOICE`).
- Paralelo: `SHARD=k/n` reparte por id; después `merge` junta los `index.k.json`.

### Aproximaciones conocidas (heredadas del motor, ver `pipeline/NOTES-wsr-audio.md`)
1. Efectos AUX (reverb/eco que el juego configura por código) ignorados: mezcla seca.
2. Cada secuencia se renderiza sola: la competencia de voces entre sonidos la emula el runtime con `playableSoundCount` y la
   prioridad del jugador (`reproductor.js`, regla de nw4r [Inferido]).
3. Variables locales de secuencia fijadas por el código del juego: solo la versión en 0 (se marcan `usesVariables`).
4. LPF por voz, surround y altavoz del mando no se implementan. Paneo del runtime con `StereoPannerNode` (≤ 0,5 dB de la curva SQRT).
Cada diferencia contra Dolphin que aparezca se agrega aquí con su evidencia (§ 4).

### Resultado [Medido, 22-12 13:56, ~90 s por fragmento con 3 fragmentos y nice 19]
`~/wsr-assets-isla/sonido/` = 153 MB, 2013 archivos con `SHA256SUMS` (`sha256sum -c SHA256SUMS`): `bgm/` 157 músicas, `voice/` 290
voces, `sfx/` 1215 sonidos (1049 seq, 166 wave; 81 de ellos de McVoice) y 348 variantes. 0 errores. De los efectos, 12 loops exactos y 178 sostenidos
(`loop.crossfade`): secuencias cuya nota es `len0` (suena hasta que el juego la para: una onda en bucle) o que no repiten su estado;
quedan como loop de 8 s con fundido cruzado de 300 ms [Aprox.: el original sostiene la onda con su propio bucle hasta el `Stop`].

### Arreglo del motor: prefijo de tiempo MML `0xA3/0xA4/0xA5` [Observado en 15 secuencias, 22-12]
`SEQ_SEKA004/017`, `SECH009`, `SEBD000_42`, `SEBD711/712/713_01`, `SEMG100_01/300_01/400_02/413_04/424_01/424_02/434_08/501_02` traen
`a3 c1 3c 01 90` = «volumen 60 en 400 ticks» (valor, luego `u16` de ticks; `a4` = azar, `a5` = variable). `pipeline/audio/seqplayer.js` no lo
conocía: leía el tiempo como una nota basura (y `SEKA017` ni renderizaba, «bucle sin espera»). Ahora el volumen, el volumen2, el paneo
y el pitch bend se deslizan linealmente por ticks hasta el valor nuevo (ParamFader de nw4r [Inferido: lineal por tick]); sin prefijo,
el motor se comporta igual que antes (ningún otro sonido usa 0xA3–0xA5), así que no cambia lo ya convertido de los otros deportes.

## 3. Estado: la ruta B (BRSAR → m4a + gancho `nw4r::snd` en una VM propia) se detuvo [22-12 14:20]
Por la decisión de la ruta C (PLAN § 0) el audio AX viene recompilado en el runtime de `wiiparty-recomp` y sale del `Mixer` del
engine; el inventario y el conversor quedan solo como referencia. Por la regla del repo GPL, la tabla de ids/nombres, los m4a y el
gancho que dependía de ellos viven fuera de git (`~/wsr-assets-isla/sonido/`, con `sonidos-datos.js` y `SHA256SUMS`). Lo medido
sigue valiendo para comparar: el motor `pipeline/audio` ignoraba el prefijo de tiempo MML `0xA3–0xA5` (15 secuencias; arreglo guardado
fuera de git), y 178 efectos sostenidos quedan como bucle de 8 s con fundido cruzado.

## 4. Audio de la ruta C [Pendiente]
`Mixer` del engine → AudioWorklet (ver bitácora).

### Salida de audio de la ruta C [Hecho 22-12 14:50, falta el wasm de isla-recomp]
El DSP recompilado entrega S16 estéreo a 32/48 kHz por `audio::push`. En wasm no hay hilo de salida, así que
`pipeline/isla/recomp/audio/0001-audio-anillo-wasm.patch` (GPL-3.0, sobre la rama `isla-wasm`) deja esas muestras en un anillo (≤ 1 s)
con `wp_audio_leer / wp_audio_tasa / wp_audio_descartar` (este último para silenciar los cuadros que el rollback vuelve a simular).
`web/app/isla/audio/`: `salida.js` (`crearSalida` + `bombaWasm`: una vez por cuadro vacía el anillo hacia el worklet) y
`mezclador.js` (el `Mixer` del engine portado: núcleo de 16 tomas × 512 fases, latencia 60 ms, tope 200 ms, corrección ±0,5 %, fundido de
4 ms; se registra como `AudioWorkletProcessor` `isla-salida`). Volumen y silencio: se conecta a `contexto.destination` y
`shell/masterVolume.js` ya lo cubre. Sin altavoz del Wii Remote (`push_speaker`).
- Prueba = nativo: `node pipeline/isla/recomp/audio/comparar.mjs [fuente] [dispositivo] [deriva]` corre la referencia C++ (`mezclador_ref.cpp`,
  copia del `Mixer::fill`) y el JS sobre la misma señal: **diferencia máxima 0** (bit a bit) en 32→48, 48→48 y 32→44,1 kHz, también con exceso
  (recortes) y falta de datos (fundidos).
- `scripts/e2e-isla-salida.mjs [chromium|webkit]` (en silencio: la salida se graba con un worklet y no llega a los parlantes): seno de 440 Hz a
  32 kHz → 440 Hz, pico 0,366 (= 12000/32768), 0 muestras mudas y 0 faltantes, en Chromium y en WebKit (44,1 kHz).
- Procedimiento para la prueba con el wasm real (cuando isla-recomp enlace con el parche): correr la misma sesión `.wpin` en el nativo con
  `WP_DUMP_AUDIO=a.wav` y en el wasm (Node) volcando el anillo (`wp_audio_leer` por cuadro) a `b.wav`;
  `node pipeline/isla/recomp/audio/comparar-wav.mjs a.wav b.wav --resumen` dice si son iguales muestra a muestra. El upstream ya midió el
  DSP recompilado contra el `DumpAudio` de Dolphin (16–24 s de música del título idénticos), así que nativo = wasm cierra la cadena.
- Pendiente: probar con el wasm real (muestras del anillo = `WP_DUMP_AUDIO` del nativo en la misma partida) y medir en el iPhone.
