#!/usr/bin/env bash
# Arma el árbol del build web (u-web) desde wiiparty-recomp 2bf022c y los parches GPL del repo, en orden.
# Uso: [VERSION=5.3] armar-arbol.sh [carpeta del repo con pipeline/isla/recomp] [destino=~/isla-recomp-build/web]
#   VERSION=5.3 (por defecto): base v5.1 + dibujo por pase + giro + 200 Hz, sin el audio a tiempo real; huellas de la referencia v4–v5.1.
#   VERSION=5.4: la 5.3 + audio a tiempo real (0002 y 0011-dma) + su costo (0003 y 0004) + los 60 cuadros con imagen y sonido completos
#   (audio/0005 a 0007) + derivadas del TEV (gl/0005) + IPC sin esperar al retrazado (0013) + sin setjmp (0014)
#   + menos costo y dibujo en otro trabajador (0015; compilar con WP_OPT=v9) + copias de pantalla en el estado exportado (0016)
#   + AX por partes (audio/0008); referencia de huellas propia (v5.4).
#   VERSION=5.5: la 5.4 + registro de páginas del DMA (audio/0009) + módulo principal en dirección fija (0017) + calidad gráfica en vivo
#   (0018) + copias importadas con dirección válida (0019). Mismo código traducido y mismas huellas que la 5.4; se compila todo de nuevo.
#   VERSION=5.6: la 5.5 + funciones bajo el tope de Safari (0020). Mismas huellas. Necesita volver a traducir cuatro REL
#   (python3 -B recompiler/recomp_rel.py mr001 mg102 mg109 inst) y se empaqueta con PISTAS=1 (web/pistas.mjs, pistas de rama).
#   VERSION=5.7: la 5.6 + wp_retomar (0022): si el salto que cierra el cuadro sale sin atrapar en WebKit ARM64, web/pre-web.js termina
#   el mismo cuadro. Mismo código traducido y mismas huellas que la 5.6.
#   VERSION=5.8: la 5.7 + accesos a memoria con la dirección conocida al traducir (0023). Mismas huellas. Cambia el traductor: hay que volver
#   a traducir todo (recompiler/recomp.py y recomp_rel.py --all).
#   VERSION=5.9: la 5.8 + listas de dibujo ya analizadas (0024). Mismo código traducido y mismas huellas que la 5.8: los REL no cambian.
#   VERSION=5.10: la 5.9 + entrada directa a un solo minijuego (0025, wp_arranque_mg). Mismo código traducido y mismas huellas que la 5.9.
#   VERSION=5.11: la 5.10 + un sombreador a la medida por configuración del TEV (0026). Mismo código traducido, mismas huellas y misma imagen.
#   VERSION=5.12: la 5.11 + reverberación nativa y pares de flotantes de una vez (0027) + DSP por tramos (0028). Mismas huellas y mismo PCM.
#   Cambia el traductor (una línea en dol_016.cpp), cpu.h y el traductor del DSP: volver a traducir el DOL (recompiler/recomp.py) y el DSP
#   (python3 -B recompiler/dsp/recomp_dsp.py) y compilar todo, también los REL.
#   VERSION=5.13: la 5.12 + lecturas completas del disco y registros de IPC (0029) + huella de la red por páginas (0030). Mismas huellas en el registro;
#   el número de wp_huella cambia. Mismo código traducido: los REL no cambian.
#   VERSION=5.14: la 5.13 + el estado de un punto por partes (0031, wp_exportar_punto y wp_exportar_memoria). Mismas huellas y mismo estado exportado.
#   VERSION=5.15: la 5.14 + descompresor del SDK nativo (0032) + los lotes sin índices no calculan luz ni texturas (0033). Mismas huellas y misma imagen. Cambia una función del DOL: volver a traducirlo (recompiler/recomp.py); los REL no.
#   VERSION=5.16: la 5.15 + cada REL exporta solo su descriptor y se enlaza sin copias (0034) + el búfer de sonido se entrega entero (0035). Mismo código traducido y mismas huellas; cambian el
#   motor y el enlace de los REL (sus .o sirven): se instalan juntos.
#   VERSION=5.17: la 5.16 + texturas CMPR por bloque (0036) + entrar a una escena sin esperar a la GPU (0037). Mismo código traducido, mismas huellas y misma imagen: los REL no cambian.
# Después: traducir.sh <destino> (o enlazar build/wiiparty/generated de un árbol ya traducido con el parche 1) y compilar-web.sh.
# La 5.4 cambia el traductor (audio/0004): necesita su propio build/wiiparty/{generated,symbols} (copia, no enlace) y volver a correr
# recompiler/recomp.py y recomp_rel.py --all en el árbol: por el 0015 cambia la firma de todas las funciones, también en los REL.
# Por el audio/0008, además, python3 -B recompiler/dsp/recomp_dsp.py (solo cambia generated/dsp/ax.cpp).
set -euo pipefail
REPO=${1:-$(cd "$(dirname "$0")/../../../.." && pwd)}; P=$REPO/pipeline/isla/recomp
DEST=${2:-$HOME/isla-recomp-build/web}; VERSION=${VERSION:-5.3}
case $VERSION in 5.3|5.4|5.5|5.6|5.7|5.8|5.9|5.10|5.11|5.12|5.13|5.14|5.15|5.16|5.17) ;; *) echo "VERSION=$VERSION: solo 5.3 a 5.17"; exit 2;; esac
PARCHES=(
  parches/0001-emscripten-headless.patch parches/0002-tiempos-por-cuadro.patch parches/0003-null-render-load-tlut.patch
  parches/0004-sin-discord-wasm.patch parches/0005-solo-algunos-rel.patch parches/0006-un-binario-por-rel.patch
  fibras/1-emisor-sondeos.patch estado/2-runtime-una-pila-y-estado.patch estado/3-sondeo-intervalo.patch
  parches/0007-web-entrada-y-arreglos.patch                                                      # isla-recomp (arreglos)
  estado/11-acumulado-4a11.patch                                                                 # isla-vm (4 a 11: … NAND canónica, arranque directo con 4 argumentos)
  gl/0003-webgl2-render.patch                                                                    # isla-gx
  audio/0001-audio-anillo-wasm.patch                                                              # isla-sonido
  rend/1-memoria-fija.patch                                                                      # isla-rend
  rend/2-descargar-rel.patch                                                                     # isla-rend (descargar REL; WP_REL_RETENER)
  parches/0008-nand-semilla.patch                                                                # isla-recomp
  parches/0009-bt-cola-reportes.patch                                                             # isla-recomp (3–4 mandos en pila única)
  parches/0010-acel-200hz.patch                                                                  # isla-recomp (acelerómetro a 200 Hz)
)
AUDIO=(
  audio/0002-dma-determinista.patch                                                              # isla-iphone (audio a tiempo real)
  parches/0011-dma-espera-acotada.patch                                                          # isla-recomp (sin cuelgue con 0002)
)
COMUNES=(
  gl/0004-dibujo-por-pase.patch                                                                  # isla-opus56 (WebGL2 por pase)
  parches/0011-ir-giro.patch                                                                     # isla-verif56 (puntero IR que gira)
)
# 0012 (isla-verif56, reportes a 200 Hz en reposo) toca las mismas líneas que audio/0002: una versión para cada árbol
if [ "$VERSION" = 5.3 ]; then
  PARCHES+=("${COMUNES[@]}" parches/0012-acel-200hz-salto-sin-audio.patch)
