#!/usr/bin/env bash
# Puerta 2 con la pila única (isla-vm): nativo ×2 y wasm en Node sobre el mismo guion; compara huellas.
# Uso: puerta2.sh [sesion.wpin] [cuadros]   (árbol ~/isla-recomp-build/unapila ya configurado en u-nativo y u-wasm)
# Toma y suelta asus-pesado; un build a la vez, -j4, nice 10, tope de 8 GB.
set -uo pipefail
B=$HOME/isla-recomp-build; AQUI=$(cd "$(dirname "$0")" && pwd)
SES=${1:-$B/referencias/isla.wpin}; N=${2:-45000}
PANEL=(zsh "$HOME/wsr/wsr-air.sh" isla-recomp)
TOPE=(systemd-run --user --scope -q -p MemoryMax=8G -p MemorySwapMax=0 nice -n 10)
until "${PANEL[@]}" candado tomar asus-pesado 2>&1 | grep -q tuyo; do sleep 60; done
echo "candado $(date +%T)"
trap '"${PANEL[@]}" candado soltar asus-pesado >/dev/null 2>&1' EXIT
huellas() { sed -nE 's/.*determinism +retrace ([0-9]+) virtual -?[0-9]+ ns total ([0-9a-f]{16}).*/\1 \2/p' "$1"; }

W=${WASM:-u-wasm-dyn}   # un wasm por REL (el monolito no enlaza bajo el tope de 8 GB)
if [ -z "${SOLO_WASM:-}" ]; then
"${TOPE[@]}" ninja -C "$B/u-nativo" -j4 wiiparty > "$B/u-ninja-nativo.log" 2>&1 || { tail -5 "$B/u-ninja-nativo.log"; exit 1; }
for r in u1 u2; do
  WP_FRAME_STEP=1 WP_SAVE_BACKUPS=0 BIN=u-nativo bash "$AQUI/correr.sh" nativo "$r" "$SES" > /dev/null 2>&1
  huellas "$B/corridas/$r/game.log" > "$B/corridas/$r/huellas.txt"
  echo "$r: $(wc -l < "$B/corridas/$r/huellas.txt") huellas; $(grep -m1 -E 'unknown function|fatal|crash' "$B/corridas/$r/game.log" | cut -c1-120)"
done
cmp -s "$B/corridas/u1/huellas.txt" "$B/corridas/u2/huellas.txt" && echo "nativo u1 = u2" || echo "nativo u1 ≠ u2"
fi

source "$HOME/emsdk/emsdk_env.sh" > /dev/null 2>&1
"${TOPE[@]}" ninja -C "$B/$W" -j4 wiiparty > "$B/u-ninja-wasm.log" 2>&1 || { tail -5 "$B/u-ninja-wasm.log"; exit 1; }
R=$B/corridas/uw; rm -rf "$R"; mkdir -p "$R/games/wiiparty"; cd "$R"
WP_NET_LANGUAGE=es WP_DETERMINISTIC=1 WP_DETERMINISTIC_TURBO=1 WP_DETERMINISM_EVERY=120 WP_DETERMINISM_PROFILE=1 WP_HEADLESS=1 \
WP_SAVE_BACKUPS=0 WP_REL_DIR=$B/$W/rel WP_INPUT_REPLAY=$SES WP_LOG_FILE=$R/game.log WP_TIEMPOS=$R/tiempos.txt \
DISCO=$B/unapila/games/wiiparty/extracted NAND=$R/games/wiiparty \
  /usr/bin/time -v node --stack-size=50000 "${PROBAR:-$AQUI/estado/probar-wasm.mjs}" "$B/$W/wiiparty.js" "$N" 120 > salida.txt 2> time.txt
huellas game.log > huellas.txt
echo "wasm: $(wc -l < huellas.txt) huellas; $(tail -1 salida.txt)"; grep -E "Maximum resident|Elapsed" time.txt
n=$(wc -l < huellas.txt)
head -n "$n" "$B/corridas/u1/huellas.txt" | cmp -s - huellas.txt && echo "wasm = nativo en $n puntos" || {
  echo "wasm ≠ nativo"; diff <(head -n "$n" "$B/corridas/u1/huellas.txt") huellas.txt | head -4; }
