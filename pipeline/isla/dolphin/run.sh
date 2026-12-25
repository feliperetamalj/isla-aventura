#!/bin/zsh
# Lanza Dolphin (Windows, Asus) con Wii Party SUPE01, perfil propio, SIN audio, stub GDB en 2230 y 4 mandos virtuales en WSL.
# Se corre desde WSL, con el candado asus-pesado tomado. Variables:
#   STATE=<.sav en WSL>   parte de un estado guardado (se copia a Windows)
#   DETERMINISTA=1        CPU en un hilo (siempre) + intérprete (CPUCore=0) + reloj fijo: necesario para bp por cuadro estables
#   MANDOS=n              cuántos Wii Remote emular (por omisión 4)
#   VOLCADO=C:\\ruta\\  vuelca cada cuadro a PNG (ver abajo)
#   SIN_GDB=1             sin stub (solo jugar/navegar; con stub el CPU espera la conexión al arrancar)
# Puertos (Asus): GDB 2230 (Windows) / 2231 (puente en WSL) · sonda tcp/26850 · DSU udp 26830–26833 (mando k) · control tcp 26840–26843 (127.0.0.1 de WSL).
#   zsh run.sh   →  python3 isla.py '{"run":5}'   (la sonda queda conectada; Dolphin corre hasta `zsh parar.sh`)
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
DIR=${0:a:h}
WIN=/mnt/c/Users/freta/wsr-isla-dolphin
EXE=/mnt/c/Users/freta/AppData/Local/Programs/Dolphin-x64/Dolphin.exe
GDB=${GDB:-2230}
MANDOS=${MANDOS:-4}
[[ -f $WIN/wp.rvz ]] || cp ~/WiiPartyRE/wp.rvz $WIN/wp.rvz
[[ -n $(zsh $DIR/winpid.sh) ]] && { print -u2 "ya hay un Dolphin de este banco (zsh parar.sh); los de otras sesiones no se tocan"; exit 1 }
mkdir -p /tmp/isla-banco
GDB=$GDB MANDOS=$MANDOS python3 $DIR/config.py || exit 1
IP=$(ip -4 -o addr show eth0 | sed -E 's/.*inet ([0-9.]+).*/\1/')
for k in {1..$MANDOS}; do
  [[ -f /tmp/isla-banco/mando$k.pid ]] && kill $(cat /tmp/isla-banco/mando$k.pid) 2>/dev/null
  nohup python3 $DIR/wiimando.py --udp $((26829+k)) --ctl $((26839+k)) --bind $IP > /tmp/wiimando-isla$k.log 2>&1 &
  echo $! > /tmp/isla-banco/mando$k.pid
done
sleep 0.5
ARGS=(-u 'C:\Users\freta\wsr-isla-dolphin\user' -e 'C:\Users\freta\wsr-isla-dolphin\wp.rvz'
  -C 'Dolphin.DSP.Backend=No Audio Output' -C Dolphin.DSP.Volume=0
  -C Dolphin.Core.WiimoteContinuousScanning=False -C Dolphin.Input.BackgroundInput=True -C Dolphin.General.HotkeysRequireFocus=False
  -C Dolphin.Interface.DebugModeEnabled=True -C Dolphin.Analytics.PermissionAsked=True -C Dolphin.AutoUpdate.UpdateTrack=
  -C DualShockUDPClient.Server.Enabled=True)
ARGS+=(-C SYSCONF.IPL.LNG=${LENGUA:-4})   # idioma del Wii: 4 = español (SYSCONF; ver sysconf.py)
[[ -z $SIN_GDB ]] && ARGS+=(-C Dolphin.General.GDBPort=$GDB)
if [[ -n $DETERMINISTA ]]; then   # un hilo siempre; intérprete (el JIT deja de saltar el bp de cuadro, lo vieron Espadas y Tanques)
  ARGS+=(-C Dolphin.Core.CPUThread=False -C Dolphin.Core.CPUCore=${CPUCORE:-0} -C Dolphin.Core.EnableCustomRTC=True -C Dolphin.Core.CustomRTCValue=1577836800)
fi
# VOLCADO=<carpeta de Windows con \\>: cada imagen que presenta Dolphin va a PNG en <carpeta>\Frames (las capturas por atajo y PrintWindow no
# sirven con la sesión de Windows bloqueada: no hay presentación). Cuesta ~0,3 MB por cuadro: solo en corridas cortas.
[[ -n $VOLCADO ]] && ARGS+=(-C "Dolphin.General.DumpPath=$VOLCADO" -C Dolphin.Movie.DumpFrames=True -C Dolphin.Movie.DumpFramesSilent=True -C GFX.Settings.DumpFramesAsImages=True)
if [[ -n $STATE ]]; then cp ${STATE:A} $WIN/entrada.sav; ARGS+=(-s 'C:\Users\freta\wsr-isla-dolphin\entrada.sav'); fi
nohup nice -n 10 $EXE "${ARGS[@]}" > /tmp/dolphin-isla.log 2>&1 &
sleep 2
if [[ -z $SIN_GDB ]]; then   # puente WSL→Windows (el firewall bloquea el stub) y la sonda, que mantiene la única conexión RSP
  for i in {1..30}; do /mnt/c/Windows/System32/netstat.exe -ano | grep -q ":$GDB .*LISTENING" && break; sleep 1; done
  nohup node $DIR/puente.mjs $((GDB+1)) $GDB > /tmp/puente-isla.log 2>&1 &
  echo $! > /tmp/isla-banco/puente.pid
  sleep 1
  nohup python3 -u $DIR/sonda.py --gdb $((GDB+1)) > /tmp/sonda-isla.log 2>&1 &
  echo $! > /tmp/isla-banco/sonda.pid
  sleep 3; cat /tmp/sonda-isla.log
fi
print "Dolphin lanzado (GDB $GDB vía puente $((GDB+1))); mandos en tcp/26840+; sonda en tcp/26850 (python3 isla.py '{...}')"
