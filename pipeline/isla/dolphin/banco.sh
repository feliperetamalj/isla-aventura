#!/bin/zsh
# Atajos del banco de Isla (se usan con `source banco.sh`): pa <botón> [espera_s] pulsa un botón del mando k (K=1) y corre; v <nombre> captura
# la ventana de Dolphin a /tmp/<nombre>.png (para mirarla con Read); r <s> corre s segundos; pc muestra el pc.
D=${0:a:h}
pa() { local B=${1:-A} W=${2:-3} K=${K:-1}; python3 $D/isla.py "{\"mando\":{\"hold\":{\"$B\":true}},\"k\":$K}" '{"run":0.3}' "{\"mando\":{\"hold\":{\"$B\":false}},\"k\":$K}" "{\"run\":$W}" | tail -1 }
r()  { python3 $D/isla.py "{\"run\":${1:-1}}" | tail -1 }
v()  {
  /mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe -NoProfile -ExecutionPolicy Bypass -File 'C:\Users\freta\wsr-isla-dolphin\ventana.ps1' "C:\\Users\\freta\\wsr-isla-dolphin\\$1.png" >/dev/null
  cp /mnt/c/Users/freta/wsr-isla-dolphin/$1.png /tmp/$1.png; echo /tmp/$1.png }
# ult: copia el último cuadro volcado (VOLCADO=) a /tmp/ult.png; n = cuántos cuadros hay
FR=/mnt/c/Users/freta/wsr-isla-dolphin/dump/Frames
ult() { local f=$(ls $FR | sed 's/framedump_//;s/.png//' | sort -n | tail -2 | head -1); cp $FR/framedump_$f.png /tmp/ult.png; echo "cuadro $f -> /tmp/ult.png" }
# ab <botones separados por coma> <s_pulsado> <espera_s>: mantiene varios botones del mando K
mantener() { local K=${K:-1} b; for b in ${(s:,:)1}; do python3 $D/isla.py "{\"mando\":{\"hold\":{\"$b\":true}},\"k\":$K}" >/dev/null; done
  python3 $D/isla.py "{\"run\":${2:-1}}" >/dev/null
  for b in ${(s:,:)1}; do python3 $D/isla.py "{\"mando\":{\"hold\":{\"$b\":false}},\"k\":$K}" >/dev/null; done
  python3 $D/isla.py "{\"run\":${3:-3}}" | tail -1 }
