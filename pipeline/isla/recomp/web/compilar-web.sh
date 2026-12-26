#!/usr/bin/env bash
# Build web de Isla (u-web): pila única (isla-vm 1–5) + WebGL2 (isla-gx gl/0003) + anillo de audio (isla-sonido audio/0001)
# + un wasm por REL (0006), -O2, en un trabajador con OffscreenCanvas. Sale en ~/isla-recomp-build/u-web/{wiiparty.js,.wasm,rel/}.
# Uso: compilar-web.sh [REL separados por ;]   (por defecto los del guion de Isla; vacío = los 115). Árbol: ~/isla-recomp-build/web.
# Con asus-pesado tomado por fuera; un build a la vez, -j4, nice 10, tope de 8 GB.
set -euo pipefail
B=$HOME/isla-recomp-build; S=${WP_ARBOL:-$B/web}; U=${WP_SALIDA:-$B/u-web};   # WP_ARBOL / WP_SALIDA: otra carpeta
 AQUI=$(cd "$(dirname "$0")" && pwd)
MODS=${1-boot;inst;loading;menu;mg100;mg405;mr001;mr011;mg446;mg304;mg438}
TOPE=(systemd-run --user --scope -q -p MemoryMax=8G -p MemorySwapMax=0 nice -n 10)
[ -e "$S/build/wiiparty/generated" ] || { mkdir -p "$S/build/wiiparty"; ln -s "$B/unapila/build/wiiparty/generated" "$S/build/wiiparty/generated"; }
source "$HOME/emsdk/emsdk_env.sh" > /dev/null 2>&1
OPT=${WP_OPT:--O2}   # del código traducido, separadas por ;
# WP_OPT=v9 (la v5.4 con el 0015 de isla-iphone): deja que LLVM quite los guardados de registros del juego que se pisan enseguida
[ "$OPT" = v9 ] && OPT="-O2;-mllvm=-capture-tracking-max-uses-to-explore=100000;-mllvm=-dse-memoryssa-walklimit=5000;-mllvm=-dse-memoryssa-scanlimit=5000;-mllvm=-dse-memoryssa-path-check-limit=2000;-mllvm=-dse-memoryssa-otherbb-cost=1"
# con el módulo principal en dirección fija (0017, desde la v5.5) va sin -fPIC: solo lo llevan los REL y gx_render_gl.cpp (CMake)
PIC=-fPIC; [ -e "$S/recompiler/fix_cpu.py" ] && PIC=-fvisibility=default
CF="-DWP_SINGLE_STACK -DWP_PAGE_LOG -fwasm-exceptions -sSUPPORT_LONGJMP=wasm $PIC"
EXPORTA=_main,_wp_iniciar,_wp_cuadro,$([ -z "$(grep -l wp_retomar "$S/engine/src/app/wasm_api.cpp")" ] || echo _wp_retomar,)_wp_guardar,_wp_restaurar,_wp_olvidar_antes,_wp_huella,_wp_dibujar,_wp_entrada
EXPORTA+=,_wp_audio_disponible,_wp_audio_tasa,_wp_audio_leer,_wp_audio_descartar,_wp_leer,_wp_escribir8,_wp_exportar,_wp_exportado,_wp_importar,_wp_estado_mapa,_wp_copias_saltadas,_wp_arranque,_wp_arranque_estado,_wp_entrada_acel,_malloc,_free
! grep -q wp_arranque_mg "$S/engine/src/core/arranque.cpp" || EXPORTA+=,_wp_arranque_mg   # desde la v5.10
LF="-fwasm-exceptions -sSUPPORT_LONGJMP=wasm -sMAIN_MODULE=1 -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=crearWiiParty -sINVOKE_RUN=0"
LF+=" -sENVIRONMENT=web,worker -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=512MB -sMAXIMUM_MEMORY=2GB -sSTACK_SIZE=16MB -sFORCE_FILESYSTEM=1"
LF+=" -sMAX_WEBGL_VERSION=2 -sMIN_WEBGL_VERSION=2 -sFULL_ES3=1 -sEXPORTED_FUNCTIONS=$EXPORTA"
LF+=" -sEXPORTED_RUNTIME_METHODS=ccall,FS,HEAPU8 --pre-js=$AQUI/pre-web.js"
# en dos pasos: con EXPORTED_FUNCTIONS las pruebas de compilación de CMake fallan
emcmake cmake -S "$S" -B "$U" -G Ninja -DCMAKE_BUILD_TYPE=Release -DWP_FETCH_SDL3=OFF "-DWP_CODE_OPT=$OPT" \
  "-DWP_MODULES=$MODS" -DWP_DYNAMIC_MODULES=ON "-DCMAKE_CXX_FLAGS=$CF" "-DCMAKE_C_FLAGS=$CF" > /dev/null
emcmake cmake -S "$S" -B "$U" "-DCMAKE_EXE_LINKER_FLAGS=$LF" > /dev/null
"${TOPE[@]}" ninja -C "$U" -j4 wiiparty
ls -la "$U/wiiparty.wasm" "$U/rel"
