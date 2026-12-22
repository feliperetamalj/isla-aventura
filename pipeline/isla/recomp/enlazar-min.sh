#!/usr/bin/env bash
# Enlaza un wasm con el DOL y solo los REL pedidos (tabla de módulos propia; los demás no entran al enlace).
# Uso: enlazar-min.sh <salida> mod1 mod2 …   (tras compilar.sh wasm). Ej.: enlazar-min.sh wasm-min boot inst loading menu mg100 mr001 mr011 mg446 mg304
# wasm-opt --asyncify pide ~10 GB de RAM con 10 REL (supera el tope de 8 GB): para la vía sin Asyncify usar WP_EM_FLAGS=…
# y, mejor, WP_DYNAMIC_MODULES (parche 0006). Corre con asus-pesado y tope de 8 GB.
set -euo pipefail
B=$HOME/isla-recomp-build; S=$B/${1:?salida}; shift; AQUI=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$S"; source "$HOME/emsdk/emsdk_env.sh" >/dev/null 2>&1
{ echo '#include "wp/modules.h"'; echo 'namespace wp {'
  for m in "$@"; do echo "extern const ModuleDescriptor g_descriptor_$m;"; done
  echo 'const ModuleDescriptor* const g_module_table[] = {'; for m in "$@"; do echo "    &g_descriptor_$m,"; done; echo '    nullptr,'; echo '};'
  echo "const size_t g_module_count = $#;"; echo '}'; } > "$S/tabla_min.cpp"
em++ -O2 -std=c++17 -I"$B/src/engine/include" -c "$S/tabla_min.cpp" -o "$S/tabla_min.o"
cd "$B/wasm"
systemd-run --user --scope -q -p MemoryMax=8G -p MemorySwapMax=0 nice -n 10 em++ -O3 -DNDEBUG ${WP_EM_FLAGS:--sASYNCIFY=1} -sNODERAWFS=1 -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=512MB -sMAXIMUM_MEMORY=4GB \
  -sSTACK_SIZE=16MB -sENVIRONMENT=node -sEXIT_RUNTIME=1 --pre-js="$AQUI/pre-node.js" \
  games/wiiparty/CMakeFiles/wiiparty.dir/__/__/engine/src/app/main.cpp.o "$S/tabla_min.o" -o "$S/wiiparty.js" \
  games/wiiparty/libwiiparty_code.a engine/libwp_engine.a third_party/libwp_dolphin_dsp.a
ls -la "$S/wiiparty.wasm"
