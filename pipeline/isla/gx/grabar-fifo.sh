#!/bin/zsh
# Graba una grabación FIFO (.dff) con un Dolphin PROPIO a partir de un estado guardado del banco de la verdad
# (isla-dolphin), sin ver la pantalla: el FIFO Player se maneja por UI Automation (uia.ps1). Perfil propio en
# $ISLA_GX_WIN/user; el disco es $ISLA_RVZ (ruta de WSL; el de isla-dolphin sirve, solo se lee). Cierra SOLO su Dolphin, por PID. Sin audio.
# Tomar antes el candado asus-pesado (y con la carga del Asus bajo ~14).
# Al mismo tiempo vuelca los cuadros que muestra Dolphin (XFB crudo, PNG) a <salida>-verdad/: entre ellos están los
# grabados (render-dff.mjs --verdad elige el de menor diferencia). Reproducir un .dff con volcado no da imágenes aquí.
#   zsh pipeline/isla/gx/grabar-fifo.sh <estado.sav> <salida.dff> [cuadros=3] [espera=15]
set -u
SAV=${1:A}; DFF=${2:A}; N=${3:-3}; ESP=${4:-15}; VERDAD=${DFF:r}-verdad
# Rutas de la máquina por variables de entorno (no van en el repo):
#   ISLA_GX_WIN   carpeta de trabajo en el disco de Windows, vista desde WSL (perfil propio de Dolphin, .dff de paso)
#   DOLPHIN_EXE   Dolphin.exe de Windows, ruta de WSL
#   WINSYS        System32 de Windows visto desde WSL (powershell.exe, taskkill.exe)
WIN=${ISLA_GX_WIN:?falta ISLA_GX_WIN}; WWIN=$(wslpath -w $WIN)
DOLPHIN_W=$(wslpath -w ${DOLPHIN_EXE:?falta DOLPHIN_EXE})
PS=${WINSYS:?falta WINSYS}/WindowsPowerShell/v1.0/powershell.exe; TASKKILL=$WINSYS/taskkill.exe
RVZ=$(wslpath -w ${ISLA_RVZ:?falta ISLA_RVZ})
uia() { $PS -NoProfile -ExecutionPolicy Bypass -File "$WWIN\\uia.ps1" -Pid_ $WPID -Orden "$@" | tr -d '\r' }
mkdir -p $WIN/user/Config ${DFF:h}
cp ${0:A:h}/uia.ps1 $WIN/uia.ps1
cp $SAV $WIN/entrada.sav
rm -f $WIN/grabado.dff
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
[Core]
WiimoteContinuousScanning = False
INI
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
cat > $WIN/user/Config/WiimoteNew.ini <<'INI'
[Wiimote1]
Source = 1
[Wiimote2]
Source = 1
[Wiimote3]
Source = 1
[Wiimote4]
Source = 1
INI
WPID=$($PS -NoProfile -Command "(Start-Process -PassThru -FilePath '$DOLPHIN_W' -ArgumentList '-u $WWIN\\user -e $RVZ -s $WWIN\\entrada.sav -C SYSCONF.IPL.LNG=4 -C GFX.Settings.InternalResolution=1 -C GFX.Settings.MSAA=1 -C GFX.Settings.SSAA=False -C Dolphin.General.DumpPath=$WWIN\\dump\\ -C Dolphin.Movie.DumpFrames=True -C Dolphin.Movie.DumpFramesSilent=True -C GFX.Settings.DumpFramesAsImages=True -C GFX.Settings.FrameDumpsResolutionType=2 -C GFX.Settings.ShowOSDMessages=False').Id" | tr -d '\r')
[[ -n $WPID ]] || { print -u2 "no arrancó Dolphin"; exit 1 }
print "Dolphin propio: PID $WPID"
trap '$TASKKILL /F /PID $WPID > /dev/null 2>&1' EXIT
sleep $ESP
uia fifo; uia cuadros $N
rm -f $WIN/dump/Frames/*.png(N)
uia pulsar 'Grabar'
for i in {1..60}; do sleep 1; uia listar | grep -q "Button | Guardar... | habil=True" && break; done
sleep 1
mkdir -p $VERDAD; rm -f $VERDAD/*.png(N)
cp $WIN/dump/Frames/*.png(N) $VERDAD/ 2>/dev/null
uia pulsar 'Guardar...'
sleep 3
uia guardar "$WWIN\\grabado.dff"
for i in {1..20}; do [[ -s $WIN/grabado.dff ]] && break; sleep 1; done
[[ -s $WIN/grabado.dff ]] || { print -u2 "no se guardó la grabación"; uia listar | grep -v "ListItem\\|Edit | " | tail -40; exit 1 }
cp $WIN/grabado.dff $DFF && print "grabación: $DFF ($(stat -c %s $DFF) B); cuadros de Dolphin: $(ls $VERDAD | wc -l) en $VERDAD"
