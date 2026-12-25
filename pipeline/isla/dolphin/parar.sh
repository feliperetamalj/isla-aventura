#!/bin/zsh
# Cierra SOLO lo del banco de Isla (pid guardados por run.sh en /tmp/isla-banco y el Dolphin cuyo perfil es wsr-isla-dolphin); no toca otros Dolphin del Asus.
DIR=${0:a:h}
for f in /tmp/isla-banco/*.pid(N); do kill $(cat $f) 2>/dev/null; rm -f $f; done
for i in 1 2 3; do
  W=$(zsh $DIR/winpid.sh); [[ -z $W ]] && break
  for p in ${=W}; do /mnt/c/Windows/System32/taskkill.exe /F /T /PID $p >/dev/null && echo "Dolphin.exe $p cerrado"; done
  sleep 1
done
