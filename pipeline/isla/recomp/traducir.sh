#!/usr/bin/env bash
# Traduce el DOL, los 115 REL y el microcódigo DSP de nuestro SUPE01 a C++ con el recompilador de wiiparty-recomp.
# Uso: traducir.sh [carpeta del clon] (por defecto ~/isla-recomp-build/src, con games/wiiparty/extracted → ~/WiiPartyRE/disc).
# El C++ generado deriva del juego: queda en <clon>/build/wiiparty/generated, nunca en git.
set -euo pipefail
SRC=${1:-$HOME/isla-recomp-build/src}
cd "$SRC"
[ -e games/wiiparty/extracted/sys/main.dol ] || ln -s "$HOME/WiiPartyRE/disc" games/wiiparty/extracted
py() { nice -n 10 python3 "$@"; }
py recompiler/unpack_rels.py
py recompiler/recomp.py
py recompiler/recomp_rel.py --all
py recompiler/recomp.py
py recompiler/recomp_rel.py --all
py recompiler/dsp/recomp_dsp.py
