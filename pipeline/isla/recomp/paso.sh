#!/usr/bin/env bash
# Un paso para armar guiones: guion → .wpin → corrida nativa con GL (en silencio) → hoja de contactos de las últimas capturas.
# Uso: paso.sh guiones/isla.txt <nombre> [cada=30] [ultimas=24]  → ~/isla-recomp-build/capturas/<nombre>-hoja.jpg
set -euo pipefail
AQUI=$(cd "$(dirname "$0")" && pwd); G=$(realpath "$1"); NOM=$2; CADA=${3:-30}; ULT=${4:-24}
B=$HOME/isla-recomp-build; C=$B/capturas/$NOM; rm -rf "$C"; mkdir -p "$C"
python3 "$AQUI/wpin.py" escribir "$G" "$B/guiones-$NOM.wpin" >/dev/null
DISPLAY=:0 WAYLAND_DISPLAY=wayland-0 XDG_RUNTIME_DIR=/mnt/wslg/runtime-dir GALLIUM_DRIVER=d3d12 SDL_AUDIO_DRIVER=dummy \
  BIN=nativo-gl WP_SAVE_FRAME=$C/f%05d.png WP_SAVE_EVERY=$CADA WP_LOG_DISC=1 \
  bash "$AQUI/correr.sh" nativo "$NOM" "$B/guiones-$NOM.wpin" >/dev/null 2>&1 || true
grep -o "rel/[a-z0-9]*\.rel" "$B/corridas/$NOM/game.log" | uniq | tr '\n' ' '; echo
cd "$C"; montage $(ls f*.png | tail -"$ULT") -tile 6x -geometry 320x240+2+2 -label '%f' "../$NOM-hoja.jpg"
echo "$B/capturas/$NOM-hoja.jpg ($(ls f*.png | wc -l) capturas, 1 cada $CADA)"
