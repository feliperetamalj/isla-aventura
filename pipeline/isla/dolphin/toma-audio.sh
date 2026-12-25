#!/bin/zsh
# isla-rev55: una toma de audio de Dolphin por estado. Uso: zsh toma-audio.sh <estado.sav> <segundos> <salida.wav>
# Requiere candado asus-pesado/asus-isla tomado y carga < 16. Cierra Dolphin con gracia (taskkill sin /F) para que el WAV quede con cabecera válida.
DIR=${0:a:h}; EST=$1; SEG=$2; OUT=$3
WAV=(/mnt/c/Users/freta/wsr-isla-dolphin/audio/Audio/*dspdump.wav(N[1]))
STATE=${EST:A} SIN_GDB=1 zsh $DIR/audio-dolphin.sh || exit 1
sleep $SEG
PID=$(zsh $DIR/winpid.sh | tr "\n" "," | sed "s/,$//"); export ISLA_PID=$PID WSLENV=ISLA_PID
/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(wslpath -w $DIR/detener.ps1)" | tr -d "\r"; sleep 5
for p in ${=$(zsh $DIR/winpid.sh)}; do /mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(wslpath -w $DIR/cerrar.ps1)" -ProcId $p | tr -d "\r"; done
for i in {1..40}; do [[ -z $(zsh $DIR/winpid.sh) ]] && break; sleep 1; done
zsh $DIR/parar.sh
WAV=(/mnt/c/Users/freta/wsr-isla-dolphin/audio/Audio/*dspdump.wav(N[1])); ls -la $WAV && cp $WAV $OUT && echo "WAV → $OUT"
