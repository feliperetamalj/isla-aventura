#!/usr/bin/env bash
# Corre el guion .wpin en el build nativo CON imagen (GL por WSLg, sin audio) y guarda PNG: gl.sh <guion.wpin> <nombre> [cada=30]
# → ~/isla-verif/gl/<nombre>/f%05d.png (el número = cuadro/cada) + game.log. Tomar antes el candado asus-pesado.
set -euo pipefail
G=$(realpath "$1"); NOM=$2; CADA=${3:-30}
B=$HOME/isla-recomp-build; AQUI=$(cd "$(dirname "$0")" && pwd)
C=$HOME/isla-verif/gl/$NOM; rm -rf "$C"; mkdir -p "$C"
DISPLAY=:0 WAYLAND_DISPLAY=wayland-0 XDG_RUNTIME_DIR=/mnt/wslg/runtime-dir GALLIUM_DRIVER=d3d12 SDL_AUDIO_DRIVER=dummy \
  BIN=nativo-gl WP_SAVE_FRAME=$C/f%05d.png WP_SAVE_EVERY=$CADA WP_LOG_DISC=1 \
  bash "$AQUI/../recomp/correr.sh" nativo "v-$NOM" "$G" 120 >/dev/null 2>&1 || true
cp "$B/corridas/v-$NOM/game.log" "$C/game.log"; cp "$B/corridas/v-$NOM/huellas.txt" "$C/huellas.txt" 2>/dev/null || true
grep -o "rel/[a-z0-9]*\.rel" "$C/game.log" | uniq | tr '\n' ' '; echo
echo "$C ($(ls $C/f*.png | wc -l) capturas)"
