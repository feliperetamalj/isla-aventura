#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Memoria de Isla en WebKit (el motor del iPhone): corre scripts/e2e-isla-recomp.mjs en webkit y cada 5 s suma el PSS de los
# procesos de WebKit que cuelgan del e2e (en Linux, el WPE de Playwright: MiniBrowser, WPEWebProcess con la página, el trabajador del
# juego y WebGL, WPENetworkProcess). Imprime la serie y el pico. ISLA_DIBUJAR=0 (sin dibujar) recorre el guion mucho más rápido.
#   ISLA_SESION=<.wpin> ISLA_REF=<huellas> [ISLA_BUILD=…] bash pipeline/isla/recomp/rend/memoria-webkit.sh [cuadros=30000] [cada=120]
# Con el candado asus-pesado. PSS de Linux ≈ el footprint de iOS (que además cuenta lo comprimido): sirve para comparar y acotar.
cd "$(dirname "$0")/../../../.." || exit 1
desc() { for h in $(ps -o pid= --ppid "$1"); do [[ $(cat /proc/$h/comm 2>/dev/null) != node ]] && echo $h; desc $h; done; }   # sin contar el propio node
node scripts/e2e-isla-recomp.mjs webkit "${1:-30000}" "${2:-120}" & e2e=$!
pico=0; t=0
while kill -0 $e2e 2>/dev/null; do
  sleep 5; t=$((t + 5)); kb=0; web=0
  for p in $(desc $e2e); do
    v=$(awk '/^Pss:/ { print $2 }' /proc/$p/smaps_rollup 2>/dev/null); kb=$((kb + ${v:-0}))
    [[ $(cat /proc/$p/comm 2>/dev/null) == *WebProces* ]] && web=$((web + ${v:-0}))
  done
  (( kb > pico )) && pico=$kb
  echo "memoria ${t}s: WebKit $((kb / 1024)) MB (página $((web / 1024)) MB)"
done
wait $e2e; rc=$?
echo "pico WebKit: $((pico / 1024)) MB"
exit $rc
