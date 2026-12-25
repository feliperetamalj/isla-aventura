#!/usr/bin/env bash
# Nativo de pila única (referencia vigente, RECOMP.md): corre los guiones ~/isla-verif/mgNNN.wpin de a UNO, 1 hilo, nice 19, solo con la carga de 1 min < 16 (sin cupo, autorizado por isla-opus).
# Uso: nativo-pila.sh 400 401 …  → ~/isla-recomp-build/corridas/p-mgNNN/huellas.txt y resumen en ~/isla-verif/nativo-pila.txt (compara con las huellas del wasm en ~/isla-verif/gpu2)
AQUI=$(cd "$(dirname "$0")" && pwd); R=$HOME/isla-recomp-build/corridas; S=$HOME/isla-verif
for mg in "$@"; do
  until [ "$(cut -d. -f1 /proc/loadavg)" -lt 16 ]; do sleep 60; done
  BIN=w-nativo-todo WP_FRAME_STEP=1 WP_SAVE_BACKUPS=0 nice -n 19 bash "$AQUI/../recomp/correr.sh" nativo "p-mg$mg" "$S/mg$mg.wpin" 120 > "$S/nativo-pila-mg$mg.out" 2>&1
  echo "mg$mg $(python3 "$AQUI/analizar.py" "$R/p-mg$mg/game.log" mg${mg%%[L-]*} | cut -c1-200) | $(python3 "$AQUI/huellas-pila.py" mg$mg)" >> "$S/nativo-pila.txt"
done
