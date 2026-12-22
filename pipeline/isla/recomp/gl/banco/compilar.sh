#!/bin/zsh
# Compila el banco del renderizador WebGL2 (banco-dff.cpp + gx_render_gl.cpp portado + video_web.cpp) contra el engine
# wasm de isla-recomp. Variables: RECOMP_SRC (árbol de wiiparty-recomp con los parches), RECOMP_WASM (build wasm con
# libwp_engine.a), EMSDK (emsdk), GL_DIR (carpeta con engine/src/{gpu,platform} portados), SALIDA.
set -eu
S=${RECOMP_SRC:?}; B=${RECOMP_WASM:?}; G=${GL_DIR:?}; OUT=${SALIDA:-$G/banco/salida}
source ${EMSDK:?}/emsdk_env.sh > /dev/null 2>&1
mkdir -p $OUT $G/obj
PERF=(); [[ -n ${PERFIL:-} ]] && PERF=(--profiling-funcs)
FLAGS=(-O3 -DNDEBUG -std=c++20 -ffp-contract=off -fno-fast-math -DWP_BUILD=\"web\" -I$S/engine/include -I$S/engine/src/gpu -I$S/engine/src/platform -isystem $S/third_party/stb)
for f in $G/engine/src/gpu/gx_render_gl.cpp $G/engine/src/platform/video_web.cpp $G/banco/banco-dff.cpp; do
  nice -n 10 em++ $FLAGS -c $f -o $G/obj/${f:t:r}.o
done
nice -n 10 em++ -O3 $PERF $G/obj/gx_render_gl.o $G/obj/video_web.o $G/obj/banco-dff.o $B/engine/libwp_engine.a $B/third_party/libwp_dolphin_dsp.a \
  -sMAX_WEBGL_VERSION=2 -sMIN_WEBGL_VERSION=2 -sFULL_ES3=1 -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=512MB -sMAXIMUM_MEMORY=1GB \
  -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=crearBanco -sENVIRONMENT=web \
  -sEXPORTED_FUNCTIONS=_wp_banco_iniciar,_wp_banco_estado,_wp_banco_memoria,_wp_banco_fifo,_wp_banco_presentar,_wp_banco_leer,_malloc,_free \
  -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAPU32,ENV -o $OUT/banco.mjs
# variante sin GL (null_render del engine) para medir la CPU del GX en jsc/node: cpu.mjs
nice -n 10 em++ $FLAGS -DBANCO_CPU -c $G/banco/banco-dff.cpp -o $G/obj/banco-cpu.o
nice -n 10 em++ -O3 $G/obj/banco-cpu.o $B/engine/libwp_engine.a $B/third_party/libwp_dolphin_dsp.a -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=400MB \
  -sMAXIMUM_MEMORY=1GB -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=crearBanco -sENVIRONMENT=node,shell \
  -sEXPORTED_FUNCTIONS=_wp_banco_iniciar,_wp_banco_estado,_wp_banco_memoria,_wp_banco_fifo,_wp_dibujar,_wp_copias_saltadas,_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8,ENV -o $OUT/banco-cpu.mjs
ls -la $OUT
