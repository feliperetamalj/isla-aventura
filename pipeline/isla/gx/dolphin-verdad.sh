#!/bin/zsh
# Imagen de verdad de una grabación FIFO: la reproduce el Dolphin de Windows del Asus (FIFO Player, sin audio, 1x nativa,
# sin AA) con volcado de cuadros a PNG, y deja los PNG en la carpeta de salida. Perfil propio en
# $ISLA_GX_WIN/user. Puede convivir con el Dolphin de isla-dolphin: se cierra SOLO el propio, por su PID de
# Windows (nunca por nombre). Tomar antes el candado asus-pesado.
#   zsh pipeline/isla/gx/dolphin-verdad.sh <archivo.dff> [salida=/tmp/isla-gx/verdad] [segundos=8]
set -u
DFF=${1:A}; OUT=${2:-/tmp/isla-gx/verdad}; SEG=${3:-8}
# Rutas de la máquina por variables de entorno (no van en el repo):
#   ISLA_GX_WIN   carpeta de trabajo en el disco de Windows, vista desde WSL (perfil propio de Dolphin, .dff de paso)
#   DOLPHIN_EXE   Dolphin.exe de Windows, ruta de WSL
#   WINSYS        System32 de Windows visto desde WSL (powershell.exe, taskkill.exe)
WIN=${ISLA_GX_WIN:?falta ISLA_GX_WIN}; WWIN=$(wslpath -w $WIN)
DOLPHIN_W=$(wslpath -w ${DOLPHIN_EXE:?falta DOLPHIN_EXE})
PS=${WINSYS:?falta WINSYS}/WindowsPowerShell/v1.0/powershell.exe; TASKKILL=$WINSYS/taskkill.exe
mkdir -p $WIN/user $OUT
rm -rf $WIN/user/Dump/Frames $WIN/dump/Frames
cp $DFF $WIN/grabacion.dff
mkdir -p $WIN/user/Config
# sin diálogos de primer arranque (estadísticas, actualizaciones) que dejan a Dolphin esperando
cat > $WIN/user/Config/Dolphin.ini <<'INI'
[Analytics]
Enabled = False
PermissionAsked = True
[AutoUpdate]
UpdateTrack =
[Interface]
ConfirmStop = False
[DSP]
Backend = No Audio Output
Volume = 0
[Movie]
DumpFrames = True
DumpFramesSilent = True
[FifoPlayer]
LoopReplay = True
INI
# PNG del XFB sin escalar: tiene que estar en GFX.ini (con -C sale video AVI)
cat > $WIN/user/Config/GFX.ini <<'INI'
[Settings]
InternalResolution = 1
MSAA = 1
SSAA = False
DumpFramesAsImages = True
FrameDumpsResolutionType = 2
ShowOSDMessages = False
ShowFPS = False
INI
cat > $WIN/user/Config/Logger.ini <<'INI'
[Options]
Verbosity = 3
WriteToFile = True
[Logs]
BOOT = True
CORE = True
VIDEO = True
FileMon = False
INI
ARGS=(-u "$WWIN\\user" -e "$WWIN\\grabacion.dff" -C "Dolphin.General.DumpPath=$WWIN\\dump\\"
  -C 'Dolphin.DSP.Backend=No Audio Output' -C Dolphin.DSP.Volume=0
  -C Dolphin.Analytics.PermissionAsked=True -C Dolphin.AutoUpdate.UpdateTrack= -C Dolphin.Interface.ConfirmStop=False
  -C Dolphin.Movie.DumpFrames=True -C Dolphin.Movie.DumpFramesSilent=True -C GFX.Settings.DumpFramesAsImages=True
  -C GFX.Settings.InternalResolution=1 -C GFX.Settings.MSAA=1 -C GFX.Settings.SSAA=False
  -C GFX.Settings.ShowFPS=False -C GFX.Settings.ShowOSDMessages=False -C GFX.Settings.FrameDumpsResolutionType=2
  -C Dolphin.FifoPlayer.LoopReplay=True)
LISTA=""; for x in "${ARGS[@]}"; do [[ $x == *" "* ]] && LISTA+=" \"$x\"" || LISTA+=" $x"; done
WPID=$($PS -NoProfile -Command "(Start-Process -PassThru -FilePath '$DOLPHIN_W' -ArgumentList '${LISTA# }').Id" | tr -d '\r')
[[ -n $WPID ]] || { print -u2 "no arrancó Dolphin"; exit 1 }
sleep $SEG
print "ventana: $($PS -NoProfile -Command "(Get-Process -Id $WPID).MainWindowTitle" | tr -d '\r')"
$TASKKILL /F /PID $WPID > /dev/null 2>&1
sleep 1
cp $WIN/dump/Frames/*.png(N) $OUT/ 2>/dev/null
ls $OUT | head -3; print "$(ls $OUT | wc -l) cuadros en $OUT"
