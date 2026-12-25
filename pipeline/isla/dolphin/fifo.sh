#!/bin/zsh
# Reproductor FIFO de Dolphin por UI Automation + mensajes Win32, SOLO sobre el Dolphin de este banco; funciona con la sesión de Windows bloqueada.
#   zsh fifo.sh abrir | estado | grabar <N cuadros> | esperar | guardar <ruta .dff en WSL, bajo ~/wsr-verdad> | cerrar
# Orden típico: grabar N → (la CPU debe correr: python3 isla.py '{"run":s}') → esperar → guardar ruta.
DIR=${0:a:h}; MODO=$1; ARG=$2
export ISLA_PID=$(zsh $DIR/winpid.sh | tr '\n' ',' | sed 's/,$//'); export WSLENV=ISLA_PID
[[ -z $ISLA_PID ]] && { print -u2 "no hay Dolphin del banco"; exit 1 }
PS=(/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe -NoProfile -ExecutionPolicy Bypass -File)
fifo() { timeout 60 $PS 'C:\Users\freta\wsr-isla-dolphin\fifo.ps1' "$@" | tr -d '\r' | iconv -f cp1252 -t utf8 }
dlg()  { timeout 60 $PS 'C:\Users\freta\wsr-isla-dolphin\dlg.ps1' $ISLA_PID "$@" | tr -d '\r' | iconv -f cp1252 -t utf8 }
case $MODO in
  guardar)
    OUT=${ARG:A}; N=$(basename $OUT); WIN=/mnt/c/Users/freta/wsr-isla-dolphin/fifo/$N; rm -f $WIN
    dlg cancelar >/dev/null 2>&1                                   # diálogos viejos
    (fifo clic-guardar >/dev/null 2>&1 &)                          # el clic bloquea mientras el diálogo esté abierto
    for i in {1..20}; do dlg listar 2>/dev/null | grep -q "Guardar registro FIFO" && break; sleep 0.5; done
    dlg guardar "C:\\Users\\freta\\wsr-isla-dolphin\\fifo\\$N"
    t0=-1                                                 # Dolphin escribe el .dff aún un rato: espera a que el tamaño se estabilice
    for i in {1..120}; do t1=$(stat -c %s $WIN 2>/dev/null || echo 0); [[ $t1 -gt 0 && $t1 == $t0 ]] && break; t0=$t1; sleep 1; done
    [[ -s $WIN ]] && { mkdir -p ${OUT:h}; mv $WIN $OUT; ls -la $OUT } || { print -u2 "no se guardó"; exit 5 } ;;
  esperar)   # hasta que el estado muestre «N fotogramas» y Guardar esté habilitado
    for i in {1..60}; do fifo estado | grep -q "Guardar... habilitado=True" && { fifo estado | grep -E "fotogramas|bytes"; exit 0 }; sleep 1; done; exit 6 ;;
  *) fifo $MODO $ARG ;;
esac
