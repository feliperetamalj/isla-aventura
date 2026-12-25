#!/usr/bin/env bash
# Compila wiiparty-recomp (con nuestros parches) en nativo headless y en WebAssembly sin video ni audio.
# Uso: compilar.sh nativo|wasm [jobs]   (antes: traducir.sh). Toma el candado asus-pesado por fuera.
# Salida: ~/isla-recomp-build/{nativo,wasm}/wiiparty[.js/.wasm]. Nada de esto va a git (deriva del juego).
set -euo pipefail
QUE=${1:?nativo|wasm}; J=${2:-4}; (( J > 4 )) && J=4
# Reglas del Asus: un build a la vez, -j4 como máximo, nice 10 y tope de 8 GB de RAM.
TOPE=(systemd-run --user --scope -q -p MemoryMax=8G -p MemorySwapMax=0 nice -n 10)
B=$HOME/isla-recomp-build; SRC=$B/src; AQUI=$(cd "$(dirname "$0")" && pwd)
[ -d "$SRC/.git" ] || git clone -q "$HOME/wiiparty-recomp" "$SRC"
cd "$SRC"
for p in "$AQUI"/parches/*.patch; do git apply --check "$p" 2>/dev/null && git apply "$p"; done
case $QUE in
nativo)
  cmake -S . -B "$B/nativo" -G Ninja -DCMAKE_BUILD_TYPE=Release -DWP_FETCH_SDL3=OFF >/dev/null
  "${TOPE[@]}" ninja -C "$B/nativo" -j"$J" wiiparty ;;
wasm)
  source "$HOME/emsdk/emsdk_env.sh" >/dev/null 2>&1
  LDF="-sASYNCIFY=1 -sNODERAWFS=1 -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=512MB -sMAXIMUM_MEMORY=4GB -sSTACK_SIZE=16MB -sENVIRONMENT=node -sEXIT_RUNTIME=1"
  emcmake cmake -S . -B "$B/wasm" -G Ninja -DCMAKE_BUILD_TYPE=Release -DWP_FETCH_SDL3=OFF "-DCMAKE_EXE_LINKER_FLAGS=$LDF" >/dev/null
  "${TOPE[@]}" ninja -C "$B/wasm" -j"$J" wiiparty ;;
esac
