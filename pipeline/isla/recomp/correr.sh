#!/usr/bin/env bash
# Corre el build nativo o wasm (Node) en modo determinista headless sobre una sesión .wpin.
# Uso: correr.sh nativo|wasm <nombre> [sesion.wpin] [cada]   → ~/isla-recomp-build/corridas/<nombre>/{game.log,tiempos.txt}
# Variables extra (WP_LOG_DISC=1, WP_NET_LANGUAGE=es…) pasan tal cual.
set -euo pipefail
QUE=${1:?nativo|wasm}; NOM=${2:?nombre}
B=$HOME/isla-recomp-build
SES=${3:-$B/src/games/wiiparty/determinism/session1.wpin}; CADA=${4:-120}
R=$B/corridas/$NOM; rm -rf "$R"; mkdir -p "$R/games/wiiparty"; cd "$R"
export WP_NET_LANGUAGE=${WP_NET_LANGUAGE:-es}  # el sitio va en español, como la consola
export WP_DETERMINISTIC=1 WP_DETERMINISTIC_TURBO=1 WP_DETERMINISM_EVERY=$CADA WP_DETERMINISM_PROFILE=1 WP_HEADLESS=1 WP_SCALE=1
export WP_INPUT_REPLAY=$SES WP_LOG_FILE=$R/game.log WP_TIEMPOS=$R/tiempos.txt
ARGS=("$B/src/games/wiiparty/extracted" 0 "$R/games/wiiparty/nand")
T0=$(date +%s.%N)
if [ "$QUE" = nativo ]; then
  /usr/bin/time -v "$B/${BIN:-nativo}/wiiparty" "${ARGS[@]}" > salida.txt 2> time.txt || true
else
  ulimit -s unlimited 2>/dev/null || true
  /usr/bin/time -v node --stack-size=500000 "$B/${WASM:-wasm}/wiiparty.js" "${ARGS[@]}" > salida.txt 2> time.txt || true
fi
echo "segundos $(echo "$(date +%s.%N) - $T0" | bc)" >> salida.txt
grep -E "Maximum resident|Elapsed" time.txt
grep -c "determinism.*retrace" game.log || true
# huellas: «retrace huella» por punto (regex, no por columnas: el ancho de la hora del log cambia)
sed -nE 's/.*determinism +retrace ([0-9]+) virtual -?[0-9]+ ns total ([0-9a-f]{16}).*/\1 \2/p' game.log > huellas.txt
echo "huellas $(wc -l < huellas.txt) en $R/huellas.txt"