else
  PARCHES+=("${AUDIO[@]}" "${COMUNES[@]}" parches/0012-acel-200hz-salto.patch
    audio/0003-reloj-web.patch                                                                   # isla-audio-astra (sin reloj real en wasm)
    audio/0004-espera-cola.patch                                                                 # isla-audio-astra (espera ociosa; traductor)
    audio/0005-reloj-en-manejador.patch                                                          # isla-recomp (sin salto dentro de un manejador)
    audio/0006-espera-irq.patch                                                                  # isla-audio-astra (primero el fin de DMA pendiente)
    gl/0005-tev-derivadas.patch                                                                  # isla-opus56 (derivadas del TEV)
    audio/0007-espera-cero-por-cuadro.patch                                                      # isla-recomp (nada del reloj fuera del estado)
    parches/0013-ipc-antes-de-saltar.patch                                                       # isla-recomp (4 mandos: IPC sin esperar al retrazado)
    parches/0014-sin-setjmp-una-pila.patch                                                       # isla-iphone (menos costo por cambio de hilo)
    parches/0015-ppc-y-dibujo-remoto.patch                                                       # isla-iphone (páginas, guardados y segundo trabajador)
    parches/0016-copias-de-una-vez.patch                                                         # isla-red (copias de pantalla en el estado exportado)
    audio/0008-ax-por-partes.patch)                                                              # isla-audio-astra (AX en funciones; traductor del DSP)
  [ "$VERSION" = 5.4 ] || PARCHES+=(
    audio/0009-dma-lineal.patch                                                                  # isla-audio-astra (registro de páginas del DMA)
    parches/0017-modulo-fijo-y-cola.patch                                                        # isla-iphone (Cpu en dirección fija; recompila todo)
    parches/0018-calidad-grafica.patch                                                           # isla-graf55 (wp_graficos)
    parches/0019-copias-direccion-valida.patch)                                                  # isla-red (importar solo direcciones del juego)
  (( ${VERSION#5.} < 6 )) || PARCHES+=(
    parches/0020-funciones-bajo-el-tope-de-safari.patch)                                         # isla-iphone (traductor de los REL)
  (( ${VERSION#5.} < 7 )) || PARCHES+=(
    parches/0022-salto-sin-atrapar.patch)                                                        # isla-recomp (wp_retomar)
  (( ${VERSION#5.} < 8 )) || PARCHES+=(
    parches/0023-accesos-directos.patch)                                                         # isla-iphone (traductor: todo de nuevo)
  (( ${VERSION#5.} < 9 )) || PARCHES+=(
    parches/0024-listas-ya-analizadas.patch)                                                     # isla-iphone (solo el motor)
  (( ${VERSION#5.} < 10 )) || PARCHES+=(
    parches/0025-arranque-de-un-minijuego.patch)                                                 # isla-red (solo el motor)
  (( ${VERSION#5.} < 11 )) || PARCHES+=(
    parches/0026-sombreador-a-la-medida.patch)                                                   # isla-iphone (solo el motor)
  (( ${VERSION#5.} < 12 )) || PARCHES+=(
    parches/0027-reverberacion-nativa-y-pares.patch                                              # isla-iphone (traductor del DOL y cpu.h: todo de nuevo)
    parches/0028-dsp-por-tramos.patch)                                                           # isla-iphone (traductor del DSP)
  (( ${VERSION#5.} < 13 )) || PARCHES+=(
    parches/0029-lecturas-completas-y-registros-de-ipc.patch                                     # isla-iphone (motor)
    parches/0030-huella-por-paginas.patch)                                                       # isla-iphone (motor)
(( ${VERSION#5.} < 14 )) || PARCHES+=(
    parches/0031-exportar-por-partes.patch)                                                      # isla-iphone (motor)
(( ${VERSION#5.} < 15 )) || PARCHES+=(
    parches/0032-descompresor-nativo.patch                                                       # isla-iphone (motor y traductor del DOL)
    parches/0033-lotes-sin-luz-ni-texturas.patch)                                                # isla-x86-astra (motor)
(( ${VERSION#5.} < 16 )) || PARCHES+=(
    parches/0034-rel-con-un-solo-simbolo.patch                                                   # isla-iphone (motor y enlace de los REL)
    parches/0035-bufer-de-audio-entero.patch)                                                    # isla-red (motor)
(( ${VERSION#5.} < 17 )) || PARCHES+=(
    parches/0036-cmpr-por-bloque.patch                                                           # isla-red (motor)
    parches/0037-sin-esperar-a-la-gpu-al-entrar.patch)                                           # isla-iphone (motor)
fi
[ -e "$DEST" ] && { echo "ya existe $DEST"; exit 2; }
git clone -q "${RECOMP_ORIGEN:-$HOME/wiiparty-recomp}" "$DEST"
cd "$DEST"; git checkout -q 2bf022c
ln -s "$HOME/WiiPartyRE/disc" games/wiiparty/extracted
for p in "${PARCHES[@]}"; do
  git apply "$P/$p" || { echo "no aplica: $p"; exit 1; }
  git add -A engine recompiler games tests; git -c user.name=isla -c user.email=isla@local commit -qm "$p"
  echo "ok $p"
done
