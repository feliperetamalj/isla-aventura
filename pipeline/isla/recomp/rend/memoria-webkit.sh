#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Memoria de Isla en WebKit (el motor del iPhone): corre scripts/e2e-isla-recomp.mjs en webkit y cada 5 s suma el PSS de los
# procesos de WebKit (la página, el trabajador del juego y WebGL viven en WebKitWebProcess). Imprime la serie y el pico.
#   ISLA_SESION=<.wpin> ISLA_REF=<huellas> [ISLA_BUILD=…] bash pipeline/isla/recomp/rend/memoria-webkit.sh [cuadros=30000] [cada=120]
# Con el candado asus-pesado. PSS de Linux ≈ el footprint de iOS (que además cuenta lo comprimido): sirve para comparar y acotar.
cd "$(dirname "$0")/../../../.." || exit 1
node scripts/e2e-isla-recomp.mjs webkit "${1:-30000}" "${2:-120}" & e2e=$!
pico=0; t=0
while kill -0 $e2e 2>/dev/null; do
  sleep 5; t=$((t + 5)); kb=0; web=0
  for p in $(pgrep '^WebKit'); do
    v=$(awk '/^Pss:/ { print $2 }' /proc/$p/smaps_rollup 2>/dev/null); kb=$((kb + ${v:-0}))
    [[ $(cat /proc/$p/comm 2>/dev/null) == WebKitWebProces* ]] && web=$((web + ${v:-0}))
  done
  (( kb > pico )) && pico=$kb
  echo "memoria ${t}s: WebKit $((kb / 1024)) MB (página $((web / 1024)) MB)"
done
wait $e2e; rc=$?
echo "pico WebKit: $((pico / 1024)) MB"
exit $rc
