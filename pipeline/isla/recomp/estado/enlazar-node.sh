#!/bin/bash
# Isla Aventura (GPL-3.0). Enlaza para Node el módulo principal del build web de isla-recomp (un wasm por REL, los 115), con sus mismas
# entradas copiadas a otra carpeta (no toca el build web): para correr el juego entero en Node (partida-cpu.mjs, red-real.mjs).
# Uso: enlazar-node.sh <build web (u-web)> <salida>   → <salida>/wiiparty.js|.wasm y <salida>/rel/*.wasm (WP_REL_DIR=<salida>/rel)
# Con asus-pesado tomado por fuera. En Node no hay OpenGL: corre sin dibujo («cannot initialise the OpenGL renderer» es normal).
set -euo pipefail
W=${1:?build web}; D=${2:?salida}; AQUI=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p "$D/in" "$D/rel"
cp "$W"/games/wiiparty/CMakeFiles/wiiparty.dir/__/__/engine/src/app/{main,wasm_api}.cpp.o "$W"/games/wiiparty/libwiiparty_code.a \
   "$W"/engine/libwp_engine.a "$W"/third_party/libwp_dolphin_dsp.a "$D/in/"
cp "$W"/rel/*.wasm "$D/rel/"
source "$HOME/emsdk/emsdk_env.sh" > /dev/null 2>&1
EXPORTA=_main,_wp_iniciar,_wp_cuadro,_wp_guardar,_wp_restaurar,_wp_olvidar_antes,_wp_huella,_wp_dibujar,_wp_entrada,_wp_leer,_wp_escribir8
EXPORTA+=,_wp_exportar,_wp_exportado,_wp_importar,_wp_estado_mapa,_wp_arranque,_wp_arranque_estado,_malloc,_free
! emnm "$D/in/libwp_engine.a" 2> /dev/null | grep ' T wp_arranque_mg$' > /dev/null || EXPORTA+=,_wp_arranque_mg   # desde la v5.10
# el módulo principal en dirección fija (0017, desde la v5.5) deja libre el comienzo de la memoria para el Cpu, como el build web
BASE=(); grep -q -- '-sGLOBAL_BASE=8192' "$W/build.ninja" && BASE=(-sGLOBAL_BASE=8192)
cd "$D"
prlimit --as=8589934592 nice -n 10 em++ -O1 -fwasm-exceptions -sSUPPORT_LONGJMP=wasm -sMAIN_MODULE=1 -sMODULARIZE=1 -sEXPORT_ES6=1 \
  -sINVOKE_RUN=0 -sENVIRONMENT=node -sNODERAWFS=1 "${BASE[@]}" -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=512MB -sMAXIMUM_MEMORY=4GB -sSTACK_SIZE=16MB \
  -sMAX_WEBGL_VERSION=2 -sMIN_WEBGL_VERSION=2 -sFULL_ES3=1 -sEXPORTED_FUNCTIONS=$EXPORTA -sEXPORTED_RUNTIME_METHODS=ccall,HEAPU8 \
  --pre-js="$AQUI/pre-node.js" in/main.cpp.o in/wasm_api.cpp.o in/libwiiparty_code.a in/libwp_engine.a in/libwp_dolphin_dsp.a -o wiiparty.js
ls -la "$D/wiiparty.wasm"
